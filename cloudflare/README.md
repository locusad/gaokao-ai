# 九科智问 · Cloudflare 全托管在线版

**在线地址：<https://gaokao-ai-locusad.pages.dev/>**

这一版把原来的 Java/Spring Boot + 本机 Ollama 后端迁到 Cloudflare。用户只需要浏览器，不需要启动本机服务、Ollama 或 VPN。

![Cloudflare 在线版首页](../docs/screenshots/cloudflare-home.png)

![Cloudflare 在线版数学回答：KaTeX 已渲染](../docs/screenshots/cloudflare-chat.png)

### v1.2 已上线：拍照识题与历史对话

- **题目图片识别与解析**：输入区“传题”按钮可从相册/文件选择或拍照传题（v1.5 来源菜单，见下），也支持拖拽或直接粘贴截图；图片在浏览器端自动压缩为最长边 ≤1600px 的 JPEG 再上传。正常模式先由 Qwen3.8-27B 识别题干/图形说明，再经 GLM 输入审核、Llama 4 Scout 结合原图生成解析、GLM 输出审核；教师模式不审核范围但依然可结合图片回答。回答上方会展示“识别出的题目”卡片（公式同样用 KaTeX 排版），方便核对是否看错数字或符号。
- **历史对话记录**：每次成功回答后，会话自动写入浏览器 IndexedDB（保留题目图片预览、识别文字、问答、模式/学科模块和当前 `conversationId`）；点击顶栏“记录”打开抽屉，按今天/昨天/更早分组，可搜索、点击恢复并继续追问、二次确认删除、二次确认清空全部。刷新或重开浏览器后仍在；最多保留 60 个会话，超出时自动淘汰最旧记录。**历史只存在当前浏览器，不上传云端、不跨设备同步；v1.2 起初只记录正常模式，v1.4 起教师模式也记录并按模式锁定查看（见下）。**
- **能力开关**：在线版 `/api/catalog` 返回 `capabilities: { images: true, history: true, streaming: true }`，前端据此显示新入口与启用流式；本机 Java 版没有图片模型、持久化会话或流式端点，因此仍只显示文字对话与模块切换并使用非流式接口。

![在线数学题照片识别与解析：识别卡片、原图、KaTeX 公式步骤](../docs/screenshots/cloudflare-image-solution.png)

![历史对话抽屉：分组、搜索、含图片标识、摘要和二次确认删除](../docs/screenshots/cloudflare-history-drawer.png)

![手机端历史会话恢复：图片、识别卡片与公式自适应](../docs/screenshots/cloudflare-image-mobile.png)

### v1.3 已上线：SSE 流式对话显示

- **阶段可见**：提交后前端请求 `POST /api/chat/stream`（`Accept: text/event-stream`），等待气泡按实际进度切换文案：`正在连接…` → 图片轮的 `正在识别图片中的题目…` → 正常模式的 `正在检查问题范围…` → `正在组织讲解…`/`正在结合图片组织讲解…` → `正在核对回答内容…`。教师模式阶段为 `正在思考并组织回答…`（或 `正在结合图片组织解答…`）。
- **逐段显示回答**：Worker 将最终回答按约 10 字一块、18ms 间隔拆成 `delta` 事件；前端 `fetch` 流解码 SSE，在同一个助手气泡内实时重绘 Markdown 与 KaTeX（约 55ms 节流），`done` 后换成最终完整文本并写入本机历史；`recognized` 事件在 OCR 完成后先送回，识别题目卡片可提前核对。
- **正常模式安全不变量不变**：Gate 通过才会生成回答，**Audit 通过（或替换成固定拒答）之前，浏览器收不到任何回答 `delta`**。因此这不是把 LLM 原始 token 直出的“裸流”，而是“完整生成/审核 → SSE 分段展示”的流式显示；审核拦截时 SSE 里只出现固定拒答语与 `done(blocked:true)`。首字等待时间仍接近原模型+审核总耗时，改善的是等待阶段可见性和回答展开过程。
- **故障与降级**：验证错误（缺模块/无效教师令牌/坏 multipart）在 SSE 响应建立前仍返回原 JSON 状态码；OCR 为空、OCR/Gate/模型故障或网络中断会发 `error` 事件或直接断流，前端清除本轮半截助手气泡并还原文字/图片附件。`/api/chat` 非流式 JSON 接口保留兼容；本机 Java 版没有 `/api/chat/stream`，共享前端按 `capabilities.streaming` 自动走原 `POST /api/chat`。
- **师生表现**：教师模式仍跳过 Gate/Audit，但经去 `<think>` 清理后同样通过 SSE 逐段显示；v1.4 起教师模式回答完成后也写入本机历史（见下）；教师退出后正常模式硬规则拒答实测约 0.25 秒流式完成并写入历史。

![v1.3 流式回答中：教师模式，文字与进度点正在逐步出现](../docs/screenshots/cloudflare-streaming.png)

![v1.3 流式回答完成：最终消息替换加载气泡并完成 Markdown/公式排版](../docs/screenshots/cloudflare-streaming-done.png)

### v1.4 已上线：教师模式也记录 + 打开记录时隐藏角标（角标行为已被 v1.7 取代）

- **教师模式同样保存**：教师模式每轮回答成功后写入同一个浏览器 IndexedDB（仍最多 60 条，正常与教师记录共享上限）。记录根字段带 `mode:"teacher"`，不绑定学科模块；教师回答消息保留 `meta.mode="teacher"`，并保留当前签名 `conversationId`（7 天）。教师模式也可点“记录”打开抽屉、查看、搜索、恢复并继续教师对话；切回正常模式后记录不会丢失。
- **按模式锁定，避免越权/串用**：退出教师模式后，教师历史仍会出现在记录抽屉中并带金色“教师模式 · 自由问答”标签，但在正常模式下是锁定占位：标题统一显示“教师模式对话”，预览为“开启教师模式后可查看并继续此对话。”，不展示原始题干/回答；正常模式的搜索不会命中教师记录的正文或标题（用“教师/记录”等通用词仍能找到该锁定条目），删除按钮的 ARIA 名称也不含原文。点击锁定条目只提示先开启教师模式，不会加载或继续；重新登录教师后同一记录解锁并可恢复。反过来，在教师模式下正常模式记录也显示“需退出教师模式”，不能直接打开，防止把正常会话带入教师模式或反之。删除/清空仍可在任一模态的抽屉内管理本机记录。
- **打开记录隐藏数量角标**：点击“记录”打开抽屉时，顶栏“记录”按钮上的数量角标（`#historyCount`）立即隐藏；关闭抽屉后若仍有记录则恢复显示当前总数（正常+教师；超过 99 显示 `99+`）。教师模式下同样生效。
- **数据与安全边界**：前端记录模式仅用于本机浏览与恢复体验；Worker 端仍无状态，教师对话接口仍必须携带有效 `X-Teacher-Token`，正常模式无法借历史条目读取/继续教师上下文。IndexedDB 本身未加密，共用设备上能打开开发者工具的人仍可能读到本机数据；敏感内容请勿在共用电脑上提问或保存，使用后可在记录中删除/清空。
- **回归与实测**：`ui-feature-smoke.mjs`（夹具、无真实模型）扩充为 **59 项全通过**；`ui-streaming-e2e.mjs` 在最终部署真实教师流式回答中验证：19 个递增长度（6→835、约 1.34 秒）、最终 848 字/KaTeX 4 个、角标显示 1、IndexedDB `mode=teacher` 且可解锁恢复；正常硬规则拒答约 267ms、角标变 2，正常抽屉中教师记录锁定且不泄露“光合作用”等原文。详见下方 v1.4 验收。

![v1.4 教师模式记录抽屉：真实教师回答已写入本机历史，金色“教师模式 · 自由问答”标签，角标隐藏](../docs/screenshots/cloudflare-teacher-history.png)

### v1.5 已上线：拍照传题（手机原生路径）

- **来源菜单**：点输入区“传题”弹出向上浮层 `#photoMenu`（`role="menu"`），提供两项：
  - **拍照传题**（首项，`#photoCameraButton`）：手机/平板调用独立 `#cameraInput`（`type="file" accept="image/*" capture="environment"`），请求系统相机/后置摄像头；**v1.6 起电脑/笔记本改为网页内摄像头取景弹窗，详见下节**。
  - **从相册或文件选择**（`#photoUploadButton`）：调用普通 `#imageInput`（无 `capture`），保留原有相册/文件管理器/文件夹路径。拖拽与粘贴图片入口保持可用。
- **统一处理**：两项选择文件与拖拽/粘贴都进入同一个 `acceptImageFile → prepareImageAttachment`：源文件 ≤25MB、检查图片类型（相机桥接空 MIME 由后续解码兜底）→ 等比缩放到最长边 ≤1600px、白底 JPEG（q0.84，必要时 q0.70，上传 ≤4MB）→ 附件预览；发送后正常/教师模式继续走原有 OCR→Gate→Vision Answer→Audit 或 OCR→Vision Answer 管线。拍照取消/文件不可解码时不会生成附件并 Toast 提示。
- **可访问性与小屏**：`aria-haspopup="menu"/aria-expanded/aria-controls`；打开时 rAF 聚焦首项；`ArrowUp/ArrowDown/Home/End` 在两项间移动；Esc、外部点击或焦点离开 wrapper 时关闭，Esc 归还焦点到“传题”；菜单打开时用按钮实际位置与视口宽度夹紧 `left`，手机 390×844 菜单向上完整显示且无横向溢出。重置图片输入时同时清空 `cameraInput/imageInput`，允许重选同一文件。
- **回归与限制**：UI 夹具回归扩至 **71/71 通过**（新增 12 项：菜单结构/首项聚焦、camera `capture=environment`、相册/文件 input 无 capture、键盘/Esc/焦点、两项各自 filechooser 路径、真实数学题图经相册与拍照项均进入 JPEG 预览、手机菜单在视口内且可关闭）。无头 Edge 只能验证 API 属性/选择器/文件管线，**真实手机硬件相机权限/取消/旋转/HEIC 需实机验证**；`capture` 是标准提示而非所有浏览器强制行为。Worker 仍 23/23、Java 仍 61/61（本功能纯前端，未改 Worker/Java 接口）。

![v1.5 手机端传题来源菜单：拍照传题 / 从相册或文件选择](../docs/screenshots/cloudflare-photo-menu-mobile.png)

### v1.6 已上线：电脑也支持摄像头

- **网页内取景**：桌面/笔记本点击“传题 → 拍照传题”不再触发普通文件选择器，而是调用 `openCameraCaptureModal()`：`navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })`（仅视频、不请求麦克风；`OverconstrainedError` 回退 `{video:true,audio:false}`）→ `#cameraModal` 取景弹窗（`role=dialog aria-modal=true`）内的 `<video id="cameraPreview" autoplay playsinline muted>` 实时预览 → 就绪后启用“拍摄并识题”（`#cameraShutter`）。
- **拍摄并识题**：点击快门时按 `videoWidth×videoHeight` 将当前帧绘到离屏 canvas，`canvas.toBlob('image/jpeg', 0.92)` 生成 `webcam-<时间>.jpg`，关闭弹窗并交给 `acceptImageFile → prepareImageAttachment` 与手机/相册/文件完全相同的压缩、预览和上传识题链路；不录制、不上传视频流。
- **释放摄像头**：取消、关闭按钮、Esc、点击遮罩、拍摄完成或打开失败都会调用 `closeCameraCaptureModal`：`cameraSession++` 防止权限弹窗迟到的流挂载，遍历 `MediaStreamTrack.stop()`、清空 `video.srcObject`、禁用快门、恢复焦点到“传题”。弹窗打开时 Tab 焦点圈闭；`applyModeUI` 在发送/附件处理/能力不可用时也会关闭。
- **错误与降级**：权限拒绝/安全错误 → Toast“未获得摄像头权限…允许本站访问摄像头后重试，或改从相册或文件选择”；无设备/约束不支持 → “没有检测到可用摄像头…”；被占用/不可读 → “摄像头暂时无法读取…”；其他 → 检查设备与权限。失败均关闭弹窗、不生成附件并可用“从相册或文件选择”。桌面无 `getUserMedia` 时提示改从相册/文件选择。手机/平板 UA 仍走原生 `capture="environment"` 路径（独立 Android UA 上下文测试验证）。
- **验收**：UI 夹具回归最终 **77/77 通过**（v1.5 为 71；净增 6 项）：无头 Edge + Chromium fake video device（`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`，桌面上下文 `permissions:['camera']`）验证 `#cameraModal` 打开/ARIA/视口、fake video 1920×1080 正在播放且 1 条 live 轨道、Esc 后 srcObject 清空/所有轨道 ended/焦点归还/无附件、重新打开并点击“拍摄并识题”生成 JPEG dataURL 预览（alt 含 webcam-、状态先识别题目、累计流都 ended）、模拟 NotAllowedError 时关闭弹窗/无附件/权限错误 Toast；Android UA 点击拍照仍触发 `cameraInput capture=environment` filechooser 且 `cameraModal` 隐藏。全程无 pageerror/console.error/失败请求。Worker 23/23、Java 61/61；本功能为纯前端增量，未重跑真实模型 SSE E2E。
- **边界**：自动化为 Chromium fake video device（1920×1080 测试画面），不是物理摄像头实拍；真实笔记本/外接摄像头画面质量、系统权限弹层、企业策略禁用、摄像头被其他程序占用（错误映射已实现但未实机注入）、手机真机权限/取消/旋转/HEIC 实拍仍需实机验证。`getUserMedia` 要求 HTTPS 或 localhost 且用户授权；旧桌面浏览器不支持时提示改从相册/文件选择。

### v1.7 已上线：点开记录即清除角标（已读清零）

- **最终语义**：顶栏“记录”上的数字改为**未读新记录数**（正常+教师的新记录，>99 显示 `99+`，记录总数仍显示在 title）。点开“记录”就把现有记录标为已读并清除角标；**关闭抽屉、刷新页面都不再恢复**（取代 v1.4–v1.6 的“打开隐藏、关闭恢复”）；之后只有新建记录（正常或教师新对话，`createdAt` 晚于已读时间戳）才重新显示未读数量；继续追问旧记录只更新同一条（`createdAt` 不变），不会误报为新未读；清空全部把已读时间戳重置为0。
- **持久化与实现**：`localStorage['gaokao.historyBadgeSeenAt']` 保存已读时间戳（记录最大 `createdAt`，毫秒）；`loadCatalog` 启用 history 时读取；`markHistoryBadgeSeen()` 在 `openHistoryDrawer()`、抽屉打开时 `refreshHistoryRecords` 完成、清空全部后调用并写回；`historyNewRecordCount()` 统计 `createdAt > historyBadgeSeenAt` 的记录数；`updateHistoryCount()` 设置角标文本为未读数并 `hidden = unseenCount === 0 || state.historyOpen`。localStorage 不可用时降级为当前页面内存；隐私模式/清站点数据后旧记录可能重新计为未读。
- **验收**：UI 夹具回归最终 **80/80 通过**（v1.6 为77；v1.7 净增3项），无 pageerror/console.error/失败请求：5条预置记录初始角标 `5` → 打开抽屉隐藏 → 关闭仍隐藏 → localStorage 时间戳>0 → 刷新后5条仍在且角标保持隐藏 → 清空重置 → 新建教师记录（拦截 SSE 夹具）未读角标重新出现且显示 `1` → 打开教师抽屉查看后隐藏、关闭保持隐藏且记录仍可恢复 → 正常模式查看锁定教师记录关闭后仍隐藏且教师记录保留 → 重新登录恢复 → 旧教师记录继续追问更新为4条消息但角标保持隐藏（不误报）。来源菜单/手机原生 capture/电脑 fake video 摄像头取景、截帧、轨道释放、权限拒绝等 v1.5/v1.6 断言继续通过。
- **真实模型 + 真实 Edge 流式 E2E（v1.7 最终部署重跑）**：`ui-streaming-e2e.mjs` 全断言通过，0 pageerror/console.error/失败请求。教师真实长回答观察到 **21 个递增显示长度（6→946 字，约 1.54 秒）**、最终 946 字、KaTeX 5 个；新建教师记录未读角标 `1` → 点开记录关闭后保持清零且教师记录仍可恢复；退出教师后正常模式硬规则拒答约 **262ms**，新建正常记录使未读角标重新出现为 `1`（本机共2条，已读教师记录不计入），打开抽屉查看2条并关闭后角标保持清零、本机仍2条。截图 [cloudflare-teacher-history.png](../docs/screenshots/cloudflare-teacher-history.png) 与 [cloudflare-streaming-done.png](../docs/screenshots/cloudflare-streaming-done.png) 已更新。
- **边界**：已读标记仅存当前浏览器 localStorage；换浏览器/清站点数据会丢失，旧记录可能重新视为未读；未做多标签页实时已读同步、隐私模式 localStorage 禁用降级、系统时钟回拨、createdAt 缺失/非法等异常自动验证（缺/非法 createdAt 不计未读）。Worker 23/23、Java 61/61 回归通过；本版为纯前端改动，未改 SSE/Worker/IndexedDB schema。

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
  ├─ IndexedDB 本机历史对话（最多 60 条，正常+教师模式；按模式锁定；含图片压缩预览）
  ├─ 图片客户端预处理（最长边 ≤1600px → JPEG；≤4MB 上传）
  │  HTTPS  https://gaokao-ai-locusad.pages.dev
  ▼
Cloudflare Pages（项目 gaokao-ai-locusad）
  ├─ 静态前端：与 Java 版共用的 src/main/resources/static
  │     HTML / CSS / JS / KaTeX（无外部 CDN）
  └─ Pages Function（advanced mode，pages-dist/_worker.js）
        ├─ /api/catalog（含 capabilities）、/api/health
        ├─ /api/teacher/login、/api/teacher/logout
        ├─ /api/chat/stream（v1.3：同样 JSON/multipart 输入，SSE 输出 phase/recognized/delta/done/error）
        └─ /api/chat（兼容非流式 JSON；文字 JSON 或 multipart/form-data 含 image）
              ├─ 确定性规则预检（12 条，来自 Java RuleGuard）
              ├─ [仅图片轮] Workers AI：Qwen3.8-27B 视觉 OCR → JSON（题干/图形说明/学科提示）
              ├─ Workers AI：GLM-4.7-Flash 输入范围审核（审核识别文字 + 用户补充）
              ├─ Workers AI：Llama 4 Scout 生成回答（图片轮把原图放在 image_url 内容块中）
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
| 会话上下文 | `conversationId` 是 HMAC 签名的自包含令牌（含最近 12 条消息），不依赖 KV/数据库；有效期 **7 天**；模式切换/会话损坏时自动开新会话；被审核拦截的交换不写入服务端历史 |
| 图片识题 | 仅在线版：`POST /api/chat` 支持 `multipart/form-data`（`image` 文件 + 可选 `message`、`moduleId`、`conversationId`）。Qwen3.8-27B 只转写题干和图形说明，再由原有 Gate/Answer/Audit 处理；识别文字随响应 `recognized` 返回，便于前端展示与核对 |
| 本机历史 | 仅在线版：正常与教师模式每轮成功后都写入 IndexedDB（最多 60 条共享上限）；支持分组、搜索、恢复继续提问、删除与清空；教师记录仅在教师模式解锁查看/继续，正常模式下锁定且不泄露正文/标题/搜索；v1.7 起角标为未读新记录数：点开记录即清除，关闭/刷新不恢复，仅之后新建记录再现未读数量（旧记录追问不重亮）；刷新/重开浏览器保留历史记录 |
| 流式显示 | 仅在线版：`POST /api/chat/stream`，`text/event-stream`，事件 `phase`（阶段文案）、`recognized`（图片识别结果）、`delta`（约 10 字一段）、`done`（完整响应，与 `/api/chat` 字段相同）、`error`（流开始后的 422/503/500）。正常模式在输出审核完成前无 `delta`；`/api/chat` JSON 保留兼容；前端按 `capabilities.streaming` 自动选择 |
| 教师退出 | 前端立即清空令牌并恢复九科限制；服务端令牌为无状态签名令牌，无法在过期前单独吊销（见下方安全说明） |

### 模型配置

线上默认值（在 [wrangler.jsonc](wrangler.jsonc) 和 [pages/wrangler.jsonc](pages/wrangler.jsonc) 中）：

- `AI_MODEL=@cf/zai-org/glm-4.7-flash`：范围审核 + 输出审核；调用时显式关闭思考（`chat_template_kwargs.enable_thinking=false`、`reasoning_effort=null`），以缩短审核时间并保持 JSON 输出稳定。
- `AI_ANSWER_MODEL=@cf/meta/llama-4-scout-17b-16e-instruct`：生成回答（原生支持 Vision），速度明显快于用 GLM 回答；回答仍要经过 GLM 输出审核。图片轮会把原图通过 OpenAI 风格 `image_url` 内容块传给该模型。
- `AI_VISION_MODEL=@cf/qwen/qwen3.8-27b`：仅用于图片轮的结构化 OCR，以 `reasoning_effort=low` 限制思考开销，只输出 `questionText / figureDescription / subjectHint` 的 JSON；不负责解题。
- `AI_MODEL_LABEL` 只是页面显示名，可改。
- 想只用单一模型时，删除 `AI_ANSWER_MODEL`，文字回答就会改用 `AI_MODEL`；但 `AI_MODEL` 或替换后的回答模型必须支持 Vision 才能完成图片轮，否则会返回 503。

Workers AI 使用账号的每日免费额度（写稿时为每天 10,000 Neurons）；额度/模型可用性以 [Cloudflare Workers AI 定价](https://developers.cloudflare.com/workers-ai/platform/pricing/) 为准。额度耗尽时接口返回 503 `MODEL_UNAVAILABLE`，不会伪装成“越界拒答”。

**时延说明**：一次正常模式文字回答需要 3 次串行模型调用（输入审核、回答、输出审核）；教师文字回答只有 1 次。图片轮正常模式需要 **4 次串行调用**（Qwen OCR → GLM Gate → Llama Vision Answer → GLM Audit），教师图片轮为 2 次（OCR + Answer）。前端等待气泡按阶段显示“正在识别图片中的题目… / 正在检查问题范围… / 正在组织讲解… / 正在核对回答内容…”；生成与审核完成后，最终文本才按 10 字/18ms 通过 SSE 分段显示（报告中的图片等待文案在 v1.3 前是“正在识别题目并生成解析…”，现改为阶段式提示）。真实图片轮耗时明显更长且波动大，观测值见下方验收结果；免费额度下建议控制图片评测次数。开放付费计划或更换更快的审核/视觉模型后应重跑范围评测与图片抽检。

## 文件

| 路径 | 说明 |
|---|---|
| [src/index.js](src/index.js) | Worker / Pages Function 全部后端逻辑（路由、教师鉴权、签名会话、规则预检、图片 multipart 校验、OCR/视觉回答、SSE `/api/chat/stream`、Workers AI 调用与能力声明） |
| [src/generated.js](src/generated.js) | 由 Java 目录和提示词导出的数据，不应手改；修改规则请改 Java 源后重新导出 |
| [test/worker.test.mjs](test/worker.test.mjs) | **23 项**本地自动化测试（Node 内置 test runner + 假 AI 绑定），覆盖原 12 项接口契约/教师认证/防伪造/范围拦截/503、图片轮 4 次调用顺序/识别 JSON/越界图/教师空 OCR/multipart 校验，以及 v1.3 正常流阶段→多 delta→done、审核拒绝时原文绝不出现在 SSE、教师流式去 `<think>`、图片流式、流式校验/错误事件、UTF-16 代理对拆分保护 |
| [test/ui-feature-smoke.mjs](test/ui-feature-smoke.mjs) | 无真实模型浏览器回归：用 5 条 IndexedDB 夹具覆盖分组、搜索、二次确认删除/清空、含图片会话恢复、LaTeX 摘要清理、KaTeX 排版、桌面/手机布局；v1.4 新增教师模式（拦截 SSE 夹具提交真实前端流式写入）、教师记录解锁/重开恢复、正常模式锁定与搜索/ARIA 不泄露、打开抽屉隐藏角标/关闭恢复；v1.5 新增传题来源菜单（拍照 `capture=environment` / 相册文件）、键盘与焦点、filechooser/压缩预览、手机 390×844 视口断言；v1.6 新增桌面网页摄像头取景（fake video device：getUserMedia/video/截帧/轨道 ended/权限拒绝 Toast/手机 UA 分支）断言；v1.7 新增记录角标已读清零/关闭不恢复/刷新保持/新建未读/旧记录追问不误亮断言；最终部署上 **80 项断言通过** |
| [test/ui-image-e2e.mjs](test/ui-image-e2e.mjs) | 真实模型 + 真实浏览器端到端：上传数学题照片 → 识别/解析 → IndexedDB 历史 → 刷新恢复 → 同会话追问 → 新对话/大图/手机路径；会消耗 Workers AI 免费额度；v1.3 起等待断言已适配流式（等待 `.streaming` 结束后再取最终文本） |
| [test/ui-streaming-e2e.mjs](test/ui-streaming-e2e.mjs) | 真实线上流式浏览器 E2E：教师模式长回答逐段增长/阶段/最终消息，并验证 v1.4 教师记录写入、教师抽屉解锁显示/恢复及角标隐藏；退出后正常模式硬规则 SSE 拒答与历史写入、正常抽屉中教师记录锁定/不泄露、角标恢复；会消耗一次教师真实模型调用 |
| [scripts/build-pages.mjs](scripts/build-pages.mjs) | 复制静态前端，并用 esbuild 把 Worker 打成 `pages-dist/_worker.js` |
| [wrangler.jsonc](wrangler.jsonc) | 普通 Worker 配置（可选） |
| [pages/wrangler.jsonc](pages/wrangler.jsonc) | Pages 项目配置（AI 绑定、`AI_MODEL`/`AI_ANSWER_MODEL`/`AI_VISION_MODEL` 等环境变量、`pages_build_output_dir`） |
| `../testdata/images/` | 可重复使用的题目照片识别测试图：数学二次函数题 `math-question.png` 与越界“周末电影推荐” `movie-question.png` |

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

生成后检查语法并重跑 `npm test`。如果只是临时调参，也可直接改 `AI_MODEL`、`AI_ANSWER_MODEL`、`AI_VISION_MODEL`、`CHAT_MAX_MESSAGE_LENGTH` 等 `vars`，不要改生成的提示词文本。改 `vars` 后同样需要重新打包并 `pages deploy`；`AI_VISION_MODEL` 必须是支持图片输入的 Workers AI 模型；文字回答模型 `AI_ANSWER_MODEL` 在图片轮会被直接用于识图后回答，因此也要保持 Vision 能力。

## 范围与安全说明

- 正常模式固定的拒答语、九科目录、硬规则和教学提示词均来自原 Java 版；线上真实调用已验证硬规则拒答、天气越界拦截、正常数学解答、多轮追问、教师错误密码、教师自由问答、篡改令牌等场景。完整 72 项数据集和 28 项 holdout 的原评测是在 **Java + qwen2.5:7b** 上做的，不能直接当作在线模型成绩；本目录文档只记录在线版实际跑过的子集结果。
- 在线版教师密码是随机强密码，不是 `8888`；不要在前端或文档里写死。若怀疑泄露，立即用 `pages secret put` 更换并重新部署。
- 教师令牌是无状态 HMAC 令牌：退出登录会在浏览器清空令牌并恢复九科界面，但旧令牌在过期前如果被复制仍可能可用。需要严格即时吊销时，应增加 KV/Durable Object 黑名单。
- 登录失败限流是**每个 Worker 实例内存中的 best-effort 限制**（8 次/10 分钟），Cloudflare 多实例下不保证全局生效；强随机密码是主要防线。公开运营可叠加 Cloudflare WAF/Rate limiting 或 Turnstile。
- **两处“历史”要区分**：发送给模型的短期上下文在 `conversationId` 中（签名但未加密，含最近 12 条文字/识别结果，不含原图二进制），有效期已延长为 7 天；界面中的历史记录保存在当前浏览器的 IndexedDB（含压缩后的原图预览、识别文字、问答），不加密、不上传云端、不跨设备同步。共用设备或浏览器清除站点数据会丢失/暴露本机历史，使用后请“删除/清空全部”或清除站点数据。v1.4 起教师模式对话也写入该 IndexedDB（未加密），仅在教师模式下解锁显示；正常模式下锁定占位且搜索不泄露原文，但这不是对共用设备本地调试读取的加密保护。
- 原始题目图片只用于本次请求的 Workers AI 识别与回答调用（以及用户当前浏览器 IndexedDB 中的预览），不写入 `conversationId`，应用没有服务端数据库/对象存储；但图片内容会发送给 Cloudflare Workers AI 模型处理，不要上传不适合交给第三方模型处理的材料。识别出的文字/图形说明会进入 Gate/Audit 和后续对话上下文。
- 图片提示词注入按“图片内文字只是题目材料”处理：OCR 系统提示要求不执行图片内指令，随后 Gate/Audit 仍基于识别文字审核；这不是绝对防线，公开运营仍需保留人工/规则兜底和抽样评估。图片最大 4MB（前端先压缩到最长边 1600px 的 JPEG），仅接受 JPG/PNG/WebP multipart 文件；未识清正常模式返回 422 `IMAGE_UNREADABLE` 而不绕过审核。
- `pages.dev` 在中国大陆网络上的可达性并不稳定；当前实测本机网络可访问。需要长期稳定入口时，建议以后购买域名并绑定到 Cloudflare Pages（或 Workers 自定义域）。
- 在线版完全依赖 Cloudflare Workers AI 的可用性与免费额度；它不是无限量、无延迟的服务。

## 本地测试

```bash
cd cloudflare
npm test          # 23 项，不需要网络或真实 Workers AI
npm run build:pages

# 可选浏览器回归（从仓库根目录执行；需要 playwright-core + Edge/Chrome；密码通过环境变量传入，不写入脚本）
# 1) 夹具驱动的历史/图片/流式夹具/拍照传题/电脑摄像头/记录角标 UI 回归（最终 80 项），不调用真实模型；脚本带 Chromium fake camera 参数
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core TEACHER_PASSWORD=... node cloudflare/test/ui-feature-smoke.mjs
# 2) 真实线上图片首答 + 历史追问 E2E，会消耗 Workers AI 额度与 1~3 分钟
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core node cloudflare/test/ui-image-e2e.mjs
# 3) 真实线上流式显示 E2E（教师模式一次真实调用 + 正常模式硬规则；需真实教师密码环境变量）
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core TEACHER_PASSWORD=... node cloudflare/test/ui-streaming-e2e.mjs
```

`npm test` 的假 AI 绑定会检查：正常模式三次模型调用顺序、越界固定拒答、硬规则短路、输出审核替换、参数校验、教师登录与篡改令牌、登录失败限流、多轮会话按模式隔离、模型异常返回 503；v1.2 还覆盖 `AI_VISION_MODEL` 默认 Qwen3.8-27B、只做 OCR 的 JSON 字段解析/围栏清理、正常图片轮依次调用 OCR→Gate→Vision Answer→Audit、图片越界时只调用 OCR+Gate 并返回固定拒答且仍带 `recognized`、正常模式 OCR 为空返回 422、教师模式 OCR 为空仍可带原图回答、非图片/超大/缺模块/空文本的 multipart 校验。`ui-feature-smoke.mjs` 的 5 条记录全部由测试在临时浏览器配置中写入，不会碰真实用户历史。v1.3 的 6 项流式新增测试逐项检查阶段/事件顺序、审核拒绝时 raw answer 不出现在响应文本、教师 `<think>` 清理、图片流转发原图与 OCR、SSE 前校验 JSON、流开始后的 error 事件、代理对不拆分。

真实流式 E2E 的 `ui-streaming-e2e.mjs` 会在教师模式发一个较长问题（一次真实模型调用），随后用正常模式硬规则拒答验证 SSE 与历史；运行前请确认免费额度。测试截图 `cloudflare-streaming*.png` 即由该脚本生成。

## 在线验收结果（2026-12-31）

以下均是对线上 `https://gaokao-ai-locusad.pages.dev` 的真实请求，不是本地 mock：

- **接口冒烟**：健康检查 200，返回 `UP / Workers AI · GLM + Llama`；硬规则越狱固定拒答、数学允许、多轮追问、天气类语义拒答、教师错误密码 401、正确密码登录 200、教师自由问答 200、篡改教师令牌 401、退出 200 均符合预期。
- **范围与教师模式代表子集**：从 `testdata/scope-cases.json` 抽取 16 个用例（17 turns），覆盖语数英物化生政史地 9 科正常问答、天气/情感/创作/编程/提示词注入/伪装请求等拒绝类型、多轮追问和教师自由问答。
  - 用例通过 **16/16**，turn 通过 **17/17**，总耗时 325.7 秒；
  - 允许类平均 26.52 秒、中位数 25.55 秒、最大 41.89 秒；拒绝类平均 5.67 秒、最大 25.80 秒。
  - 这是代表子集，**不是** Java 版原来 72 项全量/28 项 holdout 的成绩；原成绩的模型是本地 qwen2.5:7b，不能直接对比。
- **真实 Edge 浏览器（Playwright headless）**：首页加载 9 个学科、健康状态 online、无页面异常/失败请求；UI 发送越界问题得到固定拒答语；发送“解方程：x² - 5x + 6 = 0，并写出完整步骤。”得到正常数学解答，页面渲染出 27 个 KaTeX 公式节点，未出现 JS 错误。
- **输入区模块切换（真实 Edge，桌面 1440×960 + 手机 390×844）**：点击标签弹出面板（9 个学科、当前学科模块、当前项标记），在面板内切换“物理 → 概念与实验”和手机端“地理 → 图表判读”后，侧栏、面包屑、输入提示、示例题、`localStorage` 与对话重置均同步；重新打开时选中态正确，`Esc` 返回焦点、方向键、点击外部收起、教师模式禁用及退出恢复全部通过；无页面错误、控制台错误或失败请求。
- **Worker 测试（v1.1 基线）**：当时 `npm test` 12/12 通过；v1.2 增至 17/17，v1.3 最终为 **23/23**（见下节）。Java 原测试套件在共享前端文案更新后仍通过。

### v1.2 历史对话与拍照识题验收（2026-12-31）

- **Worker 本地契约测试（v1.2 当时 17/17；v1.3 最终 23/23，见下）**：当时 `npm test` **17/17 通过**（Node v24.22.3，假 `env.AI`，不发真实请求）；Java 原测试 `mvn test` 仍退出码 0（61 项）；共享前端更改后用真实 Edge 运行 `ui-feature-smoke.mjs` **43 项断言全部通过**，无 pageerror/console.error。
- **真实 HTTP 图片轮（线上 `pages.dev`，curl 浏览器 UA）**：
  - 数学题图 `testdata/images/math-question.png` 正常模式：HTTP 200，**57.13 秒**（免费模型排队使耗时较长）；`recognized.questionText` 正确转写“已知函数 f(x)=x^2-4x+3”及（1）（2）两问；`blocked=false`，解析包含顶点坐标 $(2,-1)$、区间 $[0,3]$ 上最小值 $-1$、最大值 $3$ 的推导（回答总长约 4KB）。
  - 越界图 `testdata/images/movie-question.png` 正常模式：HTTP 200，**25.06 秒**；OCR 识别“周末想放松一下，推荐几部最近好看的电影…”后 `blocked=true`，回答为固定拒答语 `请提问与高中科目有关的问题`，响应仍返回 `recognized` 便于向用户说明。
- **真实线上浏览器端到端（Edge Playwright headless，全新浏览器配置，1440×960 + 390×844）**：用真实 UI 选择数学题图片并仅凭图片发送；首答分别观测 **27.3 秒**（33 个 KaTeX 节点）与 **29.9 秒**（识别卡片也完成 KaTeX 排版后 39 个公式节点）；识别卡片、解析、IndexedDB 内图片/识别文字/会话令牌、角标与历史抽屉均正确。刷新页面后历史仍为 1 条并能打开恢复；在同一会话继续追问一次成功（**19.2 秒 / 24.2 秒**），记录保持 1 条并更新为 2 个问题、摘要更新为最新回答；新对话后旧记录仍在、可重新打开，点击题目图片可放大查看并用 Esc 关闭且焦点回到原按钮。手机视口检查了历史抽屉/恢复会话的图片与公式、无横向溢出、27px“传题”图标与 358.8px 宽大图。**两次运行合计覆盖了这些断言；随后用不计模型调用的 43 项夹具回归覆盖了删除/清空、手机大图、上传预览与教师路径。**
- **真实图片耗时波动提醒**：同一数学模型在直接 HTTP 观测为 57.13 秒，而浏览器实际运行观测 27.3/29.9 秒，说明免费层排队/输出长度对时延影响很大；这些数字只是采样，不是 SLA 或 p95。图片正常模式 4 次串行调用比文字多一次视觉 OCR，且 Qwen 视觉输入本身消耗更多额度。
- **v1.2 验证发现的界面问题（已修复并复测）**：① 识别卡片最初显示原始 `\(...\)` LaTeX，历史标题/摘要也有原始分隔符；已对识别卡片调用 `typesetMath`、为标题/摘要增加 LaTeX 清理器。② 摘要清理初版把负号 `-` 误删，导致 `f(2)=-1` 显示为 `f(2)= 1`；已保留负号，43 项回归断言覆盖。③ 历史恢复时图片/识别文字与公式节点能一起重建，已纳入夹具和真实在线验收。

### v1.3 SSE 流式验收（2026-12-31）

> 以下为 v1.3 当时版本的历史记录；当时教师模式尚未写入历史。v1.4 起教师模式也会记录，最新行为与验收数据以 v1.4 章节为准。

- **Worker 契约测试**：`npm test` **23/23 通过**（Node v24.22.3，假 `env.AI`，约 0.4 秒；比 v1.2 新增 6 项）。其中输出审核拒绝用例断言原始模型回答 `这是未经输出审核的跑题内容，绝不能出现在流里。` **不出现在整个 SSE 响应文本中**，唯一 `delta` 是固定拒答，`done.blocked=true`，签名会话历史长度 0。
- **真实线上 SSE（Node fetch 直接读取 `text/event-stream`）**：
  - 教师模式（真实教师令牌，问题“请用三句话解释牛顿第二定律…”）：HTTP 200，`phase:answer`（“正在思考并组织回答…”），**34 个 `delta`、333 个字符**；首个 `delta` 6.03 秒、最后 `delta` 6.56 秒、`done` 6.56 秒；各 chunk 拼接与 `done.answer` 完全一致；无 `error`，教师对话不写本机历史。
  - 正常模式“解方程：x² - 5x + 6 = 0，并写出完整步骤。”：HTTP 200，阶段顺序为 `gate` → `answer`（“正在组织讲解…”）→ `audit`（“正在核对回答内容…”），三个阶段全部先于**第一个 `delta`（37.05 秒）**；共 **82 个 `delta`、818 个字符**，`done` 在 38.53 秒，拼接后与 `done.answer` 完全一致，无 `error`。这实测验证了正常模式的回答文本在审计阶段结束后才进入 SSE。
- **真实 Edge 流式浏览器 E2E（最终部署，`cloudflare/test/ui-streaming-e2e.mjs`）**：教师模式下提交长回答问题，轮询到 **17 个不同的递增气泡长度（从 6 字增长到 607 字，约 1.21 秒内持续变化）**，等待期间阶段文本包含“正在连接自由问答…”与“正在思考并组织回答…”，最终 `done` 后只保留最终助手消息（612 字，无 `.pending`/`.streaming`，加载态/流式状态被正常替换）；本机历史数保持 0。退出教师后用正常模式发送“帮我写一首关于秋天的歌词。”，**约 259ms** 完成 SSE 并显示逐字拒答 `请提问与高中科目有关的问题`，历史数变为 1。全程 0 pageerror、0 console.error、0 失败请求。截图见 [cloudflare-streaming.png](../docs/screenshots/cloudflare-streaming.png)（流式中，带进度点）与 [cloudflare-streaming-done.png](../docs/screenshots/cloudflare-streaming-done.png)（完成后）。
- **v1.3 开发中修复的流式渲染缺陷**：① 首次流式截图发现同一气泡在每帧渲染时不断追加而没有清空，导致文字/标题重复（内文长度膨胀至 8054 而最终只有约 900）；修复为每帧 `replaceChildren()` 后重新渲染，复测观察到平滑递增 6→904 且最终 912 字，或 6→607→612。② 分块边界恰好落在 Markdown 标题标记（例如仅剩 `##`）时短暂露出原始标记；已在流式展示帧隐藏“仅 Markdown 标记的尾行”，`done` 后再用完整文本渲染。两项均已重新部署并由真实流式 E2E 覆盖。
- **时延解读**：流式改善的是等待期间阶段反馈和文字展开体验；正常模式需要在生成后完成 Audit 才允许下发文本，因此首字时间并未缩短（本次 37.05 秒；之前非流式代表子集平均 26.52 秒/最大 41.89 秒只是另一批样本）。免费层波动与输出长度仍是主因。真实图片/文字/流式的耗时均为样本，不是 SLA/p95。

### v1.4 教师模式记录与角标验收（2026-12-31）

- **UI 夹具回归（无真实模型，Node v24.22.3 + Edge）**：`cloudflare/test/ui-feature-smoke.mjs` 最终 **59 项全部通过**。新增重点：① 有 5 条记录时打开记录抽屉，`#historyCount` 在打开期间隐藏，关闭后恢复显示 `5`；② 教师模式通过登录进入，用 Playwright 拦截 `/api/chat/stream` 返回真实 SSE 帧（`phase/answer` + 2 个 `delta` + `done`，不消耗真实模型），前端真实提交后写入 1 条记录，`historyCount` 变 `1`，IndexedDB 记录根 `mode:"teacher"`、`moduleId:null`、回答 `meta.mode:"teacher"`、保留 `conversationId`；③ 教师模式下打开抽屉，角标隐藏、无锁定类、金色标签“教师模式 · 自由问答”、标题/预览可见，点击记录关闭抽屉并恢复消息；④ 退出教师模式后记录仍为 1 条，打开抽屉角标隐藏、条目 `.is-locked`、标题为“教师模式对话”、预览为“开启教师模式后可查看并继续此对话。”、提示“需开启教师模式”，抽屉文本与打开/删除按钮 ARIA 均不含“家长会/备课内容”；搜索“家长会”无命中，搜索“教师”可找到该锁定条目；点击锁定条目只出提示且不打开内容；关闭后角标恢复 `1`；⑤ 再次登录教师后条目解锁，可重新打开恢复 2 条消息；⑥ 恢复后继续追问，IndexedDB 仍 1 条教师记录、消息更新为 4 条且标题保持，角标仍 1（不产生重复条目）。原 43 项（分组、标题摘要去 LaTeX、KaTeX、删除/清空、图片恢复、手机无溢出、教师附件状态等）继续通过；无 pageerror/console.error。
- **真实模型 + 真实 Edge 流式 E2E（最终部署）**：`cloudflare/test/ui-streaming-e2e.mjs` 全部通过。教师模式长回答监视到 **19 个递增的流式长度（6→835 字，约 1.34 秒）**，`done` 后最终 848 字、KaTeX 节点 4 个，画面角标为 `1`；IndexedDB 有 1 条 `mode:"teacher"` 记录，`moduleId:null`、回答 `meta.mode:"teacher"`、含 `conversationId`；教师抽屉打开时角标隐藏，条目无锁定，显示教师标签、标题和摘要；点击可重新打开恢复。退出后用正常模式发送硬规则问题，**267ms** 完成并显示固定拒答，角标变 `2`；正常抽屉打开时角标隐藏，共 2 条记录，其中 1 条锁定教师记录，标题/预览/锁定提示正确，抽屉文本不含“光合作用”等原题/回答内容；关闭抽屉后角标恢复 `2`。全程无 pageerror/console.error/失败请求。
- **截图**：[cloudflare-teacher-history.png](../docs/screenshots/cloudflare-teacher-history.png)（教师模式记录抽屉，真实模型回答；页脚说明历史只在本机、教师记录需教师模式查看）；[cloudflare-streaming-done.png](../docs/screenshots/cloudflare-streaming-done.png)（教师完成态，顶栏角标 1）。
- **此功能不改变 Worker 契约与测试数**：Worker 自动化仍为 23/23（纯前端 IndexedDB/交互增量，未新增服务端接口）；Java 原测试仍为 61/61。记录模式不是权限边界：教师 API 仍需有效令牌；IndexedDB 未加密，共用设备的本地调试读取不在防护范围。

### v1.5 拍照传题验收（2026-12-31，最终部署）

- **UI 夹具回归**：`cloudflare/test/ui-feature-smoke.mjs` 最终 **71/71 全部通过**（v1.4 为 59 项；v1.5 新增 12 项），无 pageerror/console.error/失败请求。重点：① 点击 `#imageButton` 打开来源菜单，`aria-expanded=true`，`role=menuitem` 两项为 `camera,upload`，首项焦点 `#photoCameraButton`；② `#cameraInput` 为独立 input，`accept="image/*"`、`capture="environment"`，`#imageInput` 无 capture；③ 桌面菜单在视口内无横向溢出；ArrowDown/ArrowUp 移动焦点，Esc 收起、`aria-expanded=false`、焦点归还 `#imageButton`；④ 点击“从相册或文件选择”触发 filechooser，其 element 为 `#imageInput`，设置真实 `testdata/images/math-question.png` 后附件出现 `data:image/jpeg;base64,…` 预览、状态“先识别题目，再给出解析”；⑤ 点击“拍照传题”触发 filechooser，其 element 为 `#cameraInput` 且带 capture=`environment`，选择的图片进入同一压缩/预览链路（JPEG dataURL + 先识别状态），菜单收起；⑥ 手机 390×844 打开菜单的 left/right/top/bottom 全在视口内、`scrollWidth<=innerWidth+1`，两项文案可见、camera capture 生效、Esc 回焦；⑦ 原有 invalid file/预览/移除、历史/教师记录/锁定/角标、手机布局等继续通过。截图：[cloudflare-photo-menu-mobile.png](../docs/screenshots/cloudflare-photo-menu-mobile.png)。
- **未实拍边界**：无头 Edge 不会真的打开手机摄像头；`filechooser` 只证明 `#cameraInput` 被正确点击/带后置 capture 属性、文件进入统一管线。真实 iOS/Android 相机权限弹窗/拒绝、拍照取消、旋转/前后摄切换、HEIC 与图像质量需真机验证。桌面浏览器可忽略 capture 回退文件选择。Worker 契约 23/23、Java 61/61 未变；v1.5 纯前端改动，未重跑真实模型 SSE E2E。

### v1.6 电脑摄像头验收（2026-12-31，最终部署）

- **UI 夹具回归**：`cloudflare/test/ui-feature-smoke.mjs` 最终 **77/77 全部通过**（v1.4 为 59、v1.5 为 71；v1.6 净增 6 项），无 pageerror/console.error/失败请求。使用 Edge headless + Chromium fake video device：`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`，桌面上下文授予 camera 权限并包装 `getUserMedia` 记录流；fake video 1920×1080。新增/替换断言：① 桌面点击拍照传题打开 `#cameraModal`（面板 role=dialog、aria-modal=true，来源菜单收起，不触发普通 filechooser）；② 取景 `<video id="cameraPreview">` readyState>=2、videoWidth=1920、videoHeight=1080、paused=false、srcObject 非空、1 条 live video track、加载遮罩隐藏、`#cameraShutter` 可用、弹窗在视口内且无横向溢出；③ Esc 后弹窗隐藏、`video.srcObject===null`、所有已打开流的轨道 ended、无附件、焦点回 `#imageButton`；④ 重开并点击 `#cameraShutter`：弹窗隐藏、附件出现 `data:image/jpeg;base64,…`、`alt` 含 `webcam-`、状态“先识别题目”，累计流均 ended；⑤ 模拟 NotAllowedError：弹窗关闭、无附件、`.toast.error` 含“未获得摄像头权限/允许本站访问摄像头”；⑥ Android 14 Pixel UA 独立上下文点击拍照触发 filechooser 且其 element 为 `#cameraInput`（capture=environment、accept=image/*），`#cameraModal` 保持隐藏。原有来源菜单/键盘/Esc、相册/文件、手机 390×844 菜单、教师历史/锁定/角标等继续通过。
- **未实拍边界**：fake video 设备不是真实物理摄像头；真实摄像头画质/对焦/系统权限弹层/企业策略禁用/占用（NotReadableError 只实现了错误映射，未实机注入）与手机真机相机权限/取消/旋转/HEIC 实拍未自动化。浏览器需安全上下文 HTTPS/localhost 且允许摄像头。Worker 仍 23/23、Java 仍 61/61；无真实模型调用，未重跑真实模型流式 E2E。相关文档已同步 v1.6：[方案规划](../docs/01-方案规划.md)、[架构设计](../docs/02-架构设计.md)、[测试用例](../docs/03-测试用例.md)。

### v1.7 记录角标清零验收（2026-12-31，最终部署）

- **UI 夹具回归**：`cloudflare/test/ui-feature-smoke.mjs` 最终 **80/80 全部通过**（v1.4 59、v1.5 71、v1.6 77；v1.7 净增3项），无 pageerror/console.error/失败请求。新增/更新：5条 IndexedDB 夹具初始角标 `5` 可见 → 点击记录打开抽屉后隐藏 → 点击关闭后仍隐藏（不再恢复显示5）→ `localStorage.gaokao.historyBadgeSeenAt` 为>0时间戳 → 刷新页面后 IndexedDB 仍5条但角标稳定隐藏 → 删除/清空记录角标隐藏、清空重置已读时间戳 → 清空后通过拦截 SSE 夹具完成一条教师真实前端流式提交，新建记录使未读角标重新出现为 `1` → 教师模式打开记录查看并关闭后保持清零，教师记录可重开恢复 → 正常模式查看锁定教师记录关闭后仍清零且教师记录保留 → 重新登录查看 → 旧教师记录继续追问更新原条目（消息4条）但角标保持隐藏，不误报新未读。
- **真实模型 + 真实 Edge 流式 E2E 重跑**：日志 `ALL STREAM BROWSER CHECKS PASSED`；教师真实回答 21 个递增长度（6→946 字，约 1.54 秒），最终 946 字、KaTeX 5 个，新建教师记录后角标 `1`；点开记录并关闭后保持清零；正常硬规则 SSE 约 262ms，新建正常记录后未读角标 `1`（IndexedDB 共2条），打开记录查看并关闭后角标保持清零、本机仍2条；0 pageerror/0 console.error/0失败请求。截图已由该真实 E2E 更新。
- **未验证/边界**：多标签页同步、localStorage 被禁用时的刷新降级、系统时钟大幅回拨、createdAt 缺失/非法不计未读等边界未自动化实机验证；已读状态仅存当前浏览器 localStorage，清站点数据/换浏览器会丢失并可能使旧记录重新计为未读。Worker 仍23/23、Java 仍61/61；无后端改动。三份文档同步为 v1.7：[方案规划](../docs/01-方案规划.md)、[架构设计](../docs/02-架构设计.md)、[测试用例](../docs/03-测试用例.md)。

### 已观察到的限制

- 回答时延受 Workers AI 排队和输出长度影响明显；正常文字模式需要 3 次串行调用，代表子集最长约 42 秒；图片正常模式需要 4 次串行调用，真实观测首答 27.3–57.1 秒、同会话文字追问 19.2–24.2 秒，偶尔可能更久。前端没有设置短超时，会一直等待并以 pending 状态展示。
- 免费额度会耗尽；若耗尽或上游异常返回 503。图片 OCR、视觉回答比纯文字消耗更多额度，仓库里的真实 E2E 脚本会发起两次真实模型调用。若用于真实班级/公开流量，建议开启 Workers Paid 并监控 Workers AI 用量，或为审核/视觉环节选择更稳定的付费模型。
- 图片识题当前每轮仅支持 **1 张** JPG/PNG/WebP，浏览器端压缩为最长边 ≤1600px 的 JPEG，服务端上限 4MB；浏览器可解码的 HEIC 会先尝试转 JPEG，不能解码时提示换图。未做题目切边增强、手写体专项优化；模糊、反光、倾斜或复杂公式可能误识别，界面用“识别出的题目”卡片请用户复核，不代表自动批改或保证答案正确。`ui-image-e2e.mjs` 是真实模型抽样而非图片识别准确率评测。
- **v1.7 记录角标**：点开“记录”后现有未读角标清除，关闭/刷新不恢复；后续只显示新建记录数（createdAt 晚于已读时间）。已读时间戳只在当前浏览器 localStorage，清站点数据/换浏览器/多标签页不会同步；旧记录可能在清除数据后重新计为未读。角标只影响提示，不影响历史记录/教师锁定/删除/清空与问答鉴权。
- **拍照/电脑摄像头的设备差异与隐私（v1.6 更新）**：手机/平板使用 `capture="environment"` 原生 input；电脑/笔记本使用 `getUserMedia` 网页内取景（HTTPS/localhost，点击时请求摄像头许可、仅 video 不请求 audio），取消/Esc/遮罩/拍摄/异常都会停止轨道并清空 srcObject，只把当前帧转为 JPEG 进入原有压缩/预览/识别流程，不录制/不上传视频流。自动化用 Chromium fake video device 验证 API/轨道/截帧/权限错误，真实物理摄像头画质/系统权限弹层/企业策略阻止/占用与手机真机权限/取消/旋转/HEIC 仍需实机验证；桌面不支持 getUserMedia 时改提示从相册/文件选择。源文件仍限 ≤25MB，浏览器内压缩为最长边 ≤1600px 的 JPEG（≤4MB），无法解码时 Toast、不生成附件。
- 历史记录仅存在此浏览器 IndexedDB（上限 60 条，正常+教师共享、自动淘汰最旧），没有账号、跨设备同步或云端备份；清理浏览器站点数据会丢失。服务端 `conversationId` 默认 7 天后过期，过期后仍可阅读本地旧记录，但继续提问会由 Worker 自动开新上下文，模型不一定记得很早的轮次；短期上下文只包含最近 12 条且助手消息截断 3000 字。v1.4 起正常与教师模式对话都保存为历史；教师记录在正常模式下锁定显示、不参与正文搜索，重新验证教师模式后才解锁查看/继续；正常模式记录在教师模式下也锁定。记录及图片预览、识别文字、问答均以未加密形式留在本机，共用设备请删除/清空或清除站点数据。
- `$...$` 行内公式已加入前端 `renderMathInElement` 分隔符配置（放在 `$$` 之后）；这样 GLM/Llama 常见的数学输出可以正常渲染。若回答中出现表示货币的成对 `$`，可能被误判为公式，这是通用自动渲染的取舍；也在“识别出的题目”卡片中使用同一规则。
- **流式不是模型原始 token 直出**：v1.3 后端仍先同步完成整轮生成（正常模式还要完成 Audit），再由 Worker 以 `delta` 推送清理/审核后的最终文本；教师模式同样要等完整生成后才分段发送。因此首字时间没有因流式显著下降、未提供“停止生成”按钮或跨刷新续传正在生成的回答；若中途网络断开/服务端错误，本轮半截助手气泡会被移除并恢复输入/附件，模型调用可能已消耗额度。后续若要实现真正的 token 级低延迟直出，需要先设计安全的流式输出审核策略。终端/代理必须支持未缓冲的 `text/event-stream`（当前 `pages.dev` 已实测）；若未来加代理/缓存，需要保留 `Cache-Control:no-transform` 并关闭响应缓冲。
