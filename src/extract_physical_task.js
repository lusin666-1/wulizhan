const selectors = require('./selectors');

async function getTextSafe(locator) {
  try {
    const t = await locator.first().innerText();
    return (t || '').trim();
  } catch {
    return '';
  }
}

/** 任务详情弹窗内「标签」旁的取值（兼容多种 DOM） */
async function valueByLabel(page, labelText) {
  const dialog = page.locator(selectors.detailModal.taskDetailScoped).first();
  const fallback = page.locator(selectors.detailModal.root).filter({ hasText: /任务详情|详细信息/ }).first();

  const roots = [dialog, fallback, page.locator('[role="dialog"]').first()];
  for (const root of roots) {
    if ((await root.count().catch(() => 0)) === 0) continue;
    const bySel = root.locator(selectors.detailModal.fieldValueByLabel(labelText));
    const t = await getTextSafe(bySel);
    if (t) return t;

    const row = root.locator('.el-form-item, .form-group, tr').filter({ hasText: new RegExp(`^\\s*${labelText}\\s*$`) }).first();
    if ((await row.count().catch(() => 0)) > 0) {
      const val = row.locator('.el-form-item__content, td').nth(1);
      const tt = await getTextSafe(val);
      if (tt) return tt;
    }

    const dtdd = root.locator(`xpath=.//*[self::dt or self::span or self::label][normalize-space()="${labelText}"]/following-sibling::*[1]`);
    const tt2 = await getTextSafe(dtdd);
    if (tt2) return tt2;
  }

  return '';
}

async function parseTableByHeaders(tableLocator) {
  const headerCells = tableLocator.locator('thead th');
  const hc = await headerCells.count().catch(() => 0);
  const headers = [];
  for (let i = 0; i < hc; i++) {
    headers.push(((await headerCells.nth(i).innerText()) || '').trim());
  }
  if (headers.length === 0) {
    const firstRow = tableLocator.locator('tr').first();
    const ths = firstRow.locator('th, td');
    const n = await ths.count().catch(() => 0);
    for (let i = 0; i < n; i++) {
      headers.push(((await ths.nth(i).innerText()) || '').trim());
    }
  }

  const bodyRows = tableLocator.locator('tbody tr');
  const rn = await bodyRows.count().catch(() => 0);
  const rows = [];
  for (let i = 0; i < rn; i++) {
    const cells = bodyRows.nth(i).locator('td');
    const cn = await cells.count().catch(() => 0);
    const obj = {};
    for (let j = 0; j < cn; j++) {
      const key = headers[j] || `col_${j}`;
      obj[key] = ((await cells.nth(j).innerText()) || '').trim();
    }
    rows.push(obj);
  }

  return { headers, rows };
}

function inferWorkflowId(taskTitle) {
  const t = String(taskTitle || '');
  const mergeKey = (process.env.TITLE_MERGE_CANDIDATE || '可能需要合并的物理站').trim();
  const internalKey = (process.env.TITLE_INTERNAL_CHECK || '物理站内部逻辑站问题检查').trim();

  if (t.includes(mergeKey)) return 'merge_candidate';
  if (t.includes(internalKey)) return 'internal_logic_check';
  return 'unknown';
}

/**
 * 从详情弹窗正文提取「距离」「方向角差」等（合并类工单常见）。
 */
function extractMergeMetricsFromText(fullText) {
  const s = String(fullText || '');
  const metrics = {};

  const mDist = s.match(/距离[：:\s]*([\d.]+)\s*米/);
  if (mDist) metrics.distance_m = Number(mDist[1]);

  const mBear = s.match(/方向角差[：:\s]*([^\n]+?)(?:\n|$)/);
  if (mBear) metrics.bearing_diff_raw = mBear[1].trim();

  const mBear2 = s.match(/方向角差[：:\s]*([\d.]+)\s*-\s*([\d.]+)\s*=\s*([\d.]+)\s*度/);
  if (mBear2) {
    metrics.bearing_a = Number(mBear2[1]);
    metrics.bearing_b = Number(mBear2[2]);
    metrics.bearing_diff_deg = Number(mBear2[3]);
  }

  return metrics;
}

/**
 * 在弹窗内抓取物理站检查工单的结构化内容，写入 output/task.json。
 */
async function extractPhysicalTask(page) {
  const scoped = page.locator(selectors.detailModal.taskDetailScoped).first();
  const modal =
    (await scoped.count().catch(() => 0)) > 0
      ? scoped
      : page.locator(selectors.detailModal.root).first();

  await modal.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});

  const task_title = await valueByLabel(page, '任务标题');
  const task_title_alt = await valueByLabel(page, '标题');
  const title = task_title || task_title_alt;

  const workflow_id = inferWorkflowId(title);

  const task = {
    workflow_id,
    task_title: title,
    city: await valueByLabel(page, '城市'),
    station_name: await valueByLabel(page, '站点'),
    task_source: await valueByLabel(page, '任务来源'),
    task_type: await valueByLabel(page, '任务类型'),
    task_status: await valueByLabel(page, '任务状态'),
    maintenance_level: await valueByLabel(page, '维护等级'),
    created_at: await valueByLabel(page, '创建时间'),
    creator: await valueByLabel(page, '创建人'),
    list_row_type: '',
    list_clue_type: ''
  };

  const fullText = await getTextSafe(modal);
  task.merge_metrics = extractMergeMetricsFromText(fullText);

  const tablesOut = [];
  const tables = modal.locator('table');
  const tn = await tables.count().catch(() => 0);

  for (let ti = 0; ti < tn; ti++) {
    const tbl = tables.nth(ti);
    const parsed = await parseTableByHeaders(tbl);
    if (!parsed.headers.length && !parsed.rows.length) continue;

    const headerJoined = parsed.headers.join('');
    let role = `table_${ti}`;
    if (/线路名称/.test(headerJoined) && /问题/.test(headerJoined)) role = 'problem_lines';
    else if (/线路名称/.test(headerJoined) && /站序/.test(headerJoined) && !/问题/.test(headerJoined))
      role = 'line_station_list';

    tablesOut.push({
      role,
      headers: parsed.headers,
      rows: parsed.rows
    });
  }

  task.tables = tablesOut;

  const problemTable = tablesOut.find((x) => x.role === 'problem_lines');
  if (problemTable && Array.isArray(problemTable.rows)) {
    task.problem_rows = problemTable.rows.map((r) => ({
      line_name: r['线路名称'] || r['线路'] || '',
      direction: r['方向'] || '',
      station_order: r['站序'] || '',
      station_name: r['站名'] || '',
      problem: r['问题'] || ''
    }));
  }

  task.raw_modal_text_snippet = fullText.slice(0, 12000);

  return task;
}

module.exports = {
  extractPhysicalTask,
  valueByLabel,
  inferWorkflowId
};
