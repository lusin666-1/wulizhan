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

## Git 仓库与远程

本地已为 Git 仓库（默认分支 `main`，`.env` 已被 `.gitignore` 忽略，勿提交密码）。

在 **GitHub / GitLab / Gitee** 新建**空仓库**（不要勾选初始化 README），再在项目目录执行：

```powershell
cd "d:\工作\AI项目\物理站自动化处理"
git remote add origin <你的仓库 HTTPS 或 SSH 地址>
git push -u origin main
```

若远程仓库已有初始化提交，可先 `git pull origin main --allow-unrelated-histories` 合并后再推送，或改用仅属于你的空仓库。

安装 [GitHub CLI](https://cli.github.com/) 后也可：`gh repo create physical-station-assistant --private --source=. --remote=origin --push`（以实际仓库名为准）。
