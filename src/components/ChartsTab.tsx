/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChartRecord } from '../types';
import { Plus, Trash2, Check, X, Tag, Pencil, Send, Eye, EyeOff, MessageSquare, ChartBar, Building2, FileSearch } from 'lucide-react';
import { applyEpaReview, applyTagPatch, buildCaselogPrompt, buildEpaPrompt, buildNewRecords, buildOpeningLine, currentRank, epaCode, hasCaselogTag, hasEpaTag, EmywayForm, NewRecord, TagPatch } from '../emyway';
import { formatDate } from '../utils';
import { HisOrImportModal, HisPatientReportModal } from './HisModals';
import { AnimatePresence } from 'motion/react';

interface ChartsTabProps {
  records: ChartRecord[];
  onChange: (next: ChartRecord[]) => void;
  tags: string[];              // 標籤庫（空 = 還沒動過，用下面的預設）
  onTagsChange: (next: string[]) => void;
  search: string;
  isDarkMode?: boolean;
}

// ponytail: 預設標籤與分類寫死在程式碼；標籤庫本身仍存成一維陣列，
// 分類只用於顯示，改過名或自己加的標籤一律歸到「自訂」
// 標籤分兩種用途：前面幾組對應 emyway Case Log 項目，最後一組 EPA 對應學習評量。
// EPA 標籤的「EPA07」字首就是表單編號，改名時前面那段不要動（見 emyway.ts 的 epaCode）
const PRESET_GROUPS: [string, string[]][] = [
  ['檢查', ['純音聽力', '鼓室圖', 'ABR', '前庭功能', '眼振圖', '內視鏡']],
  ['處置與小手術', ['鼻填塞', '鼓膜切開', '中耳通氣管', '囊腫切除', '鼻骨復位', '氣切', '食道氣管異物', '頭頸外傷', '雷射']],
  ['耳鼻喉手術', ['鼻中隔成型', '扁桃摘除', '鼻竇手術', '鼓室成形', '乳突切除', '喉顯微']],
  ['頭頸腫瘤', ['頸部腫瘤', '顎下腺', '腮腺', '頸廓清', '鼻竇腫瘤', '喉切除', '口腔癌複合切除', '喉氣管重建']],
  ['其他', ['顏面整形重建', '語言治療']],
  ['EPA 學習評量', [
    'EPA01 呼吸道', 'EPA02 異物', 'EPA03 出血', 'EPA04 眩暈', 'EPA05 感染', 'EPA06 頭頸腫塊',
    'EPA07 耳與聽力', 'EPA08 鼻與鼻竇', 'EPA09 咽喉', 'EPA10 睡眠呼吸', 'EPA11 顏面整形', 'EPA12 口頭報告',
  ]],
];
const PRESET_TAGS = PRESET_GROUPS.flatMap(([, ts]) => ts);

// Case Log 標籤的 emyway 項目全名，順序照 emyway 下拉選單（OneDrive/emyway-scripts/make_caselog_xlsx.py 的 ITEMS）。
// 刻意只改顯示：紀錄裡存的還是短名，舊資料和 emyway 腳本都不用動。
const CASELOG_FULL: [string, string][] = [
  ['純音聽力', '純音聽力檢查'], ['鼓室圖', '鼓室圖檢查'], ['內視鏡', '各式內視鏡檢查'], ['鼻填塞', '鼻填塞'],
  ['ABR', '聽力腦幹檢查'], ['前庭功能', '一般前庭功能試驗檢查'], ['眼振圖', '眼振圖檢查'], ['囊腫切除', '耳廓或其他囊腫切除'],
  ['鼓膜切開', '鼓膜切開'], ['鼻中隔成型', '鼻中隔鼻道成型術'], ['扁桃摘除', '扁桃摘除術'], ['氣切', '氣管切開術'],
  ['中耳通氣管', '中耳通氣管留置術'], ['鼻骨復位', '鼻骨復位術'], ['鼻竇手術', '副鼻竇手術'], ['鼓室成形', '鼓室成形術'],
  ['乳突切除', '乳突切除術'], ['喉顯微', '喉顯微手術或喉內視鏡手術'], ['雷射', '雷射手術'], ['食道氣管異物', '食道氣管檢查及異物摘除'],
  ['頭頸外傷', '耳鼻喉頭頸顏面外傷處理'], ['頸部腫瘤', '簡單頸部腫瘤切除術'], ['顎下腺', '顎下腺腫瘤切除術'], ['腮腺', '腮腺切除術'],
  ['頸廓清', '頸廓清術'], ['鼻竇腫瘤', '各種鼻或副鼻竇腫瘤切除術'],
  ['顏面整形重建', '專科醫師考試指定教科書中有關耳鼻喉頭頸顏面微整及整形重建之相關處置及手術'],
  ['喉切除', '喉部分或全切除術'], ['口腔癌複合切除', '口腔癌複合切除術'], ['喉氣管重建', '喉氣管重建手術'], ['語言治療', '語言檢查及治療'],
];
// 進度面板的目標數：Case Log 照 emyway 總覽頁的 target_value（2026-12-06 讀的），沒列的都是 1。
// shortcut: emyway 改目標數時要手動更新這裡；EPA 用 20 是從 emyway「一份 = 5%」反推的，不是官方寫明的數字。
const CASELOG_TARGET = new Map([['純音聽力', 10], ['鼓室圖', 10], ['內視鏡', 10], ['鼻填塞', 5], ['ABR', 5], ['前庭功能', 10], ['眼振圖', 3]]);
const EPA_TARGET = 20;
const FULL_NAME = new Map(CASELOG_FULL);
const TAG_ORDER = new Map(CASELOG_FULL.map(([t], i) => [t, i]));
// EPA 全名照 emyway 表單下拉選單的字樣（長按／hover 顯示用）
const EPA_FULL: [string, string][] = [
  ['EPA01 呼吸道', 'EPA01(Airway)-呼吸道評估與處置'], ['EPA02 異物', 'EPA02(FB)-耳鼻喉頭頸部異物評估與處置'],
  ['EPA03 出血', 'EPA03(Bleeding)-耳鼻喉頭頸部出血評估與處置'], ['EPA04 眩暈', 'EPA04(Vertigo)-眩暈評估與處置'],
  ['EPA05 感染', 'EPA05(Infection)-耳鼻喉頭頸部感染症評估與處置'], ['EPA06 頭頸腫塊', 'EPA06(H&N)-耳鼻喉頭頸部(含口腔)腫塊評估與處置'],
  ['EPA07 耳與聽力', 'EPA07(Ear)-耳部與聽力疾病評估與處置'], ['EPA08 鼻與鼻竇', 'EPA08(Sinonasal)-鼻部與鼻竇疾病評估與處置'],
  ['EPA09 咽喉', 'EPA09(Larynx)-咽喉部(音聲、語言、吞嚥)疾病評估與處置'], ['EPA10 睡眠呼吸', 'EPA10(SDB)-睡眠呼吸障礙評估與處置'],
  ['EPA11 顏面整形', 'EPA11(Plasty)-顏面整形重建評估與處置'], ['EPA12 口頭報告', 'EPA12(Presentation)口頭報告'],
];
EPA_FULL.forEach(([t, full]) => FULL_NAME.set(t, full));
const fullName = (t: string) => FULL_NAME.get(t) ?? t;
// 排序：Case Log 照 emyway 順序 → EPA 照編號 → 自訂照字母
const tagRank = (t: string) => TAG_ORDER.get(t) ?? (epaCode(t) ? 1000 : 2000);
const byTagOrder = (a: string, b: string) => tagRank(a) - tagRank(b) || a.localeCompare(b);

const EMPTY = { mrn: '', name: '', tags: [] as string[], note: '', memo: '' };

// 沒填病歷號／姓名時，從貼上的病歷內文找「病歷號: 12345678 姓名: OOO」（全形冒號、冒號前後空白都接受）
const fromNote = (note: string) => ({
  mrn: note.match(/病歷號\s*[:：]\s*(\d+)/)?.[1] ?? '',
  name: note.match(/姓名\s*[:：]\s*([^\s:：,，、;；]+)/)?.[1] ?? '',
});
// 欄位有填用欄位，沒填才用內文解析出來的
const idOf = (r: { mrn: string; name: string; note: string }) => {
  const p = fromNote(r.note);
  return { mrn: r.mrn.trim() || p.mrn, name: r.name.trim() || p.name };
};

// Case Log 靛藍、EPA 琥珀 —— 一眼看得出現在在哪一種表單上。
// class 必須寫死字面值，Tailwind 不會生成拼接出來的名稱。
const ACCENT = {
  caselog: {
    tab: 'bg-[var(--seg-thumb)] text-indigo-700',
    chipOn: 'bg-indigo-600 text-white border-indigo-600',
    btn: 'bg-indigo-600 hover:bg-indigo-700',
    bar: 'bg-indigo-50 border-indigo-200',
    barText: 'text-indigo-900',
    card: 'bg-indigo-50/70 border-indigo-300',
    hover: 'hover:border-indigo-200',
    check: 'bg-indigo-600 border-indigo-600 text-white',
    badge: 'text-indigo-700 bg-indigo-50 border-indigo-200',
    count: 'text-indigo-500',
  },
  epa: {
    // 跟值班列表的醫囑同一組琥珀色（bg-amber-500 / amber-50 / amber-150）
    tab: 'bg-[var(--seg-thumb)] text-amber-600',
    chipOn: 'bg-amber-500 text-white border-amber-500',
    btn: 'bg-amber-500 hover:bg-amber-600',
    bar: 'bg-amber-50 border-amber-150',
    barText: 'text-amber-900',
    card: 'bg-amber-50/70 border-amber-300',
    hover: 'hover:border-amber-200',
    check: 'bg-amber-500 border-amber-500 text-white',
    badge: 'text-amber-800 bg-amber-50 border-amber-200',
    count: 'text-amber-500',
  },
} as const;

export default function ChartsTab({ records, onChange, tags, onTagsChange, search, isDarkMode = false }: ChartsTabProps) {
  // 'new' = 正在新增；其他字串 = 正在編輯該筆
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [showHisOrImport, setShowHisOrImport] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ mrn: string; label?: string; appendToForm?: boolean } | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  // 卡片右半邊 = 只看不編輯：展開完整病歷內容（左半邊仍然是進編輯表單）
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [manageTags, setManageTags] = useState(false);
  // 開場白複製後短暫換字，比跳 alert 不擾人
  const [copied, setCopied] = useState(false);
  // 卡片上點病歷號／姓名複製後，該筆短暫顯示「已複製」
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // 進度面板兼標籤篩選列，預設展開；收起來的狀態記在這台裝置
  const [listTab, setListTab] = useState<'main' | 'todo' | 'done'>('main'); // 清單分頁：待登／待辦／已完成
  const [showProgress, setShowProgress] = useState(() => localStorage.getItem('charts_progress') !== 'off');
  // null = 一般模式；Set = 匯出勾選模式，內含被勾起來的紀錄 id
  const [picking, setPicking] = useState<Set<string> | null>(null);
  // 兩個工作視角，各自對應一種 emyway 表單
  const [kind, setKind] = useState<'caselog' | 'epa'>(
    () => (localStorage.getItem('charts_kind') === 'epa' ? 'epa' : 'caselog')
  );
  const isEpaTab = kind === 'epa';
  const accent = ACCENT[kind];
  // 編輯表單裡的標籤區也分兩邊，開表單時預設停在外層 tab 那一側
  const [formTagKind, setFormTagKind] = useState<'caselog' | 'epa'>(kind);
  const isEpaForm = formTagKind === 'epa';
  const formAccent = ACCENT[formTagKind];

  const library = tags.length ? tags : PRESET_TAGS;

  // 長按標籤（手機沒有懸停）在畫面底部顯示全名；長按後放開的那下 click 不算數
  const [fullTip, setFullTip] = useState<string | null>(null);
  const pressTimer = useRef<number | undefined>(undefined);
  const longPressed = useRef(false);
  const longPress = (t: string) => ({
    onTouchStart: () => {
      longPressed.current = false;
      pressTimer.current = window.setTimeout(() => { longPressed.current = true; setFullTip(fullName(t)); }, 450);
    },
    onTouchEnd: () => window.clearTimeout(pressTimer.current),
    onTouchMove: () => window.clearTimeout(pressTimer.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const consumeLongPress = () => { const was = longPressed.current; longPressed.current = false; return was; };
  useEffect(() => {
    if (!fullTip) return;
    const id = window.setTimeout(() => setFullTip(null), 2500);
    return () => window.clearTimeout(id);
  }, [fullTip]);
  // 每個標籤的人數：同一個病人（病歷號優先，沒有就用姓名）在同一標籤下只算一次
  const tagPeople = new Map<string, Set<string>>();
  records.forEach(r => {
    const person = (r.mrn || r.name).trim();
    if (!person) return;
    r.tags.forEach(t => {
      if (!tagPeople.has(t)) tagPeople.set(t, new Set());
      tagPeople.get(t)!.add(person);
    });
  });
  const countOf = (t: string) => tagPeople.get(t)?.size ?? 0;

  // ponytail: 給 Claude 用 javascript_tool 讀寫的橋接口，搭配 OneDrive/emyway-scripts/ds_tags.js。
  // 改標籤一律走 onChange，所以照原本的路徑同步到 Firebase，不必另外處理儲存。
  // 只在病歷模式（本元件掛著時）存在，離開就拆掉。
  useEffect(() => {
    (window as any).__ds = {
      library: () => [...library],
      mode: () => kind,
      // 沒進勾選模式時回空陣列，腳本那邊會退回「這個 tab 還沒匯出過的全部」
      selected: () => (picking ? [...picking] : []),
      records: () => records.map(r => ({
        id: r.id, mrn: r.mrn, name: r.name, tags: [...r.tags], note: r.note, memo: r.memo ?? '', createdAt: r.createdAt,
        caselogDone: !!r.caselogDone, epaDone: !!r.epaDone, epaReview: { ...r.epaReview }, todo: { ...r.todo },
      })),
      setTags: (patch: TagPatch[]) => {
        const { next, report } = applyTagPatch(records, library, patch);
        if (report.updated) onChange(next);
        return report;
      },
      // 把 emyway 上已經填過的紀錄補進來（只新增不覆蓋）
      addRecords: (list: NewRecord[]) => {
        const { next, report } = buildNewRecords(records, library, list);
        if (report.added.length) onChange(next);
        return report;
      },
      // emyway EPA 表單的審核狀態整批覆寫（emyway-scripts/emyway_status.js 用）
      setEpaReview: (forms: EmywayForm[]) => {
        const { next, report } = applyEpaReview(records, forms);
        onChange(next);
        return report;
      },
      // 待辦：[{ id, which: 'caselog'|'epa', todo: '缺指導教師' }]，todo 給空字串就是清掉
      setTodo: (list: { id: string; which: 'caselog' | 'epa'; todo: string }[]) => {
        if (!Array.isArray(list)) throw new Error('list 必須是陣列');
        const byId = new Map<string, { which: 'caselog' | 'epa'; todo: string }[]>();
        for (const x of list) {
          if (x?.which !== 'caselog' && x?.which !== 'epa') throw new Error("which 必須是 'caselog' 或 'epa'");
          byId.set(x.id, [...(byId.get(x.id) ?? []), { which: x.which, todo: String(x.todo ?? '').trim() }]);
        }
        const unknownIds = [...byId.keys()].filter(id => !records.some(r => r.id === id));
        onChange(records.map(r => {
          if (!byId.has(r.id)) return r;
          const todo = { ...r.todo };
          byId.get(r.id)!.forEach(({ which, todo: t }) => { if (t) todo[which] = t; else delete todo[which]; });
          return { ...r, todo };
        }));
        return { updated: byId.size - unknownIds.length, unknownIds };
      },
      // 填完 emyway 之後補上已匯出徽章 —— 不走複製按鈕的話沒別人會標
      markDone: (ids: string[], which: 'caselog' | 'epa', done = true) => {
        if (which !== 'caselog' && which !== 'epa') throw new Error("which 必須是 'caselog' 或 'epa'");
        const flag = which === 'epa' ? 'epaDone' : 'caselogDone';
        const want = new Set(ids ?? []);
        const known = new Set(records.map(r => r.id));
        const unknownIds = [...want].filter(id => !known.has(id));
        const updated = records.filter(r => want.has(r.id)).length;
        if (updated) onChange(records.map(r => (want.has(r.id) ? { ...r, [flag]: done } : r)));
        return { updated, unknownIds };
      },
    };
    return () => { delete (window as any).__ds; };
  }, [records, library, kind, picking, onChange]);

  // 標籤庫全部都列出來，加上紀錄上還留著、但已從標籤庫刪掉的殘留標籤
  const allTags = Array.from(new Set([...library, ...records.flatMap(r => r.tags)]))
    .filter(t => !!epaCode(t) === isEpaTab)
    .sort(byTagOrder);
  // 分類顯示：預設群組（只留還在標籤庫裡、且屬於表單目前這一側的）＋ 自訂
  // 自訂標籤沒有 EPA 字首就一律算 Case Log，所以「+」只放在 Case Log 側，免得新增完看不到
  const inFormSide = (t: string) => !!epaCode(t) === isEpaForm;
  const groups: [string, string[]][] = [
    ...PRESET_GROUPS.map(([g, ts]) => [g, ts.filter(t => library.includes(t) && inFormSide(t)).sort(byTagOrder)] as [string, string[]]),
    ['自訂', library.filter(t => !PRESET_TAGS.includes(t) && inFormSide(t)).sort(byTagOrder)] as [string, string[]],
  ].filter(([g, ts]) => ts.length > 0 || (g === '自訂' && !isEpaForm));

  // 進度：只算已匯出（徽章亮著）的筆數，跟 emyway 上實際登了幾筆一致；emyway 是算筆數不是算人數
  const doneFlag = isEpaTab ? 'epaDone' : 'caselogDone';
  // 列出這一側全部標籤（含自訂）。自訂標籤不是 emyway 項目，goal = 0 → 只顯示筆數、不畫進度條
  // EPA 看 emyway 讀回來的審核狀態：done 算數、pending（等老師評）畫成淺色那段
  // todo = 有這個標籤但還沒登錄的筆數（EPA 含過期被退回、要重送的）
  const progress = allTags.map(t => {
    const has = records.filter(r => r.tags.includes(t));
    return {
      t,
      n: isEpaTab ? has.filter(r => r.epaReview?.[t] === 'done').length : has.filter(r => r[doneFlag]).length,
      wait: has.filter(r => r.epaReview?.[t] === 'pending').length,
      todo: has.filter(r => !r[doneFlag] && (!r.epaReview?.[t] || r.epaReview[t] === 'todo')).length,
      goal: !PRESET_TAGS.includes(t) ? 0 : isEpaTab ? EPA_TARGET : CASELOG_TARGET.get(t) ?? 1,
    };
  });
  const lacking = progress.filter(p => p.n < p.goal);
  const rest = progress.filter(p => p.n >= p.goal);

  // 還沒上任何標籤的紀錄兩個 tab 都看得到，免得剛記完的病人找不到
  const inKind = (r: ChartRecord) => (!r.tags.length ? true : isEpaTab ? hasEpaTag(r) : hasCaselogTag(r));

  const q = search.trim().toLowerCase();
  const visible = records
    .filter(r => {
      if (!inKind(r)) return false;
      if (tagFilter && !r.tags.includes(tagFilter)) return false;
      if (!q) return true;
      const id = idOf(r);
      return [id.mrn, id.name, r.note, ...r.tags].join(' ').toLowerCase().includes(q);
    })
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  // 清單分三段：待辦（還缺資料，排最上面）→ 一般 → 已匯出（收在最下面）。內文空白的自動算待辦
  const todoOf = (r: ChartRecord) => r.todo?.[kind] || (!r.note.trim() ? '缺病歷內文' : '');
  const doneList = visible.filter(r => r[doneFlag]);
  const todoList = visible.filter(r => !r[doneFlag] && todoOf(r));
  const mainList = visible.filter(r => !r[doneFlag] && !todoOf(r));

  // 表單裡有沒有還沒存的東西：新增時看有沒有填過字，編輯時跟原紀錄比對
  const formDirty = () => {
    if (editingId === null) return false;
    const mrn = form.mrn.trim(), name = form.name.trim(), note = form.note.trim();
    if (editingId === 'new') return !!(mrn || name || note || form.memo.trim() || form.tags.length);
    const r = records.find(x => x.id === editingId);
    if (!r) return false;
    return mrn !== r.mrn.trim() || name !== r.name.trim() || note !== r.note.trim() || form.memo.trim() !== (r.memo ?? '').trim()
      || form.tags.length !== r.tags.length || form.tags.some(t => !r.tags.includes(t));
  };
  // 誤觸「新增」或點到別筆紀錄時，先確認要不要丟掉編輯中的內容
  const confirmDiscard = () =>
    !formDirty() || window.confirm('目前編輯中的內容還沒儲存，離開就會不見。確定要放棄嗎？');

  const openNew = () => {
    if (!confirmDiscard()) return;
    setForm(EMPTY);
    setFormTagKind(kind);
    setEditingId('new');
  };
  const openEdit = (r: ChartRecord) => {
    if (r.id !== editingId && !confirmDiscard()) return;
    setForm({ mrn: r.mrn, name: r.name, tags: [...r.tags], note: r.note, memo: r.memo ?? '' });
    setFormTagKind(kind);
    setEditingId(r.id);
  };

  const toggleTag = (t: string) =>
    setForm(f => ({ ...f, tags: f.tags.includes(t) ? f.tags.filter(x => x !== t) : [...f.tags, t] }));

  const addTag = () => {
    const t = window.prompt('新增標籤名稱')?.trim();
    if (!t) return;
    if (!library.includes(t)) onTagsChange([...library, t]);
    setForm(f => (f.tags.includes(t) ? f : { ...f, tags: [...f.tags, t] }));
  };

  const renameTag = (old: string) => {
    const next = window.prompt('修改標籤名稱', old)?.trim();
    if (!next || next === old) return;
    onTagsChange(library.map(t => (t === old ? next : t)));
    onChange(records.map(r => ({ ...r, tags: r.tags.map(t => (t === old ? next : t)) })));
    setForm(f => ({ ...f, tags: f.tags.map(t => (t === old ? next : t)) }));
  };

  const deleteTag = (t: string) => {
    if (!window.confirm(`刪除標籤「${t}」？已使用的紀錄也會一併移除這個標籤。`)) return;
    onTagsChange(library.filter(x => x !== t));
    onChange(records.map(r => ({ ...r, tags: r.tags.filter(x => x !== t) })));
    setForm(f => ({ ...f, tags: f.tags.filter(x => x !== t) }));
    if (tagFilter === t) setTagFilter(null);
  };

  const save = () => {
    // 病歷號／姓名空白就從病歷內文補上，存進紀錄（搜尋、匯出 emyway 都用得到）
    const base = { ...idOf(form), tags: form.tags, note: form.note, memo: form.memo.trim() };
    if (!base.mrn && !base.name) return;
    if (editingId === 'new') {
      // 病歷不綁值班，建立當下直接寫入日期
      onChange([{ id: `chart-${Date.now()}`, ...base, createdAt: new Date().toISOString() }, ...records]);
    } else {
      onChange(records.map(r => (r.id === editingId ? { ...r, ...base } : r)));
    }
    setEditingId(null);
  };

  const remove = (id: string) => {
    if (!window.confirm('確定刪除這筆病歷紀錄？')) return;
    onChange(records.filter(r => r.id !== id));
    setEditingId(null);
  };

  const startPicking = () => {
    if (!confirmDiscard()) return;
    setEditingId(null);
    // 預設幫忙勾好目前看得到、這個 tab 還沒匯出過的
    setPicking(new Set(visible.filter(r => !(isEpaTab ? r.epaDone : r.caselogDone)).map(r => r.id)));
  };

  const switchKind = (k: 'caselog' | 'epa') => {
    if (k === kind || !confirmDiscard()) return;
    setEditingId(null);
    setPicking(null);
    setTagFilter(null);
    setKind(k);
    localStorage.setItem('charts_kind', k);
  };

  const togglePick = (id: string) =>
    setPicking(p => {
      const next = new Set(p);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const unmark = (id: string, flag: 'caselogDone' | 'epaDone') =>
    onChange(records.map(r => (r.id === id ? { ...r, [flag]: false } : r)));

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      window.alert('複製失敗，請確認瀏覽器允許存取剪貼簿。');
      return false;
    }
  };

  // 每次要跟 Claude 說的開場白 —— 資料他自己從 DS 讀，這裡只交代做哪一種、哪些筆
  const copyOpening = async () => {
    const text = buildOpeningLine(kind, isEpaTab ? currentRank() : null, picking?.size ?? 0);
    if (!(await copy(text))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  // 實際填表在 Claude 那邊，這裡無從得知成敗 → 複製成功就先標記，標記可點掉重來
  const exportTo = async () => {
    const selected = records
      .filter(r => picking?.has(r.id))
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    // 沒標籤的也照送 —— 指令包第一步會讓 Claude 依病歷內文重判標籤並寫回 DS
    const picked = selected;
    if (!picked.length) {
      window.alert('沒有勾選任何紀錄。');
      return;
    }
    const untagged = selected.filter(r => !(isEpaTab ? hasEpaTag(r) : hasCaselogTag(r))).length;

    let text: string;
    if (isEpaTab) {
      text = buildEpaPrompt(picked, currentRank(), library);
    } else {
      text = buildCaselogPrompt(picked, library);
    }

    if (!(await copy(text))) return;

    const flag = isEpaTab ? 'epaDone' : 'caselogDone';
    const done = new Set(picked.map(r => r.id));
    onChange(records.map(r => (done.has(r.id) ? { ...r, [flag]: true } : r)));
    setPicking(null);
    window.alert(
      `已複製 ${picked.length} 筆的 ${isEpaTab ? 'EPA' : 'Case Log'} 指令包，貼給 Claude 即可。` +
        (untagged ? `\n（其中 ${untagged} 筆還沒標籤，Claude 會依病歷內容判斷後寫回）` : '')
    );
  };

  const renderForm = () => (
    <div className="flex flex-col gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
      <div className="flex flex-wrap gap-2">
        {/* 左欄：病歷號、姓名、標籤 */}
        <div className="flex flex-col gap-2 min-w-0 flex-1 basis-64">
          <div className="flex gap-2">
            <input
              type="text"
              value={form.mrn}
              onChange={e => setForm({ ...form, mrn: e.target.value })}
              placeholder="病歷號"
              autoComplete="off"
              autoFocus
              className="w-32 text-sm font-mono font-bold px-2.5 py-1.5 border rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-200"
            />
            <input
              type="text"
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              placeholder="姓名"
              autoComplete="off"
              className="flex-1 min-w-0 text-sm px-2.5 py-1.5 border rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-200"
            />
            {idOf(form).mrn && (
              <button
                type="button"
                onClick={() => setReportTarget({ mrn: idOf(form).mrn, label: idOf(form).name || undefined, appendToForm: true })}
                title="從院內系統查詢此病患檢驗／檢查報告"
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg shrink-0 cursor-pointer"
              >
                <FileSearch size={13} />
                查報告
              </button>
            )}
          </div>

          {/* 標籤多選 */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <Tag size={11} className="text-slate-400" />
              <span className="text-xs font-semibold text-slate-500">標籤</span>
              <span className="text-xs text-slate-400 tabular-nums">已選 {form.tags.length}</span>
              <button
                type="button"
                onClick={() => setManageTags(v => !v)}
                className={`ml-auto flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  manageTags ? 'bg-slate-200 text-slate-700' : 'text-slate-400 hover:bg-slate-100'
                }`}
              >
                <Pencil size={9} /> {manageTags ? '完成' : '管理'}
              </button>
            </div>

            <div className="flex gap-1 p-0.5 bg-slate-100 rounded-lg">
              {([['caselog', 'Case Log'], ['epa', 'EPA']] as const).map(([k, label]) => {
                const n = form.tags.filter(t => !!epaCode(t) === (k === 'epa')).length;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFormTagKind(k)}
                    className={`flex-1 flex items-center justify-center gap-1 px-2 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                      formTagKind === k ? ACCENT[k].tab : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {label}
                    {n > 0 && <span className={`tabular-nums ${ACCENT[k].count}`}>{n}</span>}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 max-h-52 overflow-y-auto p-2 bg-white border border-slate-200 rounded-lg">
              {groups.map(([g, ts]) => (
                <div key={g} className="flex flex-wrap items-center gap-1">
                  <span className="w-full text-[11px] font-semibold text-slate-400">{g}</span>
                  {ts.map(t => {
                    const on = form.tags.includes(t);
                    return (
                      <span
                        key={t}
                        className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border transition-colors select-none [-webkit-touch-callout:none] ${
                          on ? formAccent.chipOn : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <button type="button" onClick={() => { if (consumeLongPress()) return; toggleTag(t); }} {...longPress(t)} title={`${fullName(t)}：${countOf(t)} 人`} className="flex items-center gap-1 cursor-pointer">
                          {t}
                          {countOf(t) > 0 && (
                            <span className={`tabular-nums ${on ? 'text-white/70' : 'text-slate-400'}`}>{countOf(t)}</span>
                          )}
                        </button>
                        {manageTags && (
                          <>
                            <button type="button" title="改名" onClick={() => renameTag(t)} className="opacity-60 hover:opacity-100 cursor-pointer">
                              <Pencil size={9} />
                            </button>
                            <button type="button" title="刪除標籤" onClick={() => deleteTag(t)} className="opacity-60 hover:opacity-100 cursor-pointer">
                              <X size={10} />
                            </button>
                          </>
                        )}
                      </span>
                    );
                  })}
                  {/* 新增標籤：接在最後一組標籤後面的 + */}
                  {g === '自訂' && !isEpaForm && (
                    <button
                      type="button"
                      onClick={addTag}
                      title="新增標籤"
                      className="flex items-center justify-center w-5 h-5 rounded-full border border-dashed border-slate-300 text-slate-400 hover:border-indigo-400 hover:text-indigo-500 transition-colors cursor-pointer"
                    >
                      <Plus size={11} className="stroke-[3]" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

        </div>
        {/* 右欄：病歷內容，撐到跟左欄一樣高 */}
        <div className="flex flex-col min-w-0 flex-1 basis-64">
          <textarea
            value={form.note}
            onChange={e => setForm({ ...form, note: e.target.value })}
            rows={5}
            placeholder="病歷紀錄…"
            className="w-full flex-1 min-h-40 text-sm px-2.5 py-2 border rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-200 resize-none leading-relaxed"
          />
          {/* 註記：病歷裡沒有的個人想法、特殊經過、自己做了哪一段；Claude 寫 EPA 心得時會用 */}
          <textarea
            value={form.memo}
            onChange={e => setForm({ ...form, memo: e.target.value })}
            rows={2}
            aria-label="註記"
            placeholder="註記：自己的想法、特殊經過、這台我做了哪一段…"
            className="w-full mt-2 text-sm px-2.5 py-2 border rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-200 resize-y leading-relaxed"
          />
        </div>
      </div>

      <div className="flex items-center justify-between">
        {editingId && editingId !== 'new' ? (
          <button
            type="button"
            onClick={() => remove(editingId)}
            className="flex items-center gap-1 px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
          >
            <Trash2 size={12} /> 刪除
          </button>
        ) : <span />}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => { if (confirmDiscard()) setEditingId(null); }}
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X size={12} /> 取消
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!idOf(form).mrn && !idOf(form).name}
            className={`flex items-center gap-1 px-3 py-1.5 text-xs font-bold ${accent.btn} disabled:opacity-40 text-white rounded-lg transition-all cursor-pointer`}
          >
            <Check size={12} className="stroke-[3]" /> 儲存
          </button>
        </div>
      </div>
    </div>
  );

  // 點病歷號／姓名：複製病歷號（沒有病歷號才複製姓名）
  const copyId = async (r: ChartRecord) => {
    const id = idOf(r);
    if (!(await copy(id.mrn || id.name))) return;
    setCopiedId(r.id);
    window.setTimeout(() => setCopiedId(c => (c === r.id ? null : c)), 1200);
  };

  const renderRecord = (r: ChartRecord) => {
    const id = idOf(r);
    return editingId === r.id ? (
            <div key={r.id}>{renderForm()}</div>
          ) : (
            <div
              key={r.id}
              onClick={e => {
                // 正在選取文字（想複製病歷內容）時放開滑鼠也會觸發 click，這裡不當成點擊
                if (window.getSelection()?.toString()) return;
                if (consumeLongPress()) return; // 剛長按標籤看全名，不是要打開這筆
                if (picking) { togglePick(r.id); return; }
                const box = e.currentTarget.getBoundingClientRect();
                // 沒有內容可看的（note 是空的）整張卡都當左半邊處理，免得點了沒反應
                if (r.note && e.clientX - box.left > box.width / 2) setPreviewId(previewId === r.id ? null : r.id);
                else openEdit(r);
              }}
              className={`flex flex-wrap gap-2 p-2.5 border rounded-xl transition-colors cursor-pointer ${
                picking?.has(r.id)
                  ? accent.card
                  : `bg-slate-50/60 dark:bg-slate-50 border-slate-150 ${accent.hover}`
              }`}
            >
              {picking && (
                <span
                  className={`mt-0.5 flex items-center justify-center w-4 h-4 shrink-0 rounded border ${
                    picking.has(r.id) ? accent.check : 'bg-white border-slate-300'
                  }`}
                >
                  {picking.has(r.id) && <Check size={11} className="stroke-[3]" />}
                </span>
              )}
              <div className="flex flex-col gap-1.5 min-w-0 flex-1 basis-64">
                <div className="flex items-center gap-2 flex-wrap">
                  {(id.mrn || id.name) && (
                    <button
                      type="button"
                      title={`點一下複製${id.mrn ? '病歷號' : '姓名'}${(!r.mrn.trim() && id.mrn) || (!r.name.trim() && id.name) ? '（取自病歷內文）' : ''}`}
                      onClick={e => { e.stopPropagation(); if (!picking) copyId(r); else togglePick(r.id); }}
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      {id.mrn && (
                        <span className="font-mono text-sm font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg">
                          {id.mrn}
                        </span>
                      )}
                      {id.name && <span className="text-sm font-semibold text-slate-800">{id.name}</span>}
                      {copiedId === r.id && <span className="flex items-center gap-0.5 text-[11px] font-semibold text-emerald-600"><Check size={11} className="stroke-[3]" />已複製</span>}
                    </button>
                  )}
                  {/* 已匯出徽章：點一下可取消標記（字級放外層，原因同篩選列） */}
                  <span className="flex items-center gap-1 shrink-0 text-[11px]">
                    {(
                      [
                        ['caselog', 'caselogDone', 'CL', 'Case Log'],
                        ['epa', 'epaDone', 'EPA', 'EPA 學習評量'],
                      ] as const
                    ).map(
                      ([k, f, label, full]) =>
                        r[f] && (
                          <button
                            key={f}
                            type="button"
                            title={`已匯出到 ${full}，點一下取消標記`}
                            onClick={e => { e.stopPropagation(); unmark(r.id, f); }}
                            className={`px-2.5 py-1 text-[11px] font-bold leading-none border rounded-full cursor-pointer ${ACCENT[k].badge}`}
                          >
                            {label}
                          </button>
                        )
                    )}
                  </span>
                  <span className="ml-auto flex items-center gap-1 shrink-0">
                    {/* 預覽開關：右半邊點擊之外的另一個入口，鍵盤也按得到 */}
                    {r.note && (
                      <button
                        type="button"
                        title={previewId === r.id ? '收合病歷內容' : '預覽病歷內容'}
                        onClick={e => { e.stopPropagation(); setPreviewId(previewId === r.id ? null : r.id); }}
                        className="flex items-center text-slate-300 hover:text-slate-500 transition-colors cursor-pointer"
                      >
                        {previewId === r.id ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                    )}
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatDate(r.createdAt)}
                    </span>
                  </span>
                </div>
                {listTab !== 'todo' && r.memo && <p className="text-xs text-slate-500 truncate" title={r.memo}>註記：{r.memo}</p>}
                {todoOf(r) && !r[doneFlag] && (
                  <p className="text-xs font-semibold text-rose-600">待補：{todoOf(r)}</p>
                )}
                {/* 待辦分頁直接在卡片上回覆，寫進註記；Claude 下一輪讀註記補齊，不用逐筆再問 */}
                {listTab === 'todo' && (
                  <textarea
                    key={r.memo ?? ''}
                    defaultValue={r.memo ?? ''}
                    onClick={e => e.stopPropagation()}
                    onBlur={e => {
                      const v = e.target.value.trim();
                      if (v !== (r.memo ?? '').trim()) onChange(records.map(x => (x.id === r.id ? { ...x, memo: v } : x)));
                    }}
                    rows={2}
                    aria-label={`回覆待補（註記）：${id.mrn || id.name}`}
                    placeholder="回覆寫這裡（存進註記）：老師是誰、我有沒有參與、要不要拆份…"
                    className="w-full text-sm px-2.5 py-1.5 border rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-200 resize-y leading-relaxed cursor-text"
                  />
                )}
                {r.tags.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap">
                    {[...r.tags].sort(byTagOrder).map(t => (
                      <span
                        key={t}
                        {...longPress(t)}
                        title={fullName(t)}
                        className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-full select-none [-webkit-touch-callout:none] ${
                          epaCode(t) ? 'text-amber-800 bg-amber-100/70 dark:bg-amber-100' : 'text-slate-600 bg-slate-150/70 dark:bg-slate-150'
                        }`}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {/* 病歷內容：預設完全不顯示，點開才在右邊攤開；太長的用捲軸，免得把卡片撐爆 */}
              {previewId === r.id && r.note && (
                <div className="min-w-0 flex-1 basis-64 max-h-56 overflow-y-auto border-l border-slate-200 pl-2.5">
                  <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">{r.note}</p>
                </div>
              )}
            </div>
          );
  };

  return (
    <div id="panel-charts" className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain flex flex-col gap-2.5 *:shrink-0 bg-[var(--sheet)] rounded-t-xl md:rounded-b-xl p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-xs">
      {/* 標題列：左邊一顆鈕切換 Case Log ⇄ EPA，右邊功能只用圖示（名稱放 title／aria-label） */}
      <div className="flex items-center gap-1">
        <div role="tablist" className="flex gap-0.5 p-0.5 bg-slate-100 rounded-lg">
          {(['caselog', 'epa'] as const).map(k => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => switchKind(k)}
              className={`px-2 py-1 whitespace-nowrap font-bold rounded-md transition-all cursor-pointer ${kind === k ? ACCENT[k].tab : 'text-slate-500 hover:text-slate-700'}`}
            >
              <span className="text-xs">{k === 'epa' ? 'EPA' : 'Case Log'}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={copyOpening}
          title={`複製開場白（要跟 Claude 說的那句話，${isEpaTab ? 'EPA' : 'Case Log'}）`}
          aria-label="複製開場白"
          className="ml-auto flex items-center justify-center w-8 h-8 rounded-lg transition-all active:scale-95 cursor-pointer text-slate-500 hover:bg-slate-100"
        >
          {copied ? <Check size={15} className="stroke-[3]" /> : <MessageSquare size={15} />}
        </button>
        <button
          type="button"
          onClick={() => { if (showProgress) setTagFilter(null); localStorage.setItem('charts_progress', showProgress ? 'off' : 'on'); setShowProgress(!showProgress); }}
          aria-expanded={showProgress}
          title="進度（點項目可篩選清單）"
          aria-label="進度"
          className={`flex items-center justify-center w-8 h-8 rounded-lg transition-all active:scale-95 cursor-pointer ${showProgress ? 'bg-slate-200 text-slate-700 hover:bg-slate-300' : 'text-slate-500 hover:bg-slate-100'}`}
        >
          <ChartBar size={15} />
        </button>
        <button
          type="button"
          onClick={() => (picking ? setPicking(null) : startPicking())}
          title={picking ? '取消匯出' : '匯出'}
          aria-label={picking ? '取消匯出' : '匯出'}
          className={`flex items-center justify-center w-8 h-8 rounded-lg transition-all active:scale-95 cursor-pointer ${picking ? 'bg-slate-200 text-slate-700 hover:bg-slate-300' : 'text-slate-500 hover:bg-slate-100'}`}
        >
          {picking ? <X size={15} className="stroke-[3]" /> : <Send size={15} />}
        </button>
        {!picking && (
          <>
            <button
              type="button"
              onClick={() => setShowHisOrImport(true)}
              title="從院內 OR 手術排程匯入"
              aria-label="從院內 OR 匯入"
              className="flex items-center justify-center w-8 h-8 rounded-lg transition-all active:scale-95 cursor-pointer text-indigo-600 bg-indigo-50 hover:bg-indigo-100"
            >
              <Building2 size={15} />
            </button>
            <button
              type="button"
              onClick={openNew}
              title="新增"
              aria-label="新增"
              className={`flex items-center justify-center w-8 h-8 rounded-lg transition-all active:scale-95 cursor-pointer ${accent.btn} text-white`}
            >
              <Plus size={16} className="stroke-[3]" />
            </button>
          </>
        )}
      </div>

      {/* 進度面板兼標籤篩選：還缺的排前面，達標的淡化，點一列只看那個標籤 */}
      {showProgress && progress.length > 0 && (
        <div className={`flex flex-col gap-1.5 border rounded-xl px-3 py-2 ${accent.bar}`}>
          {/* 字級放在外層：index.css 對 button 設了 font-size: inherit */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-2 gap-y-1 text-sm">
            {[...lacking, ...rest].map(({ t, n, wait, todo, goal }) => {
              const on = tagFilter === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => { if (consumeLongPress()) return; setTagFilter(on ? null : t); }}
                  {...longPress(t)}
                  aria-pressed={on}
                  title={fullName(t)}
                  className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md text-left transition-colors cursor-pointer select-none [-webkit-touch-callout:none] ${
                    on ? 'bg-white ring-1 ring-slate-300' : 'hover:bg-black/5'
                  } ${!on && n >= goal && !todo ? 'opacity-45' : ''}`}
                >
                  {/* EPA 字首在 EPA 分頁裡是多餘的，只留編號；全名靠長按／hover */}
                  <span className="w-[5.5rem] shrink-0 truncate font-semibold text-slate-700">{t.replace(/^EPA/, '')}</span>
                  {/* 數字寫在進度條裡；白底小膠囊讓字壓在深色段上也看得清楚 */}
                  <span className="relative flex flex-1 h-5 bg-white rounded-md overflow-hidden" role="progressbar" aria-label={fullName(t)} aria-valuenow={n} aria-valuemax={goal || undefined}>
                    {goal > 0 && (
                      <>
                        <span className={`h-full ${accent.btn}`} style={{ width: `${Math.min(100, (n / goal) * 100)}%` }} />
                        <span className={`h-full ${accent.btn} opacity-35`} style={{ width: `${Math.min(100, (wait / goal) * 100)}%` }} />
                      </>
                    )}
                    <span className="absolute inset-y-0 right-1 flex items-center">
                      <span className="px-1 rounded bg-white text-xs font-bold leading-4 tabular-nums text-slate-700">
                        {goal ? `${n}/${goal}` : n}
                        {todo > 0 && <span className="ml-1 text-rose-600">待{todo}</span>}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 匯出模式：把勾選的病歷整理成給 Claude 的指令包，複製到剪貼簿 */}
      {picking && (
        <div className={`flex items-center gap-1.5 border rounded-xl px-3 py-2 ${accent.bar}`}>
          <span className={`text-xs font-semibold tabular-nums ${accent.barText}`}>已選 {picking.size} 筆</span>
          {isEpaTab && (
            <span className="text-xs text-amber-600/70 tabular-nums">年資 {currentRank()}</span>
          )}
          <button
            type="button"
            onClick={exportTo}
            disabled={picking.size === 0}
            className={`ml-auto px-2.5 py-1.5 text-xs font-bold ${accent.btn} disabled:opacity-40 text-white rounded-lg transition-all active:scale-95 cursor-pointer`}
          >
            複製 {isEpaTab ? 'EPA' : 'Case Log'} 指令包
          </button>
        </div>
      )}


      {editingId === 'new' && renderForm()}

      {visible.length === 0 && editingId !== 'new' ? (
        <p className="text-xs text-slate-400 italic py-6 text-center">
          {records.length === 0 ? '尚無病歷紀錄，按「新增」開始。' : '沒有符合的紀錄。'}
        </p>
      ) : (
        <>
          <div role="tablist" className="flex gap-0.5 p-0.5 bg-slate-100 rounded-lg self-start">
            {([['main', '待登', mainList], ['todo', '待辦', todoList], ['done', '已完成', doneList]] as const).map(([k, label, list]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={listTab === k}
                onClick={() => setListTab(k)}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${listTab === k ? accent.tab : 'text-slate-500 hover:text-slate-700'}`}
              >
                {label} <span className={k === 'todo' && list.length ? 'text-rose-600' : 'opacity-60'}>{list.length}</span>
              </button>
            ))}
          </div>
          {(listTab === 'main' ? mainList : listTab === 'todo' ? todoList : doneList).map(renderRecord)}
        </>
      )}
      {fullTip && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] z-50 max-w-[90vw] px-3 py-2 rounded-lg bg-[#33332d] text-white text-xs shadow-lg pointer-events-none">
          {fullTip}
        </div>
      )}
      <AnimatePresence>
        {showHisOrImport && (
          <HisOrImportModal
            isDarkMode={isDarkMode}
            existingRecords={records}
            library={library}
            onImport={added => onChange([...added, ...records])}
            onClose={() => setShowHisOrImport(false)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {reportTarget && (
          <HisPatientReportModal
            isDarkMode={isDarkMode}
            mrn={reportTarget.mrn}
            patientLabel={reportTarget.label}
            onAppendNote={
              reportTarget.appendToForm
                ? summary => setForm(f => ({ ...f, note: f.note.trim() ? `${f.note.trim()}\n\n${summary}` : summary }))
                : undefined
            }
            onClose={() => setReportTarget(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
