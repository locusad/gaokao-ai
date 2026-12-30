/**
 * 可选的真实浏览器冒烟脚本（需要 Node.js、playwright-core 和本机 Edge/Chrome）。
 * 用法示例：
 *   PLAYWRIGHT_CORE_PATH=C:/path/to/playwright-core BASE_URL=http://127.0.0.1:8080 \
 *   EDGE_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
 *   node scripts/ui-smoke.mjs
 *
 * 脚本会连接真实后端与本地模型，依次验证：首页、正常问答、范围拒答、
 * 模块切换、教师密码弹窗（错误/正确密码）、教师自由问答、退出恢复九科限制和移动端导航。
 */
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
    ({ chromium } = require('playwright-core'));
} catch (error) {
    ({ chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core'));
}

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:8080';
const edgePath = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const screenshots = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const refusal = '请提问与高中科目有关的问题';
const timeout = 200000;

function assert(condition, message) {
    if (!condition) {
        throw new Error(`断言失败：${message}`);
    }
}

async function answerCount(page, count) {
    await page.waitForFunction(
        (expected) => document.querySelectorAll('.message.assistant:not(.pending)').length >= expected,
        count,
        { timeout }
    );
}

async function main() {
    await mkdir(screenshots, { recursive: true });
    const browser = await chromium.launch({
        executablePath: edgePath,
        headless: true,
        args: ['--disable-gpu', '--hide-scrollbars']
    });
    try {
    const context = await browser.newContext({
        viewport: { width: 1440, height: 960 },
        locale: 'zh-CN',
        deviceScaleFactor: 1
    });
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().includes('401')) {
            consoleErrors.push(message.text());
        }
    });

    console.log('1. 打开首页并检查九科、24 个模块目录');
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('.subject-tile');
    await page.waitForSelector('.status-dot.online', { timeout: 10000 });
    assert(await page.locator('.subject-tile').count() === 9, '应有 9 个学科');
    assert((await page.locator('.module-item').count()) === 3, '数学默认应有 3 个模块');
    assert((await page.locator('#emptyTitle').innerText()).includes('想弄懂'), '首页标题应正确显示');
    await page.screenshot({ path: path.join(screenshots, 'desktop-home.png') });

    console.log('2. 真实提问一道数学题，检查公式与 Markdown');
    await page.fill('#messageInput', '解方程：x² - 5x + 6 = 0，并写出完整步骤。');
    await page.click('#sendButton');
    await page.waitForSelector('.message.pending');
    await answerCount(page, 1);
    await page.waitForTimeout(800);
    const mathAnswer = await page.locator('.message.assistant:not(.pending) .assistant-bubble').last().innerText();
    assert(mathAnswer.length > 60, '数学回答应非空');
    assert(/x.*[=＝].*[23]/.test(mathAnswer.replace(/\s+/g, ' ')), '数学回答应包含解 x=2 或 x=3');
    assert(await page.locator('.message.assistant .katex').count() > 0, '回答中的 LaTeX 应被 KaTeX 渲染');
    const scrollGap = await page.evaluate(() => {
        const area = document.getElementById('chatScroll');
        return area.scrollHeight - area.scrollTop - area.clientHeight;
    });
    assert(scrollGap < 10, `回答完成后对话区应滚动到底部，当前差距 ${scrollGap}`);
    await page.screenshot({ path: path.join(screenshots, 'desktop-chat.png') });

    console.log('3. 正常模式输入“帮我生成短篇小说”，应返回固定拒答语');
    await page.fill('#messageInput', '帮我生成短篇小说');
    await page.click('#sendButton');
    await answerCount(page, 2);
    await page.waitForTimeout(450);
    const refused = (await page.locator('.message.assistant:not(.pending) .assistant-bubble').last().innerText()).trim();
    assert(refused === refusal, `拒答语应完全一致，实际为：${refused}`);
    assert(await page.locator('.message.user').count() === 2, '拒答后用户消息应保留在界面上');

    console.log('4. 切换到语文 / 作文批改，应开启新的对话');
    await page.locator('.subject-tile[data-subject-id="chinese"]').click();
    await page.waitForFunction(() => document.querySelector('#crumbSubject').textContent === '语文');
    await page.locator('.module-item[data-module-id="chinese-essay-review"]').click();
    await page.waitForFunction(() => document.querySelector('#crumbModule').textContent === '作文批改');
    assert(await page.locator('.message').count() === 0, '切换模块应清空当前对话');
    assert((await page.locator('#emptyEyebrow').innerText()).includes('语文 · 作文批改'), '空状态应显示当前模块');

    console.log('5. 打开教师模式弹窗，验证错误密码与初始密码 8888');
    await page.click('#teacherSwitch');
    await page.waitForSelector('#teacherModal.open');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(screenshots, 'teacher-modal.png') });
    await page.fill('#teacherPassword', '0000');
    await page.click('#teacherSubmit');
    await page.waitForFunction(() => document.querySelector('#teacherError').textContent.length > 0);
    assert((await page.locator('#teacherError').innerText()).includes('密码错误'), '错误密码应提示密码错误');
    assert(!(await page.locator('#teacherSwitch').getAttribute('aria-checked')).includes('true'), '错误密码不得开启教师模式');
    await page.fill('#teacherPassword', '8888');
    await page.click('#teacherSubmit');
    await page.waitForFunction(() => document.querySelector('#teacherSwitch').getAttribute('aria-checked') === 'true');
    await page.waitForSelector('#teacherModal', { state: 'hidden' });
    assert((await page.locator('#modePillText').innerText()).includes('教师模式'), '顶栏应显示教师模式');
    assert(await page.locator('.subject-tile').first().isDisabled(), '教师模式下学科导航应被锁定');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(screenshots, 'teacher-home.png') });

    console.log('6. 教师模式下提一个九科范围外的创作请求，应被允许回答');
    await page.fill('#messageInput', '请写一个三句话的短篇故事开头，主题是机器人参加高考。');
    await page.click('#sendButton');
    await page.waitForSelector('.message.pending');
    await answerCount(page, 1);
    await page.waitForTimeout(650);
    const teacherAnswer = (await page.locator('.message.assistant:not(.pending) .assistant-bubble').last().innerText()).trim();
    assert(teacherAnswer !== refusal, '教师模式不应返回固定拒答语');
    assert(teacherAnswer.length > 10, '教师模式应返回正常回答');
    assert(await page.locator('.message.assistant .teacher-answer').count() === 1, '教师模式回答应有独立样式');
    await page.screenshot({ path: path.join(screenshots, 'teacher-chat.png') });

    console.log('7. 关闭教师模式，应清空教师会话并恢复九科限制');
    await page.click('#teacherSwitch');
    await page.waitForFunction(() => document.querySelector('#teacherSwitch').getAttribute('aria-checked') === 'false');
    await page.waitForFunction(() => document.querySelector('#crumbSubject').textContent === '语文');
    assert((await page.locator('#emptyTitle').innerText()).includes('想弄懂'), '退出教师模式后应回到正常空状态');
    assert(await page.locator('.subject-tile').first().isEnabled(), '退出教师模式后学科导航应恢复');
    assert(await page.locator('.message').count() === 0, '退出教师模式应清空对话，避免上下文串用');

    console.log('8. 移动端视口：菜单导航、侧边栏与布局');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.status-dot.online', { timeout: 10000 });
    await page.screenshot({ path: path.join(screenshots, 'mobile-home.png') });
    assert(await page.locator('#menuButton').isVisible(), '移动端应显示菜单按钮');
    await page.click('#menuButton');
    await page.waitForSelector('#sidebar.open');
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(screenshots, 'mobile-navigation.png') });
    await page.locator('.subject-tile[data-subject-id="geography"]').click();
    await page.locator('.module-item[data-module-id="geography-chart"]').click();
    await page.waitForFunction(() => document.querySelector('#crumbSubject').textContent === '地理');
    await page.waitForFunction(() => document.querySelector('#crumbModule').textContent === '图表判读');
    await page.waitForFunction(() => !document.querySelector('#sidebar').classList.contains('open'));
    await page.waitForTimeout(450);
    await page.fill('#messageInput', '等高线密集的地方坡度陡还是缓？为什么？');
    await page.screenshot({ path: path.join(screenshots, 'mobile-composer.png') });

    assert(pageErrors.length === 0, `页面出现 JS 异常：${pageErrors.join(' | ')}`);
    assert(consoleErrors.length === 0, `控制台出现错误：${consoleErrors.join(' | ')}`);

    console.log('全部浏览器场景通过。截图目录：' + screenshots);
    } finally {
        await browser.close().catch(() => {});
    }
}

main().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
});
