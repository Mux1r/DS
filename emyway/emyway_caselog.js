// Emyway Case Log 自動填寫  (https://emyway.jct.org.tw/edurd/caselog/#/add)
// 備援用：平常走 make_caselog_xlsx.py 批次匯入，這支只在單筆補登、或要填進階選項 A/B 時才用。
// 頁面上「建立」點開有兩個功能：這支走的 #/add 是「新增」（單筆），Excel 匯入走旁邊的「上傳」。
// 用法：node chrome.mjs run caselog emyway_caselog.js 資料.json（格式見下面；有病歷號，不要放進 repo）
// 會直接按「儲存紀錄」；要先看過再存就給 save: false。
// 由 chrome.mjs 執行（node chrome.mjs run <網址片段> <這支>），腳本被包進 async 函式，所以結尾用 return。
// ponytail: 直接寫 AngularJS scope；表單只有 4 格，進階 A/B 只有少數項目才出現。

// {
//   item: '扁桃摘除術',      必須完全符合下拉標題（清單見檔尾）
//   chartNo, date: '2026-08-15', note,     病歷號、日期、筆記（10~20 字）
//   extA, extB,             進階選項，該項目沒有就不用給
//   save: true
// }
if (!INPUT) throw new Error('沒有給資料：node chrome.mjs run caselog emyway_caselog.js 資料.json');
const D = { save: true, ...INPUT };

// ---- 以下不用改 ----
const sel = document.querySelector('[ng-model="logselector"]');
const s = angular.element(sel).scope();

const pick = s.caselog.find(c => c.title === D.item);
if (!pick) throw new Error('找不到項目「' + D.item + '」；可選：' + s.caselog.map(c => c.title).join('／'));

s.$apply(() => {
  s.logselector = pick;
  s.idnumber = D.chartNo;
  s.date = new Date(D.date + 'T00:00:00');
  s.note = D.note;
});

// 進階選項是選完項目後才由 exts.A/B 填入，等一拍再設
await new Promise(r => setTimeout(r, 600));
if (D.extA || D.extB) {
  s.$apply(() => {
    if (D.extA) s.extAselector = D.extA;
    if (D.extB) s.extBselector = D.extB;
  });
}

// 存檔前先抓 DOM 上實際看到的值 —— 對不上就是哪格沒吃到
const check = {
  item: sel.selectedOptions[0].textContent.trim(),
  chartNo: document.querySelector('[ng-model="idnumber"]').value,
  date: document.querySelector('[ng-model="date"]').value,
  noteLen: (document.querySelector('[ng-model="note"]').value || '').length,
  extAvailable: { A: s.exts.A, B: s.exts.B },   // 非空代表這項目有進階選項要填
};

// 有一項不對就不要存，先問人
check.why = [
  [D.save, '未要求存檔'],
  [check.item === D.item && check.chartNo === D.chartNo && D.chartNo && check.date === D.date, '項目、病歷號或日期沒吃到'],
  [check.noteLen >= 10 && check.noteLen <= 20, `筆記 ${check.noteLen} 字，要 10~20 字`],
  [!(s.exts.A || []).length || D.extA, '進階選項 A 沒填'],
  [!(s.exts.B || []).length || D.extB, '進階選項 B 沒填'],
].filter(([ok]) => !ok).map(([, why]) => why).join('；');
check.saved = false;
if (!check.why) {
  document.querySelector('[ng-click="add(fdata)"]').click();
  // 離開 #/add 才算存成功
  for (let i = 0; i < 20 && !check.saved; i++) {
    await new Promise(r => setTimeout(r, 300));
    check.saved = !location.hash.startsWith('#/add');
  }
  if (!check.saved) check.why = '按了儲存但還停在新增頁；先到清單確認有沒有存進去，不要直接重按';
}
return check;

/* 登入到此項 可選清單：
純音聽力檢查／鼓室圖檢查／各式內視鏡檢查／鼻填塞／聽力腦幹檢查／一般前庭功能試驗檢查／
眼振圖檢查／耳廓或其他囊腫切除／鼓膜切開／鼻中隔鼻道成型術／扁桃摘除術／氣管切開術／
中耳通氣管留置術／鼻骨復位術／副鼻竇手術／鼓室成形術／乳突切除術／喉顯微手術或喉內視鏡手術／
雷射手術／食道氣管檢查及異物摘除／耳鼻喉頭頸顏面外傷處理／簡單頸部腫瘤切除術／
顎下腺腫瘤切除術／腮腺切除術／頸廓清術／各種鼻或副鼻竇腫瘤切除術／
專科醫師考試指定教科書中有關耳鼻喉頭頸顏面微整及整形重建之相關處置及手術／
喉部分或全切除術／口腔癌複合切除術／喉氣管重建手術／語言檢查及治療
*/
