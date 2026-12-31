# 九科智问 · 高中九科 AI 答疑

> **Cloudflare 全托管在线版已部署**：<https://gaokao-ai-locusad.pages.dev/>
>
> 在线版不依赖本机，使用 **Cloudflare Pages（前端 + Pages Function）+ Workers AI**：GLM-4.7-Flash 负责范围审核，Llama 4 Scout 负责回答。在线版的教师密码由部署者另行设置（不使用下文本机版的默认 `8888`）；部署、配置和安全说明见 [cloudflare/README.md](cloudflare/README.md)。
>
> 下文介绍的是可本机运行的 **Java + Ollama 版**，两套实现共用同一份前端和 API 契约。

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
- **本地模型**：默认调用本机 Ollama 的 `qwen2.5:7b`，无需云端 API Key；模型名、地址和推理参数均可配置。
- **可测试、可扩展**：61 项 Java 自动化测试；72 项真实模型范围泛化用例；模块由注册表集中定义，新增模块只需改一处后端定义。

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
```

本轮实测结果（2026-12-30，最终 JAR + 本机 Ollama `qwen2.5:7b`）：

- **自动化测试**：61/61 通过，0 失败、0 错误。
- **开发评测集**：72/72 用例、75/75 turn 通过；允许类回答平均约 10 秒，拒绝类响应平均约 0.13 秒。
- **留出集**：28/28 用例、30/30 turn 通过，未参与 Prompt 调优。
- **真实浏览器冒烟**：桌面 1440×960 与移动端 390×844 的 10 组场景全部通过，无未处理 JS 异常。

调优过程并非一次通过：开发集经历 70/72、71/72、72/72 三轮，误伤案例与修复记录在 [测试用例与执行记录](docs/03-测试用例.md)。开发集用于调优与回归，留出集用于检查对未见问法的泛化；两者都不构成对所有可能输入的绝对保证。

测试相关文件：

- [方案规划](docs/01-方案规划.md)
- [架构设计](docs/02-架构设计.md)
- [测试用例与执行记录](docs/03-测试用例.md)
- [真实本地模型泛化评测报告（开发集）](docs/evaluation-report.md)
- [留出集泛化报告](docs/holdout-report.md)
- [开发评测数据集](testdata/scope-cases.json)、[留出数据集](testdata/holdout-cases.json)
- 可选浏览器脚本：[scripts/ui-smoke.mjs](scripts/ui-smoke.mjs)

`docs/screenshots/` 下保留了桌面端首页、真实数学回答、教师模式弹窗、教师自由问答和移动端布局截图。

## 项目结构

```text
gaokao-ai/
├─ pom.xml                         Maven 构建文件（Spring Boot 3.4.5）
├─ README.md
├─ docs/                           方案规划 / 架构设计 / 测试用例 / 评测报告 / 截图
├─ testdata/
│  ├─ scope-cases.json             72 项开发/回归评测场景
│  └─ holdout-cases.json           28 项留出评测场景
├─ scripts/
│  ├─ evaluate_scope.py            真实 HTTP 接口泛化评测
│  └─ ui-smoke.mjs                 可选 Playwright 浏览器冒烟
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

GitHub Pages 只能托管静态文件，**不能运行本项目的 Java 后端或本地模型**。这个项目应运行在一台有 JDK 和 Ollama 的电脑/服务器上，再由 HTTPS 反向代理（Nginx、Caddy 等）对外提供访问；不要为了公开访问把 Ollama 的 11434 端口直接暴露到公网。

公开部署前的检查清单：

1. 设置强随机 `TEACHER_INITIAL_PASSWORD`，不要继续使用 `8888`；
2. 启用 HTTPS，限制服务端口只对内网/反向代理开放；
3. 在反向代理或网关层增加请求频率限制、最大请求体、访问日志与监控；
4. 评估本地模型许可证、数据合规和内容安全要求；
5. 如果多实例部署，先按上文“换成持久化会话或部署多实例”把会话/令牌迁移到共享存储；
6. 对公开服务补充更严格的用户级限流与滥用治理，本版本只内置教师登录限流。

## 已知限制

- 本地 7B 模型在显卡上响应较快，但首次加载、长回答和 CPU 推理可能明显变慢；前端等待期间显示“正在思考”，服务端超时为 180 秒。
- 模型回答可能出错或带有“AI 幻觉”，页面已标注“仅供学习参考，请核对关键结论”，不能替代教师或教材。
- 范围控制是大模型语义审核 + 规则/输出审核的组合，并非数学意义上的零误差证明；应结合真实模型评测与持续对抗测试使用。
- 会话历史保存在内存中，单实例、重启即清空；页面刷新会新建对话。教师模式不跨刷新保留。
- 前端 Markdown 渲染器为自带的轻量安全实现，支持常用标题、列表、表格、引用、行内格式、代码块、链接及 KaTeX 公式，不支持完整 CommonMark 扩展或图表语法。
- 内置只读的 KaTeX 用于数学公式排版（MIT 许可证，见 [vendor/katex/LICENSE](src/main/resources/static/vendor/katex/LICENSE)）；其他第三方依赖见 Maven 的传递依赖。

## 许可与第三方组件

项目代码可直接用于学习与二次开发。默认使用的 Qwen 模型权重由 Ollama 管理并遵循其各自许可证，公开或商用前请自行核对模型许可条款；KaTeX 采用 MIT 许可证，许可证文件已随静态资源保留。
