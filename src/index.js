require('dotenv').config();

const path = require('path');
const { chromium } = require('playwright');
const { applyTaskFilters } = require('./applyTaskFilters');
const { extractPhysicalTask } = require('./extract_physical_task');
const {
  openFirstMatchingTaskDetail,
  closeDetailModal,
  getColumnIndexByHeaderText,
  getTaskListRows,
  getRowCellText
} = require('./taskList');
const { ensureOutputDirs, outputDir, writeJson, projectRoot } = require('./utils/fs');

function envRequired(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

async function login(page) {
  const baseUrl = envRequired('PLATFORM_BASE_URL');
  const usernameValue = envRequired('PLATFORM_USERNAME');
  const passwordValue = envRequired('PLATFORM_PASSWORD');

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  console.log('[login] title =', await page.title());
  console.log('[login] url =', page.url());

  try {
    const tab = page.getByText('账号密码登录', { exact: true });
    if ((await tab.count()) > 0) {
      await tab.first().click({ force: true }).catch(() => {});
      await page.waitForTimeout(1000);
    }
  } catch {}

  const loginRoot = page.locator('.login-main, .site-page-login, body').first();
  const textboxes = loginRoot.locator(
    'input:not([type="radio"]):not([type="hidden"]):not([type="checkbox"]), textarea, [contenteditable="true"]'
  );
  const total = await textboxes.count().catch(() => 0);
  const visible = [];
  for (let i = 0; i < total; i++) {
    const loc = textboxes.nth(i);
    try {
      const box = await loc.boundingBox();
      const disabled = await loc.isDisabled().catch(() => false);
      if (box && box.width > 0 && box.height > 0 && !disabled) visible.push(loc);
    } catch {}
  }

  if (visible.length < 2) throw new Error('[login] 可见登录控件不足');

  let username = null;
  let password = null;
  const editable = [];
  for (const loc of visible) {
    try {
      const type = (await loc.getAttribute('type')) || '';
      const placeholder = (await loc.getAttribute('placeholder')) || '';
      const disabled = await loc.isDisabled().catch(() => false);
      const editableFlag = await loc.isEditable().catch(() => false);
      if (disabled) continue;
      if (type === 'radio' || type === 'checkbox' || type === 'hidden') continue;
      if (placeholder || editableFlag) editable.push(loc);
    } catch {}
  }

  for (const loc of editable) {
    const placeholder = (await loc.getAttribute('placeholder')) || '';
    if (!username && placeholder.includes('账号')) username = loc;
    if (!password && placeholder.includes('密码')) password = loc;
  }
  if (!username) username = editable[0];
  if (!password) password = editable[1];

  await username.click({ force: true }).catch(() => {});
  await username.fill('').catch(() => {});
  await username.fill(usernameValue);
  await password.click({ force: true }).catch(() => {});
  await password.fill('').catch(() => {});
  await password.fill(passwordValue);

  console.log('[login] 已填入账号密码，请手动完成验证码并点击登录（若需要）');

  const loginSuccessUrlPart = '/universe_multi/';
  const waitResolve = (p) => p.then(() => true).catch(() => false);

  const ok = await Promise.race([
    waitResolve(
      page.waitForURL((url) => url.href.includes(loginSuccessUrlPart), { timeout: 120000 })
    ),
    waitResolve(page.getByText('任务管理', { exact: true }).waitFor({ state: 'visible', timeout: 120000 }))
  ]);

  if (!ok) throw new Error('登录超时：120 秒内未进入平台');
  console.log('[login] success, url =', page.url());
}

async function openAllTasks(page) {
  const taskUrl =
    (process.env.PLATFORM_TASK_MANAGE_URL || '').trim() ||
    'http://yg.chelaile.net.cn/universe_multi/task/task-manage';

  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.goto(taskUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);

    const sourceCount = await page.getByText('所属来源', { exact: true }).count().catch(() => 0);
    const clueCount = await page.getByText('线索类型', { exact: true }).count().catch(() => 0);
    const queryCount = await page.getByText('查询', { exact: true }).count().catch(() => 0);

    const urlOk = page.url().includes('/task/task-manage');
    const domOk = sourceCount > 0 && clueCount > 0 && queryCount > 0;

    await page.screenshot({ path: `screenshots/openAllTasks-${attempt}.png`, fullPage: true }).catch(() => {});

    if (urlOk && domOk) {
      console.log('[openAllTasks] 已在「所有任务」页');
      return;
    }
    await page.waitForTimeout(1500);
  }

  throw new Error(`[openAllTasks] 未能稳定在任务管理页，当前 url = ${page.url()}`);
}

async function screenshot(page, name) {
  const dir = path.join(projectRoot(), 'screenshots');
  const fs = require('fs');
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, name);
  await page.screenshot({ path: p, fullPage: true });
  console.log('[screenshot]', p);
  return p;
}

async function enrichListColumns(page, task, rowIndex) {
  try {
    const rows = getTaskListRows(page);
    const typeIdx = await getColumnIndexByHeaderText(page, '类型');
    const clueIdx = await getColumnIndexByHeaderText(page, '线索类型');
    const idx = Number.isFinite(rowIndex) ? rowIndex : 0;
    const row = rows.nth(idx);
    if (typeIdx >= 0) task.list_row_type = await getRowCellText(row, typeIdx);
    if (clueIdx >= 0) task.list_clue_type = await getRowCellText(row, clueIdx);
  } catch (e) {
    console.log('[enrichListColumns]', String(e));
  }
}

async function main() {
  ensureOutputDirs();

  const headless = String(process.env.HEADLESS || 'false').toLowerCase() === 'true';
  const browser = await chromium.launch({ headless });
  const page = await browser.newPage();

  try {
    await login(page);
    await openAllTasks(page);

    if (!page.url().includes('/task/task-manage')) {
      throw new Error(`不在任务管理页: ${page.url()}`);
    }

    await applyTaskFilters(page);

    if (String(process.env.STOP_AFTER_FILTER || '').toLowerCase() === 'true') {
      console.log('[main] STOP_AFTER_FILTER=true，结束');
      await screenshot(page, 'stop-after-filter.png');
      return;
    }

    const openDetail = String(process.env.OPEN_FIRST_DETAIL ?? 'true').toLowerCase() !== 'false';
    if (!openDetail) {
      console.log('[main] OPEN_FIRST_DETAIL=false，结束');
      return;
    }

    const { rowIndex } = await openFirstMatchingTaskDetail(page);

    const task = await extractPhysicalTask(page);
    await enrichListColumns(page, task, rowIndex);

    const outPath = path.join(outputDir(), 'task.json');
    writeJson(outPath, task);
    console.log('[main] wrote', outPath);

    await screenshot(page, 'task-detail.png');

    await closeDetailModal(page);
    console.log('[main] done');
  } catch (err) {
    console.error(err);
    await page.screenshot({ path: 'screenshots/error-main.png', fullPage: true }).catch(() => {});
    process.exitCode = 1;
  } finally {
    await browser.close().catch(() => {});
  }
}

main();
