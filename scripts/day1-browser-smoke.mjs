// Day 1 环境冒烟验证：无头 Chrome + CDP，非正式自动化框架（Day 7 起另用 Selenium）
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = 'http://localhost:3000';
const DEBUG_PORT = 9333;
const ROOT = process.cwd();
const PROFILE = path.join(ROOT, 'logs', 'chrome-profile-day1');
const SHOTS = path.join(ROOT, 'screenshots');
const EVIDENCE = path.join(ROOT, 'docs', 'evidence', 'day1-smoke-evidence.json');
const EMAIL = 'admin@juice-sh.op';
const PASSWORD = 'admin123';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evidence = { startedAt: new Date().toISOString(), baseUrl: BASE, chrome: CHROME };
let chrome = null; let cdp = null; let exitCode = 0;

class CDP {
  constructor(wsUrl) { this.ws = new WebSocket(wsUrl); this.id = 0; this.pending = new Map(); }
  open() { return new Promise((res, rej) => { this.ws.addEventListener('open', () => res()); this.ws.addEventListener('error', () => rej(new Error('CDP WebSocket error'))); }); }
  listen() { this.ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result); } }); }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async eval(expression) { const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('eval error: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)); return r.result.value; }
  close() { try { this.ws.close(); } catch {} }
}

async function waitJs(expression, label, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs; let lastErr = null;
  while (Date.now() < end) {
    try { if (await cdp.eval('Boolean(' + expression + ')')) return true; } catch (e) { lastErr = e; }
    await sleep(250);
  }
  let tail = ''; try { tail = (await cdp.eval('document.body.innerText')).slice(0, 400).replace(/\s+/g, ' '); } catch {}
  throw new Error(`等待超时: ${label}; url=${await cdp.eval('location.href').catch(() => '?')}; 页面文字=${tail}; err=${lastErr ?? ''}`);
}
async function shot(name) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const p = path.join(SHOTS, name); fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
  console.log('SCREENSHOT ' + p); return p;
}
async function clickText(text) {
  return await cdp.eval(`(() => { const t = ${JSON.stringify(text)}; const els = [...document.querySelectorAll('button,a,[role=button]')].filter(e => e.offsetParent !== null && (e.innerText || '').trim().includes(t)); if (!els.length) return false; els[0].click(); return true; })()`);
}

function killDay1Chrome() {
  try {
    execFileSync('pwsh', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -match 'chrome-profile-day1' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { stdio: 'ignore' });
  } catch {}
  if (chrome) { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} }
}

async function main() {
  killDay1Chrome();
  await sleep(1000);
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(path.join(ROOT, 'logs'), { recursive: true }); fs.mkdirSync(path.dirname(EVIDENCE), { recursive: true });
  chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1440,1000', '--lang=en-US', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`); if (r.ok) { targets = await r.json(); if (targets.some((t) => t.type === 'page')) break; } } catch {} await sleep(500); }
  if (!targets) throw new Error('Chrome 调试端点未就绪');
  const page = targets.find((t) => t.type === 'page');
  cdp = new CDP(page.webSocketDebuggerUrl); cdp.listen(); await cdp.open();
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  // 1. 首页
  await cdp.send('Page.navigate', { url: BASE + '/' });
  await waitJs("document.readyState === 'complete' && document.title.includes('Juice Shop')", '首页标题', 45000);
  await waitJs("document.querySelectorAll('mat-card').length > 0", '首页商品卡片加载');
  await sleep(800);
  const dismissed = [];
  if (await cdp.eval(`(() => { const b = document.querySelector('button[aria-label="Close Welcome Banner"]'); if (b) { b.click(); return true; } return false; })()`)) dismissed.push('welcome');
  await sleep(400);
  if (await clickText('Me want it!')) dismissed.push('cookie');
  await sleep(800);
  // 浏览器语言提示条带 Force page reload 操作，点击后重载首页可得到干净截图
  if (await clickText('Force page reload')) {
    await sleep(600);
    await waitJs("document.readyState === 'complete' && document.querySelectorAll('mat-card').length > 0", '首页语言提示重载完成', 30000);
    await sleep(800);
    dismissed.push('languageSnackbarReload');
  }
  const homeText = await cdp.eval('document.body.innerText');
  evidence.home = {
    title: await cdp.eval('document.title'), url: await cdp.eval('location.href'),
    productCards: await cdp.eval("document.querySelectorAll('mat-card').length"),
    pagerLine: homeText.split('\n').map((s) => s.trim()).find((s) => s.includes('of 46')) ?? null,
    dismissed, firstProduct: await cdp.eval("document.querySelector('mat-card')?.innerText.split('\\n')[0]"),
    snackbarText: await cdp.eval("document.querySelector('.mat-mdc-snack-bar-label')?.innerText ?? null")
  };
  await shot('day1-home.png');
  console.log('HOME ' + JSON.stringify(evidence.home));

  // 2. 登录（默认演示账号，本机练习用）
  await cdp.eval("location.hash = '#/login'");
  await waitJs("!!document.querySelector('input#email')", '登录页邮箱输入框');
  await waitJs("!!document.querySelector('input#password')", '登录页密码输入框');
  const filled = await cdp.eval(`(() => {
    const setv = (el, v) => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
    const e = document.querySelector('input#email'); const p = document.querySelector('input#password');
    setv(e, ${JSON.stringify(EMAIL)}); setv(p, ${JSON.stringify(PASSWORD)});
    return { email: e.value, pwdLength: p.value.length, loginButton: !!document.querySelector('button#loginButton') };
  })()`);
  console.log('FILLED ' + JSON.stringify(filled));
  await sleep(300);
  if (!filled.loginButton) throw new Error('未找到登录按钮 button#loginButton');
  await cdp.eval("document.querySelector('button#loginButton').click()");
  await waitJs("!!localStorage.getItem('token') || /Invalid email or password|错误/.test(document.body.innerText)", '登录结果', 20000);
  const tokenOk = await cdp.eval("!!localStorage.getItem('token')");
  if (!tokenOk) throw new Error('登录未成功: ' + (await cdp.eval('document.body.innerText')).slice(0, 400));
  await waitJs("!location.hash.includes('login')", '登录后离开登录页', 15000);
  await sleep(1000);
  evidence.login = {
    account: EMAIL, emailFilled: filled.email, pwdMaskedLength: filled.pwdLength,
    tokenPresentInLocalStorage: tokenOk, localStorageKeys: await cdp.eval('Object.keys(localStorage)'),
    afterLoginUrl: await cdp.eval('location.href'),
    welcomeOrMenuReady: await cdp.eval("document.querySelector('#navbarAccount') !== null")
  };
  // 登录成功会触发 Juice Shop 挑战完成横幅；重载到首页清除临时横幅，再截取证据
  await cdp.eval("location.hash = '#/'");
  await cdp.send('Page.reload', { ignoreCache: true });
  await waitJs("document.readyState === 'complete' && document.querySelectorAll('mat-card').length > 0", '登录后首页重载完成', 30000);
  await waitJs("!document.body.innerText.includes('You successfully solved a challenge')", '挑战横幅已清除', 15000);
  await sleep(800);
  evidence.login.reloadedToHome = await cdp.eval('location.href');
  evidence.login.stillLoggedInAfterReload = await cdp.eval("!!localStorage.getItem('token')");
  // 打开账户菜单以截图证明已登录（菜单中应有 Logout）
  await cdp.eval("document.querySelector('#navbarAccount').click()");
  await waitJs("/Logout/.test(document.body.innerText)", '账户菜单显示 Logout');
  await sleep(500);
  evidence.login.accountMenuHasLogout = true;
  await shot('day1-logged-in.png');
  console.log('LOGIN ' + JSON.stringify(evidence.login));
  // 关闭账户菜单
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(700);

  // 3. 商品搜索：打开顶部搜索框 → 输入 apple → 回车
  const searchButton = "document.querySelector('button[aria-label=\"Open search\"]')";
  await waitJs(searchButton + ' !== null', '顶部搜索按钮');
  await cdp.eval(searchButton + '.click()');
  await sleep(700);
  const searchInput = "[...document.querySelectorAll('input[type=text]')].find((el) => el.offsetParent !== null)";
  await waitJs(searchInput + ' !== undefined', '可见搜索输入框');
  await cdp.eval(`(() => { const el = ${searchInput}; el.focus(); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, 'apple'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
  await sleep(300);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await waitJs("location.hash.startsWith('#/search')", '进入搜索结果页', 15000);
  await waitJs("document.querySelectorAll('mat-card').length > 0", '搜索结果卡片加载', 15000);
  await sleep(800);
  const searchText = await cdp.eval('document.body.innerText');
  evidence.search = {
    keyword: 'apple', url: await cdp.eval('location.href'),
    resultCards: await cdp.eval("document.querySelectorAll('mat-card').length"),
    pagerLine: searchText.split('\n').map((s) => s.trim()).find((s) => / of \d+/.test(s)) ?? null,
    productTitles: await cdp.eval("JSON.stringify([...document.querySelectorAll('mat-card')].map((c) => c.innerText.split('\\n').map((s) => s.trim()).filter(Boolean)[0]))"),
    resultTextSample: searchText.replace(/\s+/g, ' ').slice(0, 500)
  };
  await shot('day1-search.png');
  console.log('SEARCH ' + JSON.stringify(evidence.search));
  evidence.finishedAt = new Date().toISOString();
  evidence.result = 'PASS';
}

try { await main(); } catch (e) { exitCode = 1; evidence.result = 'FAIL'; evidence.error = String(e?.stack ?? e); console.error('FAILED ' + (e?.stack ?? e)); }
finally {
  evidence.finishedAt ??= new Date().toISOString();
  try { fs.writeFileSync(EVIDENCE, JSON.stringify(evidence, null, 2)); } catch {}
  try { cdp?.close(); } catch {}
  killDay1Chrome();
  process.exit(exitCode);
}