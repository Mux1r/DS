/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChartRecord } from '../types';
import { Plus, Trash2, Check, X, Pencil, Send, FileText, MoreVertical, ChartBar, Building2, ClipboardList, FileSearch, GraduationCap } from 'lucide-react';
import { applyEpaReview, applyTagPatch, buildCaselogPrompt, buildEpaPrompt, buildNewRecords, buildOpeningLine, currentRank, epaCode, hasCaselogTag, hasEpaTag, EmywayForm, NewRecord, TagPatch } from '../emyway';
import { formatDate } from '../utils';
import { HisOrImportModal, HisPatientReportModal } from './HisModals';
import VoiceMicButton from './VoiceMicButton';
import FolderShape from './FolderShape';
import Segment from './Segment';
import SlideList from './SlideList';
import { AnimatePresence, motion } from 'motion/react';
import * as anim from '../motion';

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

// Case Log 標籤的 emyway 項目全名，順序照 emyway 下拉選單（emyway/make_caselog_xlsx.py 的 ITEMS）。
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
const pct = (n: number, goal: number) => Math.min(100, Math.round((n / goal) * 100));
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

// 今年的只寫月日，和值班頁的日期一樣
const shortDate = (iso: string) => formatDate(iso).replace(`${new Date().getFullYear()}-`, '').replaceAll('-', '/');

const EMPTY = { mrn: '', name: '', tags: [] as string[], note: '', memo: '' };

// 沒填病歷號／姓名時，從貼上的病歷內文找「病歷號: 12345678 姓名: OOO」（全形冒號、冒號前後空白都接受）
// 姓名只收同一行、緊接在冒號後面的文字：中文名（含造字、○）或外文名，遇到 * # 數字這些問題清單的符號就停
const fromNote = (note: string) => ({
  mrn: note.match(/病歷號\s*[:：]\s*(\d+)/)?.[1] ?? '',
  name: note.match(/姓名\s*[:：][^\S\n]*((?:\p{Script=Han}|[\p{Co}○〇·‧])+|\p{L}[\p{L}.'-]*)/u)?.[1] ?? '',
});
// 欄位有填用欄位，沒填才用內文解析出來的
const idOf = (r: { mrn: string; name: string; note: string }) => {
  const p = fromNote(r.note);
  return { mrn: r.mrn.trim() || p.mrn, name: r.name.trim() || p.name };
};

// Case Log 靛藍、EPA 乾燥玫瑰（標誌中間那顆圓）—— 一眼看得出現在在哪一種表單上。
// class 必須寫死字面值，Tailwind 不會生成拼接出來的名稱。
const ACCENT = {
  caselog: {
    text: 'text-[#60788c] dark:text-indigo-600',
    num: 'bg-indigo-150 text-indigo-700',
    add: 'bg-indigo-150/60 text-indigo-700',
    on: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-150',
    chipOn: 'bg-indigo-600 text-white border-indigo-600',
    btn: 'bg-indigo-600 hover:bg-indigo-700',
    bar: 'bg-indigo-600',
    card: 'bg-indigo-50/70 border-indigo-300',
    check: 'bg-indigo-600 border-indigo-600 text-white',
    badge: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  },
  epa: {
    text: 'text-rose-500 dark:text-rose-600',
    num: 'bg-dusty/30 text-rose-700',
    add: 'bg-dusty/20 text-rose-700',
    on: 'text-rose-700 bg-dusty/15 dark:bg-dusty/25',
    chipOn: 'bg-rose-500 text-white border-rose-500',
    btn: 'bg-rose-500 hover:bg-rose-550',
    bar: 'bg-dusty',
    card: 'bg-dusty/10 border-dusty',
    check: 'bg-rose-500 border-rose-500 text-white',
    badge: 'text-rose-700 bg-dusty/10 border-dusty/40',
  },
} as const;

export default function ChartsTab({ records, onChange, tags, onTagsChange, search, isDarkMode = false }: ChartsTabProps) {
  // 'new' = 正在新增；其他字串 = 正在編輯該筆
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [showHisOrImport, setShowHisOrImport] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ mrn: string; label?: string; appendToForm?: boolean } | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  // 卡片右半邊 = 只看不編輯：往下展開病歷內容（左半邊仍然是進編輯表單）
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [manageTags, setManageTags] = useState(false);
  // 開場白複製後短暫換字，比跳 alert 不擾人
  const [copied, setCopied] = useState(false);
  // 卡片上點病歷號／姓名複製後，該筆短暫顯示「已複製」
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // 進度面板兼標籤篩選列，預設收起；展開的狀態記在這台裝置
  const [listTab, setListTab] = useState<'main' | 'todo' | 'done'>('main'); // 清單分頁：待登／待辦／已完成
  const [showProgress, setShowProgress] = useState(() => localStorage.getItem('charts_progress') === 'on');
  // null = 一般模式；Set = 匯出勾選模式，內含被勾起來的紀錄 id
  const [picking, setPicking] = useState<Set<string> | null>(null);
  // 兩個工作視角，各自對應一種 emyway 表單
  const [kind, setKind] = useState<'caselog' | 'epa'>(
    () => (localStorage.getItem('charts_kind') === 'epa' ? 'epa' : 'caselog')
  );
  const isEpaTab = kind === 'epa';
  const panelRef = useRef<HTMLDivElement>(null);
  anim.useTurn(panelRef, isEpaTab ? 1 : 0, '[data-turn]'); // 和值班頁換分頁同一種滑動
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

  // ponytail: 給 Claude 用 javascript_tool 讀寫的橋接口，搭配 emyway/ds_tags.js。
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
      // emyway EPA 表單的審核狀態整批覆寫（emyway/emyway_status.js 用）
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
  const inKind = (r: ChartRecord, k = kind) => !r.tags.length || (k === 'epa' ? hasEpaTag(r) : hasCaselogTag(r));
  const openCount = (k: 'caselog' | 'epa') => records.filter(r => inKind(r, k) && !(k === 'epa' ? r.epaDone : r.caselogDone)).length;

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
  const list = { main: mainList, todo: todoList, done: doneList }[listTab];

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
    setPicking(null);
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
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[calc(env(safe-area-inset-top)+1rem)] px-3 md:pt-8 md:px-6">
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" />
      <motion.div {...anim.drop} role="dialog" aria-label={editingId === 'new' ? '新增紀錄' : '編輯紀錄'} className="relative w-full max-w-4xl glass-modal rounded-2xl flex flex-col max-h-[92vh]">
      <div className="flex items-center justify-end gap-1.5 px-4 py-2 border-b border-[var(--glass-line)] shrink-0">
        {editingId !== 'new' && (
          <button type="button" onClick={() => remove(editingId!)} className="flex items-center gap-1 px-2.5 py-1.5 mr-auto text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer">
            <Trash2 size={12} /> 刪除
          </button>
        )}
        <button type="button" onClick={save} disabled={!idOf(form).mrn && !idOf(form).name} className="w-8 h-8 rounded-full flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 cursor-pointer" title="儲存">
          <Check size={15} className="stroke-[3]" />
        </button>
        <button type="button" onClick={() => { if (confirmDiscard()) setEditingId(null); }} className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-lg font-bold" title="關閉">✕</button>
      </div>
      <div className="p-4 md:p-6 flex flex-wrap gap-3 overflow-y-auto">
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
              className="w-32 text-sm font-mono font-bold px-2.5 py-1.5 border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-200"
            />
            <input
              type="text"
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              placeholder="姓名"
              autoComplete="off"
              className="flex-1 min-w-0 text-sm px-2.5 py-1.5 border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-200"
            />
            {idOf(form).mrn && (
              <button
                type="button"
                onClick={() => setReportTarget({ mrn: idOf(form).mrn, label: idOf(form).name || undefined, appendToForm: true })}
                title="從院內系統查詢此病患檢驗／檢查報告"
                className="flex items-center gap-1 px-3 text-xs font-semibold text-indigo-700 bg-indigo-150/60 rounded-full shrink-0 cursor-pointer"
              >
                <FileSearch size={13} />
                查報告
              </button>
            )}
          </div>

          {/* 標籤多選 */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400 font-medium tabular-nums">標籤 {form.tags.length || ''}</span>
              <button
                type="button"
                onClick={() => setManageTags(v => !v)}
                className={`ml-auto flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full cursor-pointer ${
                  manageTags ? 'bg-slate-200 text-slate-700' : 'text-slate-400 hover:bg-slate-100'
                }`}
              >
                <Pencil size={9} /> {manageTags ? '完成' : '管理'}
              </button>
            </div>

            <div className="[&>.seg]:w-full">
              <Segment label="標籤種類" value={formTagKind} onChange={setFormTagKind} options={[
                { value: 'caselog', label: 'Case Log', tone: 'indigo', content: `Case Log ${form.tags.filter(t => !epaCode(t)).length || ''}` },
                { value: 'epa', label: 'EPA', tone: 'rose', content: `EPA ${form.tags.filter(t => epaCode(t)).length || ''}` },
              ]} />
            </div>

            <div className="flex flex-col gap-2 max-h-52 overflow-y-auto p-2.5 field border rounded-xl">
              {groups.map(([g, ts]) => (
                <div key={g} className="flex flex-wrap items-center gap-1">
                  <span className="w-full text-[11px] font-medium text-slate-400">{g}</span>
                  {ts.map(t => {
                    const on = form.tags.includes(t);
                    return (
                      <span
                        key={t}
                        className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full border transition-colors select-none [-webkit-touch-callout:none] ${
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
                      className="flex items-center justify-center w-5 h-5 rounded-full border border-dashed border-slate-300 text-slate-400 hover:border-indigo-400 hover:text-indigo-500 cursor-pointer"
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
          <div className="relative flex-1 flex flex-col">
            <textarea
              value={form.note}
              onChange={e => setForm({ ...form, note: e.target.value })}
              rows={5}
              placeholder="病歷紀錄…"
              className="w-full flex-1 min-h-40 text-sm px-2.5 py-2 pr-9 border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-200 resize-none leading-relaxed"
            />
            <VoiceMicButton
              className="absolute right-2 bottom-2"
              onTranscript={(text) => setForm(prev => ({ ...prev, note: prev.note.trim() ? `${prev.note.trim()}\n${text}` : text }))}
            />
          </div>
          {/* 註記：病歷裡沒有的個人想法、特殊經過、自己做了哪一段；Claude 寫 EPA 心得時會用 */}
          <div className="relative mt-2">
            <textarea
              value={form.memo}
              onChange={e => setForm({ ...form, memo: e.target.value })}
              rows={2}
              aria-label="註記"
              placeholder="註記：自己的想法、特殊經過、這台我做了哪一段…"
              className="w-full text-sm px-2.5 py-2 pr-9 border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-200 resize-y leading-relaxed"
            />
            <VoiceMicButton
              className="absolute right-2 bottom-2.5"
              onTranscript={(text) => setForm(prev => ({ ...prev, memo: prev.memo.trim() ? `${prev.memo.trim()}\n${text}` : text }))}
            />
          </div>
        </div>
      </div>
      </motion.div>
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
    const open = previewId === r.id, togglePreview = () => setPreviewId(open ? null : r.id);
    return (
            <div
              key={r.id}
              onClick={e => {
                // 正在選取文字（想複製病歷內容）時放開滑鼠也會觸發 click，這裡不當成點擊
                if (window.getSelection()?.toString()) return;
                if (consumeLongPress()) return; // 剛長按標籤看全名，不是要打開這筆
                if (picking) { togglePick(r.id); return; }
                const box = e.currentTarget.getBoundingClientRect();
                // 沒有內容可看的（note 是空的）整張卡都當左半邊處理，免得點了沒反應
                if (r.note && e.clientX - box.left > box.width / 2) togglePreview();
                else openEdit(r);
              }}
              className={`tap px-2.5 py-1.5 border rounded-xl ${
                picking?.has(r.id) ? accent.card : 'border-slate-150/80 bg-[var(--sheet)] hover:border-slate-200 hover:shadow-3xs'
              }`}
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5">
                  {(id.mrn || id.name) && (
                    <button
                      type="button"
                      title={`點一下複製${id.mrn ? '病歷號' : '姓名'}${(!r.mrn.trim() && id.mrn) || (!r.name.trim() && id.name) ? '（取自病歷內文）' : ''}`}
                      onClick={e => { e.stopPropagation(); if (!picking) copyId(r); else togglePick(r.id); }}
                      className="flex items-center gap-1.5 min-w-0 cursor-pointer"
                    >
                      {id.mrn && (
                        <span className="font-mono text-sm font-bold px-1.5 py-0.5 bg-indigo-150 text-indigo-700 border border-indigo-100/30 rounded-md dark:text-indigo-950 dark:border-indigo-300/40">
                          {id.mrn}
                        </span>
                      )}
                      {id.name && <span className="text-sm font-medium text-slate-700 truncate">{id.name}</span>}
                      {copiedId === r.id && <span className="flex items-center gap-0.5 text-[11px] font-medium text-emerald-600 shrink-0"><Check size={11} className="stroke-[3]" />已複製</span>}
                    </button>
                  )}
                  {r.note && <FileText size={12} className="shrink-0 text-[#a9bac9]" />}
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
                            className={`px-2 py-1 text-[11px] font-semibold leading-none border rounded-full cursor-pointer ${ACCENT[k].badge}`}
                          >
                            {label}
                          </button>
                        )
                    )}
                  </span>
                  <span className="ml-auto text-[11px] text-slate-400 tabular-nums shrink-0" title={formatDate(r.createdAt)}>{shortDate(r.createdAt)}</span>
                  {/* 最右邊：平常展開病歷內容，匯出時是勾選 */}
                  {picking ? (
                    <span
                      role="checkbox"
                      aria-checked={picking.has(r.id)}
                      className={`mx-1.5 flex items-center justify-center w-4 h-4 shrink-0 rounded border transition-colors ${
                        picking.has(r.id) ? accent.check : 'bg-white border-slate-300'
                      }`}
                    >
                      <Check size={11} className="check stroke-[3]" />
                    </span>
                  ) : r.note ? (
                    <button
                      type="button"
                      title={open ? '收合病歷內容' : '展開病歷內容'}
                      aria-expanded={open}
                      onClick={e => { e.stopPropagation(); togglePreview(); }}
                      className="relative w-7 h-7 -my-0.5 -mr-1.5 flex items-center justify-center rounded-lg shrink-0 text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <MoreVertical size={13} className={`absolute ${open ? 'opacity-0 scale-50 rotate-90' : ''}`} />
                      <X size={12} className={`absolute ${open ? '' : 'opacity-0 scale-50 -rotate-90'}`} />
                    </button>
                  ) : <span className="w-7 -mr-1.5 shrink-0" />}
                </div>
                {listTab !== 'todo' && r.memo && <p className="text-xs text-slate-500 truncate" title={r.memo}>註記：{r.memo}</p>}
                {todoOf(r) && !r[doneFlag] && (
                  <p className="text-xs font-medium text-rose-600">待補：{todoOf(r)}</p>
                )}
                {/* 待辦分頁直接在卡片上回覆，寫進註記；Claude 下一輪讀註記補齊，不用逐筆再問 */}
                {listTab === 'todo' && (
                  <textarea
                    key={r.memo ?? ''}
                    data-autosave="blur"
                    defaultValue={r.memo ?? ''}
                    onClick={e => e.stopPropagation()}
                    onBlur={e => {
                      const v = e.target.value.trim();
                      if (v !== (r.memo ?? '').trim()) onChange(records.map(x => (x.id === r.id ? { ...x, memo: v } : x)));
                    }}
                    rows={2}
                    aria-label={`回覆待補（註記）：${id.mrn || id.name}`}
                    placeholder="回覆寫這裡（存進註記）：老師是誰、我有沒有參與、要不要拆份…"
                    className="w-full text-sm px-2.5 py-1.5 border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-200 resize-y leading-relaxed cursor-text"
                  />
                )}
                {r.tags.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap">
                    {[...r.tags].sort(byTagOrder).map(t => (
                      <span
                        key={t}
                        {...longPress(t)}
                        title={fullName(t)}
                        className={`px-1.5 py-0.5 text-[11px] font-medium rounded-full select-none [-webkit-touch-callout:none] ${
                          epaCode(t) ? 'text-rose-700 bg-dusty/20' : 'text-slate-600 bg-slate-150/70 dark:bg-slate-150'
                        }`}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {/* 病歷內容：和值班卡片一樣往下展開；太長的用捲軸，免得把卡片撐爆 */}
              <AnimatePresence initial={false}>
                {open && r.note && (
                  <motion.div {...anim.fold}>
                    <p className="mt-2 pt-2 border-t border-slate-100 max-h-56 overflow-y-auto text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">{r.note}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
  };

  // 手機放在分頁上面，和值班的電話速記同一排；電腦收進工具列，分頁才會和值班頁一樣高
  const renderActions = (h: string) => (
    <>
      <button type="button" onClick={() => setShowHisOrImport(true)} title="從院內 OR 手術排程匯入" className={`btn-call flex items-center justify-center gap-2 max-md:flex-1 px-4 rounded-full cursor-pointer ${h}`}>
        <Building2 size={14} className="shrink-0" /><span className="font-medium max-md:tracking-[0.2em]">院內匯入</span>
      </button>
      <button type="button" onClick={() => (picking ? setPicking(null) : startPicking())} className={`tile justify-center max-md:flex-1 px-4 rounded-full cursor-pointer ${h}`}>
        {picking ? <X size={14} className="shrink-0" /> : <Send size={14} className="shrink-0" />}<span className="font-medium">{picking ? '取消匯出' : '匯出'}</span>
      </button>
    </>
  );

  return (
    <div id="panel-charts" className="flex-1 min-h-0 flex flex-col gap-2">
      <div className="md:hidden flex items-center gap-1.5 shrink-0">{renderActions('h-9 text-sm')}</div>

      {/* 分頁和下方清單，外形和值班列表一樣由 FolderShape 畫 */}
      <div ref={panelRef} className="folder flex-1 min-h-0 flex flex-col md:rounded-b-xl">
        <FolderShape active={kind} />
        <div role="tablist" className="flex shrink-0 h-9">
          {([['caselog', 'Case Log', ClipboardList], ['epa', 'EPA', GraduationCap]] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              data-folder-tab={kind === k || undefined}
              onClick={() => switchKind(k)}
              className={`flex-1 flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer select-none ${
                kind === k ? ACCENT[k].text : 'rounded-t-xl text-slate-600 hover:text-slate-800'
              }`}
            >
              <Icon size={14} className="shrink-0 max-[350px]:hidden" />
              {label}
              <span key={openCount(k)} className={`tick min-w-[18px] px-1 py-0.5 rounded-md text-[11px] text-center tabular-nums leading-none shrink-0 ${ACCENT[k].num}`}>{openCount(k)}</span>
            </button>
          ))}
        </div>

        {/* 工具列：和值班頁同一排。左邊看哪一段清單、進度，右邊新增 */}
        <div className="flex items-center gap-2 h-7 shrink-0 mt-2.5 mb-2 pl-3 pr-2.5">
          <div className="flex items-center gap-0.5">
            {([['main', '待登', mainList], ['todo', '待辦', todoList], ['done', '完成', doneList]] as const).map(([k, label, list]) => (
              <button
                key={k}
                type="button"
                aria-pressed={listTab === k}
                onClick={() => setListTab(k)}
                className={`h-6 px-1.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer ${listTab === k ? accent.on : 'text-slate-500 hover:text-slate-700'}`}
              >
                {label} <span className={`tabular-nums ${k === 'todo' && list.length ? 'text-rose-600' : 'opacity-60'}`}>{list.length}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => { if (showProgress) setTagFilter(null); localStorage.setItem('charts_progress', showProgress ? 'off' : 'on'); setShowProgress(!showProgress); }}
            aria-expanded={showProgress}
            title="進度（點項目可篩選清單）"
            className={`tile gap-1 h-8 px-3 max-[350px]:px-2 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${showProgress ? accent.on : ''}`}
          >
            <ChartBar size={14} className="shrink-0 max-[350px]:hidden" />進度
          </button>
          <div className="ml-auto flex items-center gap-1.5">
            <div className="hidden md:flex items-center gap-1.5">{renderActions('h-8 text-xs')}</div>
            <button type="button" onClick={openNew} title="新增紀錄" className={`h-8 px-3 rounded-full flex items-center justify-center gap-1 text-xs font-semibold whitespace-nowrap cursor-pointer hover:brightness-95 ${accent.add}`}>
              <Plus size={14} className="stroke-[3]" /><span>新增</span>
            </button>
          </div>
        </div>

        <SlideList data-turn className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain flex flex-col gap-2 *:shrink-0 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          {/* 匯出模式：把勾選的病歷整理成給 Claude 的指令包，複製到剪貼簿 */}
          {picking && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold tabular-nums">已選 {picking.size} 筆</span>
              {isEpaTab && <span className="text-slate-500 tabular-nums">年資 {currentRank()}</span>}
              <div className="ml-auto flex items-center gap-1.5">
                {/* 開場白：Claude 自己從這裡讀資料；指令包：連病歷一起貼過去 */}
                <button type="button" onClick={copyOpening} title="複製要跟 Claude 說的那句話，資料讓它自己讀" className="tile gap-1 h-8 px-3 rounded-full font-medium cursor-pointer">
                  {copied && <Check size={12} className="draw stroke-[3]" />}{copied ? '已複製' : '複製開場白'}
                </button>
                <button
                  type="button"
                  onClick={exportTo}
                  disabled={picking.size === 0}
                  title="連病歷內容一起複製，貼給 Claude"
                  className={`px-3 h-8 font-semibold ${accent.btn} disabled:opacity-40 text-white rounded-full cursor-pointer`}
                >
                  複製指令包
                </button>
              </div>
            </div>
          )}

          {/* 進度面板兼標籤篩選：還缺的排前面，達標的淡化，點一項只看那個標籤 */}
          {showProgress && progress.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-3 gap-y-0.5 pb-1 text-xs">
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
                    className={`flex flex-col gap-1 px-2 py-1.5 rounded-lg text-left cursor-pointer select-none [-webkit-touch-callout:none] ${
                      on ? accent.on : 'hover:bg-slate-100/60'
                    } ${!on && n >= goal && !todo ? 'opacity-45' : ''}`}
                  >
                    {/* EPA 字首在 EPA 分頁裡是多餘的，只留編號；全名靠長按／hover */}
                    <span className="flex items-baseline gap-1.5 w-full">
                      <span className="flex-1 min-w-0 truncate font-medium text-slate-700">{t.replace(/^EPA/, '')}</span>
                      {todo > 0 && <span className="text-rose-600">待{todo}</span>}
                      <span className="tabular-nums text-slate-500">{goal ? `${n}/${goal}` : n}</span>
                    </span>
                    {goal > 0 && (
                      <span className="flex items-center gap-1.5 w-full">
                        <span className="flex flex-1 h-[3px] rounded-full bg-slate-200/70 overflow-hidden" role="progressbar" aria-label={fullName(t)} aria-valuenow={n} aria-valuemax={goal}>
                          <span className={`h-full ${accent.bar}`} style={{ width: `${pct(n, goal)}%` }} />
                          <span className={`h-full ${accent.bar} opacity-35`} style={{ width: `${pct(wait, goal)}%` }} />
                        </span>
                        <span className="w-8 text-right text-[11px] leading-none tabular-nums text-slate-500">{pct(n, goal)}%</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {list.map(renderRecord)}
          {list.length === 0 && (
            <div className="my-auto py-12 text-center flex flex-col items-center justify-center text-slate-400">
              <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center mb-2.5">
                <ClipboardList size={18} className="text-slate-300" />
              </div>
              <p className="text-xs font-medium">{records.length === 0 ? '還沒有紀錄' : '這裡沒有紀錄'}</p>
            </div>
          )}
        </SlideList>
      </div>
      <AnimatePresence>{editingId && renderForm()}</AnimatePresence>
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
