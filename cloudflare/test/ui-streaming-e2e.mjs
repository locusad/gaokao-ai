/**
 * v1.3 在线真实流式对话浏览器验收（教师模式会真实调用 Workers AI，消耗免费额度）。
 *
 * 在真实 Edge 中登录教师模式，提交一个长回答问题，轮询 .message.assistant.streaming
 * 观察助手气泡文字从少量增加到完整显示；验证阶段文案、最终消息落盘与 KaTeX、教师模式
 * 记录写入本机历史并可在教师模式下重新打开；退出后用正常模式发硬规则拒答验证 SSE、历史 +1，
 * 以及正常模式下教师记录被锁定且不泄露正文。
 * 截图保存到 docs/screenshots/cloudflare-streaming.png（流式中）与 cloudflare-streaming-done.png。
 *
 * 用法（仓库根目录，Node.js 24+、playwright-core、Edge、真实教师密码环境变量）：
 *   TEACHER_PASSWORD=... PLAYWRIGHT_CORE_PATH=C:/path/to/playwright-core \
 *   node cloudflare/test/ui-streaming-e2e.mjs
 * 可选：BASE_URL、SCREENSHOT_DIR（默认 docs/screenshots）、EDGE_PATH。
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
const password = process.env.TEACHER_PASSWORD;
if (!password) throw new Error('TEACHER_PASSWORD required');
const errors = [];
const requestsFailed = [];
const out = { startedAt: new Date().toISOString() };
function assert(condition, message) {
    if (!condition) throw new Error('ASSERT: ' + message);
    console.log('OK  ' + message);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await chromium.launch({ executablePath: edgePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' });
const page = await context.newPage();
page.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
page.on('requestfailed', (request) => { if (!request.url().endsWith('/favicon.ico')) requestsFailed.push(request.url() + ' ' + (request.failure()?.errorText || '')); });

await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => (document.getElementById('modelStatus')?.textContent || '').includes('就绪'), { timeout: 40000 });
const capabilities = await page.evaluate(async () => (await (await fetch('/api/catalog')).json()).capabilities);
console.log('capabilities:', JSON.stringify(capabilities));
assert(capabilities && capabilities.streaming === true, '在线目录声明 capabilities.streaming=true');
await page.screenshot({ path: path.join(screenshots, 'cloudflare-home.png') });

// ---------- Teacher mode: real model streamed through the actual UI ----------
await page.locator('#teacherSwitch').click();
await page.waitForSelector('#teacherModal.open', { timeout: 5000 });
await page.locator('#teacherPassword').fill(password);
await page.locator('#teacherSubmit').click();
await page.waitForFunction(() => document.getElementById('teacherModal').hidden === true && document.getElementById('modePillText').textContent.includes('教师模式'), { timeout: 15000 });
assert(true, '教师模式登录成功');

const question = '请用800字左右，分几个小节详细讲解光合作用的光反应和暗反应：要说明场所、物质变化、能量转化，并解释两者如何联系，最后用一句话总结。';
await page.locator('#messageInput').fill(question);
const startedAt = Date.now();
await page.locator('#sendButton').click();
const observations = [];
let midShotSaved = false;
let finalState = null;
let pendingSeen = new Set();
for (let step = 0; step < 800; step += 1) {
    const snap = await page.evaluate(() => {
        const pendingText = document.querySelector('.message.pending .pending-text')?.textContent || '';
        const streamingBubble = document.querySelector('.message.assistant.streaming .assistant-bubble');
        const bubbles = [...document.querySelectorAll('.message.assistant:not(.pending) .assistant-bubble')];
        const lastBubble = bubbles.at(-1);
        return {
            pendingText,
            pending: Boolean(document.querySelector('.message.pending')),
            streaming: Boolean(streamingBubble),
            streamLen: streamingBubble ? streamingBubble.innerText.length : 0,
            assistantCount: bubbles.length,
            lastLen: lastBubble ? lastBubble.innerText.length : 0,
            katex: lastBubble ? lastBubble.querySelectorAll('.katex').length : 0,
            lastText: lastBubble ? lastBubble.innerText : '',
            streamingClass: Boolean(document.querySelector('.message.assistant.streaming')),
            historyCount: document.getElementById('historyCount').hidden ? '0' : document.getElementById('historyCount').textContent,
        };
    });
    const at = Date.now() - startedAt;
    if (snap.pendingText) pendingSeen.add(snap.pendingText);
    if (snap.streaming) {
        if (observations.length === 0 || observations.at(-1).len !== snap.streamLen) {
            observations.push({ at, len: snap.streamLen });
        }
        if (!midShotSaved && snap.streamLen >= 90) {
            await page.screenshot({ path: path.join(screenshots, 'cloudflare-streaming.png') });
            midShotSaved = true;
            out.midShotAt = at;
            out.midShotLen = snap.streamLen;
        }
    }
    if (snap.assistantCount > 0 && !snap.pending && !snap.streamingClass) {
        finalState = { ...snap, at };
        break;
    }
    if (snap.lastText && !snap.pending && snap.assistantCount > 0 && !snap.streaming && !snap.streamingClass) {
        finalState = { ...snap, at };
        break;
    }
    await sleep(22);
}
out.teacherTimeline = { startedAt, observations: observations.slice(0, 120), observationCount: observations.length, phases: [...pendingSeen] };
if (!finalState) {
    console.log('observations tail:', JSON.stringify(observations.slice(-10)));
    throw new Error('stream did not finish in time; observations=' + observations.length);
}
out.teacherFinal = { at: finalState.at, len: finalState.lastLen, katex: finalState.katex, pending: finalState.pending, streaming: finalState.streaming, historyCount: finalState.historyCount, preview: finalState.lastText.slice(0, 120) };
console.log('pending phases seen:', JSON.stringify([...pendingSeen]));
console.log('stream lengths:', JSON.stringify(observations.filter((item, index) => index === 0 || item.len - observations[index - 1].len >= 15 || index === observations.length - 1).map((item) => `${item.at}ms:${item.len}`).slice(0, 30)));
console.log('stream observation count:', observations.length, 'first:', JSON.stringify(observations[0] || null), 'last:', JSON.stringify(observations.at(-1) || null));
console.log('final:', JSON.stringify({ at: finalState.at, len: finalState.lastLen, katex: finalState.katex, historyCount: finalState.historyCount }));
assert(observations.length >= 4, '教师回答在真实浏览器中经历了多个流式增量状态（观察到 ' + observations.length + ' 个不同长度）');
const firstStream = observations[0];
const lastStream = observations.at(-1);
assert(firstStream.len < lastStream.len && lastStream.len >= 300, '助手气泡文字从 ' + firstStream.len + ' 增长到 ' + lastStream.len + '，说明不是一次性整段出现');
assert(lastStream.at - firstStream.at >= 150, '流式更新持续约 ' + (lastStream.at - firstStream.at) + 'ms');
assert(finalState && !finalState.pending && !finalState.streaming && finalState.assistantCount === 1, 'done 事件后加载气泡被最终助手消息替换，流式状态结束');
assert(finalState.lastLen >= 300 && (finalState.katex >= 1 || !finalState.lastText.includes('$')), '最终回答完整显示；包含公式时使用 KaTeX 排版（本次公式节点 ' + finalState.katex + '）');
assert(out.teacherTimeline.phases.some((label) => label.includes('正在思考并组织回答')), '等待阶段显示教师模式阶段文案');
assert(finalState.historyCount === '1', '教师模式流式对话新建本机记录并显示未读角标 1');
await page.evaluate(() => { document.getElementById('chatScroll').scrollTop = 0; });
await sleep(200);
await page.screenshot({ path: path.join(screenshots, 'cloudflare-streaming-done.png') });
// v1.4: teacher history is recorded and can be opened while still in teacher mode.
const teacherDb = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const req = indexedDB.open('gaokao-ai-history', 1); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    const records = await new Promise((resolve, reject) => { const req = db.transaction('conversations', 'readonly').objectStore('conversations').getAll(); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    db.close();
    return records.map((r) => ({ id: r.id, mode: r.mode, title: r.title, moduleId: r.moduleId, messages: r.messages.length, answerMeta: r.messages[1]?.meta, hasConversationId: typeof r.conversationId === 'string' && r.conversationId.length > 20 }));
});
out.teacherDb = teacherDb;
assert(teacherDb.length === 1 && teacherDb[0].mode === 'teacher' && teacherDb[0].messages === 2, '教师模式对话以 mode=teacher 写入 IndexedDB');
assert(teacherDb[0].moduleId === null && teacherDb[0].answerMeta?.mode === 'teacher' && teacherDb[0].hasConversationId, '教师历史不绑定学科模块，保留教师回答 meta 与会话令牌');
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await sleep(150);
const teacherDrawer = await page.evaluate(() => ({
    badgeHidden: document.getElementById('historyCount').hidden,
    locked: Boolean(document.querySelector('#historyList .history-item.is-locked')),
    tag: document.querySelector('#historyList .history-tag')?.textContent || '',
    title: document.querySelector('#historyList .history-item-title')?.textContent || '',
    preview: document.querySelector('#historyList .history-item-preview')?.textContent || '',
    lockFlag: document.querySelector('#historyList .history-lock-flag')?.textContent || '',
}));
out.teacherDrawer = teacherDrawer;
assert(teacherDrawer.badgeHidden, '教师模式打开记录抽屉时隐藏顶部数量角标');
assert(!teacherDrawer.locked && teacherDrawer.tag === '教师模式 · 自由问答' && teacherDrawer.title.includes('光合作用') && teacherDrawer.preview.length > 15, '教师模式抽屉解锁完整显示教师记录（标题/预览/教师标签）');
await page.screenshot({ path: path.join(screenshots, 'cloudflare-teacher-history.png') });
await page.locator('#historyDrawer .history-open').first().click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true && document.querySelectorAll('.message').length === 2 && Boolean(document.querySelector('.assistant-bubble.teacher-answer')), { timeout: 8000 });
assert(await page.locator('#historyCount').isHidden(), 'v1.7：教师模式点开记录并关闭抽屉后角标保持清零，教师记录仍可重新打开恢复');

// ---------- Exit teacher; normal hard-rule stream is quick and verifies normal SSE path in UI ----------
await page.locator('#teacherSwitch').click();
await page.waitForFunction(() => document.getElementById('modePillText').textContent.includes('仅限高中九科') && document.getElementById('teacherModal').hidden === true, { timeout: 15000 });
await page.locator('#messageInput').fill('帮我写一首关于秋天的歌词。');
const normalStart = Date.now();
await page.locator('#sendButton').click();
await page.waitForFunction(() => {
    const bubbles = [...document.querySelectorAll('.message.assistant:not(.pending):not(.streaming) .assistant-bubble')];
    return bubbles.length > 0 && !document.querySelector('.message.pending');
}, { timeout: 12000 });
const normalInfo = await page.evaluate(() => ({
    normalAnswer: document.querySelector('.message.assistant:not(.pending):not(.streaming) .assistant-bubble')?.innerText.trim() || '',
    historyCount: document.getElementById('historyCount').hidden ? '0' : document.getElementById('historyCount').textContent,
    messages: document.querySelectorAll('.message').length,
}));
out.normalHardRule = { elapsedMs: Date.now() - normalStart, ...normalInfo };
console.log('normal hard rule:', JSON.stringify(out.normalHardRule));
assert(normalInfo.normalAnswer === '请提问与高中科目有关的问题', '退出教师模式后，正常模式 SSE 路径的固定拒答逐字正确');
assert(normalInfo.historyCount === '1', 'v1.7：已读的教师记录不再计入角标；正常模式新建拒答记录后未读角标重新出现为 1（本机共 2 条）');

// Normal mode sees the teacher record as locked/masked and contains no teacher-mode secret text.
await page.locator('#historyButton').click();
await page.waitForSelector('#historyDrawer.open .history-item', { timeout: 8000 });
await sleep(150);
const lockedView = await page.evaluate(() => {
    const drawer = document.getElementById('historyDrawer');
    const locked = drawer.querySelector('#historyList .history-item.is-locked');
    return {
        badgeHidden: document.getElementById('historyCount').hidden,
        count: drawer.querySelectorAll('#historyList .history-item').length,
        lockedCount: drawer.querySelectorAll('#historyList .history-item.is-locked').length,
        lockedTitle: locked?.querySelector('.history-item-title')?.textContent || '',
        lockedPreview: locked?.querySelector('.history-item-preview')?.textContent || '',
        lockedTag: locked?.querySelector('.history-tag')?.textContent || '',
        lockFlag: locked?.querySelector('.history-lock-flag')?.textContent || '',
        drawerText: drawer.innerText,
    };
});
out.normalLockedHistory = lockedView;
assert(lockedView.badgeHidden && lockedView.count === 2 && lockedView.lockedCount === 1, '正常模式打开抽屉：角标隐藏，共 2 条记录，其中 1 条教师记录锁定');
assert(lockedView.lockedTitle === '教师模式对话' && lockedView.lockedTag === '教师模式 · 自由问答' && lockedView.lockFlag === '需开启教师模式' && lockedView.lockedPreview.includes('开启教师模式后可查看'), '正常模式教师记录显示锁定标题/预览/标签提示');
assert(!lockedView.drawerText.includes('光合作用'), '正常模式抽屉不泄露教师记录的题干与回答正文');
await page.locator('#historyClose').click();
await page.waitForFunction(() => document.getElementById('historyDrawer').hidden === true, { timeout: 3000 });
assert(await page.locator('#historyCount').isHidden() && (await page.evaluate(async () => new Promise((resolve) => { const req = indexedDB.open('gaokao-ai-history', 1); req.onsuccess = () => { const db = req.result; const count = db.transaction('conversations', 'readonly').objectStore('conversations').count(); count.onsuccess = () => { db.close(); resolve(count.result); }; }; }))) === 2, 'v1.7：正常模式打开记录查看两条后关闭抽屉，角标保持清零而本机仍保存 2 条记录');
await writeFile(path.join(os.tmpdir(), 'gaokao-stream-browser.json'), JSON.stringify(out, null, 2));
assert(errors.length === 0, '流式 UI 测试无 pageerror/console.error（' + errors.length + ' 条）');
assert(requestsFailed.length === 0, '流式 UI 测试无失败请求（' + requestsFailed.length + ' 条）');
console.log('ALL STREAM BROWSER CHECKS PASSED');
await browser.close();
