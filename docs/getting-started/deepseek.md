# DeepSeek 大模型接入教程

本工作台通过服务端环境变量接入 DeepSeek，用于：
- **论文全文知识提炼**（`evidence-review/2.3.0`：原句核验 + 跨库疑似重复标红 + 通用机理/条件规则提炼）
- **洪涝事件灾害链识别**（对象、时间线、因果关系抽取与复核）
- **空间过程顺序辅助解析**

不配置密钥时工作台仍可正常使用本地规则基线（无需费用），但无法调用 DeepSeek。

---

## 一、申请个人 API Key

1. 访问 [DeepSeek 开放平台](https://platform.deepseek.com/) 并注册/登录个人账号。
2. 在 **API Keys** 页面点击 **Create API key**，复制生成的 `sk-...` 密钥（只显示一次，请妥善保存）。
3. 在 **用量/充值** 页面确认账户有可用余额或额度，建议设置月度消费上限。

---

## 二、在 Railway 中配置密钥

1. 打开你自己的 Railway 项目 → 点击工作台 Service → **Variables**。
2. 新增变量：
   - `DEEPSEEK_API_KEY` = `sk-你的真实密钥`（不要加引号、不要留前后空格）
   - （可选）`DEEPSEEK_MODEL` = `deepseek-chat`
   - （可选）`DEEPSEEK_BASE_URL` = `https://api.deepseek.com`
3. 保存后等待 Railway 自动重启/重新部署完成。

> **安全红线**：不要把 `DEEPSEEK_API_KEY` 发到群里、不要写进源码、不要提交到 GitHub。每个成员应使用各自申请的 Key，账单与额度独立结算。

---

## 三、验证是否接入成功

1. 登录你的 Railway 工作台（`/signin`）。
2. 进入左侧 **知识库 → 待提炼**。
3. 查看页面下方 **提炼引擎** 下拉框：
   - 显示 **`DeepSeek 大模型精炼（已就绪）`** → 配置成功！
   - 显示 `（未配置 DEEPSEEK_API_KEY）` → 检查 Railway 变量名是否拼写完全一致、保存后是否已完成重新部署。
4. （可选）浏览器登录后访问 `https://你的域名.up.railway.app/api/extraction`，确认返回 `llm.configured: true` 及 `llm.version: "evidence-review/2.3.0"`。

---

## 四、数据隐私与费用提示

- 选择 **DeepSeek 引擎** 点击提炼/识链时，当前选中的原文页面片段会发送到你配置的 `DEEPSEEK_BASE_URL`（默认 DeepSeek 官方 API）。涉密或未公开数据请先评估合规要求，或改用本地规则基线。
- 论文全文提炼包含初筛、二次复核与跨库语义查重（每次运行多 1 次轻量判等调用）。建议先用 **1–2 篇代表论文试跑**观察效果和消耗，再批量处理。
- 提炼结果默认标为「文献提取」并保留原句字符锚点与 `evidence-review/2.3.0` 版本号；空条件机制自动降为 `待核`，与现有可调用知识库高度重合的条目会标红 **`疑似重复`** 供审阅。
