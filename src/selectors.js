/**
 * 维护平台 DOM 可能改版，请在此集中调整选择器。
 */

module.exports = {
  nav: {
    taskManagementMenu: 'text=任务管理',
    allTasksMenuItem: 'text=所有任务'
  },

  tasks: {
    taskListTable:
      'table:has(thead th:has-text("标题")), table:has(thead th:has-text("任务标题"))',
    tableRows: 'table tbody tr',
    selectedRow:
      'table:has(thead th:has-text("标题")) tbody tr.current-row, table:has(thead th:has-text("标题")) tbody tr.is-current',
    modifiedEndDateFormItem:
      '.el-form-item:has(.el-form-item__label:has-text("修改结束日期"))'
  },

  detailModal: {
    root: '#taskDetail, #taskDetailModal, [role="dialog"]',
    /** 任务详情弹窗（缩小范围，避免命中其它 dialog） */
    taskDetailScoped:
      '#taskDetailModal, #taskDetail, [role="dialog"]:has-text("任务详情"), [role="dialog"]:has-text("详细信息")',

    fieldValueByLabel: (labelText) =>
      `[role="dialog"] :text("${labelText}") + *`,

    stationsTable: '[role="dialog"] table',

    /** 物理站检查工单常见入口 */
    jumpToStationMaintainButton:
      'text=跳转站点维护, button:has-text("跳转站点维护"), a:has-text("跳转站点维护")',

    closeButton:
      'button:has-text("关闭"), button:has-text("关 闭"), .el-dialog__headerbtn, [aria-label="Close"]'
  }
};
