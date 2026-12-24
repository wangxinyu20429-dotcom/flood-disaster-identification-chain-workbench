# 独立部署的原版完整工作台

> **新成员部署请先看**：[Railway 独立部署指南](docs/getting-started/setup.md) · [DeepSeek 接入教程](docs/getting-started/deepseek.md) · [Zotero 与排障](docs/getting-started/zotero-and-troubleshooting.md) · [`.env.example`](.env.example)

运行：Node.js 24，执行 `npm start`。Railway 公网部署通过环境变量 `WORKBENCH_ACCESS_TOKEN` 各自设置访问码（并挂载 `/data` 持久卷），自动初始化全新空库。原所有者既有 Railway 实例在未设置 `WORKBENCH_ACCESS_TOKEN` 时继续兼容原有迁移备份。

部署文件：`replica-server.mjs`、`replica-app.js`、`replica-app.css`、`replica-assets.json.gz`、`migration-seed.json`、`package.json`、`railway.json`。在Railway挂载`/data`持久卷。数据库与附件不写入临时容器。

源码：`replica-source.zip`保存完整前端、API、规则引擎、PDF资源及独立适配源码。解压到一个空目录，在`sites/flood-chain-knowledge`安装其锁定依赖，再运行`node standalone-deploy/build-replica.mjs`。构建结果在standalone-deploy；发布时不需要安装前端依赖。

原版功能：按事件资料目录、分类检索、原文链接与本地原件读取、阅读报告、逐条候选与出处、待审草稿、真实复核入库、条件与边界、来源关联、版本历史、PDF/文本读取、规则提炼、全选与批量送审、保存运行、历史运行、数据备份恢复、可调用知识导出、公开快照、事件对象/时间线/关系及试用。AI辅助阅读记录保留原标记；本地提炼仍是规则基线，不宣称新训练了模型或取得精度验证。

旧版托管身份和存储仅替换为独立访问码、SQLite和附件目录。浏览器本地目录需在新网址授权一次。公开快照不含待审草稿、附件全文和历史版本。

## 资料与知识界面维护
独立站页面以仓库 apps/knowledge-workbench/app、lib 与根目录 replica-entry.tsx 为准。在 apps/knowledge-workbench 安装锁定依赖后，在仓库根目录运行 node build-ui.mjs，仅重建 replica-app.js 和 replica-app.css。也可指定 WORKBENCH_DEPS 指向已安装的 node_modules。旧 replica-source.zip 保留作历史还原，不能用它覆盖现行界面。此次发布沿用线上 API、数据库和附件卷。验证关联可运行 node apps/knowledge-workbench/scripts/check-evidence.mjs。
