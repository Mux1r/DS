// Emyway 耳鼻喉科表單（住院醫師）自動填寫
// 用法：node chrome.mjs run <分頁 id> emyway_fill.js 資料.json（格式見下面；有病歷號，不要放進 repo）
// 由 chrome.mjs 執行（node chrome.mjs run <網址片段> <這支>），腳本被包進 async 函式，所以結尾用 return。
// 不會送出 —— 只填欄位，「確定送出」由人自己按。資料不合規則會列出原因，一格都不寫。
// ponytail: 直接寫 AngularJS scope，不模擬鍵盤/截圖；表單改版才需要重看 ng-model。

// {
//   date: '2026-08-15', rank: 'R1',         R1~R5
//   teacher, graders: [],                   指導教師、會批改的老師名單（在 OneDrive 的 README）
//   place: '手術室',                         門診 | 病房（含加護病房）| 急診 | 手術室 | 會診時 | 會議室
//   epa: '7',                               1~11、97（口頭報告）
//   chartNo, patName, topic, comment,       病歷號、姓名、診斷或報告主題、心得
//   score: 6                                自評，上限 R1/R2 7、R3 8、R4 起 9
// }
const D = INPUT;
if (!D) throw new Error('沒有給資料：node chrome.mjs run <分頁 id> emyway_fill.js 資料.json');

// ---- 以下不用改 ----
const anchor = document.querySelector('[ng-model="fdata.textarea_00"]');
if (!anchor) throw new Error('這個分頁不是 EPA 表單，或還沒載入完');
const s = angular.element(anchor).scope();
const epaEl = document.querySelector('epa');
const usEl  = document.querySelector('user-selector');
const es = angular.element(epaEl).isolateScope();
const us = angular.element(usEl).isolateScope();

const PLACES = ['門診','病房（含加護病房）','急診','手術室','會診時','會議室'];
const GRADERS = D.graders || [];
const EPAS = ['1','2','3','4','5','6','7','8','9','10','11','97'];
const maxScore = { R3: 8, R4: 9, R5: 9 }[D.rank] || 7;
const teacher = (us.selectid || []).find(u => u.name === D.teacher);
const len = v => (v || '').trim().length;
const bad = [
  [/^\d{4}-\d\d-\d\d$/.test(D.date) && new Date(D.date + 'T00:00:00Z').toJSON()?.startsWith(D.date), `日期「${D.date}」不是正確的 YYYY-MM-DD`],
  [/^R[1-5]$/.test(D.rank), `年資「${D.rank}」不是 R1~R5`],
  [PLACES.includes(D.place), `場所「${D.place}」不在選項內`],
  [EPAS.includes(String(D.epa)), `EPA「${D.epa}」不在 1~11、97（口頭報告是 97，不是 12）`],
  [GRADERS.includes(D.teacher), `老師「${D.teacher || '沒填'}」不是會批改的：${GRADERS.join('/') || '沒附 graders 名單'}`],
  [!GRADERS.includes(D.teacher) || teacher, `表單的老師名單裡找不到「${D.teacher}」`],
  [len(D.chartNo) && len(D.patName), '病歷號或姓名沒填'],
  [len(D.topic) >= 50, `主題 ${len(D.topic)} 字，要 50 字以上`],
  [len(D.comment) >= 270 && len(D.comment) <= 550, `心得 ${len(D.comment)} 字，要 270~550 字`],
  [Number.isInteger(D.score) && D.score >= 1 && D.score <= maxScore, `自評「${D.score}」不是 1~${maxScore} 的整數（${D.rank} 上限 ${maxScore}）`],
  // 分頁指錯時，不可以蓋掉另一份填好還沒送出的
  [!s.fdata.text_01 || s.fdata.text_01 === D.chartNo, '這份表單已經填了另一個病歷號，請換一個分頁'],
].filter(([ok]) => !ok).map(([, why]) => why);
if (bad.length) throw new Error('沒有寫入：\n' + bad.join('\n'));

s.$apply(() => {
  s.fdata._date        = D.date;
  s.fdata.select_00    = D.rank;
  s.fdata.radioGroup_00 = D.place;
  s.fdata.text_01      = D.chartNo;
  s.fdata.text_02      = D.patName;
  s.fdata.textarea_00  = D.topic;
  s.fdata.select_01    = String(D.score);
  s.fdata.textarea_01  = D.comment;
  es.selectdata.id     = String(D.epa);
  us.selectedObject = { originalObject: teacher, title: teacher.name };
});

// angucomplete 的可見輸入框不跟著 selectedObject 更新，且會留上一次的殘值 → 一律覆寫
const ti = usEl.querySelector('input');
if (ti) ti.value = teacher.name;

// 自我檢查：回傳實際落在 scope 上的值，對不上就是哪個欄位沒吃到
return {
  date: s.fdata._date, rank: s.fdata.select_00, place: s.fdata.radioGroup_00,
  epa: es.selectdata.id, score: s.fdata.select_01,
  teacher: us.selectedObject.title, teacherSet: !!(s.fdata._target && s.fdata._target[0]),
  topicLen: (s.fdata.textarea_00||'').length, commentLen: (s.fdata.textarea_01||'').length,
  chartNoSet: !!s.fdata.text_01, patNameSet: !!s.fdata.text_02,
};
