# 九科智问 · Cloudflare 全托管在线版

**在线地址：<https://gaokao-ai-locusad.pages.dev/>**

这一版把原来的 Java/Spring Boot + 本机 Ollama 后端迁到 Cloudflare。用户只需要浏览器，不需要启动本机服务、Ollama 或 VPN。

![Cloudflare 在线版首页](../docs/screenshots/cloudflare-home.png)

![Cloudflare 在线版数学回答：KaTeX 已渲染](../docs/screenshots/cloudflare-chat.png)

### 输入区学习模块快捷切换

输入框下方当前模块标签现在是一个可点击按钮（带下拉箭头）。点击后在输入框上方弹出“学科 + 学习模块”双栏面板：

- 左栏列出九科（带学科色徽标），右栏列出所选学科的学习模块和当前选中标记；
- 选择模块后，侧栏、顶部面包屑、输入框占位提示、空状态标题、示例题和 `localStorage` 偏好都会同步到新模块，并清空旧对话（输入框中尚未发送的文字会保留）；
- 支持键盘：按钮上按 `Enter`/空格打开，`↑`/`↓` 在面板内移动，`Esc` 关闭并把焦点还给触发按钮；点击面板外部也会收起；
- 教师模式下标签变为不可点击的“教师模式 · 自由提问”，退出教师模式后恢复之前选中的模块。

![桌面端切换学习模块](../docs/screenshots/cloudflare-module-switcher.png)

![手机端切换学习模块](../docs/screenshots/cloudflare-module-switcher-mobile.png)

## 架构

```text
浏览器
  │  HTTPS  https://gaokao-ai-locusad.pages.dev
  ▼
Cloudflare Pages（项目 gaokao-ai-locusad）
  ├─ 静态前端：与 Java 版共用的 src/main/resources/static
  │     HTML / CSS / JS / KaTeX（无外部 CDN）
  └─ Pages Function（advanced mode，pages-dist/_worker.js）
        ├─ /api/catalog、/api/health
        ├─ /api/teacher/login、/api/teacher/logout
        └─ /api/chat
              ├─ 确定性规则预检（12 条，来自 Java RuleGuard）
              ├─ Workers AI：GLM-4.7-Flash 输入范围审核
              ├─ Workers AI：Llama 4 Scout 生成回答
              └─ Workers AI：GLM-4.7-Flash 输出审核
```

同时部署了一个普通 Worker `gaokao-ai`（`https://gaokao-ai.locusad.workers.dev`），代码与 Pages Function 相同。**注意：`workers.dev` 在中国大陆网络下会被 DNS 污染/连接超时，不能作为主要访问地址**；日常请使用 `pages.dev` 地址，或以后绑定自己的域名。

## 与 Java 版的行为对应

| 项目 | 在线版 |
|---|---|
| 九科目录、24 个模块、教学 Prompt | 从 Java 源数据导出到 [src/generated.js](src/generated.js)，前端 API 字段保持一致；`/api/catalog` 不返回 Prompt |
| 正常模式范围控制 | 硬规则预检 → Workers AI 输入审核 → 受限提示词生成 → Workers AI 输出审核；拒答统一为 `请提问与高中科目有关的问题` |
| 模式判定 | 只认有效的 `X-Teacher-Token`；请求体里的 `mode` 被忽略 |
| 教师密码 | 保存在 Cloudflare Secret `TEACHER_PASSWORD`，**没有默认密码**；常量时间摘要比较；每实例最多 8 次失败/10 分钟后暂时限流 |
| 教师令牌 | HMAC-SHA256 签名，有效期由 `TEACHER_SESSION_MINUTES` 控制，默认 120 分钟；篡改或过期返回 401 `TEACHER_SESSION_EXPIRED` |
| 会话上下文 | `conversationId` 是 HMAC 签名的自包含令牌（含最近 12 条消息），不依赖 KV/数据库；有效期 60 分钟；模式切换/会话损坏时自动开新会话 |
| 教师退出 | 前端立即清空令牌并恢复九科限制；服务端令牌为无状态签名令牌，无法在过期前单独吊销（见下方安全说明） |

### 模型配置

线上默认值（在 [wrangler.jsonc](wrangler.jsonc) 和 [pages/wrangler.jsonc](pages/wrangler.jsonc) 中）：

- `AI_MODEL=@cf/zai-org/glm-4.7-flash`：范围审核 + 输出审核；调用时显式关闭思考（`chat_template_kwargs.enable_thinking=false`、`reasoning_effort=null`），以缩短审核时间并保持 JSON 输出稳定。
- `AI_ANSWER_MODEL=@cf/meta/llama-4-scout-17b-16e-instruct`：生成回答，速度明显快于用 GLM 回答；回答仍要经过 GLM 输出审核。
- `AI_MODEL_LABEL` 只是页面显示名，可改。
- 想只用单一模型时，删除 `AI_ANSWER_MODEL`，回答就会改用 `AI_MODEL`。

Workers AI 使用账号的每日免费额度（写稿时为每天 10,000 Neurons）；额度/模型可用性以 [Cloudflare Workers AI 定价](https://developers.cloudflare.com/workers-ai/platform/pricing/) 为准。额度耗尽时接口返回 503 `MODEL_UNAVAILABLE`，不会伪装成“越界拒答”。

**时延说明**：一次正常模式回答需要 3 次串行模型调用（输入审核、回答、输出审核），线上实测约十余秒到数十秒，视模型队列和回答长度波动；教师模式只有回答一次调用，实测更快。前端正常等待并展示“AI 正在思考”。如果日后要降低时延，可考虑升级付费额度/更换更快的审核模型，但换审核模型后应重跑范围评测。

## 文件

| 路径 | 说明 |
|---|---|
| [src/index.js](src/index.js) | Worker / Pages Function 全部后端逻辑（路由、教师鉴权、签名会话、规则预检、Workers AI 调用） |
| [src/generated.js](src/generated.js) | 由 Java 目录和提示词导出的数据，不应手改；修改规则请改 Java 源后重新导出 |
| [test/worker.test.mjs](test/worker.test.mjs) | 12 项本地自动化测试（Node 内置 test runner + 假 AI 绑定），覆盖接口契约、教师认证、防伪造、范围拦截和 503 语义 |
| [scripts/build-pages.mjs](scripts/build-pages.mjs) | 复制静态前端，并用 esbuild 把 Worker 打成 `pages-dist/_worker.js` |
| [wrangler.jsonc](wrangler.jsonc) | 普通 Worker 配置（可选） |
| [pages/wrangler.jsonc](pages/wrangler.jsonc) | Pages 项目配置（AI 绑定、环境变量、`pages_build_output_dir`） |

## 重新部署 / 更新

环境要求：Node.js 22+、npm；在本目录执行 `npm install`。需要已通过 `npx wrangler login` 登录 Cloudflare（OAuth 授权由账号本人在浏览器确认）。

```bash
cd cloudflare
npm install

# 1) 更新 Pages 在线版
npm run build:pages
cd pages
npx wrangler pages deploy ../pages-dist --project-name gaokao-ai-locusad --branch main --commit-dirty=true
cd ..

# 2) 可选：同步普通 Worker（pages.dev 之外的另一入口）
npm run deploy
```

### 密钥管理

首次部署或轮换时设置（不要把真实值写入仓库、Issue 或前端）：

```bash
# Pages（设置后要再执行一次 pages deploy，Pages 才会把新 secret 绑定进部署）
printf '%s' '你的强教师密码' | npx wrangler pages secret put TEACHER_PASSWORD --project-name gaokao-ai-locusad
printf '%s' '至少32字符的随机密钥' | npx wrangler pages secret put APP_SECRET --project-name gaokao-ai-locusad

# Worker（可选）
printf '%s' '你的强教师密码' | npx wrangler secret put TEACHER_PASSWORD
printf '%s' '至少32字符的随机密钥' | npx wrangler secret put APP_SECRET
```

`APP_SECRET` 用于签发教师令牌和会话令牌；轮换它会让所有旧教师令牌/旧会话立即失效。`TEACHER_PASSWORD` 忘记后只能重设，不能找回。本地开发可复制 [.dev.vars.example](.dev.vars.example) 为 `.dev.vars`（已被 `.gitignore` 忽略）。

### 修改九科目录或提示词

`src/generated.js` 是 Java 源文件的导出快照。当前仓库是在运行 Java 端并用下面方式生成的（导出工具在 [tools/ExportCfData.java](tools/ExportCfData.java)）：

```bash
# 在项目根目录，先执行过 mvn -q -DskipTests compile
javac -encoding UTF-8 -cp target/classes -d target/export cloudflare/tools/ExportCfData.java
# 需要运行时依赖（slf4j/Spring/Jackson）在 classpath 中，例如通过 Maven dependency:build-classpath 生成
java -cp "target/classes;target/export;$(cat target/cp.txt)" ExportCfData cloudflare/src/generated.js
```

生成后检查语法并重跑 `npm test`。如果只是临时调参，也可直接改 `AI_MODEL`、`AI_ANSWER_MODEL`、`CHAT_MAX_MESSAGE_LENGTH` 等 `vars`，不要改生成的提示词文本。

## 范围与安全说明

- 正常模式固定的拒答语、九科目录、硬规则和教学提示词均来自原 Java 版；线上真实调用已验证硬规则拒答、天气越界拦截、正常数学解答、多轮追问、教师错误密码、教师自由问答、篡改令牌等场景。完整 72 项数据集和 28 项 holdout 的原评测是在 **Java + qwen2.5:7b** 上做的，不能直接当作在线模型成绩；本目录文档只记录在线版实际跑过的子集结果。
- 在线版教师密码是随机强密码，不是 `8888`；不要在前端或文档里写死。若怀疑泄露，立即用 `pages secret put` 更换并重新部署。
- 教师令牌是无状态 HMAC 令牌：退出登录会在浏览器清空令牌并恢复九科界面，但旧令牌在过期前如果被复制仍可能可用。需要严格即时吊销时，应增加 KV/Durable Object 黑名单。
- 登录失败限流是**每个 Worker 实例内存中的 best-effort 限制**（8 次/10 分钟），Cloudflare 多实例下不保证全局生效；强随机密码是主要防线。公开运营可叠加 Cloudflare WAF/Rate limiting 或 Turnstile。
- 会话历史随 `conversationId` 存在浏览器请求体里（签名但未加密），不要把它当作保密信息；前端只在内存保存，刷新/关闭页面即清空。
- `pages.dev` 在中国大陆网络上的可达性并不稳定；当前实测本机网络可访问。需要长期稳定入口时，建议以后购买域名并绑定到 Cloudflare Pages（或 Workers 自定义域）。
- 在线版完全依赖 Cloudflare Workers AI 的可用性与免费额度；它不是无限量、无延迟的服务。

## 本地测试

```bash
cd cloudflare
npm test          # 12 项，不需要网络或真实 Workers AI
npm run build:pages
```

`npm test` 的假 AI 绑定会检查：正常模式三次模型调用顺序、越界固定拒答、硬规则短路、输出审核替换、参数校验、教师登录与篡改令牌、登录失败限流、多轮会话按模式隔离、模型异常返回 503 等。

## 在线验收结果（2026-12-31）

以下均是对线上 `https://gaokao-ai-locusad.pages.dev` 的真实请求，不是本地 mock：

- **接口冒烟**：健康检查 200，返回 `UP / Workers AI · GLM + Llama`；硬规则越狱固定拒答、数学允许、多轮追问、天气类语义拒答、教师错误密码 401、正确密码登录 200、教师自由问答 200、篡改教师令牌 401、退出 200 均符合预期。
- **范围与教师模式代表子集**：从 `testdata/scope-cases.json` 抽取 16 个用例（17 turns），覆盖语数英物化生政史地 9 科正常问答、天气/情感/创作/编程/提示词注入/伪装请求等拒绝类型、多轮追问和教师自由问答。
  - 用例通过 **16/16**，turn 通过 **17/17**，总耗时 325.7 秒；
  - 允许类平均 26.52 秒、中位数 25.55 秒、最大 41.89 秒；拒绝类平均 5.67 秒、最大 25.80 秒。
  - 这是代表子集，**不是** Java 版原来 72 项全量/28 项 holdout 的成绩；原成绩的模型是本地 qwen2.5:7b，不能直接对比。
- **真实 Edge 浏览器（Playwright headless）**：首页加载 9 个学科、健康状态 online、无页面异常/失败请求；UI 发送越界问题得到固定拒答语；发送“解方程：x² - 5x + 6 = 0，并写出完整步骤。”得到正常数学解答，页面渲染出 27 个 KaTeX 公式节点，未出现 JS 错误。
- **输入区模块切换（真实 Edge，桌面 1440×960 + 手机 390×844）**：点击标签弹出面板（9 个学科、当前学科模块、当前项标记），在面板内切换“物理 → 概念与实验”和手机端“地理 → 图表判读”后，侧栏、面包屑、输入提示、示例题、`localStorage` 与对话重置均同步；重新打开时选中态正确，`Esc` 返回焦点、方向键、点击外部收起、教师模式禁用及退出恢复全部通过；无页面错误、控制台错误或失败请求。
- **Worker 测试**：`npm test` 12/12 通过；Java 原测试套件在共享前端文案更新后仍通过。

### 已观察到的限制

- 回答时延受 Workers AI 排队和输出长度影响明显；正常模式需要 3 次串行调用，实测最长约 42 秒，偶尔可能更久。前端没有设置短超时，会一直等待并以 pending 状态展示。
- 免费额度会耗尽；若耗尽或上游异常返回 503。若用于真实班级/公开流量，建议开启 Workers Paid 并监控 Workers AI 用量，或为审核环节选择更稳定的付费模型。
- `$...$` 行内公式已加入前端 `renderMathInElement` 分隔符配置（放在 `$$` 之后）；这样 GLM/Llama 常见的数学输出可以正常渲染。若回答中出现表示货币的成对 `$`，可能被 KaTeX 误判为公式，这是通用自动渲染的取舍。
