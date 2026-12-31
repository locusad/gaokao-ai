/**
 * v1.2 历史对话 / 图片交互界面回归（不调用真实模型）。
 *
 * 该脚本在全新的无头 Edge 浏览器配置中运行：用 IndexedDB 写入 5 条测试夹具历史，
 * 验证分组、搜索、二次确认删除、清空、恢复含图片会话、KaTeX 排版、手机布局、
 * v1.4：教师模式记录写入本机历史、教师模式下可查看/恢复教师记录；正常模式只能看到锁定的教师记录；
 * v1.7：点开“记录”即把现有记录标为已读并清除数量角标，关闭/刷新后不恢复；只有之后新建记录才重新显示未读数量；
 * 继续追问旧记录不重新亮角标；附件状态切换。
 * v1.5：传题来源菜单（手机拍照使用 capture=environment 的后置摄像头 input / 相册或文件），
 * 键盘导航与 Esc/焦点归还，真实手机视口菜单不溢出并生成截图。
 * v1.6：电脑端点击拍照传题使用网页内摄像头预览（getUserMedia + video + 拍摄 canvas → JPEG），
 * 验证假摄像头取景、拍摄并识题进入压缩预览、取消/Esc 停止轨道、权限拒绝 Toast、手机 UA 仍走原生后置摄像头 input。不会改动真实用户浏览器里的历史记录。
 *
 * 用法（在仓库根目录，Node.js 24+，另需 playwright-core 与本机 Edge/Chrome）：
 *   TEACHER_PASSWORD=... PLAYWRIGHT_CORE_PATH=C:/path/to/playwright-core \
 *   node cloudflare/test/ui-feature-smoke.mjs
 * 可选：BASE_URL、SCREENSHOT_DIR（默认 docs/screenshots）、EDGE_PATH。
 * 若只验证布局而不跑教师登录，仍需提供测试用 TEACHER_PASSWORD 环境变量。
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');

const base = process.env.BASE_URL || 'https://gaokao-ai-locusad.pages.dev/';
const screenshots = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const edgePath = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const imagePath = 'testdata/images/math-question.png';
const password = process.env.TEACHER_PASSWORD || '';
const imageDataUrl = 'data:image/png;base64,' + readFileSync(imagePath).toString('base64');
const checks = [];
function assert(condition, message) {
    if (!condition) throw new Error('ASSERT: ' + message);
    checks.push(message);
    console.log('OK  ' + message);
}
function fixtures() {
    const now = Date.now();
    const recognizedQuestion = '已知函数 \\(f(x)=x^2-4x+3\\)。\n（1）求函数图象的顶点坐标；\n（2）当 \\(x\\in[0,3]\\) 时，求 \\(f(x)\\) 的最小值和最大值。\n请写出必要的推导过程。';
    const answer1 = '二次函数的顶点坐标为 $(2,-1)$，在区间 $[0,3]$ 上最小值为 $-1$，最大值为 $3$。\n\n配方得 $f(x)=(x-2)^2-1$，因此对称轴为 $x=2$。';
    const answer2 = '因为区间 $[0,3]$ 包含对称轴 $x=2$，所以最小值在顶点处取得，为 $f(2)=-1$；最大值在离对称轴更远的端点 $x=0$ 处取得，为 $f(0)=3$。\n\n从图象上看，开口向上的抛物线离对称轴越远，函数值越大。';
    const meta = (subject, module) => ({ mode: 'normal', subjectName: subject, moduleName: module, blocked: false });
    return [
        {
            id: 'fixture-math-image', title: '已知函数 f(x) = x² − 4x + 3…', createdAt: now - 5 * 60 * 1000, updatedAt: now - 5 * 60 * 1000,
            moduleId: 'math-homework', subjectId: 'math', subjectName: '数学', moduleName: '习题解答', conversationId: 'fixture-token',
            messages: [
                { role: 'user', content: '', image: { dataUrl: imageDataUrl, name: 'math-question.png' }, recognized: { questionText: recognizedQuestion, figureDescription: '', subjectHint: '数学' } },
                { role: 'assistant', content: answer1, meta: meta('数学', '习题解答') },
                { role: 'user', content: '第二问的最大值为什么在端点 x = 3 处取得？请用更直观的方式再讲一遍。' },
                { role: 'assistant', content: answer2, meta: meta('数学', '习题解答') },
            ],
        },
        {
            id: 'fixture-physics-newton', title: '牛顿第二定律的适用条件', createdAt: now - 50 * 60 * 1000, updatedAt: now - 50 * 60 * 1000,
            moduleId: 'physics-concept', subjectId: 'physics', subjectName: '物理', moduleName: '概念与公式', conversationId: 'fixture-token-physics',
            messages: [
                { role: 'user', content: '牛顿第二定律适用于哪些情况？' },
                { role: 'assistant', content: '牛顿第二定律适用于惯性参考系中的宏观低速物体，且要求物体质量不变。', meta: meta('物理', '概念与公式') },
            ],
        },
        {
            id: 'fixture-physics-motion', title: '匀变速直线运动的位移公式怎么推导？', createdAt: now - 2 * 60 * 60 * 1000, updatedAt: now - 2 * 60 * 60 * 1000,
            moduleId: 'physics-concept', subjectId: 'physics', subjectName: '物理', moduleName: '概念与公式', conversationId: 'fixture-token-motion',
            messages: [
                { role: 'user', content: '匀变速直线运动的位移公式怎么推导？' },
                { role: 'assistant', content: '利用 v-t 图象的面积推导：位移等于速度图线与时间轴围成的梯形面积，因此 x = v₀t + ½at²。', meta: meta('物理', '概念与公式') },
            ],
        },
        {
            id: 'fixture-chinese', title: '《赤壁赋》中月光的意象赏析', createdAt: now - 26 * 60 * 60 * 1000, updatedAt: now - 26 * 60 * 60 * 1000,
            moduleId: 'chinese-reading', subjectId: 'chinese', subjectName: '语文', moduleName: '阅读鉴赏', conversationId: 'fixture-token-chinese',
            messages: [
                { role: 'user', content: '《赤壁赋》中“月出于东山之上”这一句有什么作用？' },
                { role: 'assistant', content: '这一句点明夜游的时间与环境，渲染空明澄澈的氛围，也为后文主客问答提供了清幽的背景。', meta: meta('语文', '阅读鉴赏') },
            ],
        },
        {
            id: 'fixture-english', title: '英语定语从句如何选择关系代词', createdAt: now - 3 * 86400000, updatedAt: now - 3 * 86400000,
            moduleId: 'english-grammar', subjectId: 'english', subjectName: '英语', moduleName: '语法精讲', conversationId: 'fixture-token-english',
            messages: [
                { role: 'user', content: '定语从句中 that 和 which 怎么选？' },
                { role: 'assistant', content: '先看先行词指人还是指物，再看关系代词在从句中作主语还是宾语，最后注意限制性与非限制性定语从句的区别。', meta: meta('英语', '语法精讲') },
            ],
        },
    ];
}

async function seed(page, records) {
    await page.evaluate(async (items) => {
        const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('gaokao-ai-history', 1);
            request.onupgradeneeded = () => {
                const nextDb = request.result;
                if (!nextDb.objectStoreNames.contains('conversations')) {
                    const store = nextDb.createObjectStore('conversations', { keyPath: 'id' });
                    store.createIndex('updatedAt', 'updatedAt', { unique: false });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        await new Promise((resolve, reject) => {
            const transaction = db.transaction('conversations', 'readwrite');
            for (const item of items) transaction.objectStore('conversations').put(item);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
        db.close();
    }, records);
}

async function readDb(page) {
    return page.evaluate(async () => {
        const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('gaokao-ai-history', 1);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        const records = await new Promise((resolve, reject) => {
            const request = db.transaction('conversations', 'readonly').objectStore('conversations').getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        db.close();
        return records;
    });
}

const browser = await chromium.launch({
    executablePath: edgePath,
    headless: true,
    // Headless Edge has no physical webcam: Chromium's fake video device supplies a deterministic stream.
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const errors = [];
const watch = (page, label) => {
    page.on('pageerror', (error) => errors.push(`${label} pageerror: ${error.message}`));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`${label} console: ${message.text()}`); });
};
const waitReady = (page) => page.waitForFunction(() => (document.getElementById('modelStatus')?.textContent || '').includes('就绪'), { timeout: 40000 });

// ============================== Desktop UI, search, delete, switcher, teacher ==============================
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN', permissions: ['camera'] });
const page = await context.newPage();
watch(page, 'desktop-ui');
await page.goto(base, { waitUntil: 'domcontentloaded' });
await waitReady(page);
await page.screenshot({ path: screenshots + '/cloudflare-home.png' });

await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-empty', { timeout: 5000 });
assert((await page.locator('.history-empty-title').innerText()) === '还没有历史对话', '全新浏览器打开历史抽屉显示引导性空状态');
assert(await page.locator('#historyClear').isDisabled(), '没有历史时清空按钮禁用');
await page.locator('#historyClose').click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });

// Invalid non-image selection is rejected cleanly.
await page.locator('#imageInput').setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
await page.waitForSelector('.toast.error', { timeout: 5000 });
assert((await page.locator('.toast.error').last().innerText()).includes('请选择图片文件'), '选择非图片文件时给出明确错误提示且不生成预览');
assert(await page.locator('#composerAttachment').isHidden(), '非法文件不会进入待发送附件区');

// v1.5: 传题来源菜单 — camera capture input and gallery/file input are separate, accessible choices.
await page.locator('#imageButton').click();
await page.waitForSelector('#photoMenu:not([hidden])', { timeout: 4000 });
await page.waitForFunction(() => document.activeElement?.id === 'photoCameraButton', { timeout: 3000 });
const photoSourceMenu = await page.evaluate(() => {
    const camera = document.getElementById('cameraInput');
    const menu = document.getElementById('photoMenu');
    const rect = menu.getBoundingClientRect();
    return {
        expanded: document.getElementById('imageButton').getAttribute('aria-expanded'),
        cameraCapture: camera.getAttribute('capture'),
        cameraAccept: camera.getAttribute('accept'),
        cameraInputId: camera.id,
        cameraText: document.getElementById('photoCameraButton').innerText,
        uploadText: document.getElementById('photoUploadButton').innerText,
        items: [...menu.querySelectorAll('[role="menuitem"]')].map((el) => el.dataset.photoSource),
        focused: document.activeElement?.id,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
    };
});
assert(photoSourceMenu.expanded === 'true' && photoSourceMenu.items.join(',') === 'camera,upload', '点击传题打开来源菜单：拍照传题 / 从相册或文件选择');
assert(photoSourceMenu.focused === 'photoCameraButton' && photoSourceMenu.cameraText.includes('拍照传题') && photoSourceMenu.cameraText.includes('打开摄像头') && photoSourceMenu.uploadText.includes('相册或文件'), '来源菜单首项聚焦拍照传题并说明打开摄像头，次项为相册/文件');
assert(photoSourceMenu.cameraCapture === 'environment' && photoSourceMenu.cameraAccept === 'image/*' && photoSourceMenu.cameraInputId === 'cameraInput', '拍照传题使用独立的 image/* input 并带 capture=environment（后置摄像头）');
assert(photoSourceMenu.rect.left >= 0 && photoSourceMenu.rect.right <= photoSourceMenu.innerWidth + 1 && photoSourceMenu.scrollWidth <= photoSourceMenu.innerWidth + 1, '桌面传题来源菜单完整位于视口内且无横向溢出');

await page.keyboard.press('ArrowDown');
await page.waitForFunction(() => document.activeElement?.id === 'photoUploadButton', { timeout: 2000 });
await page.keyboard.press('ArrowUp');
await page.waitForFunction(() => document.activeElement?.id === 'photoCameraButton', { timeout: 2000 });
await page.keyboard.press('Escape');
await page.waitForFunction(() => document.getElementById('photoMenu').hidden === true && document.getElementById('imageButton').getAttribute('aria-expanded') === 'false' && document.activeElement?.id === 'imageButton', { timeout: 3000 });
assert(true, '来源菜单支持 ArrowUp/ArrowDown 导航，Esc 关闭并归还焦点、复位 aria-expanded');

// Choosing "从相册或文件选择" opens the gallery/file input (no capture attr) and uses the same image pipeline.
await page.locator('#imageButton').click();
await page.waitForSelector('#photoMenu:not([hidden])', { timeout: 4000 });
const [uploadChooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 5000 }),
    page.locator('#photoUploadButton').click(),
]);
const uploadChooserInfo = await uploadChooser.element().evaluate((el) => ({ id: el.id, capture: el.getAttribute('capture'), accept: el.getAttribute('accept') }));
assert(uploadChooserInfo.id === 'imageInput' && uploadChooserInfo.capture === null && uploadChooserInfo.accept === 'image/*', '相册/文件项调用不带 capture 的普通图片选择器（保留相册与文件夹路径）');
await uploadChooser.setFiles(imagePath);
await page.waitForSelector('#composerAttachment:not([hidden])', { timeout: 10000 });
const uploadPreview = await page.evaluate(() => ({ status: document.getElementById('attachmentStatus').innerText, src: document.getElementById('attachmentImage').getAttribute('src') || '' }));
assert(uploadPreview.src.startsWith('data:image/jpeg;base64,') && uploadPreview.status.includes('先识别题目'), '相册/文件选择的图片经压缩后进入附件预览并提示先识别题目');
await page.locator('#attachmentRemove').click();
await page.waitForFunction(() => document.getElementById('composerAttachment').hidden === true, { timeout: 3000 });

// v1.6: On desktop/laptop, "拍照传题" opens the in-page webcam dialog via getUserMedia (no file chooser).
await page.evaluate(() => {
    window.__cameraTestStreams = [];
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.__cameraTestOriginalGetUserMedia = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
        const stream = await original(constraints);
        window.__cameraTestStreams.push(stream);
        return stream;
    };
});
await page.locator('#imageButton').click();
await page.waitForSelector('#photoMenu:not([hidden])', { timeout: 4000 });
await page.locator('#photoCameraButton').click();
await page.waitForSelector('#cameraModal:not([hidden])', { timeout: 4000 });
await page.waitForFunction(() => {
    const video = document.getElementById('cameraPreview');
    return !document.getElementById('cameraShutter').disabled && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0
        && document.getElementById('cameraLoading').hidden === true;
}, { timeout: 10000 });
const webcamView = await page.evaluate(() => {
    const modal = document.getElementById('cameraModal');
    const video = document.getElementById('cameraPreview');
    const panel = document.getElementById('cameraCapturePanel');
    const stage = document.getElementById('cameraStage').getBoundingClientRect();
    const streams = window.__cameraTestStreams || [];
    return {
        modalVisible: !modal.hidden,
        panelRole: panel.getAttribute('role'),
        ariaModal: panel.getAttribute('aria-modal'),
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        paused: video.paused,
        hasStream: Boolean(video.srcObject),
        liveTracks: streams.flatMap((s) => s.getVideoTracks()).filter((t) => t.readyState === 'live').length,
        shutterEnabled: !document.getElementById('cameraShutter').disabled,
        focused: document.activeElement?.id,
        loadingHidden: document.getElementById('cameraLoading').hidden,
        menuHidden: document.getElementById('photoMenu').hidden,
        stage: { left: stage.left, right: stage.right, top: stage.top, bottom: stage.bottom },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        scrollWidth: document.documentElement.scrollWidth,
    };
});
assert(webcamView.modalVisible && webcamView.panelRole === 'dialog' && webcamView.ariaModal === 'true' && webcamView.menuHidden, '桌面点击拍照传题打开网页内摄像头对话框并收起来源菜单');
assert(webcamView.videoWidth > 0 && webcamView.videoHeight > 0 && !webcamView.paused && webcamView.hasStream && webcamView.liveTracks === 1 && webcamView.shutterEnabled && webcamView.loadingHidden, '电脑摄像头通过 getUserMedia 取景：video 正在播放、1 条视频轨道 live、拍摄按钮可用');
assert(webcamView.stage.left >= 0 && webcamView.stage.right <= webcamView.viewport.width + 1 && webcamView.stage.top >= 0 && webcamView.stage.bottom <= webcamView.viewport.height + 1 && webcamView.scrollWidth <= webcamView.viewport.width + 1, '电脑取景弹窗完整位于视口内且无横向溢出（' + webcamView.videoWidth + '×' + webcamView.videoHeight + ' 假摄像头画面）');
await page.screenshot({ path: path.join(os.tmpdir(), 'gaokao-webcam-preview.png') });

// Escape closes the camera dialog, stops the MediaStream tracks and returns focus to 传题.
await page.keyboard.press('Escape');
await page.waitForFunction(() => document.getElementById('cameraModal').hidden === true && document.activeElement?.id === 'imageButton', { timeout: 4000 });
const webcamClosed = await page.evaluate(() => ({
    videoSrcObjectNull: document.getElementById('cameraPreview').srcObject === null,
    tracksEnded: (window.__cameraTestStreams || []).every((s) => s.getTracks().every((t) => t.readyState === 'ended')),
    attachmentHidden: document.getElementById('composerAttachment').hidden,
}));
assert(webcamClosed.videoSrcObjectNull && webcamClosed.tracksEnded && webcamClosed.attachmentHidden, 'Esc 关闭电脑取景弹窗：停止视频轨道、释放 video.srcObject、不生成附件并归还焦点');

// Reopen the webcam dialog, then press 拍摄并识题: the captured frame enters the same compressed preview pipeline.
await page.locator('#imageButton').click();
await page.waitForSelector('#photoMenu:not([hidden])', { timeout: 4000 });
await page.locator('#photoCameraButton').click();
await page.waitForFunction(() => !document.getElementById('cameraShutter').disabled && document.getElementById('cameraPreview').videoWidth > 0, { timeout: 10000 });
await page.locator('#cameraShutter').click();
await page.waitForFunction(() => document.getElementById('cameraModal').hidden === true && document.getElementById('composerAttachment').hidden === false && (document.getElementById('attachmentStatus').innerText || '').includes('先识别题目'), { timeout: 10000 });
const webcamCapture = await page.evaluate(() => ({
    status: document.getElementById('attachmentStatus').innerText,
    src: document.getElementById('attachmentImage').getAttribute('src') || '',
    name: document.getElementById('attachmentImage').getAttribute('alt') || '',
    allTracksEnded: (window.__cameraTestStreams || []).flatMap((s) => s.getTracks()).every((t) => t.readyState === 'ended'),
    streamCount: (window.__cameraTestStreams || []).length,
    focused: document.activeElement?.id,
    modalHidden: document.getElementById('cameraModal').hidden,
}));
assert(webcamCapture.src.startsWith('data:image/jpeg;base64,') && webcamCapture.status.includes('先识别题目') && webcamCapture.name.includes('webcam-'), '拍摄并识题：把电脑摄像头当前帧保存为 webcam-*.jpg 并压缩为 JPEG 附件预览、提示先识别题目');
assert(webcamCapture.streamCount >= 2 && webcamCapture.allTracksEnded && webcamCapture.modalHidden, '拍摄后关闭取景弹窗并停止全部已打开的摄像头轨道（无摄像头被占用泄漏）');
await page.locator('#attachmentRemove').click();
await page.waitForFunction(() => document.getElementById('composerAttachment').hidden === true, { timeout: 3000 });

// Permission denied: dialog closes, no attachment is created, and an actionable error toast is shown.
await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
});
await page.locator('#imageButton').click();
await page.waitForSelector('#photoMenu:not([hidden])', { timeout: 4000 });
await page.locator('#photoCameraButton').click();
await page.waitForFunction(() => [...document.querySelectorAll('.toast.error')].some((el) => el.innerText.includes('未获得摄像头权限')), { timeout: 5000 });
const webcamDenied = await page.evaluate(() => ({
    modalHidden: document.getElementById('cameraModal').hidden,
    attachmentHidden: document.getElementById('composerAttachment').hidden,
    error: [...document.querySelectorAll('.toast.error')].map((el) => el.innerText).find((text) => text.includes('未获得摄像头权限')) || '',
    focused: document.activeElement?.id,
}));
assert(webcamDenied.modalHidden && webcamDenied.attachmentHidden && webcamDenied.error.includes('允许本站访问摄像头'), '摄像头权限被拒：关闭取景弹窗、不生成附件、Toast 明确提示允许摄像头或改从相册/文件选择');
await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = window.__cameraTestOriginalGetUserMedia;
    delete window.__cameraTestOriginalGetUserMedia;
    delete window.__cameraTestStreams;
});

await seed(page, fixtures());
await page.reload({ waitUntil: 'domcontentloaded' });
await waitReady(page);
await page.waitForFunction(() => document.getElementById('historyCount').textContent === '5' && !document.getElementById('historyCount').hidden, { timeout: 10000 });
assert(true, '5 条预置历史记录从 IndexedDB 载入，角标显示 5');

await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await page.waitForTimeout(150);
assert(await page.locator('#historyCount').isHidden(), '打开历史抽屉后顶部数量角标隐藏');
const overview = await page.evaluate(() => ({
    count: document.querySelectorAll('#historyList .history-item').length,
    groups: [...document.querySelectorAll('.history-group-title')].map((el) => el.textContent),
    titles: [...document.querySelectorAll('.history-item-title')].map((el) => el.textContent),
    metas: [...document.querySelectorAll('.history-item-meta')].map((el) => el.innerText),
    previews: [...document.querySelectorAll('.history-item-preview')].map((el) => el.innerText),
    hasRawLatexInTitleOrPreview: [...document.querySelectorAll('.history-item-title, .history-item-preview')].some((el) => /\\\(|\\\[|\\frac|\\in\b/.test(el.innerText)),
}));
assert(overview.count === 5 && JSON.stringify(overview.groups) === JSON.stringify(['今天', '昨天', '更早']), '历史记录按今天/昨天/更早分组：' + JSON.stringify(overview.groups));
assert(overview.titles[0].includes('已知函数') && overview.titles[1] === '牛顿第二定律的适用条件', '历史列表按最近更新时间倒序排列');
assert(overview.metas[0].includes('数学') && overview.metas[0].includes('含图片') && overview.metas[0].includes('2 个问题'), '图片历史卡片显示学科、含图片和问题数');
assert(!overview.hasRawLatexInTitleOrPreview && overview.previews[0].includes('因为区间') && overview.previews[0].includes('-1'), '标题和回答摘要不暴露原始 LaTeX，摘要来自最新回答且保留负号');
await page.locator('#historyClose').click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });
assert(await page.locator('#historyCount').isHidden(), '关闭历史抽屉后角标保持清除（不再恢复显示 5）');
const seenAtAfterOpen = await page.evaluate(() => localStorage.getItem('gaokao.historyBadgeSeenAt'));
assert(Number(seenAtAfterOpen) > 0, '点开记录后已读时间写入 localStorage，角标在关闭后保持清零');

// Reload: the cleared badge must stay hidden (read marker persists), while the 5 records still load.
await page.reload({ waitUntil: 'domcontentloaded' });
await waitReady(page);
await page.waitForTimeout(300);
assert(await page.locator('#historyCount').isHidden() && (await readDb(page)).length === 5, '刷新后 5 条历史记录仍存在，但已清除的角标不会重新出现');

// Open the stored image conversation and verify restored rendering.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-open', { timeout: 8000 });
await page.locator('#historyDrawer .history-open').first().click();
await page.waitForFunction(() => document.querySelectorAll('.message').length === 4 && document.getElementById('historyDrawer').hidden === true, { timeout: 8000 });
const restored = await page.evaluate(() => ({
    imageLoaded: (() => { const img = document.querySelector('.message-image img'); return Boolean(img && img.complete && img.naturalWidth > 0); })(),
    recognizedKatex: document.querySelectorAll('.recognized-card .katex').length,
    recognizedRaw: (document.querySelector('.recognized-text')?.innerText || '').includes('\\('),
    bubbles: [...document.querySelectorAll('.assistant-bubble')].map((el) => el.innerText),
    katexCount: document.querySelectorAll('.assistant-bubble .katex').length,
    crumb: document.getElementById('crumbSubject').textContent + ' / ' + document.getElementById('crumbModule').textContent,
    selectedModule: document.querySelector('#moduleList button[aria-current="true"], #moduleList .module-item.is-active')?.innerText || '',
}));
assert(restored.imageLoaded && restored.bubbles.length === 2 && restored.bubbles[1].includes('开口向上'), '打开图片历史会话后恢复图片、两轮问答与标题上下文');
assert(restored.recognizedKatex >= 3 && !restored.recognizedRaw && restored.katexCount >= 10, '历史恢复时识别文字和回答中的公式同样完成 KaTeX 排版');
assert(restored.crumb.includes('数学'), '打开历史会话自动恢复数学 / 习题解答模块');
await page.evaluate(() => { document.getElementById('chatScroll').scrollTop = 0; });
await page.waitForTimeout(300);
await page.screenshot({ path: screenshots + '/cloudflare-history-restored.png' });

// Drawer with active item + search + backdrop close.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await page.waitForTimeout(220);
assert(await page.locator('#historyList .history-item.is-active').count() === 1, '历史抽屉高亮当前打开的数学会话');
await page.screenshot({ path: screenshots + '/cloudflare-history-drawer.png' });
await page.locator('#historySearch').fill('物理');
await page.waitForTimeout(120);
const physicsMatches = await page.locator('#historyList .history-item-title').allInnerTexts();
assert(physicsMatches.length === 2 && physicsMatches.some((t) => t.includes('牛顿')) && physicsMatches.some((t) => t.includes('匀变速')), '搜索“物理”按学科命中 2 条记录');
await page.locator('#historySearch').fill('xyz-no-such-history');
await page.waitForTimeout(120);
assert((await page.locator('.history-empty-desc').innerText()).includes('清空搜索'), '搜索无结果时给出可操作的提示');
await page.locator('#historySearch').fill('已知函数');
await page.waitForTimeout(120);
assert(await page.locator('#historyList .history-item').count() === 1, '搜索题干关键词命中图片会话');
await page.locator('#historySearch').fill('');
await page.waitForTimeout(120);
await page.locator('#historyBackdrop').click({ position: { x: 70, y: 150 } });
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });
assert(await page.evaluate(() => document.getElementById('historyButton').getAttribute('aria-expanded') === 'false'), '点击抽屉外遮罩关闭历史抽屉并复位 ARIA 状态');

// Delete non-active in two clicks, then delete the active one.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
const englishItem = page.locator('#historyList .history-item').filter({ hasText: '英语定语从句' });
await englishItem.locator('.history-delete').click();
assert((await englishItem.locator('.history-delete').innerText()) === '确认删除', '删除需要二次确认：第一次点击变为确认删除');
await englishItem.locator('.history-delete').click();
await page.waitForFunction(() => document.querySelectorAll('#historyList .history-item').length === 4, { timeout: 5000 });
assert((await page.locator('#historyList .history-item').allInnerTexts()).every((t) => !t.includes('英语定语从句')), '二次确认后只删除目标记录，当前其他记录保留');
const activeItem = page.locator('#historyList .history-item.is-active');
await activeItem.locator('.history-delete').click();
await activeItem.locator('.history-delete').click();
await page.waitForFunction(() => document.querySelectorAll('#historyList .history-item').length === 3, { timeout: 5000 });
assert(await page.evaluate(() => document.getElementById('emptyState').hidden === false && document.getElementById('messageList').hidden === true), '删除正在查看的历史会话后主区域回到空白新对话状态');
await page.locator('#historyClose').click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });

// Clear all needs two clicks and empties IndexedDB.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
assert((await page.locator('#historyClear').innerText()) === '清空全部', '清空前按钮显示危险操作文案');
await page.locator('#historyClear').click();
assert((await page.locator('#historyClear').innerText()) === '确认清空全部', '清空全部需要二次确认');
await page.locator('#historyClear').click();
await page.waitForFunction(() => document.querySelector('.history-empty-title')?.textContent === '还没有历史对话' && document.getElementById('historyCount').hidden === true, { timeout: 5000 });
assert((await readDb(page)).length === 0, '清空全部后 IndexedDB 记录数为 0，角标隐藏');
await page.locator('#historyClose').click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });

// Module switcher still behaves after history integration; let CRUD toasts fade before capturing clean screenshots.
await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, { timeout: 10000 });
await page.locator('#composerModule').click();
await page.waitForSelector('#composerModuleMenu:not([hidden])', { timeout: 4000 });
const physicsSubject = page.locator('#composerModuleSubjects button').filter({ hasText: '物理' });
await physicsSubject.click();
assert(await page.locator('#composerModuleMenu').isVisible(), '点击学科后切换面板保持打开并显示物理模块');
await page.locator('#composerModuleOptions button').first().click();
await page.waitForFunction(() => document.getElementById('composerModuleText').textContent.includes('物理') && document.getElementById('composerModuleMenu').hidden === true, { timeout: 5000 });
assert((await page.locator('#crumbSubject').innerText()).includes('物理'), '从输入区切换物理模块后面包屑同步更新');
await page.locator('#composerModule').click();
await page.waitForSelector('#composerModuleMenu:not([hidden])', { timeout: 4000 });
await page.waitForTimeout(180);
await page.screenshot({ path: screenshots + '/cloudflare-module-switcher.png' });
await page.keyboard.press('Escape');
await page.waitForFunction(() => document.getElementById('composerModuleMenu').hidden === true, { timeout: 3000 });

// Teacher mode UI: assistant bubble, attachment status, and v1.4 recorded teacher history with mode isolation.
if (!password) throw new Error('TEACHER_PASSWORD is required for teacher UI checks');
const teacherAnswer = '教师模式回答：这是只应在教师模式记录里查看的备课内容。';
await page.route('**/api/chat/stream', async (route) => {
    if (route.request().method() !== 'POST') {
        await route.continue();
        return;
    }
    const events = [
        { type: 'phase', phase: 'answer', label: '正在思考并组织回答…' },
        { type: 'delta', text: '教师模式回答：' },
        { type: 'delta', text: '这是只应在教师模式记录里查看的备课内容。' },
        {
            type: 'done', conversationId: 'fixture-teacher-conversation-token', mode: 'teacher', moduleId: null,
            subjectName: null, moduleName: null, blocked: false, answer: teacherAnswer,
        },
    ];
    await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform' },
        body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    });
});
await page.locator('#teacherSwitch').click();
await page.waitForSelector('#teacherModal.open', { timeout: 5000 });
await page.locator('#teacherPassword').fill(password);
await page.locator('#teacherSubmit').click();
await page.waitForFunction(() => document.getElementById('teacherModal').hidden === true && document.getElementById('modePillText').textContent.includes('教师模式'), { timeout: 15000 });
assert(true, '教师密码登录成功，进入教师模式');
await page.locator('#imageInput').setInputFiles(imagePath);
await page.waitForSelector('#composerAttachment:not([hidden])', { timeout: 10000 });
assert((await page.locator('#attachmentStatus').innerText()).includes('将结合图片直接回答'), '教师模式图片附件状态改为“结合图片直接回答”');
await page.locator('#attachmentRemove').click();
await page.waitForFunction(() => document.getElementById('composerAttachment').hidden === true, { timeout: 3000 });
await page.locator('#messageInput').fill('帮我设计一份家长会发言稿的要点。');
await page.locator('#sendButton').click();
await page.waitForFunction(() => {
    const bubble = document.querySelector('.message.assistant:not(.pending):not(.streaming) .assistant-bubble');
    const count = document.getElementById('historyCount');
    return Boolean(bubble) && !document.querySelector('.message.pending, .message.assistant.streaming')
        && count.textContent === '1' && !count.hidden;
}, { timeout: 10000 });
assert(true, '清空并清除角标后，新建教师记录使未读角标重新出现并显示 1');
const teacherDb = await readDb(page);
assert(teacherDb.length === 1 && teacherDb[0].mode === 'teacher', 'IndexedDB 记录根字段 mode=teacher');
assert(teacherDb[0].moduleId === null && teacherDb[0].messages[1].meta.mode === 'teacher' && teacherDb[0].conversationId === 'fixture-teacher-conversation-token', '教师历史记录不绑定学科模块、保留教师回答 meta 与会话令牌');
assert(teacherDb[0].title.includes('家长会') && (await page.locator('.assistant-bubble.teacher-answer').innerText()).includes('备课内容'), '教师模式流式回答正常显示并落盘为可识别标题');

// Open history while still teacher: allowed, unmasked and the count badge disappears while the drawer is open.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await page.waitForTimeout(150);
const teacherDrawer = await page.evaluate(() => ({
    badgeHidden: document.getElementById('historyCount').hidden,
    tag: document.querySelector('#historyList .history-tag')?.textContent || '',
    title: document.querySelector('#historyList .history-item-title')?.textContent || '',
    preview: document.querySelector('#historyList .history-item-preview')?.textContent || '',
    locked: document.querySelector('#historyList .history-item')?.classList.contains('is-locked'),
    lockFlag: document.querySelector('#historyList .history-lock-flag')?.textContent || '',
}));
assert(teacherDrawer.badgeHidden, '教师模式打开记录抽屉时顶部数量角标隐藏');
assert(!teacherDrawer.locked && teacherDrawer.tag === '教师模式 · 自由问答' && teacherDrawer.title.includes('家长会') && teacherDrawer.preview.includes('教师模式回答'), '教师模式抽屉完整显示教师记录（标题、预览、教师标签、非锁定）');
await page.locator('#historyDrawer .history-open').first().click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true && document.querySelectorAll('.message').length === 2 && Boolean(document.querySelector('.assistant-bubble.teacher-answer')), { timeout: 8000 });
assert(await page.locator('#historyCount').isHidden(), '教师模式关闭已查看的记录抽屉后角标保持清零，教师记录仍可在教师模式重新打开恢复');
await page.locator('#teacherSwitch').click();
await page.waitForFunction(() => document.getElementById('modePillText').textContent.includes('仅限高中九科') && document.getElementById('teacherModal').hidden === true, { timeout: 15000 });
assert(true, '退出教师模式后恢复九科限制');

// Normal mode: teacher history is recorded but masked/locked; search must not leak its content.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await page.waitForTimeout(150);
const lockedDrawer = await page.evaluate(() => ({
    badgeHidden: document.getElementById('historyCount').hidden,
    title: document.querySelector('#historyList .history-item-title')?.textContent || '',
    preview: document.querySelector('#historyList .history-item-preview')?.textContent || '',
    tag: document.querySelector('#historyList .history-tag')?.textContent || '',
    locked: document.querySelector('#historyList .history-item')?.classList.contains('is-locked'),
    lockFlag: document.querySelector('#historyList .history-lock-flag')?.textContent || '',
    openAria: document.querySelector('#historyList .history-open')?.getAttribute('aria-label') || '',
    deleteAria: document.querySelector('#historyList .history-delete')?.getAttribute('aria-label') || '',
    bodyText: document.getElementById('historyDrawer').innerText,
}));
assert(lockedDrawer.badgeHidden && lockedDrawer.locked && lockedDrawer.lockFlag === '需开启教师模式', '正常模式打开抽屉：角标隐藏，教师记录显示为锁定态');
assert(lockedDrawer.title === '教师模式对话' && lockedDrawer.preview.includes('开启教师模式后可查看') && !lockedDrawer.bodyText.includes('家长会') && !lockedDrawer.bodyText.includes('备课内容'), '正常模式不展示教师记录的标题/预览正文（含删除按钮 ARIA 也不泄露）');
assert(!lockedDrawer.openAria.includes('家长会') && !lockedDrawer.deleteAria.includes('家长会'), '锁定教师记录的可访问名称不泄露原始标题');
await page.locator('#historySearch').fill('家长会');
await page.waitForTimeout(150);
assert((await page.locator('.history-empty-title').innerText()).includes('没有找到相关对话'), '正常模式搜索教师记录正文/标题不会命中泄露');
await page.locator('#historySearch').fill('教师');
await page.waitForTimeout(150);
assert(await page.locator('#historyList .history-item').count() === 1, '正常模式仍可通过“教师”关键词看到已记录的教师对话条目（锁定态）');
await page.locator('#historySearch').fill('');
await page.waitForTimeout(120);
await page.locator('#historyList .history-open').click();
await page.waitForSelector('.toast.info', { timeout: 4000 });
assert((await page.locator('.toast.info').last().innerText()).includes('教师模式') && await page.locator('#historyDrawer').isVisible(), '正常模式点击锁定教师记录只提示先开启教师模式，不打开内容');
await page.locator('#historyClose').click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });
assert(await page.locator('#historyCount').isHidden() && (await readDb(page)).length === 1 && (await readDb(page))[0].mode === 'teacher', '正常模式查看锁定教师记录后关闭抽屉：角标保持清零，教师记录仍保留在本机');

// Re-enter teacher mode and restore the recorded teacher conversation from history.
await page.locator('#teacherSwitch').click();
await page.waitForSelector('#teacherModal.open', { timeout: 5000 });
await page.locator('#teacherPassword').fill(password);
await page.locator('#teacherSubmit').click();
await page.waitForFunction(() => document.getElementById('teacherModal').hidden === true && document.getElementById('modePillText').textContent.includes('教师模式'), { timeout: 15000 });
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await page.waitForTimeout(150);
assert(await page.locator('#historyCount').isHidden() && await page.locator('#historyList .history-item.is-locked').count() === 0, '重新进入教师模式后角标隐藏且教师记录恢复为解锁态');
await page.locator('#historyDrawer .history-open').first().click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true && document.querySelectorAll('.message').length === 2 && (document.querySelector('.assistant-bubble.teacher-answer')?.innerText || '').includes('备课内容'), { timeout: 8000 });
assert(true, '退出并重新登录教师模式后，教师历史会话可恢复显示');
await page.locator('#messageInput').fill('请再补充一条跟进要点。');
await page.locator('#sendButton').click();
await page.waitForFunction(() => {
    const count = document.getElementById('historyCount');
    return document.querySelectorAll('.message').length === 4 && !document.querySelector('.message.pending, .message.assistant.streaming')
        && document.querySelectorAll('.message.assistant:not(.pending):not(.streaming) .assistant-bubble.teacher-answer').length === 2
        && count.hidden === true;
}, { timeout: 10000 });
assert(await page.locator('#historyCount').isHidden(), '已在记录中查看过的旧记录继续追问只更新原条目（createdAt 不变），角标保持清零不会误报为新记录');
const teacherDb2 = await readDb(page);
assert(teacherDb2.length === 1 && teacherDb2[0].mode === 'teacher' && teacherDb2[0].messages.length === 4 && teacherDb2[0].title.includes('家长会') && teacherDb2[0].messages[1].meta.mode === 'teacher' && teacherDb2[0].messages[3].meta.mode === 'teacher', '教师历史恢复后继续追问更新同一条记录（不新增重复条目、标题保持、保留两轮教师回答 meta）');
await page.locator('#teacherSwitch').click();
await page.waitForFunction(() => document.getElementById('modePillText').textContent.includes('仅限高中九科') && document.getElementById('teacherModal').hidden === true, { timeout: 15000 });
assert(errors.length === 0, '桌面 UI/CRUD/教师模式流程无 pageerror 或 console.error（' + errors.length + ' 条）');
await context.close();

// ============================== Mobile seeded view, restored image, lightbox, switcher ==============================
const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
const mobile = await mobileContext.newPage();
watch(mobile, 'mobile-ui');
await mobile.goto(base, { waitUntil: 'domcontentloaded' });
await waitReady(mobile);
await seed(mobile, fixtures());
await mobile.reload({ waitUntil: 'domcontentloaded' });
await waitReady(mobile);
await mobile.waitForFunction(() => !document.getElementById('historyCount').hidden && document.getElementById('historyCount').textContent === '5', { timeout: 10000 });
assert(true, '手机视口载入 5 条历史记录');
await mobile.locator('#historyButton').click();
await mobile.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await mobile.waitForTimeout(250);
const mobileDrawer = await mobile.evaluate(() => {
    const drawer = document.getElementById('historyDrawer').getBoundingClientRect();
    return { x: drawer.x, width: drawer.width, right: drawer.right, itemCount: document.querySelectorAll('#historyList .history-item').length, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
});
assert(mobileDrawer.itemCount === 5 && mobileDrawer.x >= 0 && mobileDrawer.width <= 390 && mobileDrawer.right <= 391, '手机历史抽屉宽 390px 且完整在视口内，5 条记录可见');
assert(mobileDrawer.scrollWidth <= mobileDrawer.innerWidth + 1, '手机历史抽屉打开时页面无横向溢出');
await mobile.screenshot({ path: screenshots + '/cloudflare-history-mobile.png' });
await mobile.locator('#historyDrawer .history-open').first().click();
await mobile.waitForFunction(() => document.querySelectorAll('.message').length === 4 && document.getElementById('historyDrawer').hidden === true, { timeout: 8000 });
await mobile.evaluate(() => { document.getElementById('chatScroll').scrollTop = 0; });
await mobile.waitForTimeout(350);
const mobileView = await mobile.evaluate(() => {
    const image = document.querySelector('.message-image').getBoundingClientRect();
    const attach = document.getElementById('imageButton').getBoundingClientRect();
    const card = document.querySelector('.recognized-card').getBoundingClientRect();
    return {
        scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
        imageLeft: image.left, imageRight: image.right, imageWidth: image.width,
        cardLeft: card.left, cardRight: card.right,
        attachWidth: attach.width, attachLeft: attach.left, attachRight: attach.right,
        attachLabelHidden: getComputedStyle(document.querySelector('.composer-attach-label')).display === 'none',
        recognizedKatex: document.querySelectorAll('.recognized-card .katex').length,
        bubbles: document.querySelectorAll('.assistant-bubble').length,
    };
});
assert(mobileView.scrollWidth <= mobileView.innerWidth + 1 && mobileView.imageLeft >= 0 && mobileView.imageRight <= 390 && mobileView.imageWidth <= 300, '手机恢复图片会话：图片自适应且不溢出');
assert(mobileView.cardLeft >= 0 && mobileView.cardRight <= 390 && mobileView.recognizedKatex >= 3 && mobileView.bubbles === 2, '手机历史恢复后识别卡片和公式渲染正常且不溢出');
assert(mobileView.attachWidth === 27 && mobileView.attachLabelHidden && mobileView.attachRight <= 390, '手机“传题”图标按钮收窄且完整可见');
await mobile.screenshot({ path: screenshots + '/cloudflare-image-mobile.png' });
await mobile.locator('.message-image').first().click();
await mobile.waitForSelector('#imageLightbox:not([hidden])', { timeout: 5000 });
const mobileLightbox = await mobile.evaluate(() => {
    const rect = document.getElementById('imageLightboxImage').getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: rect.width, height: rect.height, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, focus: document.activeElement?.id };
});
assert(mobileLightbox.left >= 0 && mobileLightbox.right <= mobileLightbox.innerWidth + 1 && mobileLightbox.width > 250 && mobileLightbox.height > 150, '手机题目大图在视口内按比例显示，未被裁剪（' + JSON.stringify(mobileLightbox) + '）');
assert(mobileLightbox.focus === 'imageLightboxClose', '手机大图打开后焦点位于关闭按钮');
await mobile.screenshot({ path: path.join(os.tmpdir(), 'gaokao-mobile-lightbox.png') });
await mobile.locator('#imageLightboxClose').click();
await mobile.waitForFunction(() => document.getElementById('imageLightbox').hidden === true, { timeout: 3000 });

// v1.5: mobile photo-source menu stays in the 390×844 viewport, with camera capture available.
await mobile.locator('#imageButton').click();
await mobile.waitForSelector('#photoMenu:not([hidden])', { timeout: 4000 });
await mobile.waitForTimeout(150);
const mobilePhoto = await mobile.evaluate(() => {
    const rect = document.getElementById('photoMenu').getBoundingClientRect();
    const camera = document.getElementById('cameraInput');
    return {
        left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
        viewportW: window.innerWidth, viewportH: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        cameraCapture: camera.getAttribute('capture'),
        items: [...document.querySelectorAll('#photoMenu [role="menuitem"]')].map((el) => el.innerText),
    };
});
assert(mobilePhoto.left >= 0 && mobilePhoto.right <= mobilePhoto.viewportW + 1 && mobilePhoto.top >= 0 && mobilePhoto.bottom <= mobilePhoto.viewportH + 1 && mobilePhoto.scrollWidth <= mobilePhoto.viewportW + 1, '手机来源菜单向上弹出且完整位于 390×844 视口内，无横向溢出');
assert(mobilePhoto.cameraCapture === 'environment' && mobilePhoto.items.length === 2 && mobilePhoto.items[0].includes('拍照传题') && mobilePhoto.items[1].includes('相册或文件'), '手机端拍照传题入口与相册/文件入口均可见，后置摄像头 capture 生效');
await mobile.screenshot({ path: screenshots + '/cloudflare-photo-menu-mobile.png' });
await mobile.keyboard.press('Escape');
await mobile.waitForFunction(() => document.getElementById('photoMenu').hidden === true && document.activeElement?.id === 'imageButton', { timeout: 3000 });
assert(true, '手机端来源菜单 Esc 关闭并归还焦点');

// Mobile attachment preview + module switcher visuals.
await mobile.locator('#imageInput').setInputFiles(imagePath);
await mobile.waitForSelector('#composerAttachment:not([hidden])', { timeout: 10000 });
const mobileAttach = await mobile.evaluate(() => {
    const box = document.getElementById('composerAttachment').getBoundingClientRect();
    const composer = document.getElementById('chatForm').getBoundingClientRect();
    const status = document.getElementById('attachmentStatus').innerText;
    return { left: box.left, right: box.right, width: box.width, composerLeft: composer.left, composerRight: composer.right, status, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
});
assert(mobileAttach.left >= mobileAttach.composerLeft && mobileAttach.right <= mobileAttach.composerRight && mobileAttach.status.includes('先识别题目') && mobileAttach.scrollWidth <= mobileAttach.innerWidth + 1, '手机上传预览卡片位于输入框内并显示先识别后解析提示');
await mobile.screenshot({ path: path.join(os.tmpdir(), 'gaokao-mobile-attached.png') });
await mobile.locator('#attachmentRemove').click();
await mobile.waitForFunction(() => document.getElementById('composerAttachment').hidden === true, { timeout: 3000 });
await mobile.locator('#composerModule').click();
await mobile.waitForSelector('#composerModuleMenu:not([hidden])', { timeout: 4000 });
await mobile.waitForTimeout(180);
const mobileMenu = await mobile.evaluate(() => { const rect = document.getElementById('composerModuleMenu').getBoundingClientRect(); return { left: rect.left, right: rect.right, width: rect.width, top: rect.top, bottom: rect.bottom, viewportW: window.innerWidth, viewportH: window.innerHeight }; });
assert(mobileMenu.left >= 0 && mobileMenu.right <= mobileMenu.viewportW + 1 && mobileMenu.top >= 0 && mobileMenu.bottom <= mobileMenu.viewportH + 1, '手机模块切换面板完整位于视口内');
await mobile.screenshot({ path: screenshots + '/cloudflare-module-switcher-mobile.png' });
await mobile.keyboard.press('Escape');
await mobile.waitForFunction(() => document.getElementById('composerModuleMenu').hidden === true, { timeout: 3000 });
assert(errors.length === 0, '手机端 UI 检查无 pageerror 或 console.error（' + errors.length + ' 条）');
await mobileContext.close();

// v1.6: mobile user agent still chooses the native rear-camera capture input, not the desktop webcam dialog.
const nativeCameraContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    isMobile: true,
    hasTouch: true,
});
const nativePhone = await nativeCameraContext.newPage();
watch(nativePhone, 'native-phone-camera');
await nativePhone.goto(base, { waitUntil: 'domcontentloaded' });
await waitReady(nativePhone);
await nativePhone.locator('#imageButton').click();
await nativePhone.waitForSelector('#photoMenu:not([hidden])', { timeout: 4000 });
const [nativeCameraChooser] = await Promise.all([
    nativePhone.waitForEvent('filechooser', { timeout: 5000 }),
    nativePhone.locator('#photoCameraButton').click(),
]);
const nativeCameraInfo = await nativeCameraChooser.element().evaluate((el) => ({ id: el.id, capture: el.getAttribute('capture'), accept: el.getAttribute('accept') }));
assert(nativeCameraInfo.id === 'cameraInput' && nativeCameraInfo.capture === 'environment' && nativeCameraInfo.accept === 'image/*' && await nativePhone.locator('#cameraModal').isHidden(), '手机 UA 点击拍照传题仍走原生 capture=environment 后置摄像头 input（不打开电脑取景弹窗）');
await nativeCameraContext.close();
await browser.close();
console.log('ALL UI/CRUD/MOBILE CHECKS PASSED', checks.length);
