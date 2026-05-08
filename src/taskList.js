const selectors = require('./selectors');

function getTaskListTable(page) {
  return page.locator(selectors.tasks.taskListTable).first();
}

function getTaskListRows(page) {
  return getTaskListTable(page).locator('tbody tr');
}

function getTaskListRow(page, index) {
  return getTaskListRows(page).nth(index);
}

async function getColumnIndexByHeaderText(page, headerText) {
  const table = getTaskListTable(page);
  const scoped = table.locator('thead th');
  const scopedCount = await scoped.count().catch(() => 0);

  const headers =
    scopedCount > 0 ? scoped : page.locator('table thead th, table tr th');
  const count = await headers.count().catch(() => 0);

  for (let i = 0; i < count; i++) {
    const th = headers.nth(i);
    let t = '';
    try {
      t = ((await th.innerText()) || '').trim();
    } catch {}
    if (!t) continue;
    if (t === headerText || t.includes(headerText)) return i;
  }

  return -1;
}

async function getRowCellText(row, cellIndex) {
  const cell = row.locator('td').nth(cellIndex);
  const c = await cell.count().catch(() => 0);
  if (c === 0) return '';
  try {
    return ((await cell.innerText()) || '').trim();
  } catch {
    return '';
  }
}

/**
 * 是否为当前列表中要处理的「物理站检查」行。
 * 默认：线索类型列包含「物理站」；若无线索列则用标题列包含「物理站」。
 */
async function rowMatchesPhysicalInspectionAsync(row, clueColIdx, titleColIdx) {
  let clueText = '';
  if (clueColIdx >= 0) {
    clueText = await getRowCellText(row, clueColIdx);
  }
  let titleText = '';
  if (titleColIdx >= 0) {
    titleText = await getRowCellText(row, titleColIdx);
  }

  const clueNeedle = (process.env.MATCH_CLUE_CONTAINS || '物理站').trim();
  if (clueText && clueText.includes(clueNeedle)) return true;
  if (titleText && titleText.includes(clueNeedle)) return true;
  return false;
}

/**
 * 打开列表中第一条匹配行的任务详情弹窗。
 */
async function openFirstMatchingTaskDetail(page) {
  const clueColIdx = await getColumnIndexByHeaderText(page, '线索类型');
  const titleColIdx =
    (await getColumnIndexByHeaderText(page, '标题')) >= 0
      ? await getColumnIndexByHeaderText(page, '标题')
      : await getColumnIndexByHeaderText(page, '任务标题');

  const rows = getTaskListRows(page);
  await getTaskListTable(page).waitFor({ state: 'visible', timeout: 15000 });
  const rowCount = await rows.count().catch(() => 0);
  console.log('[openFirstMatchingTaskDetail] row count =', rowCount, {
    clueColIdx,
    titleColIdx
  });

  if (rowCount === 0) {
    throw new Error('[openFirstMatchingTaskDetail] 当前列表无数据行');
  }

  for (let i = 0; i < rowCount; i++) {
    const row = rows.nth(i);
    if (!(await row.isVisible().catch(() => false))) continue;

    const ok = await rowMatchesPhysicalInspectionAsync(row, clueColIdx, titleColIdx);
    if (!ok) continue;

    const titleIdx = titleColIdx >= 0 ? titleColIdx : 1;
    const titleCell = row.locator('td').nth(titleIdx);
    const titleLink = titleCell.locator('a').first();

    if ((await titleLink.count().catch(() => 0)) > 0) {
      await titleLink.click({ force: true, noWaitAfter: true, timeout: 5000 }).catch(() => {});
      await titleLink
        .evaluate((el) => {
          el.scrollIntoView?.({ block: 'center' });
          el.click();
        })
        .catch(() => {});
    } else {
      await titleCell.click({ force: true, noWaitAfter: true, timeout: 5000 }).catch(() => {});
    }

    await page.waitForTimeout(800);

    const modal = page.locator(selectors.detailModal.root).first();
    const visible = await modal.isVisible().catch(() => false);
    if (visible) {
      console.log('[openFirstMatchingTaskDetail] opened row index =', i);
      return { rowIndex: i, modal };
    }
  }

  throw new Error('[openFirstMatchingTaskDetail] 未找到线索类型/标题含「物理站」的行');
}

async function closeDetailModal(page) {
  const modal = page.locator(selectors.detailModal.root).first();
  if (!(await modal.isVisible().catch(() => false))) return;

  const closeBtn = modal.locator(selectors.detailModal.closeButton).first();
  if ((await closeBtn.count().catch(() => 0)) > 0) {
    await closeBtn.click({ force: true }).catch(() => {});
  } else {
    await page.keyboard.press('Escape').catch(() => {});
  }
  await modal.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
}

module.exports = {
  getColumnIndexByHeaderText,
  getRowCellText,
  getTaskListRows,
  getTaskListRow,
  getTaskListTable,
  openFirstMatchingTaskDetail,
  closeDetailModal,
  rowMatchesPhysicalInspectionAsync
};
