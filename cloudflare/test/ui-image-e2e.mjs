/**
 * v1.2 在线真实模型端到端验收（会真实调用 Workers AI，产生时延与免费额度消耗）。
 *
 * 使用全新临时无头 Edge 浏览器配置：上传 testdata/images/math-question.png，
 * 检查识别卡片、KaTeX 解析、IndexedDB 历史、搜索、刷新恢复、原会话追问、新对话、
 * 大图查看和 390px 手机布局。两轮真实模型调用（图片首答 + 文字追问）可能需要 1~3 分钟。
 *
 * 用法（在仓库根目录，Node.js 24+、playwright-core、Edge）：
 *   PLAYWRIGHT_CORE_PATH=C:/path/to/playwright-core node cloudflare/test/ui-image-e2e.mjs
 * 可选：BASE_URL、SCREENSHOT_DIR（默认 docs/screenshots）、EDGE_PATH；
 * 指标写入系统临时目录 gaokao-v12-real-metrics.json。
 */
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');

const base = process.env.BASE_URL || 'https://gaokao-ai-locusad.pages.dev/';
const screenshots = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const edgePath = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const imagePath = 'testdata/images/math-question.png';
const refusal = '请提问与高中科目有关的问题';
const metrics = { startedAt: new Date().toISOString(), timingsMs: {}, assertions: [] };

function assert(condition, message) {
    if (!condition) throw new Error('ASSERT: ' + message);
    metrics.assertions.push(message);
    console.log('OK  ' + message);
}
function now() { return Date.now(); }

const browser = await chromium.launch({
    executablePath: edgePath,
    headless: true,
});
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' });
const errors = [];
const watch = (page, label) => {
    page.on('pageerror', (error) => errors.push(`${label} pageerror: ${error.message}`));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`${label} console: ${message.text()}`); });
};
const page = await context.newPage();
watch(page, 'desktop');

async function waitReady(p) {
    await p.waitForFunction(() => (document.getElementById('modelStatus')?.textContent || '').includes('就绪'), { timeout: 40000 });
}
async function assistantCount(p) {
    return p.locator('.message.assistant:not(.pending):not(.streaming) .assistant-bubble').count();
}
async function waitForNextAnswer(p, previousCount) {
    await p.waitForFunction((count) => document.querySelectorAll('.message.assistant:not(.pending):not(.streaming) .assistant-bubble').length > count && !document.querySelector('.message.pending, .message.assistant.streaming'), previousCount, { timeout: 220000 });
}

await page.goto(base, { waitUntil: 'domcontentloaded' });
await waitReady(page);
assert(await page.locator('#historyButton').isVisible(), '顶部出现“记录”按钮');
assert(await page.locator('#imageButton').isVisible(), '输入区出现拍照/上传图片按钮');
assert(await page.locator('#historyCount').isHidden(), '全新浏览器没有历史记录角标');

// 1) Real image upload through the actual UI and the deployed vision pipeline.
await page.locator('#imageInput').setInputFiles(imagePath);
await page.waitForSelector('#composerAttachment:not([hidden])', { timeout: 15000 });
const attachmentInfo = await page.evaluate(() => ({
    src: document.getElementById('attachmentImage').src.slice(0, 34),
    width: document.getElementById('attachmentImage').naturalWidth,
    height: document.getElementById('attachmentImage').naturalHeight,
    status: document.getElementById('attachmentStatus').textContent,
    sendDisabled: document.getElementById('sendButton').disabled,
    inputValue: document.getElementById('messageInput').value,
}));
assert(attachmentInfo.src.startsWith('data:image/jpeg;base64,'), '选择照片后生成 JPEG 压缩预览');
assert(attachmentInfo.width === 1100 && attachmentInfo.height === 760, '预览保持题目图片原始宽高比');
assert(attachmentInfo.status.includes('将先识别题目，再给出解析'), '正常模式提示先识别再解析');
assert(attachmentInfo.sendDisabled === false && attachmentInfo.inputValue === '', '无需输入文字即可仅凭图片发送');
await page.screenshot({ path: path.join(os.tmpdir(), 'gaokao-v12-image-attached.png') });

const imageStart = now();
await page.locator('#sendButton').click();
await page.waitForSelector('.message.user .message-image img', { timeout: 8000 });
await page.waitForSelector('.message.pending .pending-text', { timeout: 8000 });
const pendingText = await page.locator('.message.pending .pending-text').innerText();
assert(pendingText.length > 0 && /识别|检查问题范围|组织讲解|连接/.test(pendingText), '发送后显示流式阶段提示（识别题目/检查范围/组织讲解等）');
await waitForNextAnswer(page, 0);
metrics.timingsMs.mathImage = now() - imageStart;
const imageResult = await page.evaluate(() => ({
    recognized: document.querySelector('.recognized-text')?.innerText || '',
    figure: document.querySelector('.recognized-figure')?.innerText || '',
    answer: document.querySelector('.assistant-bubble')?.innerText || '',
    katexNodes: document.querySelectorAll('.assistant-bubble .katex').length,
    recognizedKatex: document.querySelectorAll('.recognized-card .katex').length,
    recognizedRawDelimiters: (document.querySelector('.recognized-text')?.innerText || '').includes('\\('),
    heroImage: document.querySelector('.message-image img')?.getAttribute('src')?.slice(0, 30) || '',
    historyBadge: document.getElementById('historyCount')?.textContent || '',
    historyHidden: document.getElementById('historyCount')?.hidden,
    messages: document.querySelectorAll('.message').length,
}));
assert(imageResult.recognized.includes('已知函数') && imageResult.recognized.includes('顶点坐标'), '识别卡片展示二次函数题干与小问');
assert(imageResult.answer.includes('顶点') && (imageResult.answer.includes('(2') || imageResult.answer.includes('x = 2')), '回答包含顶点坐标的求解过程');
assert(imageResult.answer.includes('最小值') && imageResult.answer.includes('最大值'), '回答覆盖区间最值两个小问');
assert(imageResult.katexNodes >= 10, '图片解析中的公式已用 KaTeX 渲染（节点数 ' + imageResult.katexNodes + '）');
assert(imageResult.recognizedKatex >= 3 && !imageResult.recognizedRawDelimiters, '识别出的题目也完成 KaTeX 排版，不再显示原始 LaTeX 分隔符（节点 ' + imageResult.recognizedKatex + '）');
assert(imageResult.messages === 2, '消息区包含一条带图提问和一条解析回答');
assert(imageResult.historyHidden === false && imageResult.historyBadge === '1', '真实图片对话自动写入历史记录并显示角标 1');
console.log('image result:', JSON.stringify({ seconds: Math.round(metrics.timingsMs.mathImage / 100) / 10, katexNodes: imageResult.katexNodes, recognizedLength: imageResult.recognized.length, answerLength: imageResult.answer.length }));

await page.evaluate(() => { document.getElementById('chatScroll').scrollTop = 0; });
await page.waitForTimeout(400);
await page.screenshot({ path: screenshots + '/cloudflare-image-solution.png' });

// 2) IndexedDB persistence inspection.
const storedAfterImage = await page.evaluate(async () => {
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
    return records.map((r) => ({
        id: r.id, title: r.title, moduleId: r.moduleId, subjectName: r.subjectName, moduleName: r.moduleName,
        count: r.messages.length, hasImage: Boolean(r.messages[0].image), imagePrefix: r.messages[0].image?.dataUrl?.slice(0, 23),
        recognized: r.messages[0].recognized?.questionText?.slice(0, 20), hasConversationId: Boolean(r.conversationId),
        answerMeta: r.messages[1]?.meta,
    }));
});
assert(storedAfterImage.length === 1 && storedAfterImage[0].count === 2, 'IndexedDB 保存一条含 2 条消息的会话');
assert(storedAfterImage[0].hasImage && storedAfterImage[0].imagePrefix.startsWith('data:image/jpeg'), '历史记录保留题目图片预览');
assert(storedAfterImage[0].recognized.includes('已知函数') && storedAfterImage[0].hasConversationId, '历史记录保留识别文字和服务端会话令牌');
metrics.storedAfterImage = storedAfterImage[0];

// 3) History drawer, search and escape/focus behaviour.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await page.waitForTimeout(250);
const drawerInfo = await page.evaluate(() => ({
    hidden: document.getElementById('historyDrawer').hidden,
    expanded: document.getElementById('historyButton').getAttribute('aria-expanded'),
    itemCount: document.querySelectorAll('#historyList .history-item').length,
    title: document.querySelector('.history-item-title')?.textContent,
    meta: document.querySelector('.history-item-meta')?.innerText,
    preview: document.querySelector('.history-item-preview')?.innerText,
    active: document.querySelector('.history-item')?.classList.contains('is-active'),
    focused: document.activeElement?.id,
    drawerBox: (() => { const r = document.getElementById('historyDrawer').getBoundingClientRect(); return { x: r.x, width: r.width, height: r.height }; })(),
    clearDisabled: document.getElementById('historyClear').disabled,
}));
assert(drawerInfo.hidden === false && drawerInfo.expanded === 'true' && drawerInfo.itemCount === 1, '历史抽屉显示 1 条真实会话');
assert(drawerInfo.title.includes('已知函数'), '会话标题来自识别出的题干');
assert(drawerInfo.meta.includes('数学') && drawerInfo.meta.includes('习题解答') && drawerInfo.meta.includes('1 个问题') && drawerInfo.meta.includes('含图片'), '历史卡片显示学科、模块、问题数、含图片标识');
assert(drawerInfo.preview.length > 20 && drawerInfo.active === true, '历史卡片显示回答摘要并高亮当前会话');
assert(drawerInfo.focused === 'historySearch', '打开抽屉后焦点进入搜索框');
assert(drawerInfo.drawerBox.x + drawerInfo.drawerBox.width <= 1441 && drawerInfo.drawerBox.width === 400, '桌面抽屉宽度 400 且完整位于视口内');
metrics.drawerInfo = drawerInfo;
await page.screenshot({ path: screenshots + '/cloudflare-history-drawer.png' });

await page.locator('#historySearch').fill('顶点');
await page.waitForTimeout(120);
assert(await page.locator('#historyList .history-item').count() === 1, '搜索“顶点”命中真实历史对话');
await page.locator('#historySearch').fill('完全不存在的关键词xyz');
await page.waitForTimeout(120);
assert((await page.locator('.history-empty-title').innerText()).includes('没有找到相关对话'), '搜索无结果时显示专门的搜索空状态');
await page.locator('#historySearch').fill('');
await page.waitForTimeout(120);
assert(await page.locator('#historyList .history-item').count() === 1, '清空搜索恢复全部历史记录');
await page.keyboard.press('Escape');
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });
assert(await page.evaluate(() => document.getElementById('historyButton').getAttribute('aria-expanded') === 'false' && document.activeElement?.id === 'historyButton'), 'Esc 关闭抽屉并把焦点还给“记录”按钮');

// 4) Reload and restore the saved conversation from IndexedDB.
await page.reload({ waitUntil: 'domcontentloaded' });
await waitReady(page);
await page.waitForFunction(() => !document.getElementById('historyCount').hidden && document.getElementById('historyCount').textContent === '1', { timeout: 10000 });
assert(true, '刷新页面后历史角标从 IndexedDB 恢复为 1');
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-open', { timeout: 8000 });
await page.locator('#historyDrawer .history-open').first().click();
await page.waitForSelector('.message.user .message-image img', { timeout: 8000 });
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 5000 });
const restored = await page.evaluate(() => ({
    messageCount: document.querySelectorAll('.message').length,
    imageLoaded: (() => { const img = document.querySelector('.message-image img'); return Boolean(img && img.complete && img.naturalWidth > 0); })(),
    recognized: document.querySelector('.recognized-text')?.innerText || '',
    answer: document.querySelector('.assistant-bubble')?.innerText || '',
    katex: document.querySelectorAll('.assistant-bubble .katex').length,
    crumb: document.getElementById('crumbSubject')?.textContent + ' / ' + document.getElementById('crumbModule')?.textContent,
    emptyHidden: document.getElementById('emptyState').hidden,
}));
assert(restored.messageCount === 2 && restored.imageLoaded && restored.emptyHidden === true, '刷新后打开历史会话，图片与两条消息完整恢复');
assert(restored.recognized.includes('已知函数') && restored.answer.includes('顶点') && restored.katex >= 10, '恢复后的识别文字、回答和公式渲染均保持');
assert(restored.crumb.includes('数学'), '打开历史会话自动切换到记录的学科模块：' + restored.crumb);

// 5) Real follow-up on the restored conversation: context continuation + same record updated.
const previousAssistants = await assistantCount(page);
await page.locator('#messageInput').fill('第二问的最大值为什么在端点 x = 3 处取得？请用更直观的方式再讲一遍。');
const followupStart = now();
await page.locator('#sendButton').click();
await waitForNextAnswer(page, previousAssistants);
metrics.timingsMs.textFollowup = now() - followupStart;
const followup = await page.evaluate(() => ({
    messageCount: document.querySelectorAll('.message').length,
    lastAnswer: [...document.querySelectorAll('.assistant-bubble')].at(-1)?.innerText || '',
    historyBadge: document.getElementById('historyCount').textContent,
    historyHidden: document.getElementById('historyCount').hidden,
}));
assert(followup.messageCount === 4, '从历史记录继续提问后消息追加到同一会话（4 条）');
assert(followup.lastAnswer.includes('最大值') && (followup.lastAnswer.includes('3') || followup.lastAnswer.includes('x = 3')), '追问回答继续讨论区间最大值');
assert(followup.historyHidden === false && followup.historyBadge === '1', '继续提问更新原历史记录而不是产生重复记录');
console.log('follow-up result:', JSON.stringify({ seconds: Math.round(metrics.timingsMs.textFollowup / 100) / 10, answerLength: followup.lastAnswer.length }));
await page.evaluate(() => { document.getElementById('chatScroll').scrollTop = 0; });
await page.waitForTimeout(300);
await page.screenshot({ path: screenshots + '/cloudflare-history-restored.png' });

// 6) History drawer after follow-up, new-chat isolation, reopen and lightbox.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
const afterFollowup = await page.evaluate(() => ({
    count: document.querySelectorAll('#historyList .history-item').length,
    meta: document.querySelector('.history-item-meta')?.innerText || '',
    preview: document.querySelector('.history-item-preview')?.innerText || '',
    dbRecords: null,
}));
assert(afterFollowup.count === 1 && afterFollowup.meta.includes('2 个问题'), '同一会话更新为 1 条记录、2 个问题');
assert(afterFollowup.preview.length > 15 && afterFollowup.preview !== drawerInfo.preview, '历史摘要更新为最新一轮回答');
await page.waitForTimeout(200);
await page.screenshot({ path: screenshots + '/cloudflare-history-drawer.png' });
await page.locator('#historyClose').click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });

await page.locator('#newChatButton').click();
await page.waitForFunction(() => document.getElementById('emptyState').hidden === false && document.getElementById('messageList').hidden === true, { timeout: 5000 });
assert(await page.locator('#historyCount').innerText() === '1', '开始新对话不会删除已有历史记录');
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-open', { timeout: 8000 });
await page.locator('#historyDrawer .history-open').first().click();
await page.waitForFunction(() => document.querySelectorAll('.message').length === 4, { timeout: 8000 });
assert(true, '新对话后再次从历史抽屉打开，恢复 4 条消息');
await page.locator('.message-image').first().click();
await page.waitForSelector('#imageLightbox:not([hidden])', { timeout: 5000 });
const lightboxInfo = await page.evaluate(() => ({
    width: document.getElementById('imageLightboxImage').naturalWidth,
    caption: document.getElementById('imageLightboxCaption').textContent,
    focus: document.activeElement?.id,
    hidden: document.getElementById('imageLightbox').hidden,
}));
assert(lightboxInfo.width === 1100 && lightboxInfo.hidden === false && lightboxInfo.focus === 'imageLightboxClose', '点击题目图片打开大图，焦点进入关闭按钮');
assert(lightboxInfo.caption.includes('math-question'), '大图底部显示原始图片文件名');
await page.screenshot({ path: screenshots + '/cloudflare-image-lightbox.png' });
await page.keyboard.press('Escape');
await page.waitForFunction(() => document.getElementById('imageLightbox').hidden === true, { timeout: 3000 });
assert(await page.evaluate(() => document.activeElement?.classList.contains('message-image')), 'Esc 关闭大图后焦点返回原图片按钮');

// 7) Mobile viewport in the same browser context shares IndexedDB history.
const mobile = await context.newPage();
await mobile.setViewportSize({ width: 390, height: 844 });
watch(mobile, 'mobile');
await mobile.goto(base, { waitUntil: 'domcontentloaded' });
await waitReady(mobile);
await mobile.waitForFunction(() => !document.getElementById('historyCount').hidden, { timeout: 10000 });
assert(await mobile.locator('#historyButton').isVisible() && await mobile.locator('#imageButton').isVisible(), '手机宽度下“记录”和“传题”按钮仍可见');
const mobileOverflow = await mobile.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
assert(mobileOverflow.scrollWidth <= mobileOverflow.innerWidth + 1, '手机首页无横向溢出（' + JSON.stringify(mobileOverflow) + '）');
await mobile.locator('#historyButton').click();
await mobile.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await mobile.waitForTimeout(250);
const mobileDrawer = await mobile.evaluate(() => {
    const drawer = document.getElementById('historyDrawer').getBoundingClientRect();
    const button = document.getElementById('historyButton').getBoundingClientRect();
    return { drawerX: drawer.x, drawerWidth: drawer.width, drawerRight: drawer.right, buttonWidth: button.width, buttonLabelHidden: getComputedStyle(document.querySelector('.history-button-label')).display === 'none' };
});
assert(mobileDrawer.drawerWidth <= 390 && mobileDrawer.drawerX >= 0 && mobileDrawer.drawerRight <= 391, '手机历史抽屉完整位于 390px 视口内');
assert(mobileDrawer.buttonWidth === 36 && mobileDrawer.buttonLabelHidden, '手机顶部历史按钮收起文字标签为 36px 图标按钮');
await mobile.screenshot({ path: screenshots + '/cloudflare-history-mobile.png' });
await mobile.locator('#historyClose').click();
await mobile.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });
await mobile.locator('#historyButton').click();
await mobile.waitForSelector('#historyDrawer.open .history-open', { timeout: 8000 });
await mobile.locator('#historyDrawer .history-open').first().click();
await mobile.waitForFunction(() => document.querySelectorAll('.message').length === 4, { timeout: 8000 });
await mobile.evaluate(() => { document.getElementById('chatScroll').scrollTop = 0; });
await mobile.waitForTimeout(350);
const mobileArticle = await mobile.evaluate(() => {
    const image = document.querySelector('.message-image')?.getBoundingClientRect();
    const attach = document.getElementById('imageButton')?.getBoundingClientRect();
    return {
        scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
        imageWidth: image?.width, imageLeft: image?.left, imageRight: image?.right,
        attachWidth: attach?.width, attachLeft: attach?.left, attachRight: attach?.right,
        attachLabelHidden: getComputedStyle(document.querySelector('.composer-attach-label')).display === 'none',
        messageCount: document.querySelectorAll('.message').length,
    };
});
assert(mobileArticle.scrollWidth <= mobileArticle.innerWidth + 1, '手机历史会话页面无横向溢出');
assert(mobileArticle.imageWidth <= 300 && mobileArticle.imageLeft >= 0 && mobileArticle.imageRight <= 390, '手机消息图片自适应宽度且完整可见');
assert(mobileArticle.attachWidth === 27 && mobileArticle.attachLabelHidden && mobileArticle.attachRight <= 390, '手机输入区“传题”收为 27px 图标按钮');
metrics.mobile = { ...mobileDrawer, ...mobileArticle };
await mobile.screenshot({ path: screenshots + '/cloudflare-image-mobile.png' });
await mobile.locator('.message-image').first().click();
await mobile.waitForSelector('#imageLightbox:not([hidden])', { timeout: 5000 });
const mobileLightbox = await mobile.evaluate(() => {
    const rect = document.getElementById('imageLightboxImage').getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: rect.width, height: rect.height, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
});
assert(mobileLightbox.left >= 0 && mobileLightbox.right <= mobileLightbox.innerWidth + 1 && mobileLightbox.width > 250 && mobileLightbox.height > 150 && mobileLightbox.scrollWidth <= mobileLightbox.innerWidth + 1, '手机大图在视口内按比例缩放且完整可见（' + JSON.stringify(mobileLightbox) + '）');
await mobile.locator('#imageLightboxClose').click();
await mobile.waitForFunction(() => document.getElementById('imageLightbox').hidden === true, { timeout: 3000 });

metrics.finishedAt = new Date().toISOString();
assert(errors.length === 0, '整个真实在线流程无 pageerror 或 console.error（' + errors.length + ' 条）');
await writeFile(path.join(os.tmpdir(), 'gaokao-v12-real-metrics.json'), JSON.stringify({ metrics, imageResult, followup, storedAfterImage, drawerInfo, restored, mobileDrawer, mobileArticle }, null, 2));
await browser.close();
console.log('ALL REAL E2E CHECKS PASSED', JSON.stringify(metrics.timingsMs));
