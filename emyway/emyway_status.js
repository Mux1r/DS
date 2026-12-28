// emyway EPA 表單審核狀態 → DS（DS 進度面板的「老師評完／呈送中／待處理」就是看這份）
// 用法（一行跑完，資料直接 pipe 過去不落地）：
//   node chrome.mjs run "webform/#/list" emyway_status.js | node chrome.mjs run mux1r.github.io/pheluna emyway_status.js -
// 前半段在 emyway 學習評量清單頁讀所有表單，後半段在 DS（Selene 病歷紀錄）整批覆寫 epaReview。
// Git Bash 下網址片段含 #/ 要加 MSYS_NO_PATHCONV=1，不然會被當成路徑改掉。
// ponytail: 同一支腳本靠 INPUT 有沒有值分兩種模式，免得兩支檔案各自要記用法。

if (!INPUT) {
  // ---- emyway 端：清單頁的三個分頁就是三種狀態 ----
  const row = document.querySelector('tr[ng-repeat]');
  if (!row || !window.angular) throw new Error('請在 emyway 學習評量清單頁（webform/#/list）跑');
  const p = angular.element(row).scope().$parent;
  const groups = { todo: p.temp || [], pending: p.inProcess || [], done: (p.completed || []).flatMap(g => g.items || []) };
  const forms = [];
  for (const [status, list] of Object.entries(groups)) {
    for (const f of list) {
      const form = (f.url.match(/fb(?:edit|view)\/([^/]+)\//) || [])[1];
      const res = await fetch(`api/fbload?fid=${f.fid}&form=${form}`);
      if (!res.ok) throw new Error(`讀表單失敗（HTTP ${res.status}），可能登入過期`);
      const j = await res.json();
      const d = j.fdata || {};
      forms.push({ mrn: d.text_01 || '', name: d.text_02 || '', epa: String(d.epa || ''), status, date: d._date || f.date });
    }
  }
  if (!forms.length) throw new Error('一份表單都沒讀到，可能還沒載完；重新整理清單頁再跑');
  return forms;
}

// ---- DS 端 ----
const ds = window.__ds;
if (!ds?.setEpaReview) throw new Error('找不到 window.__ds.setEpaReview —— 確認 DS 已經切到 Selene（左上角標誌 → Selene）');
// 整批覆寫，所以先確認這次讀到的是完整的：老師評完的只會變多，變少就是沒讀完
const before = ds.records().flatMap(r => Object.values(r.epaReview)).filter(v => v === 'done').length;
const done = INPUT.filter(f => f.status === 'done').length;
if (!INPUT.length || done < before) throw new Error(`沒有寫入：這次讀到評完 ${done} 份，比 DS 現有的 ${before} 份少，可能沒載完；重新整理 emyway 清單頁再跑`);
const report = ds.setEpaReview(INPUT);
await new Promise(r => setTimeout(r, 500));
const now = ds.records().filter(r => Object.keys(r.epaReview).length).map(r => [r.mrn || r.name, r.epaReview]);
return { total: INPUT.length, ...report, now };
