# 物理站检查工单助手（骨架）

Playwright 登录维护平台 → **筛选「所属来源 = 数据检查」「线索类型 = 物理站」** → 打开第一条匹配工单的 **任务详情** → 结构化写入 `output/task.json` 并截图。

## 配置

复制 `.env.example` 为 `.env`，填写 `PLATFORM_BASE_URL`、`PLATFORM_USERNAME`、`PLATFORM_PASSWORD`。

## 安装

```powershell
cd "d:\工作\AI项目\物理站自动化处理"
npm install
npm run pw:install
```

## 运行

```powershell
npm start
```

- 登录后若需 **只筛选不打开详情**：在 `.env` 设置 `STOP_AFTER_FILTER=true`。
- 默认会打开列表中第一条 **线索类型或标题含「物理站」** 的工单详情并写出 `output/task.json`。

详细业务方案见同目录 `物理站AI自动化方案.md`。
