// 用 Chrome 除錯埠遙控瀏覽器 —— 零依賴（Node 24 內建 WebSocket + fetch）。
//
//   node chrome.mjs start                      開一個帶除錯埠的 Chrome（第一次要自己登入）
//   node chrome.mjs tabs                       列出分頁（id 和網址）
//   node chrome.mjs open <url>                 開一個分頁（同一個網址已開著就切過去，不會導走別的分頁）
//   node chrome.mjs run  <網址片段> <腳本.js> [輸入.json|-]   在符合的分頁執行腳本，印出回傳值
//   node chrome.mjs upload <網址片段> <selector> <檔案>   把本機檔案塞進 file input
//   node chrome.mjs stop                       用完關掉；還有沒送出的表單時不會關
//
// run 和 upload 只准用在 ALLOWED 的網站，免得病歷資料填進別的分頁。
// 前提：Chrome 要用獨立設定檔開著除錯埠（見 README〈接上 Chrome〉）。
// ponytail: 腳本會被包進 async IIFE 執行，所以最後要用 return 回傳結果，不是裸表達式。

const PORT = process.env.CHROME_PORT || 9222;
const base = `http://127.0.0.1:${PORT}`;

// /json/new 從 Chrome 111 起只收 PUT，用 GET 會拿到 405
const api = async (path, method = 'GET') => {
  let res;
  try {
    res = await fetch(base + path, { method });
  } catch {
    throw new Error(`連不上 Chrome 除錯埠 ${PORT}。先照 README 用獨立設定檔開 Chrome。`);
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → HTTP ${res.status}：${text.slice(0, 120)}`);
  // /json/activate 回的是純文字 "Target activated"，不是 JSON
  try { return JSON.parse(text); } catch { return text; }
};

const ALLOWED = ['https://mux1r.github.io/pheluna/', 'https://emyway.jct.org.tw/'];

const pages = async () => (await api('/json/list')).filter(t => t.type === 'page');

const findTab = async frag => {
  // 網址片段也可以直接給分頁 id（同時開好幾份同網址的表單時用，id 看 /json/list）
  const all = await pages(), hits = all.filter(t => t.id === frag || t.url.includes(frag));
  const list = ts => ts.map(t => `  ${t.id}  ${t.url}`).join('\n') || '  (無)';
  if (!hits.length) throw new Error(`找不到網址含「${frag}」的分頁。目前開著：\n${list(all)}`);
  if (hits.length > 1) throw new Error(`有 ${hits.length} 個分頁都符合「${frag}」，請改用分頁 id：\n${list(hits)}`);
  if (!ALLOWED.some(a => hits[0].url.startsWith(a))) throw new Error(`只能在 DS 和 emyway 執行，這個分頁是 ${hits[0].url}`);
  return hits[0];
};

// 一次性的 CDP 連線：送幾個指令、收完就關
async function cdp(wsUrl, calls) {
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('CDP 連線失敗')); });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) =>
    new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  try {
    return await calls(send);
  } finally {
    ws.close();
  }
}

const [cmd, ...args] = process.argv.slice(2);

if (cmd === 'start') {
  // Chrome 從 136 起不准對預設設定檔開除錯埠，所以固定用一個專屬設定檔。
  // 登入狀態存在裡面，換裝置只要重登一次。
  const { existsSync } = await import('node:fs');
  const { spawn } = await import('node:child_process');
  const { homedir } = await import('node:os');
  const path = await import('node:path');

  const exe = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
  ].find(p => p && existsSync(p));
  if (!exe) throw new Error('找不到 chrome.exe，請自己用 --remote-debugging-port 開');

  const profile = path.join(process.env.LOCALAPPDATA || homedir(), 'emyway-chrome');
  spawn(exe, [
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { detached: true, stdio: 'ignore' }).unref();

  // 等它把埠開起來
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 500));
    try { await api('/json/version'); break; } catch {}
  }
  const v = await api('/json/version');
  console.log(`${v.Browser} 已啟動，設定檔 ${profile}`);
  console.log('第一次用要在這個視窗登入 Google（DS）和 emyway，之後會一直記著。用完跑 node chrome.mjs stop 關掉。');

} else if (cmd === 'stop') {
  // 開著的時候，這台電腦上的其他程式也控制得了這個已登入的 Chrome，所以用完就關
  const open = (await pages()).filter(t => /#\/(fbedit|add|upload)/.test(t.url));
  if (open.length) throw new Error('還有填寫中的頁面，沒有關閉。確定都送出或不要了，再自己關掉視窗：\n' + open.map(t => '  ' + t.url).join('\n'));
  await cdp((await api('/json/version')).webSocketDebuggerUrl, s => s('Browser.close'));
  console.log('已關閉專屬 Chrome');

} else if (cmd === 'tabs') {
  for (const t of await pages()) console.log(t.id + '  ' + t.url);

} else if (cmd === 'open') {
  const url = args[0];
  // 只有網址完全一樣才沿用：同一個網站的其他分頁可能是填好還沒送出的表單
  const t = (await pages()).find(t => t.url === url) || (await api('/json/new?' + encodeURI(url).replaceAll('#', '%23'), 'PUT'));
  await api('/json/activate/' + t.id);
  console.log(t.id + '  ' + url);

} else if (cmd === 'run') {
  const [frag, file, input] = args;
  const fs = await import('node:fs/promises');
  // 第三個參數給 JSON 檔（'-' = 從 stdin 讀），腳本裡用 INPUT 拿；沒給就是 null。
  // 用途：把一個分頁跑出來的結果直接 pipe 給另一個分頁，資料不用落地成檔案。
  const inputJson = input ? (await import('node:fs')).readFileSync(input === '-' ? 0 : input, 'utf8') : 'null';
  const src = `const INPUT = ${JSON.stringify(JSON.parse(inputJson))};
` + (await fs.readFile(file, 'utf8'));
  const tab = await findTab(frag);
  const r = await cdp(tab.webSocketDebuggerUrl, s =>
    s('Runtime.evaluate', {
      expression: `(async () => {\n${src}\n})()`,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    })
  );
  if (r.result?.exceptionDetails) {
    const e = r.result.exceptionDetails;
    console.error('腳本出錯：' + (e.exception?.description || e.text));
    process.exit(1);
  }
  const v = r.result?.result?.value;
  console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1));

} else if (cmd === 'upload') {
  const [frag, selector, file] = args;
  const path = (await import('node:path')).resolve(file);
  const tab = await findTab(frag);
  const out = await cdp(tab.webSocketDebuggerUrl, async s => {
    await s('DOM.enable');
    const doc = await s('DOM.getDocument', { depth: -1 });
    const node = await s('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector });
    if (!node.result?.nodeId) throw new Error(`頁面上找不到 ${selector}`);
    await s('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [path] });
    return path;
  });
  console.log('已把 ' + out + ' 放進 ' + selector + '（送出鍵由使用者自己按）');

} else {
  console.log('用法：node chrome.mjs start | stop | tabs | open <url> | run <網址片段> <腳本.js> | upload <網址片段> <selector> <檔案>');
  process.exit(1);
}
