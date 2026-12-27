// 在 emyway 學習評量清單頁（#/list）開一份新的耳鼻喉科表單。頁面會換掉，回傳值可能是 undefined，正常。
const w = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 30 && !window.angular; i++) await w(300);
const add = [...document.querySelectorAll('button, a')].find(b => b.textContent.trim() === '新增學習評量');
if (!add) throw new Error('找不到「新增學習評量」');
add.click(); await w(800);
const td = [...document.querySelectorAll('td[ng-click="addnew(f)"]')].find(t => t.textContent.trim() === '耳鼻喉科表單（住院醫師）');
if (!td) throw new Error('找不到 addnew 那格');
td.click();
return 'clicked';
