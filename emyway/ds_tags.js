// DS 病歷讀寫  (https://mux1r.github.io/pheluna/ → 左上角標誌 → Selene)
// 用途：讀出這批要處理的病歷，以及把重新判斷過的標籤寫回去。
// 用法：不給資料先跑一次拿病歷 → 判斷完把標籤存成 JSON，當第三個參數再跑一次寫入，結尾會讀回驗證。
// 由 chrome.mjs 執行（node chrome.mjs run <網址片段> <這支>），腳本被包進 async 函式，所以結尾用 return。
// ponytail: DS 是 React，不去點畫面上的標籤鈕，改走 App 自己掛的 window.__ds 橋接口
//           （見 src/components/ChartsTab.tsx）。寫入走元件原本的 onChange，所以會照常同步到 Firebase。

// tags 要放這筆「最後應該有的完整標籤」，含你沒動到的另一側標籤 —— 送什麼就變成什麼，不是只送增加的。
// [{ id: 'chart-…', tags: ['扁桃摘除', 'EPA09 咽喉'] }]
const PATCH = INPUT || [];

// ---- 以下不用改 ----
const ds = window.__ds;
if (!ds) throw new Error('找不到 window.__ds —— 確認這個分頁是 DS，而且已經切到 Selene（左上角標誌 → Selene；要管理員 PIN）');

const library = ds.library();
const isEpaTag = t => /^EPA(\d{1,2})\b/.test(t);

if (!PATCH.length) {
  // ---- 讀模式 ----
  const mode = ds.mode();                       // 'caselog' | 'epa'
  const isEpa = mode === 'epa';
  const doneFlag = isEpa ? 'epaDone' : 'caselogDone';
  const all = ds.records();
  // 跟 DS 畫面同一套過濾：沒標籤的兩個 tab 都看得到，有標籤的只出現在對應那一側
  const inTab = r => !r.tags.length || (isEpa ? r.tags.some(isEpaTag) : r.tags.some(t => !isEpaTag(t)));
  const picked = ds.selected();
  // 使用者有勾就照勾的；沒勾就取這個 tab 底下還沒匯出過的全部
  const targets = (picked.length ? all.filter(r => picked.includes(r.id)) : all.filter(r => inTab(r) && !r[doneFlag]))
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

  return {
    mode,
    from: picked.length ? '使用者勾選' : '這個 tab 還沒匯出過的全部',
    library: { caselog: library.filter(t => !isEpaTag(t)), epa: library.filter(isEpaTag) },
    count: targets.length,
    targets,                                    // 含完整病歷內文 note
  };
} else {
  // ---- 寫模式 ----
  // 防呆先做在這裡，對不上就整批不送，免得改一半
  const known = new Set(ds.records().map(r => r.id));
  const badIds = PATCH.filter(p => !known.has(p.id)).map(p => p.id);
  const badTags = [...new Set(PATCH.flatMap(p => p.tags || []).filter(t => !library.includes(t)))];
  if (badIds.length || badTags.length) {
    throw new Error('PATCH 有問題，未寫入。找不到的 id：' + (badIds.join('/') || '無')
      + '；標籤庫裡沒有的標籤：' + (badTags.join('/') || '無'));
  }

  const report = ds.setTags(PATCH);

  // 等 React 重繪 + App 的 300ms debounce 把資料寫進 Firebase
  await new Promise(r => setTimeout(r, 1500));

  // 讀回驗證：__ds 每次重繪都會換一個新物件，所以重新取一次
  const after = new Map(window.__ds.records().map(r => [r.id, r]));
  const verify = PATCH.map(p => {
    const r = after.get(p.id);
    const want = [...new Set(p.tags || [])];
    return {
      id: p.id,
      mrn: r ? r.mrn : null,
      now: r ? r.tags : null,
      ok: !!r && r.tags.length === want.length && want.every(t => r.tags.includes(t)),
    };
  });

  return { mode: 'write', report, verify, allOk: verify.every(v => v.ok) };
}

/* 回傳說明：
   讀模式  targets 就是這輪要處理的病歷，含完整內文；library 已依兩側分好。
   寫模式  report.changes  實際加了／拿掉了什麼（沒變動的不會列出來）
           report.unknownIds / unknownTags   被擋下來沒套用的
           verify[].ok     讀回來的標籤跟你送的完全一致；allOk 為 true 才算成功

   填完 emyway 送出成功後，回這個分頁標記已匯出（第三個參數傳 false 可取消）：
     window.__ds.markDone(['chart-...'], 'caselog')   // EPA 就傳 'epa'

   allOk 只代表畫面上改好了。有沒有同步到雲端看 DS 設定頁：出現「同步失敗」就回報給使用者。
*/
