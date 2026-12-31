/**
 * v1.2 历史对话 / 图片交互界面回归（不调用真实模型）。
 *
 * 该脚本在全新的无头 Edge 浏览器配置中运行：用 IndexedDB 写入 5 条测试夹具历史，
 * 验证分组、搜索、二次确认删除、清空、恢复含图片会话、KaTeX 排版、手机布局、
 * 教师模式不打开/不保存历史，以及附件状态切换。不会改动真实用户浏览器里的历史记录。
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
});
const errors = [];
const watch = (page, label) => {
    page.on('pageerror', (error) => errors.push(`${label} pageerror: ${error.message}`));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`${label} console: ${message.text()}`); });
};
const waitReady = (page) => page.waitForFunction(() => (document.getElementById('modelStatus')?.textContent || '').includes('就绪'), { timeout: 40000 });

// ============================== Desktop UI, search, delete, switcher, teacher ==============================
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' });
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

await seed(page, fixtures());
await page.reload({ waitUntil: 'domcontentloaded' });
await waitReady(page);
await page.waitForFunction(() => document.getElementById('historyCount').textContent === '5' && !document.getElementById('historyCount').hidden, { timeout: 10000 });
assert(true, '5 条预置历史记录从 IndexedDB 载入，角标显示 5');

await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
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
await page.waitForFunction(() => document.getElementById('historyCount').textContent === '4' && document.querySelectorAll('#historyList .history-item').length === 4, { timeout: 5000 });
assert((await page.locator('#historyList .history-item').allInnerTexts()).every((t) => !t.includes('英语定语从句')), '二次确认后只删除目标记录，当前其他记录保留');
const activeItem = page.locator('#historyList .history-item.is-active');
await activeItem.locator('.history-delete').click();
await activeItem.locator('.history-delete').click();
await page.waitForFunction(() => document.getElementById('historyCount').textContent === '3' && document.querySelectorAll('#historyList .history-item').length === 3, { timeout: 5000 });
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

// Teacher mode UI: no history saving, upload status reflects teacher mode, normal mode restored.
if (!password) throw new Error('TEACHER_PASSWORD is required for teacher UI checks');
await page.locator('#teacherSwitch').click();
await page.waitForSelector('#teacherModal.open', { timeout: 5000 });
await page.locator('#teacherPassword').fill(password);
await page.locator('#teacherSubmit').click();
await page.waitForFunction(() => document.getElementById('teacherModal').hidden === true && document.getElementById('modePillText').textContent.includes('教师模式'), { timeout: 15000 });
assert(true, '教师密码登录成功，进入教师模式');
await page.locator('#historyButton').click();
await page.waitForSelector('.toast.info', { timeout: 4000 });
assert(await page.locator('#historyDrawer').isHidden() && (await page.locator('.toast.info').last().innerText()).includes('教师模式对话不保存'), '教师模式下点击记录只提示不保存，不打开历史抽屉');
await page.locator('#imageInput').setInputFiles(imagePath);
await page.waitForSelector('#composerAttachment:not([hidden])', { timeout: 10000 });
assert((await page.locator('#attachmentStatus').innerText()).includes('将结合图片直接回答'), '教师模式图片附件状态改为“结合图片直接回答”');
await page.locator('#attachmentRemove').click();
await page.waitForFunction(() => document.getElementById('composerAttachment').hidden === true, { timeout: 3000 });
assert(await page.locator('#imageInput').inputValue() === '', '移除图片后文件输入复位，可重新选择同一张图片');
await page.locator('#teacherSwitch').click();
await page.waitForFunction(() => document.getElementById('modePillText').textContent.includes('仅限高中九科') && document.getElementById('teacherModal').hidden === true, { timeout: 15000 });
assert(true, '退出教师模式后恢复九科限制');
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-empty', { timeout: 5000 });
assert(true, '退出教师模式后历史抽屉可正常打开，教师对话未写入记录');
await page.locator('#historyClose').click();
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
await browser.close();
console.log('ALL UI/CRUD/MOBILE CHECKS PASSED', checks.length);
