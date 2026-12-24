# 识链工作台 · Railway 独立部署指南

本工作台统一采用 **Railway 线上部署** 模式。课题组每位成员共享同一套程序与模型代码，但各自拥有独立的：
- 访问网址（`*.up.railway.app`）
- 个人访问码（`WORKBENCH_ACCESS_TOKEN`）
- 持久化 SQLite 数据库与附件卷（`/data`）
- DeepSeek API Key 与费用账单
- 研究资料库（本机浏览器授权挂载，不上传原始文献全文）

新部署的工作台默认初始化为**全新空库 + 私有管理模式**，不会加载他人的历史数据，也不会自动公开。

---

## 一、部署前准备

1. 一个 [GitHub](https://github.com/) 账号（Fork 本仓库或获取仓库权限）
2. 一个 [Railway](https://railway.app/) 账号（新用户提供试用额度，按实际 CPU/内存/卷占用计费）
3. 一个 [DeepSeek 开放平台](https://platform.deepseek.com/) API Key（详见 [DeepSeek 接入教程](deepseek.md)）
4. 推荐浏览器：**Chrome 或 Edge 桌面版**（用于授权读取本机研究目录与 Zotero `storage`）

---

## 二、5 分钟完成 Railway 部署

### 第 1 步：创建项目并连接 GitHub 仓库
1. 登录 Railway → 点击 **New Project** → **Deploy from GitHub repo**。
2. 选择你 Fork 的 `flood-disaster-identification-chain-workbench` 仓库（分支 `main`）。
3. 仓库已内置 `railway.json`，会使用 `NIXPACKS` 构建、Node.js 24 运行 `npm start`，并启用 `/health` 健康检查。

### 第 2 步：挂载持久化数据卷（必做！）
> 如果不挂载持久卷，工作台会**主动拒绝启动**（防止容器重启后研究数据丢失）。

1. 进入 Service → **Volumes**（或在画布右键 Service → Add Volume）。
2. **Mount Path** 填写：`/data`
3. Railway 会自动注入环境变量 `RAILWAY_VOLUME_MOUNT_PATH=/data`（无需手填；如需改路径，也可显式设置 `WORKBENCH_DATA_DIR`）。

### 第 3 步：配置环境变量（Variables）
进入 Service → **Variables**，添加以下变量：

| 变量名 | 是否必填 | 示例 / 说明 |
|---|---|---|
| `WORKBENCH_ACCESS_TOKEN` | **必填** | 你自己设置的访问码（至少 8 位，建议 16 位以上随机字符串）。生成命令：`node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"` |
| `WORKBENCH_USER_NAME` | 建议填写 | 界面左下角显示的你的名字，如 `张三` |
| `DEEPSEEK_API_KEY` | 启用大模型必填 | 你的个人 DeepSeek Key（`sk-...`）。不填时仍可启动，仅启用本地规则基线 |
| `DEEPSEEK_MODEL` | 可选 | 默认 `deepseek-chat` |
| `DEEPSEEK_BASE_URL` | 可选 | 默认 `https://api.deepseek.com` |
| `ZOTERO_USER_ID` / `ZOTERO_API_KEY` | 可选 | 仅启用 Zotero 云端元数据同步时填写 |

### 第 4 步：生成公网域名并首次登录
1. 进入 Service → **Settings** → **Networking** → **Generate Domain**。
2. 等待部署状态变为 `Active`（绿色），打开生成的 `https://你的域名.up.railway.app/signin`。
3. 输入你在 `WORKBENCH_ACCESS_TOKEN` 设置的访问码，即可进入个人空库。
4. 登录状态通过 `HttpOnly + Secure + SameSite=Strict` 会话 Cookie 保存 7 天；连续输错访问码 10 次将自动限速 15 分钟。右上角「管理 → 退出登录」可随时注销。

---

## 三、修改访问码

直接到 Railway → **Variables** 修改 `WORKBENCH_ACCESS_TOKEN` 并触发重新部署即可：
- 旧访问码和旧浏览器会话会**立即失效**；
- `/data/workbench.sqlite` 中的所有记录、版本和附件**完整保留**，因为 `WORKBENCH_ACCESS_TOKEN` 只用于登录门禁，不加密数据库。

---

## 四、同步更新统一代码

上游仓库更新了 DeepSeek 知识提炼、专家知识库逻辑、GIS 空间模块或灾害链识别代码后：
1. 在你自己的 Fork 仓库点击 **Sync fork → Update branch**（或本地 `git pull upstream main && git push`）；
2. Railway 会自动拉取最新代码并重新部署；
3. 升级采用兼容式建表迁移，**不会清空或覆盖**你 `/data` 卷里的已有数据库和历史版本。

> **建议每次重大更新前**先在工作台「存储与备份 → 下载完整备份」保存一份 `.ndjson` 文件到本机。

---

## 五、用量、费用与安全提醒

- **Railway 费用**：每位成员在自己账户下独立计费，建议在 Railway 账户 **Usage / Billing** 设置预算告警（Budget Alert），避免超额。
- **DeepSeek 费用**：按各自 API Key 消耗的 token 独立计费；可在 DeepSeek 控制台查看账单与设置额度上限。
- **默认私有**：新工作台默认公开快照为空。只有你主动点击右上角「管理 → 更新公开展示」后，已复核且不含待审草稿/原文附件的精选内容才会出现在免登录公开页。
- **绝不提交到 Git**：API Key、访问码、`.env`、`.replica-data/`、`*.sqlite`、`*.ndjson` 完整备份和原始文献 PDF。

---

## 六、完整备份、恢复与分类共享

- **完整备份（含云端附件）**：管理模式 →「存储与备份」→ **下载完整备份**（`.ndjson`）。本机资料与 Zotero PDF 需另外备份。
- **从备份恢复**：同一卡片点击 **从备份恢复**，选择完整 `.ndjson` 文件；采用合并方式，同编号记录保留当前版本。
- **分类共享给其他成员**：管理模式 →「存储与备份」→ **分类共享导出与导入**，支持单独导出：
  - 已审阅专家知识库（保留原句、适用条件、审阅信息与历史版本）
  - 单个或多个洪涝事件资料
  - 灾害链识别结果
  - GIS 空间分析及地理定位结果
  导入前自动执行**预检**（去重、来源核验、关联完整性校验）。
