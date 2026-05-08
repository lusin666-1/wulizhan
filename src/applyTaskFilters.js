const selectors = require('./selectors');

async function selectByLabelText(selectLocator, labelText, optionText) {
  const options = selectLocator.locator('option');
  const count = await options.count().catch(() => 0);
  console.log(`[applyFilters] ${labelText} option count =`, count);

  for (let i = 0; i < count; i++) {
    const opt = options.nth(i);
    const t = ((await opt.textContent().catch(() => '')) || '').trim();
    if (t === optionText) {
      const value = (await opt.getAttribute('value').catch(() => null)) ?? optionText;
      console.log(`[applyFilters] ${labelText} matched option`, { index: i, value, text: t });
      await selectLocator.selectOption(value);
      return;
    }
  }

  throw new Error(`[applyFilters] ${labelText} 未找到选项：${optionText}`);
}

async function setSelectFilter(page, labelText, optionText, selectorsToTry) {
  console.log(`[applyFilters] before: ${labelText} -> ${optionText}`);
  console.log('[applyFilters] url =', page.url());

  for (const sel of selectorsToTry) {
    const loc = page.locator(sel).first();
    const c = await loc.count().catch(() => 0);
    console.log(`[applyFilters] ${labelText} try selector = ${sel}, count =`, c);
    if (c === 0) continue;

    await loc.waitFor({ state: 'visible', timeout: 10000 });
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await selectByLabelText(loc, labelText, optionText);

    const v = await loc.inputValue().catch(() => '');
    console.log(`[applyFilters] after: ${labelText} value =`, v);
    return;
  }

  throw new Error(`[applyFilters] 未找到 ${labelText} 对应的 <select>（已尝试：${selectorsToTry.join(', ')}）`);
}

async function setSelectFilterByOptionText(page, labelText, optionText) {
  console.log(`[applyFilters] before: ${labelText} -> ${optionText} (auto-detect select)`);

  const table = page.locator('table').first();
  const tableBox = await table.boundingBox().catch(() => null);
  const tableY = tableBox ? tableBox.y : 99999;

  const selects = page.locator('select');
  const n = await selects.count().catch(() => 0);

  for (let i = 0; i < n; i++) {
    const sel = selects.nth(i);
    const box = await sel.boundingBox().catch(() => null);
    if (!box || box.width <= 0 || box.height <= 0) continue;
    if (box.y >= tableY) continue;

    const opts = sel.locator('option');
    const optCount = await opts.count().catch(() => 0);
    if (optCount === 0) continue;

    let matched = false;
    for (let j = 0; j < optCount; j++) {
      const opt = opts.nth(j);
      const t = ((await opt.textContent().catch(() => '')) || '').trim();
      if (t === optionText) {
        matched = true;
        break;
      }
    }
    if (!matched) continue;

    console.log(`[applyFilters] auto-detect matched select index =`, i);
    await sel.scrollIntoViewIfNeeded().catch(() => {});
    await selectByLabelText(sel, labelText, optionText);
    const v = await sel.inputValue().catch(() => '');
    console.log(`[applyFilters] after: ${labelText} value =`, v);
    return;
  }

  throw new Error(`[applyFilters] 未找到包含选项“${optionText}”的 <select>（用于：${labelText}）`);
}

function todayYmd() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function setModifiedEndDate(page) {
  const dateStr = (process.env.FILTER_MODIFIED_END_DATE || '').trim() || todayYmd();
  console.log('[applyFilters] before: 修改结束日期 ->', dateStr);

  const tryFill = async (locator, label) => {
    const c = await locator.count().catch(() => 0);
    if (c === 0) return false;
    const target = locator.nth(Math.max(c - 1, 0));
    await target.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    await target.scrollIntoViewIfNeeded().catch(() => {});
    await target.click({ force: true }).catch(() => {});
    const readonly = await target.getAttribute('readonly').catch(() => null);
    const disabled = await target.isDisabled().catch(() => false);
    if (disabled) return false;

    if (!readonly) {
      await target.fill('').catch(() => {});
      await target.fill(dateStr).catch(() => {});
    } else {
      await target.press('Control+A').catch(() => {});
      await target.type(dateStr, { delay: 20 }).catch(() => {});
      await target.press('Enter').catch(() => {});
      await target.press('Tab').catch(() => {});
    }

    const v = (await target.inputValue().catch(() => '')) || '';
    console.log(`[applyFilters] after: 修改结束日期 (${label}) inputValue =`, v);
    return v.includes(dateStr);
  };

  if (await tryFill(page.getByLabel(/修改结束日期/), 'getByLabel')) return;

  const elItem = page.locator(selectors.tasks.modifiedEndDateFormItem);
  if (await tryFill(elItem.locator('input'), 'el-form-item')) return;

  const label = page.locator('label:has-text("修改结束日期")').first();
  if ((await label.count().catch(() => 0)) > 0) {
    const group = label.locator(
      'xpath=ancestor-or-self::*[self::div or self::td or self::th or self::tr][1]'
    );
    if (await tryFill(group.locator('input'), 'label-ancestor')) return;
    if (await tryFill(label.locator('xpath=..').locator('input'), 'label-parent')) return;
    if (await tryFill(label.locator('xpath=following::input[1]'), 'label-following-input')) return;
  }

  const formRow = page
    .locator('.form-group, .el-form-item, tr, .row')
    .filter({ hasText: '修改结束日期' })
    .first();
  if (await tryFill(formRow.locator('input[type="text"], input:not([type])'), 'form-row')) return;

  const area = page
    .locator(':text("修改结束日期")')
    .locator('xpath=ancestor::*[self::div or self::td or self::tr][1]');
  if (await tryFill(area.locator('input'), 'text-ancestor')) return;

  console.log('[applyFilters] after: 未找到「修改结束日期」输入框，继续后续筛选');
}

async function setResponsiblePersonFilter(page, optionText) {
  console.log('[applyFilters] before: 负责人 Select2/native ->', optionText);

  const pickBestMatch = (texts, target) => {
    const t = (target || '').trim();
    if (!t) return null;
    const exact = texts.find((x) => x === t);
    if (exact) return exact;
    const contains = texts.filter((x) => x.includes(t));
    if (contains.length === 0) return null;
    contains.sort((a, b) => a.length - b.length);
    return contains[0];
  };

  const sel = page.locator('select#workUserId, select[name="workUserId"]').first();
  const selCount = await sel.count().catch(() => 0);

  if (selCount > 0) {
    await sel.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
    const options = sel.locator('option');
    const n = await options.count().catch(() => 0);
    const texts = [];
    for (let i = 0; i < n; i++) {
      const opt = options.nth(i);
      const t = ((await opt.textContent().catch(() => '')) || '').trim();
      if (t) texts.push(t);
    }

    const best = pickBestMatch(texts, optionText);
    if (best) {
      for (let i = 0; i < n; i++) {
        const opt = options.nth(i);
        const t = ((await opt.textContent().catch(() => '')) || '').trim();
        if (t !== best) continue;
        const value = (await opt.getAttribute('value').catch(() => null)) ?? '';
        await sel.selectOption(value);
        const v = await sel.inputValue().catch(() => '');
        console.log('[applyFilters] after: 负责人（原生 select）value =', v, { matched: best });
        return;
      }
    }
  }

  const container = page.locator('#select2-workUserId-container').first();
  if ((await container.count().catch(() => 0)) === 0) {
    throw new Error('[applyFilters] 未找到负责人 Select2（#select2-workUserId-container）');
  }

  await container.click({ force: true });
  await page.waitForTimeout(400);
  await page.locator('.select2-results').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});

  const liAll = page.locator(
    '.select2-results__option, .select2-results li[role="option"], .select2-results li'
  );
  const liCount = await liAll.count().catch(() => 0);
  const liTexts = [];
  for (let i = 0; i < liCount; i++) {
    const li = liAll.nth(i);
    const t = ((await li.innerText().catch(() => '')) || '').trim();
    if (t) liTexts.push(t);
  }

  const best = pickBestMatch(liTexts, optionText) || optionText;
  const li = liAll.filter({ hasText: best }).first();
  await li.waitFor({ state: 'visible', timeout: 8000 });
  await li.click({ force: true });
  await page.waitForTimeout(500);
}

async function clickVisibleQueryButton(page) {
  console.log('[applyFilters] before: 点击查询');

  const table = page.locator('table').first();
  const tableBox = await table.boundingBox().catch(() => null);
  const tableY = tableBox ? tableBox.y : 99999;

  const btnCandidates = page.locator(
    '.el-button:has-text("查询"), button:has-text("查询"), a:has-text("查询")'
  );
  const n = await btnCandidates.count().catch(() => 0);

  for (let i = 0; i < n; i++) {
    const btn = btnCandidates.nth(i);
    const box = await btn.boundingBox().catch(() => null);
    if (!box || box.width <= 0 || box.height <= 0) continue;
    if (box.y >= tableY) continue;

    console.log('[applyFilters] 找到可见查询按钮 index =', i);
    await Promise.all([
      page.waitForLoadState('networkidle').catch(() => {}),
      btn.click({ force: true })
    ]);
    await page.waitForTimeout(1200);
    console.log('[applyFilters] after: 点击查询');
    return;
  }

  throw new Error('[applyFilters] 未找到可见查询按钮');
}

/**
 * 物理站检查默认：所属来源 = 数据检查，线索类型 = 物理站。
 * 可通过环境变量覆盖 FILTER_TASK_SOURCE / FILTER_CLUE_TYPE。
 */
async function applyTaskFilters(page) {
  const taskSource = (process.env.FILTER_TASK_SOURCE || '数据检查').trim();
  const clueType = (process.env.FILTER_CLUE_TYPE || '物理站').trim();

  await setSelectFilter(page, '所属来源', taskSource, [
    'select#sourceforlc',
    'select[name="source"]',
    'select[id*="source"]',
    'select.form-control'
  ]);

  await setModifiedEndDate(page);

  const ownerGroup = (process.env.FILTER_OWNER_GROUP || '').trim();
  if (ownerGroup) {
    try {
      await setResponsiblePersonFilter(page, ownerGroup);
    } catch (e1) {
      console.log('[applyFilters] 负责人 failed:', String(e1));
      try {
        await setSelectFilterByOptionText(page, '负责人', ownerGroup);
      } catch (e2) {
        await setSelectFilter(page, '负责人', ownerGroup, [
          'select#workUserId',
          'select[name="workUserId"]',
          'select#ownerGroup',
          'select[name="ownerGroup"]',
          'select[name="personInCharge"]',
          'select[name="principal"]',
          'select[id*="owner"]',
          'select[id*="principal"]'
        ]);
      }
    }
  } else {
    console.log('[applyFilters] 负责人已跳过（未配置 FILTER_OWNER_GROUP）');
  }

  if (clueType) {
    await setSelectFilter(page, '线索类型', clueType, [
      'select#refertype',
      'select#referType',
      'select[name="refertype"]',
      'select[name="referType"]',
      'select#clueType',
      'select#cluetype',
      'select[name="clueType"]',
      'select[name="cluetype"]',
      'select[id*="clue"]',
      'select[id*="refer"]'
    ]);
  } else {
    console.log('[applyFilters] 线索类型已跳过');
  }

  await page.screenshot({ path: 'screenshots/before-query.png', fullPage: true });
  await clickVisibleQueryButton(page);

  const verifyText = (process.env.FILTER_VERIFY_TEXT || taskSource).trim();
  const verifyCount = await page.getByText(verifyText, { exact: false }).count().catch(() => 0);
  console.log('[applyFilters] 查询后验证文案「', verifyText, '」出现次数 =', verifyCount);

  const strict = String(process.env.STRICT_FILTER_VERIFY || '').toLowerCase() === 'true';
  if (verifyCount === 0 && strict) {
    throw new Error(`[applyFilters] 查询后页面未找到验证文案「${verifyText}」，筛选可能未生效（可关闭 STRICT_FILTER_VERIFY 仅警告）`);
  }
  if (verifyCount === 0 && !strict) {
    console.warn('[applyFilters] 警告：未检测到验证文案，请人工核对列表是否仍为物理站工单');
  }

  await page.screenshot({ path: 'screenshots/after-applyFilters.png', fullPage: true });
}

module.exports = { applyTaskFilters };
