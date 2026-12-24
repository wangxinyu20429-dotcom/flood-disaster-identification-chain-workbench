# 识链：洪涝灾害链专家知识工作台

> **课题组成员独立部署说明**：请优先查看仓库根目录的 [Railway 部署指南](../../docs/getting-started/setup.md)、[DeepSeek 接入教程](../../docs/getting-started/deepseek.md) 与 [Zotero / 本地目录说明](../../docs/getting-started/zotero-and-troubleshooting.md)。

当前网页和知识提炼模块的源码已接入 DeepSeek 大模型精炼（`evidence-review/2.3.0`）、事件识链与全球 DEM 空间地图，同时保留无需密钥的规则基线。

## 已实现什么

- 按洪涝事件整理来源、本地文件目录、附件和地理背景。
- 用无需密钥的中英文规则基线，从PDF、MD、TXT或粘贴原文生成待审知识候选，保留页码、原句和字符锚点。
- 区分领域机制、条件、作者模型假设、方法、个案事实及关联线索。
- 全选当前分类、全选全部可选、取消全选；自动分批转为草稿。
- 提炼结果保存与找回、独立候选审阅、明确复核后入库、版本记录、备份及可调用知识导出。
- 保留后续大模型接口；目前没有配置外部推理模型、训练权重或经过独立标注集验证的准确率。

本模块为后续识链模型准备知识；不表示已经实现完整灾害链识别、预测或全球事件规律分析。全选与入库不等于专家审阅。

## 代码入口

| 路径 | 内容 |
|---|---|
| `app/workspace.tsx` | 工作台整体页面、事件资料、知识与案例 |
| `app/extraction-workbench.tsx` | 原文导入、候选筛选、保存、批量入库 |
| `lib/extraction/engine.ts` | 中英文规则提炼、证据定位、草稿结构 |
| `lib/extraction/adapter.ts` | 大模型适配接口和证据检查 |
| `lib/extraction/files.ts` | 浏览器本地PDF与文本读取 |
| `app/candidate-review.tsx` | 候选编辑、证据回读与明确复核入库 |
| `lib/knowledge-workflow.ts` | 候选、已审知识、可调用状态与历史记录归属 |
| `lib/extraction/selection.ts` | 批量选择、分批提交与失败保留 |
| `app/api/extraction/` | 私人运行保存、找回和知识草稿入库 |
| `app/api/knowledge/export/` | 已复核、可调用知识导出 |
| `db/`、`drizzle/` | 数据结构和数据库迁移 |
| `scripts/check-extraction*.mjs` | 功能检查；不是研究精度评价 |

## 本地运行

需要Node.js 24或以上，以及npm。在此目录执行：

```text
npm ci
node scripts/prepare-extraction-assets.mjs
npm run build
```

复制`.dev.vars.example`为`.dev.vars`。本地管理账号使用`seedy@sites.test`，只在回环地址开发环境模拟，不作为生产认证。

空的本地数据库需要依次执行以下三条迁移。不要对已经建好的数据库重复执行：

```text
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_slim_wong.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_broad_colonel_america.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_watery_mole_man.sql
npm run dev
```

打开命令输出的本地地址（通常`http://127.0.0.1:5173`）。管理入口是`/signin-with-chatgpt?return_to=/`。若迁移文件名称随源码版本变化，以`drizzle/`的实际编号顺序为准。

## 运行功能检查

```text
node scripts/check-extraction.mjs
node scripts/check-extraction-selection.mjs
node scripts/check-knowledge-workflow.mjs
```

启动本地服务器、设置本地账号并完成迁移后，还可运行：

```text
node scripts/check-extraction-api.mjs
```

API检查会在本地数据库生成明确标记的虚构测试记录，并将测试知识和来源归档；提炼运行保留用于检查。禁止把此脚本指向正式数据。

## 数据与上线关系

GitHub保存程序；在线站点的私人数据库、附件及浏览器授权的本地文件不会随之上传。原始文献正文、人工摘录语料、数据库备份、密钥、`node_modules`和生成的构建文件均不提交。

`lib/extraction/zhengzhou-literature-seed.json`在仓库里是空占位，不含试跑正文。可以直接导入自己的PDF、MD、TXT或JSON；若要恢复“载入试跑材料”，须按该输入结构在本地配置。功能检查在未配置正文时仅使用明确标记的合成文本，不冒充研究数据。

`lib/zhengzhou-catalogue.json`只保存来源与文件目录索引，不含GIS、影像等大数据文件。读取本地文件仍需浏览器明确授权目录。

本目录仍使用原站点的Sites/Cloudflare Worker运行环境，托管认证由平台处理。上传GitHub不等于自动部署；不能把它当作无需适配即可在任意服务器运行的普通静态网页。保留`.openai/hosting.json`中的原站点标识仅用于来源追踪，修改原站点需走正常发布流程。

详见[知识提炼模型说明](docs/知识提炼模型说明.md)、[使用指南](使用指南.md)和[原始运行环境说明](docs/原始运行环境说明.md)。源码快照对应关系见`SOURCE_SNAPSHOT.json`。


## 2026-12-07：流程分层

导航依次为工作总览、事件资料、知识提炼、候选审阅、条件与专家知识、识链试用、识链成果。自动提取条目先进入候选审阅，不计入已审知识。明确记录复核人、日期和意见后才能入库；条件不足可暂停调用，不补造条件。原有未审草稿保留在候选审阅，原有已审条目和历史版本保留。候选不进入公开展示、默认试用或知识导出。

下一步工作和术语定义见[工作流程与下一步](docs/工作流程与下一步.md)及[CONTEXT](CONTEXT.md)。


## 全源阅读与提炼

新增私人全库阅读接口与页面，逐篇保存真实覆盖、数据与方法、认识、边界及原句；不把全源规则扫描或数据解析标为语义阅读。支持分批导入、候选送审、来源摘要冲突检查和备份恢复。规则v0.2修正来源整篇分类、目的句误提取及前120条截取；否定与方法不直接加入通用条件库。

检查：`node --experimental-strip-types scripts/check-corpus.mjs`；在本地预览服务上运行 `node scripts/check-corpus-api.mjs`。检查是功能验证，不是研究精度实验。


## 四入口工作台

当前主导航为工作总览、资料库、知识库、事件识链。资料库统一原件、来源及阅读报告的关联视图；知识库集中未送审、待审阅和已入库记录；事件识链在事件内部管理概况、对象、时间线、关系和条件判读。原记录、版本和访问边界保留，不迁移或清空研究数据。

详见[四入口工作台说明](docs/四入口工作台说明.md)。本轮通过类型检查、资料关联检查、私人候选列表和送审API检查、已有工作流与公开隔离检查及生产构建。
