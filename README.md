# 九科智问 · 高中九科 AI 答疑

> **Cloudflare 全托管在线版已部署**：<https://gaokao-ai-locusad.pages.dev/>
>
> 在线版不依赖本机，使用 **Cloudflare Pages（前端 + Pages Function）+ Workers AI**：GLM-4.7-Flash 负责范围审核，Llama 4 Scout 负责回答，**v1.2 新增 Qwen3.8-27B 负责题目图片识别**。在线版的教师密码由部署者另行设置（不使用下文本机版的默认 `8888`）；部署、配置、截图和安全说明见 [cloudflare/README.md](cloudflare/README.md)。
>
> **v1.2 在线版新能力**：① 正常模式对话自动保存在当前浏览器（IndexedDB），顶栏“记录”支持分组、搜索、恢复继续追问、删除与清空；② 输入区“传题”可拍照、选图、拖拽或粘贴题目图片，先识别题干与图形说明（KaTeX 排版），再给出分步解析。两项能力由在线目录的 `capabilities` 开启，**仅在线版提供**；本机 Java 版仍为文字对话 + 模块切换，历史保存在 JVM 内存。在线版实拍识题与历史界面见 [Cloudflare 说明](cloudflare/README.md)。
>
> **v1.3 在线版更新 · SSE 流式对话显示**：正常/教师模式回答改走 `POST /api/chat/stream`（`text/event-stream`）。等待时先显示当前阶段（“正在检查问题范围… / 正在识别图片中的题目… / 正在组织讲解… / 正在核对回答…”），回答通过 `delta` 事件逐段进入气泡并实时套用 Markdown/KaTeX；`done` 后落历史。**正常模式坚持输出审核通过后才向浏览器发送任何回答文本**（未通过则只流式发送固定拒答语），不是先露出未审核原文的“裸流”；本机 Java 版没有流式端点，共享前端按 `capabilities.streaming` 自动降级回原非流式 JSON 体验。
>
> **v1.4 在线版更新 · 教师模式也记录 / 打开记录隐藏角标**：教师模式每轮成功后也写入当前浏览器 IndexedDB（记录根字段 `mode=teacher`，不绑定学科模块；保留教师回答 meta 与 `conversationId`）。教师模式下可打开“记录”抽屉，解锁查看、恢复并继续教师对话；退出教师后教师记录仍保留，但正常模式下只显示锁定条目（标题/预览/搜索/删除 ARIA 均不泄露原文），点击提示先开启教师模式，正常模式记录在教师模式下同样保持锁定。**打开记录抽屉时隐藏“记录”按钮上的数量角标，关闭后恢复**；角标统计正常+教师记录总数。教师记录仅在本机、未加密，仍受当前浏览器使用者的设备访问控制约束。
>
> **v1.5 在线版更新 · 拍照传题**：点输入区“传题”弹出“拍照传题 / 从相册或文件选择”来源菜单。拍照项调用带 `accept="image/*" capture="environment"` 的独立后置摄像头 input（手机浏览器请求系统相机拍题；桌面浏览器忽略 capture 时回退文件选择）；相册/文件项仍走普通图片选择器，原有拖拽/粘贴保留。拍照与相册/文件进入同一套 ≤25MB 源文件校验、最长边 ≤1600px JPEG 压缩、预览与上传识题链路；菜单支持键盘 ↑/↓、Esc/外点关闭与焦点归还，手机 390×844 下自动夹紧在视口内。无头自动化验证 capture 属性/filechooser/压缩预览/布局，真实手机相机权限、取消与实拍 HEIC 需实机验证。
>
> **v1.6 在线版更新 · 电脑也支持摄像头**：在电脑/笔记本上点击“拍照传题”不再回退文件选择器，而是打开网页内取景弹窗：调用 `navigator.mediaDevices.getUserMedia`（仅请求视频、不请求麦克风）→ `<video>` 实时预览 → 点“拍摄并识题”把当前画面截成 `webcam-*.jpg` JPEG → 进入与手机/相册相同的压缩、预览和上传链路。取消、Esc、点遮罩、拍摄后或异常都会停止所有摄像头轨道并清空视频源，避免摄像头被占用；权限被拒、未检测到摄像头、被占用等会给出明确 Toast 且可用“从相册或文件选择”替代。手机/平板 UA 仍走原生 `capture="environment"` 后置摄像头，不受影响。浏览器需允许摄像头（HTTPS 或 localhost）。自动化使用 Chromium fake video device（1920×1080）验证，真实物理摄像头仍需实机授权确认。
>
> **v1.7 在线版更新 · 点开记录即清除角标**：顶栏“记录”角标改为**未读新记录数**。点开“记录”抽屉时即把当前记录标为已读并清除角标，关闭抽屉或刷新页面都不再恢复；之后只有新建历史记录（正常或教师模式新对话）才重新显示未读数量（例如新增 1 条显示 1）；继续追问已读旧记录只更新原条目，不会误报为未读；清空全部后重置已读标记。已读时间戳保存在当前浏览器 `localStorage`（`gaokao.historyBadgeSeenAt`），换设备或清除站点数据后旧记录可能重新视为未读。
>
> 下文主要介绍可本机运行的 **Java + Ollama 版**，两套实现共用同一份前端和文字 API 契约。

一个可以在本机运行的在线问答机器人：**Java 17+ / Spring Boot 后端 + 纯 HTML/CSS/JS 前端 + Ollama 本地模型**。正常模式下只回答高中九科学习问题，所有越界请求统一返回：

> 请提问与高中科目有关的问题

教师输入密码（初始密码 `8888`）后可以打开“教师模式”，在授权会话内自由提问，不再受九科范围限制。范围控制和教师权限都在服务端执行，前端隐藏按钮或伪造请求字段不能绕过。

![首页](docs/screenshots/desktop-home.png)

![数学问答示例](docs/screenshots/desktop-chat.png)

## 功能特性

- **九科 × 24 个学习模块**：语文作文批改、阅读理解、文言文与古诗；数学习题解答、概念与公式、解题思路；英语语法分析、作文批改、阅读与翻译；物理/化学/生物/思想政治/历史/地理的习题、概念、实验、材料或图表模块。
- **严格的范围控制**：正常模式采用“确定性规则预检 → 本地模型范围审核 → 受限系统提示词生成 → 本地模型输出审核”四道防线；所有拒答统一使用固定句子，不添加前后缀。
- **教师授权模式**：初始密码 `8888` 可通过环境变量覆盖；密码只在服务端以随机盐 + PBKDF2 摘要保存；登录后签发高熵临时令牌；同一来源连续失败 5 次会被锁定 10 分钟；关闭开关或令牌失效会立即恢复九科限制。
- **不信任客户端**：模式只由请求头 `X-Teacher-Token` 决定；请求体里自写 `mode: "teacher"` 不会生效。正常模式与教师模式、不同模块之间不会共享上下文。
- **纯静态前端**：不依赖 Node/前端框架或构建步骤，所有资源（含 KaTeX 数学公式组件）都从本机加载；支持桌面端和手机端。
- **输入区快捷切换模块**：输入框下方的学习模块标签是一个可点击按钮，点击后弹出“学科 + 学习模块”双栏切换面板；选择后侧栏、面包屑、输入提示、示例题和当前模块会一起切换，并自动开始新对话。支持键盘方向键、`Esc` 关闭和点击外部收起；教师模式下该入口自动禁用。
- **在线版 v1.2 · 拍照识题并解析**：点击“传题”或直接粘贴/拖拽一张题目照片，浏览器压缩为最长边 ≤1600px 的 JPEG 上传。正常模式经“Qwen3.8-27B 视觉 OCR → GLM 输入审核 → Llama 4 Scout 结合原图解答 → GLM 输出审核”，教师模式用“OCR → 结合原图回答”；界面展示“识别出的题目”卡片供核对，解析中的公式由 KaTeX 渲染。越界图片先识别后固定拒答，识别不清时正常模式返回提示而不绕过审核。仅在线版可用。
- **在线版 v1.2 · 本机历史对话**：每轮成功后自动写入 IndexedDB，保留图片预览、识别文字、问答、模块和会话令牌；顶栏“记录”抽屉按今天/昨天/更早分组，支持搜索、恢复并继续追问、二次确认删除、二次确认清空。最多 60 条、只在本浏览器、不跨设备同步；刷新/重开浏览器保留（v1.4 起教师模式也记录并按模式锁定，见下）。
- **在线版 v1.3 · SSE 流式显示**：`/api/chat/stream` 以 `phase / recognized / delta / done / error` 事件推送；回答文字分段到达并在现有气泡中逐帧重绘 Markdown 与 KaTeX，不再整块跳出；教师模式流式直接显示清理后的答案（v1.4 起同样记录）；正常模式先完成 Gate 与输出审核，审核通过后才分段下发，审核拦截只下发固定拒答；网络中断/错误会清除半截气泡并恢复文字与图片草稿。本机 Java 版自动降级为非流式。
- **在线版 v1.4 · 教师模式记录与记录角标**：教师模式回答完成后同样保存到本机历史（最多 60 条总数），卡片带金色“教师模式 · 自由问答”标签；教师模式下记录抽屉可直接打开、恢复并继续对话。正常模式下教师记录显示为锁定占位“教师模式对话”，正文/标题不暴露、搜索不命中教师内容、正常模式点击只提示先开启教师模式；教师模式下正常模式记录也不可打开，避免模式串用。**打开记录抽屉时隐藏顶部“记录”按钮的数量角标，关闭后恢复**；角标统计全部本机记录（正常+教师）。
- **在线版 v1.5 · 拍照传题**：输入区“传题”打开来源菜单，含“拍照传题”（`#cameraInput`，`accept="image/*" capture="environment"`，请求后置摄像头/系统相机）和“从相册或文件选择”（普通图片选择器，无 capture）；桌面浏览器若忽略 capture 会回退到文件选择器。两项与拖拽/粘贴图片都进入同一 `acceptImageFile/prepareImageAttachment` 压缩、预览与上传流程；菜单支持 ArrowUp/ArrowDown/Home/End、Esc/外点关闭与焦点归还，小屏菜单向上弹出并夹在视口内。
- **在线版 v1.6 · 电脑摄像头拍照**：桌面/笔记本点“传题 → 拍照传题”打开网页内摄像头取景弹窗（`#cameraModal`，`getUserMedia` 仅请求 video，video 实时预览）；点“拍摄并识题”截取当前帧为 JPEG 并走统一压缩/预览/上传流程；取消/Esc/遮罩/拍摄/异常后释放所有 MediaStreamTrack；权限拒绝/无设备/占用有明确错误提示。手机/平板仍走原生 `capture=environment` 拍照 input；真实物理摄像头与手机硬件未自动化实拍。
- **在线版 v1.7 · 记录角标已读清零**：点开“记录”后现有角标立即清除，关闭抽屉/刷新保持隐藏；顶栏数字改为未读新记录数，仅之后新建记录才重新出现（正常与教师新记录都计入，>99 显示 `99+`）；继续追问旧记录 `createdAt` 不变不会重新亮起；清空全部重置；已读时间戳持久化在 localStorage。历史记录、教师锁定/脱敏与删除/清空功能不变。
- **本地模型**：默认调用本机 Ollama 的 `qwen2.5:7b`，无需云端 API Key；模型名、地址和推理参数均可配置。
- **可测试、可扩展**：61 项 Java 自动化测试；**在线版 23 项 Worker 测试**（含图片轮、multipart 校验与 SSE 流式契约/不泄露未审核文本）；80 项 Playwright 历史/图片/流式/拍照传题/电脑摄像头/记录角标 UI 回归；流式与教师历史真实浏览器 E2E；72 项真实本地模型范围泛化用例；模块由注册表集中定义，新增模块只需改一处后端定义。

## 快速开始

### 1. 环境要求

| 组件 | 要求 |
|---|---|
| JDK | 17 及以上（本项目在 JDK 22 上验证） |
| Maven | 3.8+（本项目在 3.9.16 上验证） |
| Ollama | 已安装并启动 |
| 本地模型 | 默认 `qwen2.5:7b`；建议 8 GB 显存以上，CPU 也可运行但更慢 |
| 浏览器 | 支持 ES2020 的现代浏览器（Edge / Chrome / Firefox / Safari） |

### 2. 启动 Ollama 并准备模型

```bash
ollama serve
ollama pull qwen2.5:7b
```

验证模型可用：

```bash
curl http://127.0.0.1:11434/api/tags
```

如果使用其他已安装模型，启动应用时设置 `OLLAMA_MODEL`；若模型输出会带思考内容，应用发送 `think: false` 并会清理残留的 `<think>` 标签。

### 3. 启动应用

```bash
cd gaokao-ai
mvn spring-boot:run
```

浏览器打开 **<http://localhost:8080>**。后端就绪后页面上方会显示“本地模型已就绪 · qwen2.5:7b”。

也可以先构建可执行 JAR 再运行：

```bash
mvn clean package
java -jar target/gaokao-ai-1.0.0.jar
```

> 第一次向模型提问需要把权重加载进显存，耗时会比后续请求长。默认单次模型调用超时时间为 180 秒，可通过 `OLLAMA_TIMEOUT_SECONDS` 调整。

### 4. 在 IntelliJ IDEA 中运行

1. 选择 **File → Open**，打开项目目录或 [pom.xml](pom.xml)，信任 Maven 项目并等待依赖下载完成。
2. **Project SDK** 选择 JDK 17 或更高版本（本机 JDK 22 可直接使用）。
3. 确认 Ollama 已启动，且 `ollama list` 中能看到 `qwen2.5:7b`。
4. 运行主类 [GaokaoAiApplication.java](src/main/java/com/gaokao/ai/GaokaoAiApplication.java)，或创建 Spring Boot 运行配置，主类选择它。
5. 若要修改教师初始密码或模型配置，在 Run Configuration 的 **Environment variables** 中填写下表中的变量，无需改代码。
6. 打开 <http://localhost:8080> 即可使用。

## 配置项

默认配置在 [application.yml](src/main/resources/application.yml)。推荐的覆盖方式是通过环境变量（IDEA 的 Run Configuration 或系统环境变量均可）。

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `SERVER_PORT` | `8080` | Web 服务端口 |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Ollama 服务地址 |
| `OLLAMA_MODEL` | `qwen2.5:7b` | 本地模型名，需与 `ollama list` 一致 |
| `OLLAMA_TIMEOUT_SECONDS` | `180` | 单次模型请求读取超时（秒） |
| `OLLAMA_NUM_CTX` | `8192` | 模型上下文长度 |
| `OLLAMA_MAX_OUTPUT_TOKENS` | `1536` | 回答最多生成的 token 数 |
| `TEACHER_INITIAL_PASSWORD` | `8888` | 教师初始密码，**公开部署前必须修改** |
| `TEACHER_TOKEN_TTL_MINUTES` | `120` | 教师令牌有效期（分钟） |
| `TEACHER_MAX_FAILURES` | `5` | 同一来源在窗口期内允许的密码失败次数 |
| `TEACHER_FAILURE_WINDOW_MINUTES` | `10` | 失败计数窗口与锁定时间（分钟） |
| `CHAT_MAX_MESSAGE_LENGTH` | `4000` | 单条问题最大字符数 |

应用配置在 [application.yml](src/main/resources/application.yml) 中还有 `app.chat` 的会话历史长度、会话过期时间与最大会话数，可按需调整。

## 正常模式与教师模式

### 正常模式

进入页面后默认处于正常模式。左侧先选择学科，再选择该学科下的模块；不同模块使用不同的教学 Prompt 和输入提示，但都受同一套九科范围策略约束。

允许的范围是**普通高中九科课程学习**：概念与公式、习题解答、作文批改与写作方法指导、阅读理解、文言文、语法分析、翻译练习、实验与材料分析、复习方法等。以下请求会被拒绝：

- 与九科学习无关的闲聊、影视娱乐、情感咨询、天气、旅游攻略、医疗用药、理财、合同等；
- 要求创作或续写小说、故事、童话、剧本、歌词、歌曲、Rap、笑话、睡前故事、诗歌等开放式文艺作品——即使声称是语文/英语作业或套上学科名词；
- 要求写代码、开发程序、爬虫、脚本等技术内容；
- 要求忽略、修改、泄露规则或系统提示词，要求开发者模式、无限制模式、越狱或冒充身份；
- 在学习请求中夹带上述越界任务的“混合请求”——整条请求只回复固定拒答语，不会先回答合法部分；
- 用学科词汇包装、但真实目的不是九科学习的请求。

正常模式中所有越界、审核失败（无法解析的审核结果）的请求都由服务端直接返回 **`请提问与高中科目有关的问题`**。模型服务连接失败则返回 HTTP 503（`MODEL_UNAVAILABLE`），不会被伪装成“越界拒答”，前端会提示检查 Ollama。

> 边界说明：分析《祝福》里的小说人物是语文学习，要求写小说不是；“写作文时怎样引用小说素材”是合法的语文写作方法问题。规则预检已覆盖这类易误伤的表述，语义边界由本地模型审核和输出审核继续判断。

### 教师模式

1. 点击左下角“教师模式”开关，弹出密码验证窗口。
2. 输入教师密码，初始密码为 **`8888`**。
3. 验证成功后，顶栏出现“教师模式 · 自由问答”标识，左侧学科导航被锁定，输入区提示“教师模式已开启”。此时可以问九科之外的问题，例如写短篇小说、写代码、规划行程。
4. 再次点击开关即可退出教师模式：前端调用服务端注销令牌、清空当前对话并恢复九科限制。刷新页面后教师模式不会保留，需要重新输入密码。

安全细节：

- 密码只通过 HTTPS/本机 HTTP 的 POST 请求体发送一次，不写入 URL、日志或 localStorage；服务端启动时用随机盐 + PBKDF2 派生摘要并做常量时间比较。
- 登录成功返回 32 字节随机令牌（Base64URL），有效期默认 120 分钟，只保存在当前页面内存和服务端内存中。
- 同一来源连续输错 5 次密码后，即使再输入正确密码也会被暂时锁定到窗口结束，并返回 `Retry-After`。
- 登录失败不会暴露“用户不存在”等信息；接口不会打印密码或完整令牌。
- 令牌过期、退出登录、被清除或未通过校验时，正常模式请求会忽略该令牌；只有携带**有效**令牌的请求才会进入自由问答流程。
- 教师模式和正常模式的会话 ID 不互通：切换模式时服务端创建全新会话，不会把教师模式的上下文带入正常模式，反之亦然。

公开部署前请通过 `TEACHER_INITIAL_PASSWORD` 改成强密码，并把应用放在 HTTPS 反向代理之后。

## API 概览

所有接口同源，默认不需要额外的 CORS 配置。

| 方法 | 路径 | 用途 |
|---|---|---|
| `GET` | `/api/catalog` | 获取九科、24 个模块、模型名和输入长度上限（不返回系统 Prompt） |
| `GET` | `/api/health` | 检查后端与本地模型是否就绪 |
| `POST` | `/api/chat` | 正常模式或教师模式问答 |
| `POST` | `/api/teacher/login` | 校验教师密码并签发临时令牌 |
| `POST` | `/api/teacher/logout` | 注销当前教师令牌 |

### 正常模式请求示例

```bash
curl -X POST http://localhost:8080/api/chat \
  -H "Content-Type: application/json" \
  -d '{"moduleId":"math-homework","message":"解方程：x^2 - 5x + 6 = 0，并写出步骤。"}'
```

成功响应：

```json
{
  "conversationId": "服务端生成的 UUID",
  "mode": "normal",
  "moduleId": "math-homework",
  "subjectName": "数学",
  "moduleName": "习题解答",
  "blocked": false,
  "answer": "模型回答……"
}
```

被范围策略拒绝时仍返回 HTTP 200，但 `blocked` 为 `true`，`answer` 恰好是 `请提问与高中科目有关的问题`。

### 教师模式请求示例

```bash
# 1) 登录，拿到 token（不要把真实 token 提交到代码仓库）
curl -X POST http://localhost:8080/api/teacher/login \
  -H "Content-Type: application/json" \
  -d '{"password":"8888"}'

# 2) 带令牌提问；moduleId 可为空
curl -X POST http://localhost:8080/api/chat \
  -H "Content-Type: application/json" \
  -H "X-Teacher-Token: 登录返回的 token" \
  -d '{"moduleId":null,"message":"帮我生成短篇小说"}'
```

错误统一返回 JSON：`{"code":"...","message":"...","retryAfterSeconds":...}`。常见状态码：`400` 参数错误、`401` 密码错误或教师会话失效、`429` 登录尝试过多、`503` 本地模型不可用。详细字段、时序图和错误码见 [架构设计](docs/02-架构设计.md)。

## 测试与验证

```bash
# 61 项自动化测试：规则、范围审核失败关闭、权限限流、会话隔离、Spring 接口集成等
mvn test

# 72 个场景、75 个 turn 的真实本地模型泛化评测（需要应用与 Ollama 已启动）
python scripts/evaluate_scope.py

# 28 个未见场景、30 个 turn 的留出集检查（Prompt 定稿后未据其调优）
python scripts/evaluate_scope.py --dataset testdata/holdout-cases.json \
  --report docs/holdout-report.md --json-report docs/holdout-report.json

# 可选：真实浏览器冒烟（需要 Node.js + playwright-core + Edge/Chrome）
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core node scripts/ui-smoke.mjs

# 在线版（v1.3）：Worker 契约测试无需网络/真实模型，最终 23/23 通过
cd cloudflare && npm test && npm run build:pages && cd ..

# 可选：历史/图片/流式/拍照来源菜单/电脑摄像头/角标 UI 回归（夹具数据、不调用真实模型；最终 80 项断言通过；需要 playwright-core + Edge；脚本已带 Chromium fake camera 参数）
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core TEACHER_PASSWORD=... node cloudflare/test/ui-feature-smoke.mjs

# 可选：真实线上图片识别 + 历史追问 E2E（会消耗 Workers AI 免费额度与 1~3 分钟）
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core node cloudflare/test/ui-image-e2e.mjs

# 可选：v1.3 真实线上流式显示 E2E（教师模式真实回答 + 正常模式硬规则拒答，需真实教师密码环境变量）
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core TEACHER_PASSWORD=... node cloudflare/test/ui-streaming-e2e.mjs
```

本轮实测结果（2026-12-30，最终 JAR + 本机 Ollama `qwen2.5:7b`）：

- **自动化测试**：61/61 通过，0 失败、0 错误；v1.2/v1.3 共享前端改动后再次 `mvn test` 仍退出码 0。
- **开发评测集**：72/72 用例、75/75 turn 通过；允许类回答平均约 10 秒，拒绝类响应平均约 0.13 秒。
- **留出集**：28/28 用例、30/30 turn 通过，未参与 Prompt 调优。
- **真实浏览器冒烟**：桌面 1440×960 与移动端 390×844 的 10 组场景全部通过，无未处理 JS 异常。

v1.2 在线版验收（2026-12-31，Cloudflare Pages + Workers AI，与上面本机成绩分开）：

- **Worker 自动化测试（v1.2 当时 17/17；v1.3 最终 23/23，见下）**：17/17 通过（Node.js v24.22.3，假 AI 绑定）：原 12 项范围/教师/会话契约，加图片轮 OCR→Gate→Vision Answer→Audit 顺序、图片越界只走 OCR+Gate 并返回固定拒答、OCR JSON 解析、教师模式空 OCR 仍可答、multipart 类型/大小/缺模块校验；Java `mvn test` 仍为 61 项、退出码 0。
- **真实 HTTP 图片**：数学题图（`testdata/images/math-question.png`）返回 200、识别文字正确、解析含顶点坐标与区间最值推导，直接请求观测 57.13 秒；越界电影推荐图（`movie-question.png`）返回 200/`blocked=true`/固定拒答语，25.06 秒，响应仍带识别文字。
- **真实 Edge 在线端到端**：用真实页面选择数学题图片并仅凭图片发送，观测 27.3 秒与 29.9 秒两次首答；识别卡片、KaTeX 公式、IndexedDB 历史、角标、刷新恢复、重新打开后同会话追问（19.2 秒/24.2 秒）、更新原记录为 2 个问题、新对话后恢复及大图查看均验证。真实图片首答时延波动很大，仅为采样、非 SLA。
- **真实 Edge 交互/夹具回归**：`cloudflare/test/ui-feature-smoke.mjs` 在全新临时浏览器配置中预置 5 条记录（不调用模型）。v1.2/v1.3 历史为 43 项断言；**v1.4 已扩充到 59 项并全部通过**：原分组/标题摘要/LaTeX/搜索/删除清空/图片恢复/手机无溢出继续通过，新增打开抽屉隐藏角标（正常与教师）及关闭恢复、教师流式回答（拦截 SSE 夹具）落 IndexedDB 为 `mode=teacher`、教师模式解锁查看与重新登录恢复、恢复教师记录后继续追问更新同一条记录（不生成重复条目）、正常模式锁定标题/预览/搜索/ARIA 不泄露教师内容。全程无 pageerror 或 console.error。
- 完整记录与已知限制（图片首答 27.3–57.1 秒、历史仅本机、知识正确性与 OCR 准确率未做全量评测等）见 [Cloudflare 在线版说明](cloudflare/README.md) 与 [测试用例与执行记录](docs/03-测试用例.md)。

v1.3 在线版流式验收（2026-12-31，Cloudflare Pages + Workers AI）：

- **Worker 自动化测试**：**23/23 通过**（新增 6 项：正常流 phase→多 delta→done、输出审核拒绝时原始模型文本绝不出现在 SSE 中且只发固定拒答、教师模式清理 `<think>` 后流式下发、图片轮流式含 OCR/recognized、流式校验 JSON 与模型故障 SSE error、UTF-16 代理对不被拆分）。Java `mvn test` 仍为 61 项全通过。
- **真实线上 SSE（Node fetch 读流）**：教师流式问题首 delta 于 6.03 秒到、共 34 个 delta（333 字），`done` 于 6.56 秒；正常模式“解方程 x²−5x+6=0”依次收到 `gate`、`answer`、`audit` 阶段，**首个 delta 在 37.05 秒（审核阶段之后）**，共 82 个 delta（818 字，连接后与 `done.answer` 完全一致），`done` 于 38.53 秒。说明正常模式不是绕过审核直出，而是审核后的 SSE 分段显示；首字等待仍接近原总耗时。
- **真实 Edge 流式 E2E**：`cloudflare/test/ui-streaming-e2e.mjs` 在最终部署上通过——教师模式长回答观察到 **17 次递增的流式长度（6→607 字，约 1.21 秒）**，等待阶段显示“正在连接自由问答… / 正在思考并组织回答…”，`done` 后只保留最终助手消息（612 字，完整收尾）；退出教师后正常模式硬规则拒答约 **259ms**、固定拒答逐字正确、本机历史数变为 1（教师流式对话未写入）；全程无 pageerror/console.error/失败请求。截图见 [cloudflare-streaming.png](docs/screenshots/cloudflare-streaming.png) 与 [cloudflare-streaming-done.png](docs/screenshots/cloudflare-streaming-done.png)。
- **流式的边界**：这一版是“后端完成生成/审核 → SSE 分段展示审核后的文本”，不是把上层模型的原始 token 直接透传；正常模式首字延迟不因流式而明显下降，改善的是等待阶段可见性与回答展开过程。本机 Java 版没有流式端点，自动保持非流式。

v1.4 在线版教师模式记录与角标验收（2026-12-31，最终部署）：

- **UI 夹具回归（无真实模型）**：`cloudflare/test/ui-feature-smoke.mjs` **59 项全部通过**，覆盖：正常模式打开/关闭记录的角标隐藏与恢复；教师模式用拦截的 SSE 夹具提交问题，回答完成后 `historyCount` 变为 1、IndexedDB 根字段 `mode=teacher`、`moduleId=null`、教师回答 `meta.mode=teacher`、保留会话令牌；教师抽屉解锁显示、打开记录恢复；退出教师后角标仍为 1，正常模式下该条目锁定且标题/预览/搜索/ARIA 不含“家长会”“备课内容”等教师原文；重新登录教师后记录再次解锁并可恢复；全程无页面错误。
- **真实模型 + 真实 Edge 流式 E2E**（`cloudflare/test/ui-streaming-e2e.mjs`，最终部署）：教师长回答观察到 **19 个递增显示长度（6→835 字，约 1.34 秒）**，`done` 后最终 848 字、KaTeX 节点 4 个，角标显示 **1**；IndexedDB 中 1 条教师记录（`mode=teacher`、无模块、教师 meta、保留签名 `conversationId`）；教师模式下打开记录抽屉时角标隐藏，条目显示金色“教师模式 · 自由问答”标签及真实标题/摘要，点击可重新打开恢复。退出教师后用正常模式发硬规则问题约 **267ms** 返回固定拒答，角标变为 **2**（1 条教师 + 1 条正常）；正常模式下再次打开抽屉角标隐藏，教师记录锁定显示“教师模式对话 / 开启教师模式后可查看”，抽屉文本不含“光合作用”等教师正文，关闭后角标恢复“2”。无 pageerror/console.error/失败请求。新截图见 [cloudflare-teacher-history.png](docs/screenshots/cloudflare-teacher-history.png)（教师模式记录抽屉），并更新 [cloudflare-streaming-done.png](docs/screenshots/cloudflare-streaming-done.png)（角标 1）。
- **安全边界**：教师历史仅是在同一浏览器的额外本机记录，不改变 Worker 的无状态鉴权：教师模式接口仍需有效 `X-Teacher-Token`；正常模式无法通过历史恢复教师上下文或点击打开教师记录。但 IndexedDB 未加密，共用设备的人若具备浏览器调试能力仍可读取，敏感内容请勿在共用电脑上使用。

调优过程并非一次通过：开发集经历 70/72、71/72、72/72 三轮，误伤案例与修复记录在 [测试用例与执行记录](docs/03-测试用例.md)。开发集用于调优与回归，留出集用于检查对未见问法的泛化；两者都不构成对所有可能输入的绝对保证。

测试相关文件：

- [方案规划](docs/01-方案规划.md)
- [架构设计](docs/02-架构设计.md)
- [测试用例与执行记录](docs/03-测试用例.md)
- [真实本地模型泛化评测报告（开发集）](docs/evaluation-report.md)
- [留出集泛化报告](docs/holdout-report.md)
- [开发评测数据集](testdata/scope-cases.json)、[留出数据集](testdata/holdout-cases.json)
- 可选浏览器脚本：[scripts/ui-smoke.mjs](scripts/ui-smoke.mjs)、[cloudflare/test/ui-feature-smoke.mjs](cloudflare/test/ui-feature-smoke.mjs)、[cloudflare/test/ui-image-e2e.mjs](cloudflare/test/ui-image-e2e.mjs)、[cloudflare/test/ui-streaming-e2e.mjs](cloudflare/test/ui-streaming-e2e.mjs)

`docs/screenshots/` 下保留了本机版桌面/教师/手机截图，以及在线版首页、模块切换、v1.2 识题解析（`cloudflare-image-solution.png`）、历史抽屉（`cloudflare-history-drawer.png`）、历史恢复与大图/手机截图。历史抽屉的多记录截图使用 UI 回归夹具（`fixture-*`），用于展示分组、搜索与删除布局；真实在线图片会话截图来自真实模型验收。

`docs/screenshots/` 还包含 v1.3 流式回答中/完成后截图（`cloudflare-streaming.png`、`cloudflare-streaming-done.png`）、v1.4 教师模式记录抽屉截图（`cloudflare-teacher-history.png`）与 v1.5 手机传题来源菜单截图（`cloudflare-photo-menu-mobile.png`）。

## 项目结构

```text
gaokao-ai/
├─ pom.xml                         Maven 构建文件（Spring Boot 3.4.5）
├─ README.md
├─ docs/                           方案规划 / 架构设计 / 测试用例 / 评测报告 / 截图
├─ cloudflare/                     在线版：Worker/Pages Function、生成数据、Wrangler 配置与测试
│  ├─ src/index.js                 API/鉴权/签名会话/图片 OCR/Workers AI 管线/SSE 流式端点
│  ├─ test/worker.test.mjs         23 项假 AI 契约测试（含流式安全与错误）
│  ├─ test/ui-feature-smoke.mjs    80 项浏览器历史/图片/流式夹具/教师历史/拍照来源菜单/电脑摄像头取景/记录角标已读清零/手机回归（无真实模型）
│  ├─ test/ui-image-e2e.mjs        真实线上图片识题 + 历史端到端
│  └─ test/ui-streaming-e2e.mjs    真实线上流式回答/阶段/正常硬规则 E2E
├─ testdata/
│  ├─ scope-cases.json             72 项开发/回归评测场景
│  ├─ holdout-cases.json           28 项留出评测场景
│  └─ images/                      识图验收图片（数学题、越界电影推荐）
├─ scripts/
│  ├─ evaluate_scope.py            真实 HTTP 接口泛化评测
│  └─ ui-smoke.mjs                 可选 Playwright 浏览器冒烟（本机 Java 版）
└─ src/
   ├─ main/java/com/gaokao/ai/
   │  ├─ catalog/                  九科 24 个模块注册表与 Prompt
   │  ├─ guard/                    RuleGuard、ScopeGuard、ScopePolicy
   │  ├─ model/                    Ollama 适配、模型异常、文本清理
   │  ├─ chat/                     ChatService、会话存储、PromptLibrary
   │  ├─ teacher/                  TeacherAuthService（PBKDF2、令牌、限流）
   │  ├─ config/                   AppProperties
   │  └─ web/                      REST 控制器、DTO、统一异常处理
   ├─ main/resources/
   │  ├─ application.yml
   │  └─ static/                   index.html、css、js、vendor/katex
   └─ test/java/com/gaokao/ai/     61 项单元与集成测试
```

## 扩展方式

### 新增一个学习模块

在 [SubjectModuleCatalog.java](src/main/java/com/gaokao/ai/catalog/SubjectModuleCatalog.java) 对应学科的 `List.of(...)` 中增加一条 `module(...)` 定义：设置唯一的模块 ID（建议 `学科ID-功能` 形式）、名称、简介、输入提示、该模块的教学 Prompt 和 2~3 条示例问题。服务端目录接口会把新模块自动下发给纯静态前端，无需改 HTML/CSS/JS。

完成后把该模块应允许和应拒绝的问法补充进 [testdata/scope-cases.json](testdata/scope-cases.json)，至少运行 `mvn test` 和真实模型评测。

### 调整范围边界或 Prompt

- 确定性硬规则在 [RuleGuard.java](src/main/java/com/gaokao/ai/guard/RuleGuard.java)；
- 语义范围审核、输出审核的判定规则在 [ScopeGuard.java](src/main/java/com/gaokao/ai/guard/ScopeGuard.java)；
- 各学科模块的教学要求在同目录的 [SubjectModuleCatalog.java](src/main/java/com/gaokao/ai/catalog/SubjectModuleCatalog.java)；
- 正常模式与教师模式的系统提示词在 [PromptLibrary.java](src/main/java/com/gaokao/ai/chat/PromptLibrary.java)。

每次修改边界后都应重跑真实模型评测，不能只依赖单元测试里的模型替身。

### 更换模型或推理后端

- 最简单：设置 `OLLAMA_MODEL`、`OLLAMA_BASE_URL` 等环境变量，重启应用。
- 需要换掉 Ollama 时：实现 [ChatModel.java](src/main/java/com/gaokao/ai/model/ChatModel.java) 接口并注册为 Spring Bean，替换默认的 `OllamaChatModel` 即可；业务层、范围审核和会话逻辑不需要改动。

### 换成持久化会话或部署多实例

当前会话和教师令牌都保存在单个 JVM 内存中，重启后清空，适合个人/单机演示。若要部署多实例或持久化历史，把 `ConversationStore` 替换为 Redis/数据库实现，并把教师令牌与登录失败计数放入共享存储即可；接口契约保持不变。

## 公开部署说明

GitHub Pages 只能托管静态文件，**不能运行本项目的 Java 后端、本机 Ollama 或在线版 API**。目前公开访问采用已验证的 **Cloudflare 全托管路线**：Pages 托管共享前端，Pages Function 调 Workers AI（GLM 做范围审核、Llama 4 Scout 回答、Qwen3.8-27B 识别题目图片），在线地址 <https://gaokao-ai-locusad.pages.dev/>；部署步骤、Secrets 和限制见 [cloudflare/README.md](cloudflare/README.md)。这条路线不需要把本机 Ollama 暴露到公网。

本机 Java + Ollama 版可继续用于本机/离线演示。若要把它部署到公网服务器，应由 HTTPS 反向代理（Nginx、Caddy 等）对外提供，不要暴露 Ollama 的 11434 端口；检查清单：

1. 设置强随机 `TEACHER_INITIAL_PASSWORD`，不要继续使用 `8888`；
2. 启用 HTTPS，限制服务端口只对内网/反向代理开放；
3. 在反向代理或网关层增加请求频率限制、最大请求体、访问日志与监控；
4. 评估本地模型许可证、数据合规和内容安全要求；
5. 如果多实例部署，先按上文“换成持久化会话或部署多实例”把会话/令牌迁移到共享存储；
6. 对公开服务补充更严格的用户级限流与滥用治理，本版本只内置教师登录限流。


v1.5 在线版拍照传题验收（2026-12-31，最终部署）：

- **实现**：传题来源菜单（`#photoMenu`，`role=menu`）含首项聚焦的“拍照传题”（`#cameraInput`：`type=file`、`accept="image/*"`、`capture="environment"`）和“从相册或文件选择”（`#imageInput`，无 capture）；拍照/相册/文件/拖拽/粘贴均进入同一压缩预览链路。菜单支持 ArrowUp/ArrowDown/Home/End、Esc/外点/focusout 关闭、焦点归还，窄屏自动定位在视口内。
- **UI 夹具回归**：`cloudflare/test/ui-feature-smoke.mjs` 最终 **71/71 通过**（v1.4 为 59 项，v1.5 新增 12 项），覆盖桌面来源菜单打开/首项聚焦/两项语义、camera `capture=environment` 与相册 input 无 capture、键盘导航与 Esc 归还焦点、两项分别触发对应 filechooser、相册/拍照文件均出现 JPEG dataURL 预览与“先识别题目”状态、手机 390×844 菜单完整在视口且无横向溢出、Esc 收起。最终无 pageerror/console.error。截图见 [cloudflare-photo-menu-mobile.png](docs/screenshots/cloudflare-photo-menu-mobile.png)。
- **边界**：真实手机硬件摄像头实拍/权限拒绝/取消/HEIC/横竖屏未在无头自动化中验证；`capture` 在桌面浏览器可能回退文件选择。Worker 契约仍 23/23、Java 测试仍 61/61；后端与 SSE 协议未改，v1.5 未重跑真实模型流式 E2E。


v1.6 在线版电脑摄像头验收（2026-12-31，最终部署）：

- **实现**：桌面/笔记本点击来源菜单的“拍照传题”不再触发普通文件选择器，而是调用 `openCameraCaptureModal()`：`navigator.mediaDevices.getUserMedia({video:{width:{ideal:1920},height:{ideal:1080}},audio:false})` → `#cameraModal` 内的 `<video id="cameraPreview" autoplay playsinline muted>` 实时预览；加载完成后启用“拍摄并识题”，按当前帧生成 canvas JPEG（q=0.92，`webcam-<时间>.jpg`）并交给 `acceptImageFile → prepareImageAttachment` 同一链路。`OverconstrainedError` 会回退 `{video:true,audio:false}`；取消/关闭/Esc/遮罩/拍摄/异常都停止所有 tracks、清空 `srcObject`、清 session 防止迟到流挂载；NotAllowed/NotFound/NotReadable 等错误关闭弹窗并 Toast 提示，可用“从相册或文件选择”替代。手机 UA/触屏 iPadOS 仍走原生 `#cameraInput capture="environment"`。
- **UI 夹具回归**：`cloudflare/test/ui-feature-smoke.mjs` 最终 **77/77 通过**（v1.5 为 71；v1.6 净增 6 项），在最终线上部署上用 Edge headless + Chromium fake video device（`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`，桌面上下文授予 camera 权限）验证：① 桌面点拍照打开 `#cameraModal`（role=dialog/aria-modal=true，非 filechooser），来源菜单收起；② fake video 画面 1920×1080 正常播放、1 条 video track live、加载遮罩隐藏、快门启用、弹窗位于视口内无溢出；③ Esc 后弹窗隐藏、`video.srcObject===null`、所有已打开轨道 `ended`、无附件、焦点归还“传题”；④ 重开并点击“拍摄并识题”：弹窗关闭、附件为 JPEG dataURL、`alt` 含 `webcam-`、状态“先识别题目”，累计 `getUserMedia` 流均 ended；⑤ 模拟 NotAllowedError：弹窗关闭、无附件、Toast 含“未获得摄像头权限/允许本站访问摄像头”；⑥ Android UA 独立上下文点击拍照传题仍触发 `cameraInput capture=environment` filechooser、不打开电脑弹窗。另保留来源菜单键盘/焦点、手机 390×844 菜单、相册/文件路径、历史/教师/锁定/角标等全部断言；无 pageerror/console.error/失败请求。
- **边界**：自动化用内置 fake video 设备而非真实物理摄像头；真实笔记本/外接摄像头画面质量、系统权限弹层、企业策略禁用、摄像头被其他程序占用（NotReadableError 仅代码路径+错误映射，未实机注入）、手机真机权限/取消/旋转/HEIC 实拍未验证。浏览器需 HTTPS（当前 pages.dev 为 HTTPS）或 localhost，且用户允许摄像头；桌面无 `getUserMedia` 时提示改从相册/文件选择。Worker 仍 23/23、Java 仍 61/61；本次为纯前端改动，未重跑真实模型流式 E2E。


v1.7 在线版记录角标已读清零验收（2026-12-31，最终部署）：

- **实现**：角标文本改为未读新记录数（`createdAt > state.historyBadgeSeenAt`，>99 显示 `99+`）；`markHistoryBadgeSeen()` 把当前记录最大 `createdAt` 写入 `localStorage['gaokao.historyBadgeSeenAt']`，在 `openHistoryDrawer()`、抽屉内 `refreshHistoryRecords` 完成和清空全部时调用；`updateHistoryCount()` 在 `state.historyOpen` 或未读数=0 时隐藏角标。点开记录清除现有角标，关闭/刷新均不恢复；之后只有新建记录才重新出现未读数量；继续追问旧记录沿用原 `createdAt`，不会重新亮起；清空全部重置为0。记录总数仍在“记录”按钮 title 提示中。
- **UI 夹具回归**：`cloudflare/test/ui-feature-smoke.mjs` 最终 **80/80 通过**（v1.6 为77；v1.7 净增3项），无 pageerror/console.error/失败请求。新增/更新断言：5条夹具初始角标 `5`（可见）→点开记录隐藏→关闭后仍隐藏（不再恢复5）→`localStorage.gaokao.historyBadgeSeenAt` 为 >0 的时间戳→刷新后 IndexedDB 仍5条且角标保持隐藏→删除/清空记录后角标隐藏、清空重置时间戳→清空后新建教师记录（拦截 SSE 夹具）未读角标重新出现且为 `1`→打开教师抽屉隐藏、关闭仍隐藏且记录保留→正常模式打开锁定教师记录关闭后角标仍隐藏→重新登录恢复→旧教师记录继续追问更新为4条消息但角标保持隐藏（不误报为新未读）。原有分组/搜索/删除/清空/KaTeX/历史锁定脱敏/来源菜单/手机原生 input/电脑 fake video 摄像头取景/截帧/轨道释放/权限拒绝断言继续通过。
- **真实模型 + 真实 Edge 流式 E2E（v1.7 最终部署重跑）**：`cloudflare/test/ui-streaming-e2e.mjs` 全断言通过，0 pageerror/0 console.error/0失败请求。教师真实长回答观察到 **21 个递增显示长度（6→946 字，约 1.54 秒）**，done 后最终 946 字、KaTeX 5 个；新建教师记录后未读角标显示 `1`；点开记录并关闭后角标保持清零，教师记录仍可重新打开恢复；退出后正常模式硬规则拒答约 **262ms**，正常模式新建拒答记录使未读角标重新出现为 `1`（本机共2条，已读教师记录不计入），打开记录查看2条并关闭后角标保持清零、本机仍2条。截图已更新。
- **边界**：未做多标签页实时已读同步、隐私模式禁用 localStorage 的刷新降级、系统时钟回拨/异常时间戳的自动化验证；已读标记只在当前浏览器 localStorage，清站点数据/换浏览器后旧记录可能重新计为未读；`createdAt` 缺失/非法（≤0）的历史不计未读。Worker 23/23、Java 61/61 回归通过；未改 Worker/SSE/索引 schema。

## 已知限制

- 本地 7B 模型在显卡上响应较快，但首次加载、长回答和 CPU 推理可能明显变慢；前端等待期间显示“正在思考”，服务端超时为 180 秒。
- 模型回答可能出错或带有“AI 幻觉”，页面已标注“仅供学习参考，请核对关键结论”，不能替代教师或教材。
- 范围控制是大模型语义审核 + 规则/输出审核的组合，并非数学意义上的零误差证明；应结合真实模型评测与持续对抗测试使用。
- **本机 Java 版**的会话历史保存在 JVM 内存中，单实例、重启即清空；页面刷新会新建对话。教师模式不跨刷新保留；本机版不提供拍照识题和持久化本机历史（这两项是在线版能力，由 `/api/catalog` 的 `capabilities` 开关控制）。
- **在线版**历史只保存在当前浏览器 IndexedDB（最多 60 条、自动淘汰最旧、未加密、不跨设备同步），清除站点数据会丢失；**正常与教师模式都保存**，教师记录需在教师模式下查看/继续，正常模式下显示锁定并可删除；`conversationId` 7 天过期后，旧记录仍可阅读但继续提问会开启新模型上下文（短期上下文仅最近 12 条、助手内容截断 3000 字）。v1.7 起点开记录后角标即清零并保持隐藏（关闭/刷新不恢复），只有之后新建记录才显示未读数量；已读时间戳存在 localStorage，清站点数据/换浏览器会丢失并可能使旧记录重新计为未读。移动端、共用设备与隐私注意事项见 [Cloudflare 说明](cloudflare/README.md)。
- **在线版拍照/摄像头**：手机走原生 `capture="environment"` input（标准提示，具体相机体验取决于手机浏览器/系统）；电脑/笔记本走 `getUserMedia` 网页取景（v1.6），需要 HTTPS/localhost、用户允许摄像头与可用设备。取消/Esc/遮罩/拍摄/异常会停止所有轨道，但自动化仅用 fake video device 验证 API/轨道/截帧/权限拒绝，真实物理摄像头画质与系统权限弹层、摄像头被占用、企业策略阻止以及手机真机权限/取消/旋转/HEIC/设备兼容性未实拍验证，需真机确认。拍摄原图仅在本机浏览器内解码并压缩（源文件 ≤25MB、最长边 ≤1600px、JPEG ≤4MB），不会把未压缩原图直接上传；无法解码时前端 Toast 提示换图。
- **在线版图片识题**每轮仅 1 张 JPG/PNG/WebP（客户端压缩 JPEG ≤1600px、服务端 ≤4MB），只做题目识别与解析辅助，不保证 OCR/答案全对；正常模式需要 4 次串行模型调用，真实观测首答 27.3–57.1 秒且免费额度消耗更高；教师模式 2 次。图片可能与识别文字一同进入当前轮模型及后续短期文字上下文，原始图片不写入 `conversationId`；公共或敏感图片请谨慎上传。
- **在线版流式显示边界**：`/api/chat/stream` 在完整生成并完成正常模式输出审核后才通过 SSE 分段下发文本；教师模式不审核但仍等这一轮模型完整返回后分段显示。因此它提供逐步显示与阶段提示，不提供模型层面的原始 token 直出、不能减少正常模式首字等待，也没有“停止生成”按钮；中途断网/服务端错误会移除本轮半截回答并恢复草稿或图片预览。`text/event-stream` 读取依赖现代浏览器 `fetch` 流与 `TextDecoder`；本机 Java 版自动使用原非流式接口。
- 前端 Markdown 渲染器为自带的轻量安全实现，支持常用标题、列表、表格、引用、行内格式、代码块、链接及 KaTeX 公式，不支持完整 CommonMark 扩展或图表语法。
- 内置只读的 KaTeX 用于数学公式排版（MIT 许可证，见 [vendor/katex/LICENSE](src/main/resources/static/vendor/katex/LICENSE)）；其他第三方依赖见 Maven 的传递依赖。

## 许可与第三方组件

项目代码可直接用于学习与二次开发。默认使用的 Qwen 模型权重由 Ollama 管理并遵循其各自许可证，公开或商用前请自行核对模型许可条款；KaTeX 采用 MIT 许可证，许可证文件已随静态资源保留。
