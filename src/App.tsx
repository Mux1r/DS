/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { DutyState, NewPatient, GeneralOrder, HandoverPatient, SyncStatus, Shift, ChartRecord, FavoritePatient, LostShift } from './types';
import { formatBedInput, parseBed, compareBed } from './utils';
import { db, auth } from './firebase';
import { doc, collection, getDocsFromServer, setDoc, serverTimestamp, onSnapshot, runTransaction } from 'firebase/firestore';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import HisGate, { type GateStep } from './components/HisGate';
import { WardPrompt, isWardPromptOn } from './components/HisModals';
import { FavoriteButton, FavoritePrompt, addFavorite } from './components/Favorites';

// Import UI components
import Header from './components/Header';
import type { IconStyle } from './homeIcon';
import { InstallBeforeLogin } from './components/InstallPrompt';
import BrandMark from './components/BrandMark';
import BrandName from './components/BrandName';
import FolderShape from './components/FolderShape';
import StatsBanner from './components/StatsBanner';
import StatusPicker from './components/StatusPicker';
import SlideList from './components/SlideList';
import ChartsTab from './components/ChartsTab';
import VoiceMicButton from './components/VoiceMicButton';
import {
  HisInpatient,
  HisOrSurgery,
  HisPinError,
  clearCachedHisInpatients,
  clearCachedStayOr,
  clearHisAccess,
  fetchBedFillInpatients,
  fetchStayOrSurgeries,
  filterByWards,
  filterHisInpatientsByBedPrefix,
  findStaySurgeries,
  cleanMrnDigits,
  surgeryLabel,
  surgeryName,
  surgeryNoteLine,
  getCachedHisInpatients,
  getCachedStayOrSurgeries,
  getHisRole,
  isHisPinKept,
  isBedFillOn,
  isHisFeatureEnabled,
  loadHisConfig,
  matchHisInpatientByBed,
  setCachedHisInpatients,
  forgetHisPin,
  needsHisPin,
  verifyHisAccess,
} from './services/hisService';

// Icons for clinical cockpit
import {
  Users,
  ListTodo,
  Clipboard,
  Search,
  Plus,
  X,
  Trash2,
  Check,
  Clock,
  PhoneCall,
  Settings,
  AlertCircle,
  User as UserIcon,
  FileText,
  ChevronDown,
  MoreVertical,
  Pencil,
  Hash,
  GripVertical,
  Eye,
  EyeOff,
  Info,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { subscribeAppUpdate, type PendingAppUpdate } from './appUpdate';
import { PhelunaIcon, SeleneIcon } from './components/ModeIcons';
import * as anim from './motion';

// 本機開發專用預覽：網址加 ?preview 跳過登入、塞假資料。user 維持 null，所有 Firebase 讀寫本來就會跳過。
// import.meta.env.DEV 在正式 build 是 false，這段跟著被移除，線上版開不出來。
const PREVIEW = import.meta.env.DEV && new URLSearchParams(location.search).has('preview');

// 離線時 Firestore 會先丟一份「快取裡沒有 → 文件不存在」的快照，不代表雲端真的沒資料。
// 當成空資料的話，畫面會全空（看起來像資料不見），這時一編輯，連線後就把雲端那份整個蓋掉。
const isOfflineMiss = (snap: { exists(): boolean; metadata: { fromCache: boolean } }) =>
  snap.metadata.fromCache && !snap.exists();
const OFFLINE_STATUS: SyncStatus = { lastSynced: null, isSyncing: true, statusText: '📡 離線中，連上網路後會自動載入', error: true };

/** 新病人的三件事 */
const TASK_DOTS = [
  { key: 'orderDone', label: '醫囑', dot: 'bg-rose-400', pill: 'bg-rose-50 border-rose-200', text: 'text-rose-500' },
  { key: 'visited', label: '探視', dot: 'bg-amber-400', pill: 'bg-amber-50 border-amber-200', text: 'text-amber-500' },
  { key: 'chartDone', label: '病歷', dot: 'bg-emerald-400', pill: 'bg-emerald-50 border-emerald-400', text: 'text-emerald-600' },
] as const;

/** 新增、編輯畫面裡的同床醫囑 */
function OrderRow({ order, onToggle }: { order: GeneralOrder; onToggle: () => void; key?: string }) {
  const done = order.isCompleted;
  return (
    <div className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg border transition ${done ? 'bg-slate-50 border-slate-100 opacity-60' : 'bg-amber-50/50 border-amber-100'}`}>
      <span className={`flex-1 leading-snug ${done ? 'text-slate-400' : 'text-amber-900'}`}><span className={`strike ${done ? 'done' : ''}`}>{order.orderTask}</span></span>
      <button type="button" role="checkbox" aria-checked={done} aria-label="完成" onClick={onToggle} className={`flex items-center justify-center rounded border shrink-0 w-[14px] h-[14px] ${done ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'}`}>
        <Check size={8} className="check stroke-[3]" />
      </button>
    </div>
  );
}

export default function App() {
  // index.html 開頭已經決定好了
  const [isDarkMode, setIsDarkMode] = useState(() => document.documentElement.classList.contains('dark'));

  // Active board section selector (New Patients / Orders / Handovers)
  const [mobileTab, setMobileTab] = useState<'new' | 'orders' | 'handovers'>('new');

  // Top-level mode: duty board (per shift) vs chart notes (cross-shift)
  const [hisEnabled, setHisEnabled] = useState(() => isHisFeatureEnabled()); // 全部院內功能：只有管理員
  const [bedFillOn, setBedFillOn] = useState(() => isBedFillOn()); // 輸入床號自動帶入：各種身分都可以開
  const [appMode, setAppMode] = useState<'duty' | 'charts'>('duty'); // 每次打開都從值班開始，不記上次停在哪
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<PendingAppUpdate | null>(null);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);
  useEffect(() => subscribeAppUpdate((u) => {
    setPendingUpdate(u);
    if (u) setIsModeMenuOpen(false);
  }), []);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  // Side-effect to apply the dark theme class to the document node
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    anim.tintBrowser();
    localStorage.setItem('duty_dark_mode', String(isDarkMode));
  }, [isDarkMode]);

  // Icon style toggle: 'pro' (標誌) vs 'mascot' (角色)
  const [iconStyle, setIconStyle] = useState<IconStyle>(() => {
    const s = localStorage.getItem('duty_icon_style');
    return s === 'mascot' ? 'mascot' : s === 'pro-light' ? 'pro-light' : 'pro';
  });

  useEffect(() => {
    localStorage.setItem('duty_icon_style', iconStyle);
    const fav = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (fav) fav.href = `${import.meta.env.BASE_URL}${iconStyle === 'mascot' ? 'mascot-favicon.png?v=6' : iconStyle === 'pro-light' ? 'favicon-light.png?v=1' : 'favicon.png?v=6'}`;
    const apple = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (apple) apple.href = `${import.meta.env.BASE_URL}${iconStyle === 'mascot' ? 'mascot-192.png?v=6' : iconStyle === 'pro-light' ? 'apple-touch-icon-light.png?v=1' : 'apple-touch-icon.png?v=6'}`;
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) manifest.href = `${import.meta.env.BASE_URL}manifest${iconStyle === 'mascot' ? '-mascot' : iconStyle === 'pro-light' ? '-light' : ''}.json?v=7`;
  }, [iconStyle]);

  // Density layout switch: true for high-density one-screen overview, false for full expanded card details

  // System console sidebar drawer visibility state
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);

  // Search filter query across all columns in real-time
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);
  const [showAllShifts, setShowAllShifts] = useState(false);
  const dateDropdownRef = useRef<HTMLDivElement>(null);

  // Core application lists
  const [newPatients, setNewPatients] = useState<NewPatient[]>([]);
  const [generalOrders, setGeneralOrders] = useState<GeneralOrder[]>([]);
  const [handoverPatients, setHandoverPatients] = useState<HandoverPatient[]>([]);

  // Chart notes live outside shifts — one doc per user
  const [chartRecords, setChartRecords] = useState<ChartRecord[]>([]);
  const [chartTags, setChartTags] = useState<string[]>([]); // 標籤庫（空 = 用 ChartsTab 內建預設）
  const chartsLocalJsonRef = useRef('');
  const chartsSyncedJsonRef = useRef<string | null>(null); // null = not loaded yet

  // 收藏病人：跨值班保存在 users/{uid}/metadata/favorites
  const [favorites, setFavorites] = useState<FavoritePatient[]>([]);
  const shiftsLoadedRef = useRef(false); // 值班清單讀到之前不准寫，不然會用空清單蓋掉
  const shiftsRef = useRef<Shift[]>([]);   // 給「切回 App 時跳最新一班」讀最新清單用
  const favLoadedRef = useRef(false); // 雲端那份讀到之前不准寫，不然會用空清單蓋掉
  const [favPrompt, setFavPrompt] = useState<{ mrn: string; bed: string; diagnosis: string; note: string } | null>(null);
  const [favJustSaved, setFavJustSaved] = useState(false);

  // Toggles for inline quick-add forms in each column - now placed at the bottom!
  const [showAddPatient, setShowAddPatient] = useState(false);
  const [showAddOrder, setShowAddOrder] = useState(false);
  const [showAddHandover, setShowAddHandover] = useState(false);

  // Quick Phone Call Universal Registration form states
  const [showQuickPhoneAdd, setShowQuickPhoneAdd] = useState(false);
  const [qpBed, setQpBed] = useState('');
  const [qpName, setQpName] = useState('');
  const [qpMrn, setQpMrn] = useState('');
  const [qpVs, setQpVs] = useState('');
  const [qpDiagnosis, setQpDiagnosis] = useState('');
  const [qpProblems, setQpProblems] = useState<string[]>([]);
  const [qpContent, setQpContent] = useState('');
  const [qpHandoverOpen, setQpHandoverOpen] = useState(false); // 電話速記按「交班」後選狀態的小彈窗
  const [qpPriority, setQpPriority] = useState<GeneralOrder['priority']>('normal');
  const [qpError, setQpError] = useState('');

  // HIS inpatient & this-stay OR cache for bed -> diagnosis / surgery note autofill
  const [hisInpatients, setHisInpatients] = useState<HisInpatient[]>(() => getCachedHisInpatients());
  const [staySurgeries, setStaySurgeries] = useState<HisOrSurgery[]>(() => getCachedStayOrSurgeries());
  const lastHisCacheAtRef = useRef<number>(0);
  const lastHisFailAtRef = useRef<number>(0);
  const hisCachePromiseRef = useRef<Promise<HisInpatient[]> | null>(null);
  const hisErrorRef = useRef(''); // 上次抓名單失敗的原因
  const hisPinBlockedRef = useRef(false); // PIN 不對就別再自動重試，不然會被鎖
  const [hisBedHint, setHisBedHint] = useState<{ ok: boolean; msg: string } | null>(null);

  const syncHisInpatients = (force = false): Promise<HisInpatient[]> => {
    const cfg = loadHisConfig();
    if (!isBedFillOn(cfg) || hisPinBlockedRef.current) return Promise.resolve([]);
    const now = Date.now();
    if (!force && lastHisCacheAtRef.current > 0 && now - lastHisCacheAtRef.current < 10 * 60 * 1000) {
      return Promise.resolve(hisInpatients.length > 0 ? hisInpatients : getCachedHisInpatients());
    }
    if (!force && lastHisFailAtRef.current > 0 && now - lastHisFailAtRef.current < 15 * 1000) {
      return Promise.resolve(hisInpatients.length > 0 ? hisInpatients : getCachedHisInpatients());
    }
    if (hisCachePromiseRef.current) return hisCachePromiseRef.current;

    const task: Promise<HisInpatient[]> = (async () => {
      try {
        const [inpatients, orRows] = await Promise.all([
          fetchBedFillInpatients(cfg),
          isHisFeatureEnabled() ? fetchStayOrSurgeries(cfg.baseUrl, cfg.division, cfg.pin).catch(() => null) : null,
        ]);
        if (hisCachePromiseRef.current !== task) return []; // 等待期間換了設定，這份作廢
        if (orRows) {
          setStaySurgeries(orRows);
        }
        lastHisCacheAtRef.current = Date.now();
        lastHisFailAtRef.current = 0;
        hisErrorRef.current = '';
        const inScope = filterByWards(inpatients, cfg.wards);
        setCachedHisInpatients(inScope, cfg);
        setHisInpatients(inScope);
        if (inpatients.length > 0) {
          // 換床更新用整份名單：病人可能轉到沒選的病房
          const bedByMrn = new Map<string, string>();
          inpatients.forEach(hp => {
            const mrn = (hp.chartNumber || '').trim();
            const bed = (hp.bedNumber || '').trim().toUpperCase();
            if (mrn && bed) bedByMrn.set(mrn, bed);
          });
          if (bedByMrn.size > 0) {
            setNewPatients(prev => {
              let changed = false;
              const next = prev.map(p => {
                const mrn = (p.mrn || '').trim();
                const latestBed = mrn ? bedByMrn.get(mrn) : undefined;
                if (latestBed && latestBed !== (p.bed || '').trim().toUpperCase()) {
                  changed = true;
                  return { ...p, bed: latestBed };
                }
                return p;
              });
              return changed ? next : prev;
            });
            setGeneralOrders(prev => {
              let changed = false;
              const next = prev.map(o => {
                const mrn = (o.mrn || '').trim();
                const latestBed = mrn ? bedByMrn.get(mrn) : undefined;
                if (latestBed && latestBed !== (o.bed || '').trim().toUpperCase()) {
                  changed = true;
                  return { ...o, bed: latestBed };
                }
                return o;
              });
              return changed ? next : prev;
            });
            setHandoverPatients(prev => {
              let changed = false;
              const next = prev.map(h => {
                const mrn = (h.mrn || '').trim();
                const latestBed = mrn ? bedByMrn.get(mrn) : undefined;
                if (latestBed && latestBed !== (h.bed || '').trim().toUpperCase()) {
                  changed = true;
                  return { ...h, bed: latestBed };
                }
                return h;
              });
              return changed ? next : prev;
            });
          }
        }
        return inScope;
      } catch (err: any) {
        if (hisCachePromiseRef.current === task) {
          lastHisFailAtRef.current = Date.now();
          hisErrorRef.current = err?.message || '無法連線院內系統';
          hisPinBlockedRef.current = err instanceof HisPinError;
          // 一開啟就被拒絕＝記住的 PIN 已經換掉：忘掉它，重新問
          if (err instanceof HisPinError && !err.locked && !lastHisCacheAtRef.current) dropHisAccess();
        }
        return [];
      } finally {
        if (hisCachePromiseRef.current === task) hisCachePromiseRef.current = null;
      }
    })();
    hisCachePromiseRef.current = task;
    return task;
  };

  // 院內連線設定改過，或登出：身分和帶入範圍重讀，舊名單丟掉重抓
  const reloadHisAccess = (refetch = true) => {
    const full = isHisFeatureEnabled();
    setHisEnabled(full);
    if (!full) {
      setAppMode('duty');
      clearCachedStayOr();
    }
    setBedFillOn(isBedFillOn());
    hisCachePromiseRef.current = null;
    lastHisCacheAtRef.current = 0;
    lastHisFailAtRef.current = 0;
    hisPinBlockedRef.current = false;
    clearCachedHisInpatients();
    setHisInpatients([]);
    setStaySurgeries(getCachedStayOrSurgeries());
    if (refetch) syncHisInpatients(true);
  };

  // 院內節點不認這台裝置了：忘掉 PIN 和身分，重新問
  const dropHisAccess = () => {
    forgetHisPin();
    reloadHisAccess(false);
    if (needsHisPin()) setHisStep('pin');
  };

  // 每次開啟都重新確認記住的身分；連不到或暫時鎖定就維持原樣
  useEffect(() => {
    const { baseUrl, pin } = loadHisConfig();
    const before = getHisRole();
    if (!before) return;
    verifyHisAccess(baseUrl, pin, !pin || isHisPinKept()).then(
      role => { if (role !== before) reloadHisAccess(); },
      err => { if (err instanceof HisPinError && !err.locked) dropHisAccess(); }
    );
  }, []);

  // 畫面看得到時在背後更新名單：每分鐘看一次，滿 10 分鐘才真的去抓。
  // 只更新床號，不會自動加病人；過期的名單先丟掉，免得帶入已經換床的人
  useEffect(() => {
    if (!bedFillOn) return;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      setHisInpatients(prev => { const next = getCachedHisInpatients(); return next.length || prev.length ? next : prev; });
      syncHisInpatients();
    };
    tick();
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [bedFillOn]);

  // Toggle for the main search & switcher dashboard panel, default collapsed!

  // Expanded control row state for compact patient cards
  const [expandedControlPatientId, setExpandedControlPatientId] = useState<string | null>(null);
  const [inlineOrderText, setInlineOrderText] = useState('');

  // Edit states to allow clicking on items to edit them, inline!
  const [editingPatientId, setEditingPatientId] = useState<string | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingHandoverId, setEditingHandoverId] = useState<string | null>(null);

  // Filter flags for general completed entries
  const [hideCompletedOrders, setHideCompletedOrders] = useState(false);
  const [hideHandledHandovers, setHideHandledHandovers] = useState(false);
  const [hideCompletedPatients, setHideCompletedPatients] = useState(false);
  const [sortNewPatients, setSortNewPatients] = useState<'bed' | 'user' | 'time'>('time');
  const [userPatientOrder, setUserPatientOrder] = useState<string[]>([]);
  const [isPatientEditMode, setIsPatientEditMode] = useState(false);
  const [dragPatientId, setDragPatientId] = useState<string | null>(null);
  const [dragOverPatientId, setDragOverPatientId] = useState<string | null>(null);

  const [sortOrders, setSortOrders] = useState<'bed' | 'user' | 'time'>('time');
  const [userOrdersOrder, setUserOrdersOrder] = useState<string[]>([]);
  const [isOrderEditMode, setIsOrderEditMode] = useState(false);
  const [dragOrderId, setDragOrderId] = useState<string | null>(null);
  const [dragOverOrderId, setDragOverOrderId] = useState<string | null>(null);

  const [sortHandovers, setSortHandovers] = useState<'bed' | 'user' | 'time'>('time');
  const [userHandoversOrder, setUserHandoversOrder] = useState<string[]>([]);
  const [isHandoverEditMode, setIsHandoverEditMode] = useState(false);
  const [dragHandoverId, setDragHandoverId] = useState<string | null>(null);
  const [dragOverHandoverId, setDragOverHandoverId] = useState<string | null>(null);

  // --- Offline High-Security Storage state variables ---

  const getTodayDateString = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [selectedShiftId, setSelectedShiftId] = useState<string>(() => {
    return localStorage.getItem('duty_selected_shift_id') || localStorage.getItem('duty_selected_date') || '';
  });
  const [availableShifts, setAvailableShifts] = useState<Shift[]>([]);

  // 上線號碼：每班一組，key 帶 shiftId，切換值班就換一組。
  // 只存這台裝置的 localStorage，不進 Firebase。
  const onlineNumberKey = `duty_online_number_${selectedShiftId}`;
  const [onlineNumber, setOnlineNumber] = useState('');
  useEffect(() => {
    setOnlineNumber(selectedShiftId ? localStorage.getItem(onlineNumberKey) || '' : '');
  }, [onlineNumberKey, selectedShiftId]);
  const updateOnlineNumber = (v: string) => {
    const clean = v.slice(0, 20);
    setOnlineNumber(clean);
    if (selectedShiftId) localStorage.setItem(onlineNumberKey, clean);
  };
  const [showAddShiftForm, setShowAddShiftForm] = useState(false);
  const [addShiftStart, setAddShiftStart] = useState(getTodayDateString());
  const [addShiftEnd, setAddShiftEnd] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  });
  const [editingDropdownShiftId, setEditingDropdownShiftId] = useState<string | null>(null);
  const [dropdownEditEnd, setDropdownEditEnd] = useState('');

  // Synchronization status for header
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    lastSynced: new Date().toLocaleTimeString(),
    isSyncing: false,
    statusText: '正在連線至 Firebase...',
    error: false,
  });

  // 還沒輸入過 PIN 就先問；HisGate 蓋在主畫面上，登入也是它
  const [hisStep, setHisStep] = useState<GateStep | null>(() => (needsHisPin() ? 'pin' : null));
  const [isWardPromptOpen, setIsWardPromptOpen] = useState(false);
  // Firebase auth state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  // 開場畫面在 index.html；登入狀態確認後就收掉
  useEffect(() => {
    if (!authLoading || PREVIEW) (window as any).__hideSplash?.();
  }, [authLoading]);
  // Content-based sync guards: compare JSON instead of timing flags to avoid
  // snapshots clobbering local edits (checkbox flicker / lost updates)
  const localJsonRef = useRef('');
  const lastSyncedJsonRef = useRef<string | null>(null); // null = this shift not yet loaded
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 換分頁只動面板的內容；Pheluna 和 Selene 互換時整塊換，top bar 只換值班日期
  const panelsRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const shiftRef = useRef<HTMLDivElement>(null);
  anim.useTurn(panelsRef, ['new', 'orders', 'handovers'].indexOf(mobileTab), '[data-turn]'); // 篩選列和「新增」每個標籤都一樣，不動
  anim.useTurn(bodyRef, appMode === 'charts' ? 1 : 0);
  anim.useTurn(shiftRef, appMode === 'charts' ? 1 : 0);

  // --- Inline Patient Form Fields ---
  const [pBed, setPBed] = useState('');
  const [pName, setPName] = useState('');
  const [pMrn, setPMrn] = useState('');
  const [pVs, setPVs] = useState('');
  const [pDiagnosis, setPDiagnosis] = useState('');
  const [pProblems, setPProblems] = useState<string[]>([]);
  const [pNote, setPNote] = useState('');
  const [pError, setPError] = useState('');
  const [detailModalTarget, setDetailModalTarget] = useState<'patient' | 'order' | 'handover' | 'qp' | null>(null);
  const [detailEditMode, setDetailEditMode] = useState(false);
  const [copiedDetailKey, setCopiedDetailKey] = useState<string | null>(null);

  const formatHisSummary = (pt: { name?: string; chartNumber?: string; doctorName?: string }) =>
    [pt.name?.trim(), pt.chartNumber?.trim(), pt.doctorName?.trim()].filter(Boolean).join(' · ');

  const copyDetailText = (key: string, text: string) => {
    const val = text.trim();
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedDetailKey(key);
    setTimeout(() => setCopiedDetailKey(cur => (cur === key ? null : cur)), 1500);
  };

  const splitDiagnosisProblems = (raw: string): string[] =>
    raw.split(/[；;]+/).map(s => s.trim()).filter(Boolean);

  // --- Inline Order Form Fields ---
  const [oBed, setOBed] = useState('');
  const [oName, setOName] = useState('');
  const [oMrn, setOMrn] = useState('');
  const [oVs, setOVs] = useState('');
  const [oDiagnosis, setODiagnosis] = useState('');
  const [oProblems, setOProblems] = useState<string[]>([]);
  const [oTask, setOTask] = useState('');
  const [oNote, setONote] = useState('');
  const [oPriority, setOPriority] = useState<GeneralOrder['priority']>('normal');
  const [oError, setOError] = useState('');

  // --- Inline Handover Form Fields ---
  const [hBed, setHBed] = useState('');
  const [hName, setHName] = useState('');
  const [hMrn, setHMrn] = useState('');
  const [hVs, setHVs] = useState('');
  const [hDiagnosis, setHDiagnosis] = useState('');
  const [hProblems, setHProblems] = useState<string[]>([]);
  const [hNote, setHNote] = useState('');
  const [hStatus, setHStatus] = useState<HandoverPatient['status']>('stable');
  const [hConsult, setHConsult] = useState(false);
  const [hError, setHError] = useState('');
  
  // --- Refs & Keyboard Navigation for Forms ---
  const pBedRef = useRef<HTMLInputElement>(null);
  const pDiagnosisRef = useRef<HTMLInputElement>(null);
  const editFocusFieldRef = useRef<'bed' | 'diagnosis' | null>('bed');
  const pNoteRef = useRef<HTMLTextAreaElement>(null);

  const oBedRef = useRef<HTMLInputElement>(null);
  const oDiagnosisRef = useRef<HTMLInputElement>(null);
  const oTaskRef = useRef<HTMLTextAreaElement>(null);
  const oEditFocusFieldRef = useRef<'bed' | 'task' | null>('bed');

  const hBedRef = useRef<HTMLInputElement>(null);
  const hEditFocusFieldRef = useRef<'bed' | 'note' | null>('bed');
  const hDiagnosisRef = useRef<HTMLInputElement>(null);
  const hNoteRef = useRef<HTMLTextAreaElement>(null);

  const qpBedRef = useRef<HTMLInputElement>(null);
  const qpDiagnosisRef = useRef<HTMLInputElement>(null);
  const qpContentRef = useRef<HTMLTextAreaElement>(null);

  const lastEnterRef = useRef<number>(0);

  useEffect(() => {
    if (!isDateDropdownOpen && !showAddShiftForm) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dateDropdownRef.current && !dateDropdownRef.current.contains(e.target as Node)) {
        setIsDateDropdownOpen(false);
        setShowAddShiftForm(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDateDropdownOpen, showAddShiftForm]);

  // 點清單以外的地方就離開編輯
  useEffect(() => {
    if (!isPatientEditMode && !isOrderEditMode && !isHandoverEditMode) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (panelsRef.current?.contains(e.target as Node)) return;
      setIsPatientEditMode(false);
      setIsOrderEditMode(false);
      setIsHandoverEditMode(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isPatientEditMode, isOrderEditMode, isHandoverEditMode]);

  // 預覽模式的假資料（只活在這個分頁，重新整理就回到這份）
  useEffect(() => {
    if (!PREVIEW) return;
    const today = getTodayDateString();
    const now = new Date().toISOString();
    // 值班通常跨兩天，top bar 要放得下兩個日期
    const t = new Date(); t.setDate(t.getDate() + 1);
    const tomorrow = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    setAvailableShifts([{ id: today, startDate: today, endDate: tomorrow }]);
    setSelectedShiftId(today);
    setNewPatients([
      { id: 'pv-p1', bed: '1205-1', name: '', diagnosis: 'CAP', note: '血培養已送', orderDone: true, visited: true, chartDone: false, createdAt: now },
      { id: 'pv-p2', bed: '1312', name: '', diagnosis: 'UTI', note: '', orderDone: true, visited: false, chartDone: false, createdAt: now },
      { id: 'pv-p3', bed: '1508-2', name: '', diagnosis: 'Cellulitis, L leg', note: '', orderDone: false, visited: false, chartDone: false, createdAt: now },
    ]);
    setGeneralOrders([
      { id: 'pv-o1', bed: '1101', name: '', diagnosis: 'CHF', orderTask: 'K 3.1 補鉀', note: '', isCompleted: false, priority: 'high', createdAt: now },
      { id: 'pv-o2', bed: '1205-1', name: '', diagnosis: 'CAP', orderTask: '發燒 38.6 給 acetaminophen', note: '', isCompleted: true, priority: 'normal', createdAt: now },
    ]);
    setHandoverPatients([
      { id: 'pv-h1', bed: '1703', name: '', diagnosis: 'GI bleeding', note: '追 Hb', attentionPoints: '', status: 'critical', isHandedOver: false, createdAt: now },
      { id: 'pv-h2', bed: '1101', name: '', diagnosis: 'CHF', note: '追 K', attentionPoints: '', status: 'unstable', isHandedOver: false, createdAt: now },
      { id: 'pv-h3', bed: '1416', name: '', diagnosis: 'DM foot', note: '會診整外', attentionPoints: '', status: 'stable', isHandedOver: false, isConsult: true, createdAt: now },
    ]);
    setChartRecords([
      { id: 'pv-c1', mrn: '1234567', name: '', tags: ['鼓室圖', 'ABR', '純音聽力', 'EPA07 耳與聽力'], note: '病歷號: 1234567 姓名: 測試甲*1. Bilateral SNHL\n*2. Tinnitus, right', createdAt: now },
      { id: 'pv-c2', mrn: '2345678', name: '', tags: ['鼻竇手術', '內視鏡'], note: '姓名：測試乙\n* CRS s/p FESS', createdAt: now, caselogDone: true },
      { id: 'pv-c3', mrn: '3456789', name: '', tags: ['頸廓清', '腮腺', 'EPA06 頭頸腫塊'], note: '', createdAt: now },
      { id: 'pv-c4', mrn: '4567890', name: '', tags: [], note: '姓名:\n*Neck mass, left', createdAt: now },
    ]);
    setSyncStatus({ lastSynced: null, isSyncing: false, statusText: '🧪 預覽模式：假資料，不會存檔', error: false });
  }, []);

  // Firebase auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Focus the right input when patient form opens
  useEffect(() => {
    if (showAddPatient) {
      const timer = setTimeout(() => {
        if (editFocusFieldRef.current === 'diagnosis') {
          pDiagnosisRef.current?.focus();
        } else if (editFocusFieldRef.current === 'bed') {
          pBedRef.current?.focus();
        }
        // null = open without focusing any field
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [showAddPatient, editingPatientId]);

  // Focus the right input when order form opens
  useEffect(() => {
    if (showAddOrder) {
      const timer = setTimeout(() => {
        if (oEditFocusFieldRef.current === 'task') {
          oTaskRef.current?.focus();
        } else if (oEditFocusFieldRef.current === 'bed') {
          oBedRef.current?.focus();
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [showAddOrder, editingOrderId]);

  // Focus the right input when handover form opens
  useEffect(() => {
    if (showAddHandover) {
      const timer = setTimeout(() => {
        if (hEditFocusFieldRef.current === 'note') {
          hNoteRef.current?.focus();
        } else if (hEditFocusFieldRef.current === 'bed') {
          hBedRef.current?.focus();
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [showAddHandover, editingHandoverId]);

  // Focus Bed input when quick phone form is toggled active
  useEffect(() => {
    if (showQuickPhoneAdd) {
      const timer = setTimeout(() => {
        qpBedRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [showQuickPhoneAdd]);

  // Jump to the next field when pressing Space or Enter in a Bed field
  // 注音等輸入法「組字中」若改掉欄位值，組字結束時會把最後一個字再補送一次（21555 → 215555），
  // 所以組字中照原樣顯示，等 onCompositionEnd 再排版
  const bedInputValue = (e: React.ChangeEvent<HTMLInputElement>) =>
    (e.nativeEvent as InputEvent).isComposing ? e.target.value : formatBedInput(e.target.value);

  const handleKeyJump = (
    e: React.KeyboardEvent<HTMLInputElement>,
    nextRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      nextRef.current?.focus();
    }
  };

  // Handler for textareas: single Enter creates a newline, double Enter triggers submitFn
  const handleTextAreaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    submitFn: () => void
  ) => {
    if (e.key === 'Enter') {
      const now = Date.now();
      if (now - lastEnterRef.current < 450) {
        e.preventDefault();
        submitFn();
      } else {
        lastEnterRef.current = now;
      }
    }
  };

  // 1. 值班清單：即時監聽 users/{uid}/metadata/summary（含舊 dates 格式一次性轉換）
  // 以前只在登入時 getDoc 讀一次，之後改清單都拿本機那份整包蓋回去；
  // 另一台裝置（或一直開著的 PWA）拿舊清單一改，就會把別台新增的班從清單抹掉。
  useEffect(() => {
    if (!user) return;
    shiftsLoadedRef.current = false;
    let first = true;
    const metaRef = doc(db, 'users', user.uid, 'metadata', 'summary');
    return onSnapshot(metaRef, (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (isOfflineMiss(snap)) { setSyncStatus(OFFLINE_STATUS); return; }
      const data = snap.exists() ? snap.data() : {};

      // 舊格式只有 dates、從沒有 shifts 欄位才轉換（刪光所有班 = shifts: []，不能再把舊的變回來）
      if (!('shifts' in data) && Array.isArray(data.dates) && data.dates.length > 0) {
        const migrated: Shift[] = data.dates.map((d: string) => ({ id: d, startDate: d, endDate: d }));
        setDoc(metaRef, { shifts: migrated }, { merge: true }).catch(e => console.error('Error migrating shifts', e));
        return; // 寫入後會再收到一次快照
      }

      const shiftsList: Shift[] = data.shifts || [];
      setAvailableShifts(shiftsList);
      shiftsRef.current = shiftsList;
      shiftsLoadedRef.current = true;

      // 打開 App 一律跳到開始日期最新的那班；之後只在目前這班被別台刪掉時才換。
      // 「打開」算到第一份伺服器快照為止：先到的本機快取可能是舊清單（別台新增的班還沒進來），
      // 以前快取那份一到就收手，伺服器帶來的新班就跳不過去。
      setSelectedShiftId(prev => {
        if (shiftsList.length === 0) return prev;
        if (!first && shiftsList.some(s => s.id === prev)) return prev;
        const latest = shiftsList.reduce((a, b) => (b.startDate > a.startDate ? b : a));
        localStorage.setItem('duty_selected_shift_id', latest.id);
        return latest.id;
      });
      if (!snap.metadata.fromCache) first = false;
    }, (e) => {
      // 讀不到就維持畫面上的清單並擋住寫入，不要當成「沒有值班」
      console.error('Error loading shifts', e);
      shiftsLoadedRef.current = false;
      setSyncStatus({ lastSynced: null, isSyncing: false, statusText: '⚠️ 值班清單載入失敗，請確認網路後重新整理', error: true });
    });
  }, [user]);

  // PWA 常常只是從背景切回來、沒有重新載入，上面那段就不會再跑。
  // 離開超過 30 分鐘再回來，也當成「打開 App」跳到最新一班。
  // shortcut: 用離開時間判斷，短暫切走（查個東西）回來不會被拉走；要改門檻改這個數字
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (!hiddenAt || Date.now() - hiddenAt < 30 * 60 * 1000) return;
      const list = shiftsRef.current;
      if (!list.length) return;
      const latest = list.reduce((a, b) => (b.startDate > a.startDate ? b : a));
      setSelectedShiftId(latest.id);
      localStorage.setItem('duty_selected_shift_id', latest.id);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // 改值班清單：先改畫面，再用 transaction 讀雲端最新那份套同一個改動寫回，不會蓋掉別台裝置的變更
  const mutateShifts = (op: (list: Shift[]) => Shift[]): boolean => {
    if (user && !shiftsLoadedRef.current) {
      alert('值班清單還在載入，請稍等一下再試');
      return false;
    }
    setAvailableShifts(prev => op(prev));
    if (user) {
      const metaRef = doc(db, 'users', user.uid, 'metadata', 'summary');
      runTransaction(db, async (tx) => {
        const snap = await tx.get(metaRef);
        const remote: Shift[] = (snap.exists() && snap.data().shifts) || [];
        tx.set(metaRef, { shifts: op(remote) }, { merge: true });
      }).catch(e => {
        console.error('Error saving shifts', e);
        setSyncStatus({ lastSynced: null, isSyncing: false, statusText: '⚠️ 值班清單沒存成功，請確認網路', error: true });
      });
    }
    return true;
  };

  const handleAddShift = (startDate: string, endDate: string) => {
    const id = startDate;
    if (availableShifts.find(s => s.id === id)) return; // already exists
    const ok = mutateShifts(list =>
      list.some(s => s.id === id)
        ? list
        : [{ id, startDate, endDate }, ...list].sort((a, b) => b.startDate.localeCompare(a.startDate))
    );
    if (!ok) return;
    setSelectedShiftId(id);
    localStorage.setItem('duty_selected_shift_id', id);
    setShowAddShiftForm(false);
    if (isWardPromptOn()) setIsWardPromptOpen(true);
  };

  const handleEditShift = (id: string, startDate: string, endDate: string) => {
    mutateShifts(list => list.map(s => s.id === id ? { ...s, startDate, endDate } : s));
  };

  const handleDeleteShift = (id: string) => {
    const updated = availableShifts.filter(s => s.id !== id);
    if (!mutateShifts(list => list.filter(s => s.id !== id))) return;
    if (selectedShiftId === id && updated.length > 0) {
      setSelectedShiftId(updated[0].id);
      localStorage.setItem('duty_selected_shift_id', updated[0].id);
    }
  };

  // 找回值班：直接問雲端（不看快取，離線就報錯），列出 dates/ 裡有資料、卻不在清單上的班
  const findLostShifts = async (): Promise<LostShift[]> => {
    if (PREVIEW) return [{ id: '2026-11-01', count: 5 }, { id: '2026-10-18', count: 2 }];
    if (!user) return [];
    const snap = await getDocsFromServer(collection(db, 'users', user.uid, 'dates'));
    const known = new Set(availableShifts.map(s => s.id));
    return snap.docs
      .filter(d => !known.has(d.id) && /^\d{4}-\d{2}-\d{2}$/.test(d.id))
      .map(d => {
        const x = d.data();
        return { id: d.id, count: (x.patients?.length || 0) + (x.orders?.length || 0) + (x.handovers?.length || 0) };
      })
      .filter(x => x.count > 0)
      .sort((a, b) => b.id.localeCompare(a.id));
  };

  // 加回清單：結束日不知道，先設成跟開始日同一天，之後可用鉛筆改
  const restoreShifts = (ids: string[]) =>
    mutateShifts(list => {
      const known = new Set(list.map(s => s.id));
      const added = ids.filter(id => !known.has(id)).map(id => ({ id, startDate: id, endDate: id }));
      return [...list, ...added].sort((a, b) => b.startDate.localeCompare(a.startDate));
    });

  // 2. Real-time listener for selectedShiftId — auto-syncs across devices
  useEffect(() => {
    if (!user || !selectedShiftId) return;
    lastSyncedJsonRef.current = null; // block saves until this shift's data arrives
    setSyncStatus({ lastSynced: null, isSyncing: true, statusText: '從 Firebase 載入中...', error: false });

    const dateRef = doc(db, 'users', user.uid, 'dates', selectedShiftId);
    const unsub = onSnapshot(dateRef, (snap) => {
      // Skip snapshots caused by our own pending writes to avoid save loops
      if (snap.metadata.hasPendingWrites) return;
      if (isOfflineMiss(snap)) { setSyncStatus(OFFLINE_STATUS); return; } // 還沒載入成功前也不准存

      const data = snap.exists() ? snap.data() : {};
      const patients = data.patients || [];
      const orders = data.orders || [];
      const handovers = data.handovers || [];
      const remoteJson = JSON.stringify({ patients, orders, handovers });

      // Unsaved local edits win — the debounced save will push them shortly.
      // Applying this snapshot would revert the user's change (flicker / lost tick).
      const isFirstLoad = lastSyncedJsonRef.current === null;
      if (!isFirstLoad && localJsonRef.current !== lastSyncedJsonRef.current) return;

      lastSyncedJsonRef.current = remoteJson;
      if (isFirstLoad || remoteJson !== localJsonRef.current) {
        setNewPatients(patients);
        setGeneralOrders(orders);
        setHandoverPatients(handovers);
      }
      const t = new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' });
      setSyncStatus({ lastSynced: new Date().toLocaleTimeString(), isSyncing: false, statusText: `☁️ Firebase 雲端同步 · ${t} 已載入`, error: false });
    }, (_err) => {
      setSyncStatus({ lastSynced: null, isSyncing: false, statusText: '⚠️ Firebase 載入失敗，請確認網路', error: true });
    });

    return () => unsub();
  }, [user, selectedShiftId]);

  // 2b. Chart notes listener + debounced save — same content-compare guard as the duty board.
  // ponytail: all records in one doc; split per-record if it ever nears Firestore's 1MB limit
  useEffect(() => {
    if (!user) return;
    const ref = doc(db, 'users', user.uid, 'metadata', 'charts');
    const unsub = onSnapshot(ref, (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (isOfflineMiss(snap)) return;
      const remote = {
        records: (snap.exists() && snap.data().records) || [],
        tags: (snap.exists() && snap.data().tags) || [],
      } as { records: ChartRecord[]; tags: string[] };
      const remoteJson = JSON.stringify(remote);
      const isFirstLoad = chartsSyncedJsonRef.current === null;
      // Unsaved local edits win — the debounced save will push them shortly
      if (!isFirstLoad && chartsLocalJsonRef.current !== chartsSyncedJsonRef.current) return;
      chartsSyncedJsonRef.current = remoteJson;
      if (isFirstLoad || remoteJson !== chartsLocalJsonRef.current) { setChartRecords(remote.records); setChartTags(remote.tags); }
    });
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const json = JSON.stringify({ records: chartRecords, tags: chartTags });
    chartsLocalJsonRef.current = json;
    if (chartsSyncedJsonRef.current === null || json === chartsSyncedJsonRef.current) return;

    const t = setTimeout(async () => {
      try {
        await setDoc(
          doc(db, 'users', user.uid, 'metadata', 'charts'),
          { records: chartRecords, tags: chartTags, updatedAt: serverTimestamp() },
          { merge: true }
        );
        chartsSyncedJsonRef.current = json;
      } catch (e) {
        console.error('Error saving chart records', e);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [user, chartRecords, chartTags]);

  // 2c. 收藏病人：讀雲端那份；改動很少，所以改了就直接寫回去（不做防抖）
  useEffect(() => {
    if (!user) return;
    favLoadedRef.current = false;
    const ref = doc(db, 'users', user.uid, 'metadata', 'favorites');
    return onSnapshot(ref, (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (isOfflineMiss(snap)) return;
      setFavorites((snap.exists() && snap.data().items) || []);
      favLoadedRef.current = true;
    });
  }, [user]);

  const updateFavorites = (next: FavoritePatient[]) => {
    if (user && !favLoadedRef.current) {
      alert('收藏清單還在載入，請稍等一下再試');
      return false;
    }
    setFavorites(next);
    if (user) {
      setDoc(doc(db, 'users', user.uid, 'metadata', 'favorites'), { items: next, updatedAt: serverTimestamp() })
        .catch(e => {
          console.error('Error saving favorites', e);
          setSyncStatus({ lastSynced: null, isSyncing: false, statusText: '⚠️ 收藏沒存成功，請確認網路', error: true });
        });
    }
    return true;
  };

  // 編輯視窗按「收藏」：帶入目前的欄位；床號框裡打的是病歷號（7 碼以上數字）就直接當病歷號
  const openFavPrompt = (bed: string, diagnosis: string, note: string, mrn = '') => {
    const b = bed.trim();
    const m = mrn.trim();
    const isMrn = /^\d{7,}$/.test(b);
    setFavPrompt({ mrn: m || (isMrn ? b : ''), bed: isMrn ? '' : b, diagnosis: diagnosis === '無' ? '' : diagnosis.trim(), note: note.trim() });
  };

  // 3. Index bed→(name, diagnosis) mapping for autofill suggestions (no cross-shift patient data)
  useEffect(() => {
    try {
      const profiles = getValidBedProfiles();

      const updateProfile = (bed: string, name: string, diagnosis: string, skip: string[]) => {
        const key = bed.trim().toUpperCase();
        if (!key) return;
        const cleanName = name && name !== '不具名' ? name.trim() : '';
        const cleanDx = diagnosis && !skip.includes(diagnosis) ? diagnosis.trim() : '';
        if (!cleanName && !cleanDx) return;
        profiles[key] = {
          ...(profiles[key] || {}),
          bed: key,
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanDx ? { diagnosis: cleanDx } : {}),
        };
      };

      newPatients.forEach(p => updateProfile(p.bed, p.name, p.diagnosis, ['無']));
      generalOrders.forEach(o => updateProfile(o.bed, o.name, o.diagnosis, ['無', '無確切診斷']));
      handoverPatients.forEach(h => updateProfile(h.bed, h.name, h.diagnosis, ['無', '無確切診斷']));

      localStorage.setItem(BED_PROFILES_KEY, JSON.stringify(profiles));
      if (!localStorage.getItem(BED_PROFILES_DATE_KEY)) {
        localStorage.setItem(BED_PROFILES_DATE_KEY, new Date().toISOString());
      }
    } catch (e) {
      console.error('Error syncing bed profiles', e);
    }
  }, [newPatients, generalOrders, handoverPatients]);

  // 4. Debounced auto-save to Firebase on any state change
  useEffect(() => {
    if (!user || !selectedShiftId) return;

    const json = JSON.stringify({ patients: newPatients, orders: generalOrders, handovers: handoverPatients });
    localJsonRef.current = json;
    // Not yet loaded (don't overwrite server with empty state) or already in sync
    if (lastSyncedJsonRef.current === null || json === lastSyncedJsonRef.current) return;

    setSyncStatus(prev => ({ ...prev, isSyncing: true, statusText: '同步中...' }));

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      try {
        const dateRef = doc(db, 'users', user.uid, 'dates', selectedShiftId);
        await setDoc(dateRef, {
          patients: newPatients,
          orders: generalOrders,
          handovers: handoverPatients,
          updatedAt: serverTimestamp(),
        });
        lastSyncedJsonRef.current = json;

        const t = new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' });
        setSyncStatus({ lastSynced: new Date().toLocaleTimeString(), isSyncing: false, statusText: `☁️ 已同步 · ${t}`, error: false });
      } catch (e) {
        setSyncStatus({ lastSynced: null, isSyncing: false, statusText: '⚠️ Firebase 同步失敗，請確認網路', error: true });
      }
    }, 300);

    return () => { if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current); };
  }, [user, selectedShiftId, newPatients, generalOrders, handoverPatients]);

  // --- Secure DUAL-MODE Mutators for Database Operations ---
  // Helper to remove any undefined properties recursively to prevent Firestore crashes
  const cleanUndefined = (obj: any): any => {
    if (obj === null || obj === undefined) return null;
    if (Array.isArray(obj)) {
      return obj.map(cleanUndefined);
    }
    if (typeof obj === 'object') {
      const clean: any = {};
      for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (val !== undefined) {
          clean[key] = cleanUndefined(val);
        }
      }
      return clean;
    }
    return obj;
  };

  const addPatient = (p: NewPatient) => {
    setNewPatients((prev) => [p, ...prev]);
  };

  const updatePatient = (pId: string, updates: Partial<NewPatient>) => {
    setNewPatients((prev) => prev.map((item) => (item.id === pId ? { ...item, ...updates } : item)));
  };

  const addOrder = (o: GeneralOrder) => {
    setGeneralOrders((prev) => [o, ...prev]);
  };

  const updateOrder = (oId: string, updates: Partial<GeneralOrder>) => {
    setGeneralOrders((prev) => prev.map((item) => (item.id === oId ? { ...item, ...updates } : item)));
  };

  const addHandover = (h: HandoverPatient) => {
    setHandoverPatients((prev) => [h, ...prev]);
  };

  const updateHandover = (hId: string, updates: Partial<HandoverPatient>) => {
    setHandoverPatients((prev) => prev.map((item) => (item.id === hId ? { ...item, ...updates } : item)));
  };

  const BED_PROFILES_KEY = `bed_profiles_${selectedShiftId || 'global'}`;
  const BED_PROFILES_DATE_KEY = `bed_profiles_${selectedShiftId || 'global'}_date`;

  const getValidBedProfiles = (): Record<string, any> => {
    try {
      const dateStr = localStorage.getItem(BED_PROFILES_DATE_KEY);
      if (dateStr) {
        const diffMs = Date.now() - new Date(dateStr).getTime();
        if (diffMs >= 2 * 24 * 60 * 60 * 1000) {
          localStorage.removeItem(BED_PROFILES_KEY);
          localStorage.removeItem(BED_PROFILES_DATE_KEY);
          return {};
        }
      }
      const savedStr = localStorage.getItem(BED_PROFILES_KEY);
      return savedStr ? JSON.parse(savedStr) : {};
    } catch (e) {
      return {};
    }
  };

  // 這次住院的手術：在院名單查得到這個病歷號才有
  const staySurgeriesOf = (mrn: string, pt?: HisInpatient): HisOrSurgery[] => {
    const key = cleanMrnDigits(mrn);
    const patients = hisInpatients.length > 0 ? hisInpatients : getCachedHisInpatients();
    const found = pt ?? (key ? patients.find(p => cleanMrnDigits(p.chartNumber) === key) : undefined);
    if (!found) return [];
    const rows = staySurgeries.length > 0 ? staySurgeries : getCachedStayOrSurgeries();
    return findStaySurgeries(rows, found.chartNumber, found.admissionDate);
  };

  // 存檔和病患詳情用；名單查不到（別科、已出院）就沿用那筆原本存的，換了病人才丟掉
  const surgeryLabelsFor = (mrn: string, saved?: { mrn?: string; surgeries?: string[] }): string[] | undefined => {
    const now = staySurgeriesOf(mrn).map(surgeryLabel);
    if (now.length > 0) return now;
    return saved?.surgeries?.length && cleanMrnDigits(saved.mrn || '') === cleanMrnDigits(mrn) ? saved.surgeries : undefined;
  };

  // 把手術術式加到備註最後，已經寫過的不重複
  const withSurgeryNote = (note: string, ops: HisOrSurgery[]) =>
    [note.trim(), ...ops.filter(op => !note.includes(surgeryName(op))).map(op => surgeryNoteLine(op))].filter(Boolean).join('\n');

  const filledSurgeryNoteRef = useRef<Record<string, string[]>>({});
  const fillSurgeryNote = (target: string, setNote: React.Dispatch<React.SetStateAction<string>>, pt: HisInpatient) => {
    const ops = staySurgeriesOf(pt.chartNumber, pt);
    const old = filledSurgeryNoteRef.current[target] || []; // 床號改了、換成別人：上一位自動帶的手術要拿掉
    filledSurgeryNoteRef.current[target] = ops.map(op => surgeryNoteLine(op));
    if (old.length === 0 && ops.length === 0) return;
    setNote(prev => withSurgeryNote(prev.split('\n').filter(line => !old.includes(line)).join('\n'), ops));
  };

  const applyHisInpatientToForm = (
    pt: HisInpatient,
    target: 'patient' | 'order' | 'handover' | 'qp',
    opts?: { updateBed?: boolean; diagnosisOverride?: string }
  ) => {
    const cleanBed = (pt.bedNumber || '').trim().toUpperCase();
    const cleanMrn = (pt.chartNumber || '').trim();
    const cleanVs = (pt.doctorName || '').trim();
    const cleanName = (pt.name || '').trim();
    const rawDx = (opts?.diagnosisOverride ?? pt.fallbackDiagnosis ?? '').trim();
    const problemList = splitDiagnosisProblems(rawDx);
    const primaryDx = problemList[0] || rawDx;

    if (target === 'patient') {
      if (opts?.updateBed && cleanBed) setPBed(cleanBed);
      if (cleanName) setPName(cleanName);
      if (cleanMrn) setPMrn(cleanMrn);
      if (cleanVs) setPVs(cleanVs);
      if (primaryDx) setPDiagnosis(primaryDx);
      if (problemList.length > 0) setPProblems(problemList);
      fillSurgeryNote('patient', setPNote, pt);
    } else if (target === 'order') {
      if (opts?.updateBed && cleanBed) setOBed(cleanBed);
      if (cleanName) setOName(cleanName);
      if (cleanMrn) setOMrn(cleanMrn);
      if (cleanVs) setOVs(cleanVs);
      if (primaryDx) setODiagnosis(primaryDx);
      if (problemList.length > 0) setOProblems(problemList);
      fillSurgeryNote('order', setONote, pt);
    } else if (target === 'handover') {
      if (opts?.updateBed && cleanBed) setHBed(cleanBed);
      if (cleanName) setHName(cleanName);
      if (cleanMrn) setHMrn(cleanMrn);
      if (cleanVs) setHVs(cleanVs);
      if (primaryDx) setHDiagnosis(primaryDx);
      if (problemList.length > 0) setHProblems(problemList);
      fillSurgeryNote('handover', setHNote, pt);
    } else if (target === 'qp') {
      if (opts?.updateBed && cleanBed) setQpBed(cleanBed);
      if (cleanName) setQpName(cleanName);
      if (cleanMrn) setQpMrn(cleanMrn);
      if (cleanVs) setQpVs(cleanVs);
      if (primaryDx) setQpDiagnosis(primaryDx);
      if (problemList.length > 0) setQpProblems(problemList);
    }
  };

  const bedLookupSeqRef = useRef<number>(0);

  const checkAndAutofillBed = (inputBed: string, type: 'patient' | 'order' | 'handover') => {
    const norm = inputBed.trim().toUpperCase();
    if (!norm) return;
    try {
      const cached = hisInpatients.length > 0 ? hisInpatients : getCachedHisInpatients();
      if (cached.length > 0 && hisInpatients.length === 0) setHisInpatients(cached);
      const hisMatch = matchHisInpatientByBed(cached, norm);
      const profile = getValidBedProfiles()[norm];
      if (hisMatch) {
        applyHisInpatientToForm(hisMatch, type, {
          diagnosisOverride: hisMatch.fallbackDiagnosis?.trim() || profile?.diagnosis || '',
        });
        setHisBedHint({
          ok: true,
          msg: formatHisSummary(hisMatch),
        });
        return;
      }
      if (bedFillOn && cached.length === 0 && norm.length >= 3) {
        const seq = ++bedLookupSeqRef.current;
        setHisBedHint({ ok: true, msg: '正在同步院內在院名單…' });
        syncHisInpatients().then(fresh => {
          if (seq !== bedLookupSeqRef.current) return;
          if (hisErrorRef.current) {
            setHisBedHint({ ok: false, msg: hisErrorRef.current });
            return;
          }
          const m = matchHisInpatientByBed(fresh, norm);
          if (m) {
            applyHisInpatientToForm(m, type, {
              diagnosisOverride: m.fallbackDiagnosis?.trim() || profile?.diagnosis || '',
            });
            setHisBedHint({ ok: true, msg: formatHisSummary(m) });
          } else {
            setHisBedHint(null);
          }
        });
      }
      if (profile) {
        if (profile.diagnosis) {
          if (type === 'patient') setPDiagnosis(profile.diagnosis);
          else if (type === 'order') setODiagnosis(profile.diagnosis);
          else if (type === 'handover') setHDiagnosis(profile.diagnosis);
        }
        if (profile.name) {
          if (type === 'order') setOName(profile.name);
          else if (type === 'handover') setHName(profile.name);
        }
      }
    } catch (e) {
      console.error('Error in checkAndAutofillBed', e);
    }
  };

  const checkAndAutofillQpBed = (inputBed: string) => {
    const norm = inputBed.trim().toUpperCase();
    if (!norm) return;
    try {
      const cached = hisInpatients.length > 0 ? hisInpatients : getCachedHisInpatients();
      if (cached.length > 0 && hisInpatients.length === 0) setHisInpatients(cached);
      const hisMatch = matchHisInpatientByBed(cached, norm);
      const profile = getValidBedProfiles()[norm];
      if (hisMatch) {
        applyHisInpatientToForm(hisMatch, 'qp', {
          diagnosisOverride: hisMatch.fallbackDiagnosis?.trim() || profile?.diagnosis || '',
        });
        setHisBedHint({
          ok: true,
          msg: formatHisSummary(hisMatch),
        });
        return;
      }
      if (bedFillOn && cached.length === 0 && norm.length >= 3) {
        const seq = ++bedLookupSeqRef.current;
        setHisBedHint({ ok: true, msg: '正在同步院內在院名單…' });
        syncHisInpatients().then(fresh => {
          if (seq !== bedLookupSeqRef.current) return;
          if (hisErrorRef.current) {
            setHisBedHint({ ok: false, msg: hisErrorRef.current });
            return;
          }
          const m = matchHisInpatientByBed(fresh, norm);
          if (m) {
            applyHisInpatientToForm(m, 'qp', {
              diagnosisOverride: m.fallbackDiagnosis?.trim() || profile?.diagnosis || '',
            });
            setHisBedHint({ ok: true, msg: formatHisSummary(m) });
          } else {
            setHisBedHint(null);
          }
        });
      }
      if (profile) {
        if (profile.diagnosis) setQpDiagnosis(profile.diagnosis);
        if (profile.name) setQpName(profile.name);
      }
    } catch (e) {
      console.error('Error in checkAndAutofillQpBed', e);
    }
  };


  const findDuplicateNewPatient = (bed: string, mrn = '') => {
    const cleanMrn = mrn.trim();
    if (cleanMrn) {
      const byMrn = newPatients.find(p => (p.mrn || '').trim() === cleanMrn);
      if (byMrn) return byMrn;
    }
    const normBed = bed.trim().toUpperCase();
    if (normBed) {
      return newPatients.find(p => p.bed.trim().toUpperCase() === normBed);
    }
    return undefined;
  };

  const dispatchToPatient = () => {
    if (!qpBed.trim()) {
      setQpError('請輸入床號！');
      return;
    }
    const dup = findDuplicateNewPatient(qpBed, qpMrn);
    if (dup) {
      const label = [dup.bed, dup.name, dup.mrn ? `(${dup.mrn})` : ''].filter(Boolean).join(' ');
      if (!window.confirm(`提醒：本班「新病人」清單已有重複病患 ${label}，確定仍要新增嗎？`)) {
        return;
      }
    }
    const newP: NewPatient = {
      id: `new-${Date.now()}`,
      bed: qpBed.trim().toUpperCase(),
      mrn: qpMrn.trim() || undefined,
      vs: qpVs.trim() || undefined,
      problems: qpProblems.length > 0 ? qpProblems : undefined,
      name: qpName.trim(),
      diagnosis: qpDiagnosis.trim(),
      note: withSurgeryNote(qpContent, staySurgeriesOf(qpMrn)),
      surgeries: surgeryLabelsFor(qpMrn),
      orderDone: false,
      visited: false,
      chartDone: false,
      createdAt: new Date().toISOString()
    };
    addPatient(newP);
    setShowQuickPhoneAdd(false);
    setMobileTab('new');
    clearQp();
  };

  const dispatchToOrder = () => {
    if (!qpBed.trim()) {
      setQpError('請輸入床號！');
      return;
    }
    const newO: GeneralOrder = {
      id: `order-${Date.now()}`,
      bed: qpBed.trim().toUpperCase(),
      mrn: qpMrn.trim() || undefined,
      vs: qpVs.trim() || undefined,
      problems: qpProblems.length > 0 ? qpProblems : undefined,
      name: qpName.trim(),
      diagnosis: qpDiagnosis.trim(),
      orderTask: qpContent.trim(),
      note: withSurgeryNote('', staySurgeriesOf(qpMrn)),
      surgeries: surgeryLabelsFor(qpMrn),
      isCompleted: false,
      priority: qpPriority,
      createdAt: new Date().toISOString()
    };
    addOrder(newO);
    setShowQuickPhoneAdd(false);
    setMobileTab('orders');
    clearQp();
  };

  // 交班、會診的速記內容都存進備註（交班已取消「內容」欄）
  const openQpHandover = () => (qpBed.trim() ? setQpHandoverOpen(true) : setQpError('請輸入床號或病歷號！'));
  const dispatchToHandover = () => {
    const newH: HandoverPatient = {
      id: `handover-${Date.now()}`,
      bed: qpBed.trim().toUpperCase(),
      mrn: qpMrn.trim() || undefined,
      vs: qpVs.trim() || undefined,
      problems: qpProblems.length > 0 ? qpProblems : undefined,
      name: qpName.trim(),
      diagnosis: qpDiagnosis.trim(),
      note: withSurgeryNote(qpContent, staySurgeriesOf(qpMrn)),
      surgeries: surgeryLabelsFor(qpMrn),
      attentionPoints: '',
      status: hStatus,
      isConsult: hConsult,
      isHandedOver: false,
      createdAt: new Date().toISOString()
    };
    addHandover(newH);
    setShowQuickPhoneAdd(false);
    setMobileTab('handovers');
    clearQp();
  };

  const clearQp = () => {
    setQpBed('');
    setQpName('');
    setQpMrn('');
    setQpVs('');
    setQpDiagnosis('');
    setQpProblems([]);
    setQpContent('');
    setQpPriority('normal');
    setQpHandoverOpen(false);
    setHStatus('stable');
    setHConsult(false);
    setQpError('');
    setHisBedHint(null);
    setDetailModalTarget(null);
  };

  // --- Handlers for high-level operations ---
  // --- List Mutation Handlers ---
  const handleAddPatientSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pBed.trim()) {
      setPError('請輸入床號！');
      return;
    }

    if (editingPatientId) {
      // Edit Mode
      updatePatient(editingPatientId, {
        bed: pBed.trim().toUpperCase(),
        mrn: pMrn.trim() || undefined,
        vs: pVs.trim() || undefined,
        problems: pProblems.length > 0 ? pProblems : undefined,
        name: pName.trim(),
        diagnosis: pDiagnosis.trim(),
        note: pNote.trim(),
        surgeries: surgeryLabelsFor(pMrn, newPatients.find(p => p.id === editingPatientId))
      });
      setEditingPatientId(null);
    } else {
      // Add Mode：重複病患提醒
      const dup = findDuplicateNewPatient(pBed, pMrn);
      if (dup) {
        const label = [dup.bed, dup.name, dup.mrn ? `(${dup.mrn})` : ''].filter(Boolean).join(' ');
        if (!window.confirm(`提醒：本班「新病人」清單已有重複病患 ${label}，確定仍要新增嗎？`)) {
          return;
        }
      }
      const newP: NewPatient = {
        id: `new-${Date.now()}`,
        bed: pBed.trim().toUpperCase(),
        mrn: pMrn.trim() || undefined,
        vs: pVs.trim() || undefined,
        problems: pProblems.length > 0 ? pProblems : undefined,
        name: pName.trim(),
        diagnosis: pDiagnosis.trim(),
        note: pNote.trim(),
        surgeries: surgeryLabelsFor(pMrn),
        orderDone: false,
        visited: false,
        chartDone: false,
        createdAt: new Date().toISOString()
      };
      addPatient(newP);
    }
    
    // Reset fields
    setPBed('');
    setPName('');
    setPMrn('');
    setPVs('');
    setPDiagnosis('');
    setPProblems([]);
    setPNote('');
    setPError('');
    setDetailModalTarget(null);
    setShowAddPatient(false);
  };

  const handleAddOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!oBed.trim()) {
      setOError('請輸入床號！');
      return;
    }
    if (!oTask.trim()) {
      setOError('請輸入需補開的任務/醫囑！');
      return;
    }

    const orderName = oName.trim();

    if (editingOrderId) {
      // Edit Mode
      updateOrder(editingOrderId, {
        bed: oBed.trim().toUpperCase(),
        mrn: oMrn.trim() || undefined,
        vs: oVs.trim() || undefined,
        problems: oProblems.length > 0 ? oProblems : undefined,
        name: orderName,
        orderTask: oTask.trim(),
        diagnosis: oDiagnosis.trim(),
        note: oNote.trim(),
        surgeries: surgeryLabelsFor(oMrn, generalOrders.find(o => o.id === editingOrderId)),
        priority: oPriority
      });
      setEditingOrderId(null);
    } else {
      // Add Mode
      const newO: GeneralOrder = {
        id: `order-${Date.now()}`,
        bed: oBed.trim().toUpperCase(),
        mrn: oMrn.trim() || undefined,
        vs: oVs.trim() || undefined,
        problems: oProblems.length > 0 ? oProblems : undefined,
        name: orderName,
        diagnosis: oDiagnosis.trim(),
        orderTask: oTask.trim(),
        note: oNote.trim(),
        surgeries: surgeryLabelsFor(oMrn),
        isCompleted: false,
        priority: oPriority,
        createdAt: new Date().toISOString()
      };
      addOrder(newO);
    }

    // Reset fields
    setOBed('');
    setOName('');
    setOMrn('');
    setOVs('');
    setODiagnosis('');
    setOProblems([]);
    setOTask('');
    setONote('');
    setOPriority('normal');
    setOError('');
    setHisBedHint(null);
    setDetailModalTarget(null);
    setShowAddOrder(false);
  };

  const handleAddHandoverSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hBed.trim()) {
      setHError('請輸入床號！');
      return;
    }

    const handoverName = hName.trim();

    if (editingHandoverId) {
      // Edit Mode
      updateHandover(editingHandoverId, {
        bed: hBed.trim().toUpperCase(),
        mrn: hMrn.trim() || undefined,
        vs: hVs.trim() || undefined,
        problems: hProblems.length > 0 ? hProblems : undefined,
        name: handoverName,
        diagnosis: hDiagnosis.trim(),
        attentionPoints: '', // 內容欄已取消，舊內容開編輯時已併進備註
        status: hStatus,
        isConsult: hConsult,
        note: hNote.trim(),
        surgeries: surgeryLabelsFor(hMrn, handoverPatients.find(h => h.id === editingHandoverId))
      });
      setEditingHandoverId(null);
    } else {
      // Add Mode
      const newH: HandoverPatient = {
        id: `handover-${Date.now()}`,
        bed: hBed.trim().toUpperCase(),
        mrn: hMrn.trim() || undefined,
        vs: hVs.trim() || undefined,
        problems: hProblems.length > 0 ? hProblems : undefined,
        name: handoverName,
        diagnosis: hDiagnosis.trim(),
        note: hNote.trim(),
        surgeries: surgeryLabelsFor(hMrn),
        attentionPoints: '', // 內容欄已取消，舊內容開編輯時已併進備註
        status: hStatus,
        isConsult: hConsult,
        isHandedOver: false,
        createdAt: new Date().toISOString()
      };
      addHandover(newH);
    }

    // Reset fields
    setHBed('');
    setHName('');
    setHMrn('');
    setHVs('');
    setHDiagnosis('');
    setHProblems([]);
    setHNote('');
    setHStatus('stable');
    setHConsult(false);
    setHError('');
    setHisBedHint(null);
    setDetailModalTarget(null);
    setShowAddHandover(false);
  };

  const closePatientModal = () => { setShowAddPatient(false); setDetailModalTarget(null); setEditingPatientId(null); setPBed(''); setPName(''); setPMrn(''); setPVs(''); setPDiagnosis(''); setPProblems([]); setPNote(''); setPError(''); setHisBedHint(null); };

  // Duplicate-bed guard: match by MRN first when available, fallback to bed
  const bedInHandover = (bed: string, mrn = '') => {
    const cleanMrn = mrn.trim();
    if (cleanMrn && handoverPatients.some(h => (h.mrn || '').trim() === cleanMrn)) return true;
    return !!bed.trim() && handoverPatients.some(h => h.bed.trim().toUpperCase() === bed.trim().toUpperCase());
  };

  const importPatientToHandover = () => {
    if (!pBed.trim()) {
      setPError('請輸入床號！');
      return;
    }
    if (bedInHandover(pBed, pMrn)) return;
    addHandover({
      id: `handover-${Date.now()}`,
      mrn: pMrn.trim() || undefined,
      vs: pVs.trim() || undefined,
      problems: pProblems.length > 0 ? pProblems : undefined,
      bed: pBed.trim().toUpperCase(),
      name: pName.trim(),
      diagnosis: pDiagnosis.trim(),
      note: '',
      attentionPoints: pNote.trim(),
      status: 'stable',
      isHandedOver: false,
      createdAt: new Date().toISOString()
    });
  };
  const closeOrderModal = () => { setShowAddOrder(false); setDetailModalTarget(null); setEditingOrderId(null); setOBed(''); setOName(''); setOMrn(''); setOVs(''); setOProblems([]); setOTask(''); setODiagnosis(''); setONote(''); setOPriority('normal'); setOError(''); setHisBedHint(null); };

  const importOrderToHandover = () => {
    if (!oBed.trim()) {
      setOError('請輸入床號！');
      return;
    }
    if (bedInHandover(oBed, oMrn)) return;
    addHandover({
      id: `handover-${Date.now()}`,
      mrn: oMrn.trim() || undefined,
      vs: oVs.trim() || undefined,
      problems: oProblems.length > 0 ? oProblems : undefined,
      bed: oBed.trim().toUpperCase(),
      name: oName.trim(),
      diagnosis: oDiagnosis.trim(),
      note: oNote.trim(),
      attentionPoints: oTask.trim(),
      status: 'stable',
      isHandedOver: false,
      createdAt: new Date().toISOString()
    });
  };
  const closeHandoverModal = () => { setShowAddHandover(false); setDetailModalTarget(null); setEditingHandoverId(null); setHBed(''); setHName(''); setHMrn(''); setHVs(''); setHProblems([]); setHDiagnosis(''); setHNote(''); setHStatus('stable'); setHConsult(false); setHError(''); setHisBedHint(null); };

  // Esc closes whichever edit interface is currently open, most specific first
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showAddPatient) closePatientModal();
      else if (showAddOrder) closeOrderModal();
      else if (showAddHandover) closeHandoverModal();
      else if (qpHandoverOpen) setQpHandoverOpen(false);
      else if (showQuickPhoneAdd) { setShowQuickPhoneAdd(false); clearQp(); }
      // 設定頁和它上面的視窗由 Header 處理
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showAddPatient, showAddOrder, showAddHandover, showQuickPhoneAdd, qpHandoverOpen]);

  // --- Filtering & Searching logic across columns with premium deep-matching ---

  const renderBed = (bed: string) => {
    const b = parseBed(bed);
    if (!b) return <>{bed}</>;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center' }}>
        <span>{b.floor}{b.wing}</span>
        <span>{b.room}</span>
        {b.seat && <span style={{ fontWeight: 400 }}>-{b.seat}</span>}
      </span>
    );
  };

  // 交班的狀態和會診：新增交班的標題列、電話速記的小彈窗共用
  const handoverStatus = (
    <>
      <StatusPicker value={hStatus} onChange={setHStatus} />
      {hisEnabled && (
        <button
          type="button"
          aria-label="會診"
          aria-pressed={hConsult}
          title="會診"
          onClick={() => setHConsult(c => !c)}
          className={`pop-fill w-8 h-8 rounded-full bg-slate-100/60 text-xs font-bold ${hConsult ? 'on-fill' : 'text-violet-600'}`}
        >
          會
        </button>
      )}
    </>
  );

  const renderHisBedAssist = (
    bedVal: string,
    _nameVal: string,
    _onNameChange: (v: string) => void,
    target: 'patient' | 'order' | 'handover' | 'qp'
  ) => {
    const suggestions = filterHisInpatientsByBedPrefix(hisInpatients, bedVal, 5);
    if (!hisBedHint && suggestions.length === 0) return null;
    return (
      <div className="flex flex-col gap-1.5 -mt-2">
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {suggestions.map(pt => (
              <button
                key={pt.chartNumber}
                type="button"
                onClick={() => {
                  applyHisInpatientToForm(pt, target, { updateBed: true });
                  setHisBedHint({
                    ok: true,
                    msg: formatHisSummary(pt),
                  });
                }}
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer max-w-full"
              >
                <span className="font-mono font-bold shrink-0">{pt.bedNumber}</span>
                <span className="font-semibold shrink-0">{pt.name}</span>
                {pt.fallbackDiagnosis && (
                  <span className="opacity-70 truncate max-w-[10rem]">{pt.fallbackDiagnosis}</span>
                )}
              </button>
            ))}
          </div>
        )}
        <AnimatePresence initial={false}>
          {hisBedHint && !detailModalTarget && (
            <motion.p {...anim.fold} className={`text-[11px] font-medium ${hisBedHint.ok ? 'text-indigo-600' : 'text-rose-600'}`}>
              {hisBedHint.msg}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const renderDetailTrigger = (
    target: 'patient' | 'order' | 'handover' | 'qp',
    accent: 'emerald' | 'indigo' | 'amber' | 'rose'
  ) => {
    const isP = target === 'patient';
    const isO = target === 'order';
    const isH = target === 'handover';
    const curBed = isP ? pBed : isO ? oBed : isH ? hBed : qpBed;
    const curName = isP ? pName : isO ? oName : isH ? hName : qpName;
    const setCurName = isP ? setPName : isO ? setOName : isH ? setHName : setQpName;
    const curMrn = isP ? pMrn : isO ? oMrn : isH ? hMrn : qpMrn;
    const setCurMrn = isP ? setPMrn : isO ? setOMrn : isH ? setHMrn : setQpMrn;
    const curVs = isP ? pVs : isO ? oVs : isH ? hVs : qpVs;
    const setCurVs = isP ? setPVs : isO ? setOVs : isH ? setHVs : setQpVs;
    const curDx = isP ? pDiagnosis : isO ? oDiagnosis : isH ? hDiagnosis : qpDiagnosis;
    const curProblems = isP ? pProblems : isO ? oProblems : isH ? hProblems : qpProblems;

    const cachedMatch = curBed.trim() ? matchHisInpatientByBed(hisInpatients, curBed.trim()) : undefined;
    const displayName = curName || cachedMatch?.name || '';
    const displayMrn = curMrn || cachedMatch?.chartNumber || '';
    const displayVs = curVs || cachedMatch?.doctorName || '';
    const allProblems = curProblems.length > 0
      ? curProblems
      : cachedMatch?.fallbackDiagnosis
        ? splitDiagnosisProblems(cachedMatch.fallbackDiagnosis)
        : splitDiagnosisProblems(curDx);
    const saved = isP ? newPatients.find(p => p.id === editingPatientId)
      : isO ? generalOrders.find(o => o.id === editingOrderId)
      : isH ? handoverPatients.find(h => h.id === editingHandoverId) : undefined;
    const surgeries = surgeryLabelsFor(displayMrn, saved) || [];

    const isOpen = detailModalTarget === target;
    const hasMeta = allProblems.length > 1 || surgeries.length > 0 || !!displayMrn || !!displayName || !!displayVs;

    const btnHover =
      accent === 'emerald' ? 'hover:bg-emerald-50 hover:text-emerald-600' :
      accent === 'amber' ? 'hover:bg-amber-50 hover:text-amber-600' :
      accent === 'rose' ? 'hover:bg-rose-50 hover:text-rose-600' :
      'hover:bg-indigo-50 hover:text-indigo-600';
    const badgeBg =
      accent === 'emerald' ? 'bg-emerald-500' :
      accent === 'amber' ? 'bg-amber-500' :
      accent === 'rose' ? 'bg-rose-500' :
      'bg-indigo-500';

    const copiedTag = (key: string) =>
      copiedDetailKey === key ? (
        <span className="text-[10px] font-bold text-emerald-600 shrink-0 ml-1">已複製</span>
      ) : null;

    return (
      <>
        <button
          type="button"
          onClick={() => { setDetailEditMode(false); setDetailModalTarget(isOpen ? null : target); }}
          aria-expanded={isOpen}
          title="病患詳細資料（點項目即可複製）"
          className={`relative shrink-0 w-8 h-8 flex items-center justify-center rounded-xl border cursor-pointer ${
            isOpen
              ? 'bg-slate-200/80 text-slate-800 border-slate-300'
              : `bg-slate-100 text-slate-500 border-slate-200 ${btnHover}`
          }`}
        >
          <Info size={14} />
          {hasMeta && (
            <span className={`absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full ${badgeBg} text-white text-[9px] font-bold flex items-center justify-center leading-none`}>
              {allProblems.length > 1 ? allProblems.length : '•'}
            </span>
          )}
        </button>

        <AnimatePresence>
          {isOpen && (
            <motion.div {...anim.fold} className="w-full">
              <div className="mt-2 rounded-xl border border-[var(--glass-line)] p-2 text-xs">
                {/* 姓名、病歷號、VS 固定三欄；編輯時在原位變成輸入框 */}
                <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,6fr)_minmax(0,5fr)_auto] items-center gap-1">
                  {([
                    ['name', '姓名', displayName, setCurName],
                    ['mrn', '病歷號', displayMrn, (v: string) => setCurMrn(v.replace(/[^\d]/g, ''))],
                    ['vs', 'VS', displayVs, setCurVs],
                  ] as const).map(([key, label, value, set]) => detailEditMode ? (
                    <input
                      key={key}
                      type="text"
                      inputMode={key === 'mrn' ? 'numeric' : 'text'}
                      value={value}
                      onChange={(e) => set(e.target.value)}
                      placeholder={label}
                      aria-label={label}
                      className="w-full min-w-0 h-7 px-1.5 rounded-lg border text-xs text-slate-800 focus:outline-hidden"
                    />
                  ) : (
                    <button
                      key={key}
                      type="button"
                      onClick={() => copyDetailText(key, value)}
                      disabled={!value.trim()}
                      title={`複製${label}`}
                      className="min-w-0 h-7 px-1.5 truncate text-left font-bold text-slate-800 hover:text-indigo-600 disabled:font-normal disabled:text-slate-400 cursor-pointer"
                    >
                      {copiedDetailKey === key ? <span className="text-emerald-600">已複製</span> : value.trim() || label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setDetailEditMode(v => !v)}
                    aria-label={detailEditMode ? '完成編輯' : '編輯姓名、病歷號、VS'}
                    className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-indigo-600 cursor-pointer"
                  >
                    {detailEditMode ? <Check size={14} className="draw" /> : <Pencil size={13} />}
                  </button>
                </div>
  
                {allProblems.length > 0 && (
                  <div className="mt-1.5 pt-1.5 border-t border-slate-100 max-h-60 overflow-y-auto">
                    {allProblems.map((prob, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => copyDetailText(`prob-${idx}`, prob)}
                        className="w-full text-left py-1 px-1.5 rounded-md hover:bg-slate-50 cursor-pointer leading-snug text-slate-700 break-words"
                      >
                        <span className="text-[10px] text-slate-400 mr-1">{idx + 1}.</span>
                        <span>{prob}</span>
                        {copiedTag(`prob-${idx}`)}
                      </button>
                    ))}
                    {allProblems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => copyDetailText('all-problems', allProblems.join('\n'))}
                        className="w-full py-1.5 text-center text-[11px] font-semibold text-indigo-600 cursor-pointer"
                      >
                        {copiedDetailKey === 'all-problems' ? '已複製' : '複製全部'}
                      </button>
                    )}
                  </div>
                )}

                {surgeries.length > 0 && (
                  <div className="mt-1.5 pt-1.5 border-t border-slate-100">
                    <p className="px-1.5 text-[10px] text-slate-400">本次住院手術</p>
                    {surgeries.map((op, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => copyDetailText(`op-${idx}`, op)}
                        className="w-full text-left py-1 px-1.5 rounded-md hover:bg-slate-50 cursor-pointer leading-snug text-slate-700 break-words"
                      >
                        <span>{op}</span>
                        {copiedTag(`op-${idx}`)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  };

  const qStr = searchQuery.toLowerCase().trim();

  const filteredNew = newPatients.filter(p => {
    if (hideCompletedPatients && p.orderDone && p.visited && p.chartDone) return false;
    if (!qStr) return true;
    return p.bed.toLowerCase().includes(qStr) ||
           (p.name && p.name.toLowerCase().includes(qStr)) ||
           (p.diagnosis && p.diagnosis.toLowerCase().includes(qStr)) ||
           (p.note && p.note.toLowerCase().includes(qStr));
  }).sort((a, b) => {
    if (sortNewPatients === 'bed') return compareBed(a.bed, b.bed);
    if (sortNewPatients === 'user') {
      const ai = userPatientOrder.indexOf(a.id);
      const bi = userPatientOrder.indexOf(b.id);
      if (ai === -1 && bi === -1) return a.createdAt.localeCompare(b.createdAt);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const filteredOrders = generalOrders.filter(o => {
    if (hideCompletedOrders && o.isCompleted) return false;
    if (!qStr) return true;
    return o.bed.toLowerCase().includes(qStr) ||
           (o.name && o.name !== '不具名' && o.name.toLowerCase().includes(qStr)) ||
           (o.diagnosis && o.diagnosis.toLowerCase().includes(qStr)) ||
           o.orderTask.toLowerCase().includes(qStr) ||
           (o.note && o.note.toLowerCase().includes(qStr));
  }).sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    if (sortOrders === 'bed') return compareBed(a.bed, b.bed);
    if (sortOrders === 'user') {
      const ai = userOrdersOrder.indexOf(a.id);
      const bi = userOrdersOrder.indexOf(b.id);
      if (ai === -1 && bi === -1) return (b.createdAt || '').localeCompare(a.createdAt || '');
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    }
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const filteredHandovers = handoverPatients.filter(h => {
    if (hideHandledHandovers && h.isHandedOver) return false;
    if (!qStr) return true;
    return h.bed.toLowerCase().includes(qStr) ||
           (h.name && h.name !== '不具名' && h.name.toLowerCase().includes(qStr)) ||
           (h.diagnosis && h.diagnosis.toLowerCase().includes(qStr)) ||
           h.attentionPoints.toLowerCase().includes(qStr) ||
           (h.note && h.note.toLowerCase().includes(qStr));
  }).sort((a, b) => {
    if (sortHandovers === 'bed') return compareBed(a.bed, b.bed);
    if (sortHandovers === 'user') {
      const ai = userHandoversOrder.indexOf(a.id);
      const bi = userHandoversOrder.indexOf(b.id);
      if (ai === -1 && bi === -1) return (a.createdAt || '').localeCompare(b.createdAt || '');
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    }
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const currentDutyState: DutyState = {
    newPatients,
    generalOrders,
    handoverPatients,
  };

  if (authLoading && !PREVIEW) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-slate-400 text-sm">連線中...</div>
      </div>
    );
  }

  const step = user || PREVIEW ? hisStep : 'login';
  const gate = (
    <AnimatePresence>
      {step && <HisGate key="gate" step={step} mascot={iconStyle === 'mascot'} onStep={setHisStep} onDone={() => { setHisStep(null); reloadHisAccess(); }} />}
    </AnimatePresence>
  );
  if (step === 'login') return (
    <>
      {gate}
      <InstallBeforeLogin
        appName="Pheluna"
        isDarkMode={isDarkMode}
        iconStyle={iconStyle}
        icons={{ pro: `${import.meta.env.BASE_URL}icon-192.png?v=6`, 'pro-light': `${import.meta.env.BASE_URL}icon-light-192.png?v=1`, mascot: `${import.meta.env.BASE_URL}mascot-192.png?v=6` }}
      />
    </>
  );

  const handleSignOut = () => {
    clearHisAccess();
    setHisStep('pin');
    reloadHisAccess(false);
    return signOut(auth);
  };

  return (
    <>
    {gate}
    <AnimatePresence>
      {isWardPromptOpen && <WardPrompt isDarkMode={isDarkMode} onClose={() => setIsWardPromptOpen(false)} onChange={() => { setIsWardPromptOpen(false); setHisStep('scope'); }} />}
    </AnimatePresence>
    <div className="appear flex flex-col h-dvh selection:bg-indigo-100 pt-[env(safe-area-inset-top)]" id="main-layout-root" inert={!!step}>
      {/* Universal Sync banner or static top-bar */}
      <Header
        state={currentDutyState}
        syncStatus={syncStatus}
        isLocked={!!step}
        isSidebarOpen={isSidebarOpen}
        setIsSidebarOpen={setIsSidebarOpen}
        isDarkMode={isDarkMode}
        onChangeDarkMode={setIsDarkMode}
        iconStyle={iconStyle}
        onChangeIconStyle={setIconStyle}
        user={user}
        onSignOut={handleSignOut}
        availableShifts={availableShifts}
        selectedShiftId={selectedShiftId}
        onSelectShift={(id) => {
          setSelectedShiftId(id);
          localStorage.setItem('duty_selected_shift_id', id);
        }}
        onEditShift={handleEditShift}
        onDeleteShift={handleDeleteShift}
        onFindLostShifts={findLostShifts}
        onRestoreShifts={restoreShifts}
        favorites={favorites}
        onFavoritesChange={updateFavorites}
        appMode={appMode}
        onHisSettingsChange={() => reloadHisAccess()}
        onHisPin={() => setHisStep('pin')}
        isHelpOpen={isHelpOpen}
        setIsHelpOpen={setIsHelpOpen}
      />
      <AnimatePresence>
        {favPrompt && (
          <FavoritePrompt
            isDarkMode={isDarkMode}
            initial={favPrompt}
            onSave={d => {
              if (updateFavorites([addFavorite(d), ...favorites])) {
                setFavJustSaved(true);
                setTimeout(() => setFavJustSaved(false), 2000);
              }
            }}
            onClose={() => setFavPrompt(null)}
          />
        )}
      </AnimatePresence>

      {/* Main Container */}
      <main className="flex-1 min-h-0 flex flex-col max-w-7xl w-full mx-auto px-2 pt-2 md:p-3" id="dashboard-content-main">
        {/* Compact, tightly-spaced control ribbon replacing bulky header */}
        <div className="relative z-30 flex flex-col gap-2 mb-2 shrink-0 text-xs" id="inline-sys-controls">
          {/* Row 1: single top bar (mobile + desktop) */}
          <div className="relative flex flex-row items-center gap-1 h-12 glass-bar z-30 px-2 rounded-full w-full select-none">

            {pendingUpdate && (
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20">
                <motion.div
                  layout
                  initial={{ opacity: 0, scale: 0.82 }}
                  animate={{ opacity: 1, scale: [1, 1.07, 0.97, 1] }}
                  transition={{
                    layout: { type: 'spring', stiffness: 520, damping: 28, mass: 0.72 },
                    scale: { duration: 0.46, ease: [0.22, 1.28, 0.36, 1] },
                  }}
                  role="status"
                  aria-live="polite"
                  className="relative overflow-hidden h-8 rounded-full inline-flex items-center whitespace-nowrap island-update text-slate-900 dark:text-white pl-2.5 pr-1 gap-1.5"
                >
                  <span className="island-sheen" aria-hidden="true" />
                  <button
                    type="button"
                    disabled={isApplyingUpdate}
                    onClick={async () => {
                      if (isApplyingUpdate) return;
                      setIsApplyingUpdate(true);
                      await pendingUpdate.apply();
                    }}
                    className="relative z-10 inline-flex items-center gap-1.5 text-[12px] font-bold tracking-wide disabled:opacity-75 cursor-pointer"
                  >
                    <span className="island-radar-dot" aria-hidden="true" />
                    <span>{isApplyingUpdate ? '更新中…' : '立即更新'}</span>
                  </button>
                  {!isApplyingUpdate && (
                    <button
                      type="button"
                      onClick={() => pendingUpdate.dismiss()}
                      aria-label="稍後更新"
                      className="relative z-10 w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/15 opacity-75 hover:opacity-100 transition-colors cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </motion.div>
              </div>
            )}

            {/* LEFT: wordmark + date — hidden on mobile when search is expanded */}
            <div className={`items-center gap-1 shrink-0 ${isMobileSearchOpen ? 'hidden md:flex' : 'flex'}`}>
              {/* 標誌＋全名：有院內權限時是隱藏按鈕，點擊切到 Selene（病歷紀錄；Selene 是 Luna 的希臘名） */}
              {(hisEnabled ? (
                <div className="relative shrink-0" onKeyDown={e => { if (e.key === 'Escape') setIsModeMenuOpen(false); }}>
                  <button
                    type="button"
                    onClick={() => setIsModeMenuOpen(o => !o)}
                    className="flex items-center gap-1.5 h-9 px-1.5 rounded-full text-slate-800 cursor-pointer whitespace-nowrap"
                    title="切換功能"
                    aria-haspopup="menu"
                    aria-expanded={isModeMenuOpen}
                  >
                    <BrandMark mascot={iconStyle === 'mascot'} className="w-7 h-7 -m-0.5 shrink-0 max-[340px]:hidden" />
                    <span key={appMode} className="tick text-[14px] font-bold">{appMode === 'charts' ? 'Selene' : <BrandName />}</span>
                  </button>
                  <AnimatePresence>
                    {isModeMenuOpen && (
                      <>
                        {/* ponytail: 透明背景代替 click-outside listener */}
                        <div className="fixed inset-0 z-40" onClick={() => setIsModeMenuOpen(false)} />
                        <motion.div {...anim.menu} role="menu" className="absolute left-0 top-full mt-3 p-1.5 min-w-[200px] glass rounded-[22px] z-50">
                          {([['duty', 'Pheluna', '值班', PhelunaIcon, 'text-indigo-600'], ['charts', 'Selene', '病歷紀錄', SeleneIcon, 'text-amber-600']] as const).map(([m, label, desc, Icon, tone]) => (
                            <button
                              key={m}
                              type="button"
                              role="menuitemradio"
                              aria-checked={appMode === m}
                              onClick={() => { setAppMode(m); setIsModeMenuOpen(false); }}
                              className={`w-full flex items-center gap-2.5 px-2.5 h-[38px] rounded-full text-[13px] font-semibold text-left hover:bg-slate-50 cursor-pointer ${
                                appMode === m ? 'text-slate-900' : 'text-slate-600'
                              }`}
                            >
                              <Icon size={15} className={`${tone} shrink-0`} />
                              <span className="flex-1">{label} <span className="text-[11px] font-normal text-slate-500">{desc}</span></span>
                              {appMode === m && <Check size={14} className="text-indigo-600 shrink-0" />}
                            </button>
                          ))}
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <span className="flex items-center gap-1.5 h-9 px-1.5 text-slate-800 shrink-0">
                  <BrandMark mascot={iconStyle === 'mascot'} className="w-7 h-7 -m-0.5 shrink-0 max-[340px]:hidden" />
                  <span className="text-[14px] font-bold"><BrandName /></span>
                </span>
              ))}
              {/* 病歷不綁值班日期，charts 模式或更新膠囊顯示時收起來；手機版置中於頂部列正中央 */}
              <div ref={shiftRef} className={`max-md:absolute max-md:left-1/2 max-md:top-1/2 max-md:-translate-x-1/2 max-md:-translate-y-1/2 max-md:z-10 ${pendingUpdate ? 'opacity-0 pointer-events-none' : ''}`}>
              {appMode === 'duty' && (
              <div ref={dateDropdownRef} className="relative flex items-center">
                {/* Dropdown toggle */}
                <button
                  type="button"
                  onClick={() => { setIsDateDropdownOpen(o => !o); setShowAddShiftForm(false); }}
                  data-tour="shift"
                  className="bar-btn flex items-center gap-1.5 max-[350px]:gap-0.5 md:ml-1.5 pl-3 pr-2 max-[350px]:pl-2 max-[350px]:pr-1 text-[13px] max-[350px]:text-xs font-semibold tabular-nums whitespace-nowrap text-slate-700 cursor-pointer"
                  title="選擇值班區間"
                  aria-expanded={isDateDropdownOpen}
                >
                  {(() => {
                    const shift = availableShifts.find(s => s.id === selectedShiftId);
                    if (!shift) return <span className="text-slate-400">無值班</span>;
                    const label = shift.startDate === shift.endDate
                      ? shift.startDate.slice(5).replace('-', '/')
                      : `${shift.startDate.slice(5).replace('-', '/')}–${shift.endDate.slice(5).replace('-', '/')}`;
                    return <span key={label} className="tick">{label}</span>;
                  })()}
                  <ChevronDown size={14} className="shrink-0" />
                </button>

                {/* Shift list dropdown */}
                <AnimatePresence>
                  {isDateDropdownOpen && (() => {
                    // ponytail: 只顯示本月＋上個月，其餘收在「顯示更多」後面
                    const c = new Date();
                    const first = new Date(c.getFullYear(), c.getMonth() - 1, 1);
                    const cutoff = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-01`;
                    const recentShifts = availableShifts.filter(s => s.endDate >= cutoff || s.id === selectedShiftId);
                    const visibleShifts = showAllShifts ? availableShifts : recentShifts;
                    const hiddenCount = availableShifts.length - recentShifts.length;
                    return (
                    <motion.div {...anim.menu} className="absolute left-0 top-full mt-3 p-1.5 min-w-[200px] max-h-[70vh] overflow-y-auto no-scrollbar glass rounded-[22px] z-50">
                      {availableShifts.length === 0 && (
                        <div className="px-3 py-2 text-xs text-slate-400">尚無值班記錄</div>
                      )}
                      {visibleShifts.map(s => {
                        const today = getTodayDateString();
                        const isActive = today >= s.startDate && today <= s.endDate;
                        const isSelected = s.id === selectedShiftId;
                        const isEditingThis = editingDropdownShiftId === s.id;
                        const label = s.startDate === s.endDate
                          ? s.startDate.slice(5).replace('-', '/')
                          : `${s.startDate.slice(5).replace('-', '/')}–${s.endDate.slice(5).replace('-', '/')}`;
  
                        if (isEditingThis) {
                          return (
                            <div key={s.id} className="px-2.5 py-2 space-y-1.5 border-b border-slate-100 last:border-0">
                              <p className="text-[11px] text-slate-500 font-semibold">{s.startDate.slice(5).replace('-','/')} 開始 → 結束日</p>
                              <input
                                type="date"
                                value={dropdownEditEnd}
                                min={s.startDate}
                                onChange={e => setDropdownEditEnd(e.target.value)}
                                autoFocus
                                className="w-full text-xs border rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                              />
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingDropdownShiftId(null)}
                                  className="flex-1 py-1 text-[11px] text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
                                >取消</button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (dropdownEditEnd) {
                                      handleEditShift(s.id, s.startDate, dropdownEditEnd);
                                      setEditingDropdownShiftId(null);
                                    }
                                  }}
                                  className="flex-1 py-1 text-[11px] bg-indigo-600 text-white font-bold rounded-lg cursor-pointer hover:bg-indigo-700"
                                >儲存</button>
                              </div>
                            </div>
                          );
                        }
  
                        return (
                          <div
                            key={s.id}
                            className="flex items-center gap-1 pl-2.5 pr-1 h-[38px] rounded-[9px] hover:bg-slate-50"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedShiftId(s.id);
                                localStorage.setItem('duty_selected_shift_id', s.id);
                                setIsDateDropdownOpen(false);
                                setEditingDropdownShiftId(null);
                              }}
                              className="flex-1 h-full flex items-center gap-2.5 text-left cursor-pointer"
                            >
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? 'bg-emerald-500' : 'bg-slate-200'}`} />
                              <span className={`text-[13px] font-semibold tabular-nums ${isSelected ? 'text-slate-900' : 'text-slate-600'}`}>{label}</span>
                              {isSelected && <Check size={14} className="ml-auto text-indigo-600 shrink-0" />}
                            </button>
                            <button
                              type="button"
                              title="修改結束日期"
                              onClick={e => {
                                e.stopPropagation();
                                setEditingDropdownShiftId(s.id);
                                setDropdownEditEnd(s.endDate);
                              }}
                              className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-indigo-600 rounded-lg cursor-pointer shrink-0"
                            >
                              <Pencil size={12} />
                            </button>
                          </div>
                        );
                      })}
                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowAllShifts(o => !o)}
                          className="w-full h-[34px] rounded-[9px] text-xs text-slate-500 hover:bg-slate-50 cursor-pointer"
                        >
                          {showAllShifts ? '收合' : `顯示更多（${hiddenCount}）`}
                        </button>
                      )}
                    </motion.div>
                    );
                  })()}
                </AnimatePresence>

                {/* Add shift button — amber pulse when today not covered by any shift */}
                {(() => {
                  const today = getTodayDateString();
                  const todayCovered = availableShifts.some(s => today >= s.startDate && today <= s.endDate);
                  return todayCovered ? (
                    <button
                      type="button"
                      onClick={() => { setShowAddShiftForm(o => !o); setIsDateDropdownOpen(false); }}
                      title="新增值班區間"
                      className="ml-1.5 relative after:absolute after:-inset-1.5 flex items-center justify-center w-[22px] h-[22px] rounded-full border border-[var(--bar-btn-line)] text-slate-600 hover:bg-slate-100 shrink-0"
                    >
                      <Plus size={12} strokeWidth={2.25} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setShowAddShiftForm(o => !o); setIsDateDropdownOpen(false); }}
                      title="新增今日值班"
                      className="ml-1.5 relative after:absolute after:-inset-1.5 flex items-center justify-center w-[22px] h-[22px] rounded-full bg-amber-400 hover:bg-amber-500 text-white shadow-sm cursor-pointer shrink-0"
                    >
                      <span className="absolute inset-0 rounded-full bg-amber-400 animate-ping motion-reduce:animate-none opacity-60" />
                      <Plus size={12} className="stroke-[3] relative z-10" />
                    </button>
                  );
                })()}

                {/* Add shift popover form */}
                <AnimatePresence>
                  {showAddShiftForm && (
                    <motion.div {...anim.menu} className="absolute left-0 top-full mt-3 p-3 min-w-[200px] glass rounded-[22px] z-50">
                      <p className="text-xs font-semibold text-slate-500 mb-2">新增值班區間</p>
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-slate-400 w-8 shrink-0">開始</span>
                          <input
                            type="date"
                            value={addShiftStart}
                            onChange={e => setAddShiftStart(e.target.value)}
                            className="flex-1 text-xs border rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-slate-400 w-8 shrink-0">結束</span>
                          <input
                            type="date"
                            value={addShiftEnd}
                            min={addShiftStart}
                            onChange={e => setAddShiftEnd(e.target.value)}
                            className="flex-1 text-xs border rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                          />
                        </div>
                        {availableShifts.find(s => s.id === addShiftStart) && (
                          <p className="text-[11px] text-amber-600">此開始日期已存在</p>
                        )}
                        <button
                          type="button"
                          disabled={!addShiftStart || !addShiftEnd || !!availableShifts.find(s => s.id === addShiftStart)}
                          onClick={() => handleAddShift(addShiftStart, addShiftEnd)}
                          className="w-full py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg cursor-pointer"
                        >
                          建立值班
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              )}
              </div>
            </div>

            {/* DESKTOP: phone button inline in Row 1 */}
            {appMode === 'duty' && !isMobileSearchOpen && (
              <div className="hidden md:flex flex-1 items-center justify-center gap-2 px-1">
                <button
                  type="button"
                  id="quick-phone-add-trigger-desktop"
                  data-tour="phone"
                  onClick={() => { setShowQuickPhoneAdd(true); clearQp(); }}
                  className="flex items-center justify-center gap-2.5 btn-call rounded-full py-1 px-5"
                >
                  <PhoneCall size={14} className="shrink-0" />
                  <span className="text-sm font-medium tracking-[0.2em]">電話速記</span>
                </button>
                <label className="flex items-center gap-1.5 rounded-full border field px-3 py-1.5 focus-within:border-emerald-400">
                  <span className="text-xs text-slate-500 shrink-0">上線</span>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    data-autosave="live"
                    value={onlineNumber}
                    onChange={e => updateOnlineNumber(e.target.value)}
                    placeholder="號碼"
                    disabled={!selectedShiftId}
                    title="上線號碼"
                    className="w-40 text-sm font-medium tracking-wide bg-transparent focus:outline-hidden text-slate-800"
                  />
                </label>
              </div>
            )}

            {/* MOBILE: expanded search input */}
            {isMobileSearchOpen && (
              <div className="flex md:hidden flex-1 min-w-0 items-center gap-1.5 h-8 px-3 rounded-full border field">
                <Search size={13} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  autoComplete="off"
                  data-autosave="live"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋"
                  className="flex-1 text-sm bg-transparent focus:outline-hidden text-slate-800 min-w-0"
                  autoFocus
                />
              </div>
            )}

            {/* RIGHT */}
            <div className="flex items-center md:gap-1 shrink-0 ml-auto md:ml-0">
              {/* Desktop search */}
              <div className="hidden md:relative md:flex md:items-center md:mr-1">
                <Search size={13} className="absolute left-2.5 text-slate-400 pointer-events-none" />
                <input
                  id="search-input-box"
                  type="text"
                  autoComplete="off"
                  data-autosave="live"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋"
                  className="w-28 text-sm pl-8 pr-6 py-1.5 border focus:border-indigo-400 rounded-full focus:outline-hidden"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="absolute right-2 text-[11px] text-slate-400 hover:text-slate-600 top-1/2 -translate-y-1/2 cursor-pointer">✕</button>
                )}
              </div>

              {/* Mobile: search icon (collapsed) / X (expanded) */}
              {isMobileSearchOpen ? (
                <button
                  type="button"
                  onClick={() => { setIsMobileSearchOpen(false); setSearchQuery(''); }}
                  className="flex md:hidden w-8 h-8 items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-full cursor-pointer"
                >
                  <X size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsMobileSearchOpen(true)}
                  className="flex md:hidden w-8 h-8 items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-full cursor-pointer"
                >
                  <Search size={16} />
                </button>
              )}

              {/* Settings — hidden on mobile when search expanded */}
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                className={`w-8 h-8 items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-full cursor-pointer shrink-0 ${isMobileSearchOpen ? 'hidden md:flex' : 'flex'}`}
                title="設定"
                data-tour="settings"
              >
                <Settings size={16} />
              </button>

            </div>
          </div>

        </div>      {/* 📞護理師來電：萬用快速登記面板 (全螢幕加大版) */}
        <AnimatePresence>
          {showQuickPhoneAdd && (
            <div 
              id="panel-quick-phone-add"
              className="fixed inset-0 z-50 flex items-start justify-center pt-[calc(env(safe-area-inset-top)+1rem)] px-3 md:pt-8 md:px-6"
            >
              <motion.div {...anim.scrim} className="absolute inset-0 scrim" />
              <motion.div {...anim.drop} className="relative w-full max-w-4xl glass-modal rounded-2xl flex flex-col max-h-[92vh]">
                {/* Header: dispatch buttons left, continue+close right */}
                <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--glass-line)] shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={dispatchToPatient} className="flex items-center gap-1 px-2 py-1.5 whitespace-nowrap bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg cursor-pointer">
                      <Plus size={11} className="stroke-[3]" /><span>新病人</span>
                    </button>
                    <button type="button" onClick={dispatchToOrder} className="flex items-center gap-1 px-2 py-1.5 whitespace-nowrap bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg cursor-pointer">
                      <Plus size={11} className="stroke-[3]" /><span>醫囑</span>
                    </button>
                    <div className="relative">
                      <button type="button" onClick={openQpHandover} aria-haspopup="dialog" aria-expanded={qpHandoverOpen} className="flex items-center gap-1 px-2 py-1.5 whitespace-nowrap bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold rounded-lg cursor-pointer">
                        <Plus size={11} className="stroke-[3]" /><span>交班</span>
                      </button>
                      <AnimatePresence>
                        {qpHandoverOpen && (
                          <>
                            <div className="fixed -inset-[100vmax] z-10" onClick={() => setQpHandoverOpen(false)} /> {/* 玻璃視窗裡的 fixed 只對齊視窗，加大才蓋得到外面 */}
                            <motion.div {...anim.menu} role="dialog" aria-label="交班狀態" className="absolute -right-3 top-full mt-3 p-2 flex items-center gap-1.5 glass [--tone:color-mix(in_srgb,var(--surface)_94%,transparent)] rounded-full z-20">
                              {handoverStatus}
                              <button type="button" onClick={dispatchToHandover} aria-label="加入交班" title="加入交班" className="shrink-0 w-8 h-8 rounded-full grid place-items-center bg-rose-500 hover:bg-rose-600 text-white cursor-pointer">
                                <Check size={15} className="stroke-[3]" />
                              </button>
                            </motion.div>
                          </>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => { setShowQuickPhoneAdd(false); clearQp(); }}
                      className="text-slate-400 hover:text-slate-650 hover:bg-slate-100 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-lg font-bold"
                      title="關閉"
                    >
                      ✕
                    </button>
                  </div>
                </div>
  
                {/* Form Content Area */}
                <div className="p-4 md:p-6 flex flex-col gap-3 overflow-y-auto flex-grow">
                  {/* Row 1: compact Bed, Diagnosis, and Detail popup button */}
                  <div className="flex flex-wrap items-center gap-x-1.5 w-full">
                    <div className="w-[4.75rem] shrink-0 flex items-center field px-1.5 py-1.5 rounded-xl border">
                      <input
                        ref={qpBedRef}
                        required
                        type="text"
                        pattern="[0-9A-Za-z-]*"
                        inputMode="text"
                        value={qpBed}
                        onChange={(e) => {
                          const val = bedInputValue(e);
                          setQpBed(val);
                          setQpError('');
                          setHisBedHint(null);
                          checkAndAutofillQpBed(val);
                        }}
                        onKeyDown={(e) => handleKeyJump(e, qpDiagnosisRef)}
                        onCompositionEnd={(e) => { const val = formatBedInput(e.currentTarget.value); setQpBed(val); checkAndAutofillQpBed(val); }}
                        placeholder="床號*"
                        className="w-full text-center font-mono text-sm font-bold bg-transparent text-emerald-850 focus:outline-hidden"
                        title="床號 (必填)"
                      />
                    </div>
  
                    <div className="flex-1 min-w-0 flex items-center field px-2.5 py-1.5 rounded-xl border">
                      <input
                        ref={qpDiagnosisRef}
                        type="text"
                        value={qpDiagnosis}
                        onChange={(e) => setQpDiagnosis(e.target.value)}
                        onKeyDown={(e) => handleKeyJump(e, qpContentRef)}
                        placeholder="診斷 (主要診斷/病因)"
                        autoComplete="off"
                        className="w-full text-sm bg-transparent text-slate-800 focus:outline-hidden"
                        title="主要診斷/病因"
                      />
                    </div>
  
                    {renderDetailTrigger('qp', 'emerald')}
                  </div>
                  {bedFillOn && renderHisBedAssist(qpBed, qpName, setQpName, 'qp')}
  
                  {/* Row 2: Detail Content Input (交代之細節/項目) */}
                  <div className="relative flex flex-col gap-1.5 w-full">
                    <textarea
                      ref={qpContentRef}
                      required
                      rows={2}
                      value={qpContent}
                      onChange={(e) => {
                        setQpContent(e.target.value);
                        setQpError('');
                      }}
                      onKeyDown={(e) => handleTextAreaKeyDown(e, () => {
                        if (mobileTab === 'new') {
                          dispatchToPatient();
                        } else if (mobileTab === 'handovers') {
                          openQpHandover();
                        } else {
                          dispatchToOrder();
                        }
                      })}
                      placeholder="內容"
                      className="w-full text-sm text-slate-800 p-4 pr-10 border rounded-xl focus:outline-hidden focus:ring-4 focus:ring-emerald-100 placeholder-slate-400 font-bold resize-none"
                      title="交代細節/項目 (必填)"
                    />
                    <VoiceMicButton
                      className="absolute right-2.5 bottom-2.5"
                      onTranscript={(text) => { setQpContent(prev => prev.trim() ? `${prev.trim()}\n${text}` : text); setQpError(''); }}
                    />
                  </div>
  
                  {/* Merged: patient note (left) + orders at bed (right, with add) */}
                  {qpBed.trim() && (() => {
                    const bed = qpBed.trim().toUpperCase();
                    const patientForBed = newPatients.find(p => p.bed.trim().toUpperCase() === bed);
                    const bedOrders = generalOrders.filter(o => o.bed.trim().toUpperCase() === bed);
                    return (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-slate-400 font-medium">備註</span>
                          {patientForBed ? (
                            <textarea
                              data-autosave="live"
                              value={patientForBed.note}
                              onChange={e => updatePatient(patientForBed.id, { note: e.target.value })}
                              rows={3}
                              placeholder="備註..."
                              className="w-full text-xs text-slate-600 p-2.5 border rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-200 font-medium resize-none"
                            />
                          ) : (
                            <p className="text-xs text-slate-300 italic px-1">—</p>
                          )}
                        </div>
                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-slate-400 font-medium">醫囑</span>
                          <div className="flex flex-col gap-1">
                            {bedOrders.map(o => (
                              <OrderRow key={o.id} order={o} onToggle={() => updateOrder(o.id, { isCompleted: !o.isCompleted })} />
                            ))}
                            <div className="flex gap-1 mt-0.5">
                              <input
                                type="text"
                                value={inlineOrderText}
                                onChange={e => setInlineOrderText(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && inlineOrderText.trim()) { e.preventDefault(); addOrder({ id: `order-${Date.now()}`, bed, name: '', diagnosis: qpDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}}
                                placeholder="新增醫囑..."
                                className="flex-1 min-w-0 text-xs px-2 py-1 border rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-300"
                              />
                              <button
                                type="button"
                                disabled={!inlineOrderText.trim()}
                                onClick={() => { if (!inlineOrderText.trim()) return; addOrder({ id: `order-${Date.now()}`, bed, name: '', diagnosis: qpDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}
                                className="flex items-center justify-center w-6 h-6 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white rounded-lg shrink-0"
                              >
                                <Plus size={11} className="stroke-[3]" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
  
                  {qpError && (
                    <p className="shake text-xs text-rose-600 bg-rose-50 dark:bg-rose-150 px-3 py-2 rounded-lg flex items-center gap-1.5 border border-rose-100">
                      <AlertCircle size={14} />
                      {qpError}
                    </p>
                  )}
                </div>
  
              </motion.div>
            </div>
          )}
        </AnimatePresence>


        <div ref={bodyRef} className="flex-1 min-h-0 flex flex-col">
        {/* 手機：電話速記 */}
        <div className={`md:hidden shrink-0 mb-2 items-center gap-1.5 ${appMode === 'duty' ? 'flex' : 'hidden'}`}>
          <button
            type="button"
            id="quick-phone-add-trigger-mobile"
            data-tour="phone"
            onClick={() => { setShowQuickPhoneAdd(true); clearQp(); }}
            className="flex items-center justify-center gap-2.5 btn-call rounded-full h-9 px-4 flex-1 min-w-0"
          >
            <PhoneCall size={14} className="shrink-0" />
            <span className="text-sm font-medium tracking-[0.2em]">電話速記</span>
          </button>
          <label className="flex items-center gap-1 shrink-0 h-9 rounded-full border field px-3 focus-within:border-emerald-400">
            <span className="text-xs text-slate-500 shrink-0">上線</span>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              data-autosave="live"
              value={onlineNumber}
              onChange={e => updateOnlineNumber(e.target.value)}
              placeholder="號碼"
              disabled={!selectedShiftId}
              title="上線號碼"
              className="w-24 text-sm font-medium tracking-wide bg-transparent focus:outline-hidden text-slate-800"
            />
          </label>
        </div>

        {/* 病歷模式：跨值班的病歷號 / 標籤 / 紀錄 */}
        {appMode === 'charts' && (
          <ChartsTab records={chartRecords} onChange={setChartRecords} tags={chartTags} onTagsChange={setChartTags} search={searchQuery} isDarkMode={isDarkMode} />
        )}

        {/* 分頁和下方清單，外形由 FolderShape 一次畫完 */}
        <div
          id="dashboard-columns-grid"
          className={`folder w-full flex-1 min-h-0 flex-col md:rounded-b-xl ${appMode === 'duty' ? 'flex' : 'hidden'}`}
        >
          <FolderShape active={mobileTab} />
          <StatsBanner
            state={currentDutyState}
            activeTab={mobileTab}
            onTabChange={setMobileTab}
          />
          <div ref={panelsRef} className="flex-1 min-h-0 flex flex-col">
          {/* ================= COLUMN 1: 新病人 Checklist ================= */}
          <div
            id="panel-new-patients"
            className={`relative flex-1 min-h-0 flex flex-col gap-2 rounded-tr-xl md:rounded-b-xl px-2.5 pt-2.5 ${
              mobileTab !== 'new' ? 'hidden' : 'flex'
            }`}
          >
            {/* Top compact button row — pr-24 keeps items clear of the 新增 button */}
            <div className="flex items-center gap-2 h-7 pl-1 pr-24" id="panel-new-patients-top-action">
              {/* Group 1: sort */}
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setSortNewPatients('bed')}
                  className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortNewPatients === 'bed' ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-150' : 'text-slate-400 hover:text-slate-600'}`}
                  title="依床號排序"
                >
                  <Hash size={12} strokeWidth={2.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setSortNewPatients('user')}
                  className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortNewPatients === 'user' ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-150' : 'text-slate-400 hover:text-slate-600'}`}
                  title="依自訂順序排序"
                >
                  <UserIcon size={12} strokeWidth={2.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setSortNewPatients('time')}
                  className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortNewPatients === 'time' ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-150' : 'text-slate-400 hover:text-slate-600'}`}
                  title="依時間排序"
                >
                  <Clock size={12} strokeWidth={2.5} />
                </button>
              </div>
              {/* Divider */}
              <div className="w-px h-3.5 bg-slate-200 shrink-0" />
              {/* Group 2: hide completed */}
              <button
                type="button"
                onClick={() => setHideCompletedPatients(h => !h)}
                className={`flex items-center gap-1 h-6 px-1 rounded shrink-0 ${hideCompletedPatients ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-150' : 'text-slate-400 hover:text-slate-600'}`}
                title={hideCompletedPatients ? '顯示所有病患' : '隱藏已完成病患'}
              >
                {hideCompletedPatients
                  ? <EyeOff size={12} strokeWidth={2.5} />
                  : <Eye size={12} strokeWidth={2.5} />
                }
                <span className="text-xs font-semibold tabular-nums leading-none">
                  {newPatients.filter(p => p.orderDone && p.visited && p.chartDone).length}
                </span>
              </button>
              {/* Divider */}
              <div className="w-px h-3.5 bg-slate-200 shrink-0" />
              {/* Group 3: edit mode */}
              <button
                type="button"
                onClick={() => setIsPatientEditMode(m => !m)}
                className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${isPatientEditMode ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-150' : 'text-slate-400 hover:text-slate-600'}`}
                title={isPatientEditMode ? '結束編輯' : '編輯排序與刪除'}
              >
                <Pencil size={12} strokeWidth={2.5} />
              </button>
            </div>
            {/* Floating Overflow Add Button with dynamic hover scaling and layered drop-shadow */}
            <button
              type="button"
              id="btn-add-patient-top"
              data-tour="add"
              onClick={() => {
                setShowAddPatient(!showAddPatient);
              }}
              className="absolute top-2 right-2.5 z-20 h-8 px-3 rounded-full flex items-center justify-center gap-1 text-xs font-semibold bg-indigo-150/60 text-indigo-700 cursor-pointer hover:brightness-95"
              title="新增新病人"
            >
              <Plus size={14} className="stroke-[3]" /><span>新增</span>
            </button>

            {/* Inline Add Patient Form at the top (全螢幕加大版) */}
            <AnimatePresence>
              {showAddPatient && (
                <div 
                  id="inline-add-patient-form-modal"
                  className="fixed inset-0 z-50 flex items-start justify-center pt-[calc(env(safe-area-inset-top)+1rem)] px-3 md:pt-8 md:px-6"
                >
                  <motion.div {...anim.scrim} className="absolute inset-0 scrim" />
                  <motion.div {...anim.drop} className="relative w-full max-w-2xl glass-modal rounded-2xl flex flex-col max-h-[92vh]">
                    <form onSubmit={handleAddPatientSubmit} autoComplete="off" className="flex flex-col flex-grow overflow-hidden">
                      <div className="flex items-center justify-end gap-1.5 px-4 py-2 border-b border-[var(--glass-line)] shrink-0">
                        <FavoriteButton onClick={() => openFavPrompt(pBed, pDiagnosis, pNote, pMrn)} justSaved={favJustSaved} />
                        <button
                          type="button"
                          id="btn-import-patient-to-handover"
                          onClick={importPatientToHandover}
                          disabled={bedInHandover(pBed, pMrn)}
                          className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg shrink-0 mr-auto ${
                            bedInHandover(pBed, pMrn)
                              ? 'bg-rose-100 text-rose-400 cursor-default'
                              : 'bg-rose-500 hover:bg-rose-600 text-white cursor-pointer'
                          }`}
                          title={bedInHandover(pBed, pMrn) ? '此病患已在交班清單' : '匯入到交班清單'}
                        >
                          {bedInHandover(pBed, pMrn) ? <Check size={11} className="draw stroke-[3]" /> : <Plus size={11} className="stroke-[3]" />}
                          <span>{bedInHandover(pBed, pMrn) ? '已在交班' : '交班'}</span>
                        </button>
                        <button type="submit" className="w-8 h-8 rounded-full flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer" title="確認">
                          <Check size={15} className="stroke-[3]" />
                        </button>
                        <button type="button" onClick={closePatientModal} className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-lg font-bold" title="關閉">✕</button>
                      </div>
                      <div className="p-4 md:p-6 flex flex-col gap-3 overflow-y-auto flex-grow">
                        {/* Main elements fields: compact Bed, Diagnosis, and Detail popup button (no inline VS/MRN) */}
                        <div className="flex flex-wrap items-center gap-x-1.5 w-full">
                          <div className="w-[4.75rem] shrink-0 flex items-center field px-1.5 py-1.5 rounded-xl border">
                            <input
                              ref={pBedRef}
                              required
                              type="text"
                              pattern="[0-9A-Za-z-]*"
                              inputMode="text"
                              value={pBed}
                              onChange={(e) => {
                                const val = bedInputValue(e);
                                setPBed(val);
                                setPError('');
                                setHisBedHint(null);
                                checkAndAutofillBed(val, 'patient');
                              }}
                              onKeyDown={(e) => handleKeyJump(e, pDiagnosisRef)}
                              onCompositionEnd={(e) => { const val = formatBedInput(e.currentTarget.value); setPBed(val); checkAndAutofillBed(val, 'patient'); }}
                              placeholder="床號*"
                              className="w-full text-center font-mono text-sm font-bold bg-transparent text-indigo-850 focus:outline-hidden"
                              autoComplete="off"
                              title="床號 (必填)"
                            />
                          </div>
  
                          <div className="flex-1 min-w-0 flex items-center field px-2.5 py-1.5 rounded-xl border">
                            <input
                              ref={pDiagnosisRef}
                              type="text"
                              value={pDiagnosis}
                              onChange={(e) => setPDiagnosis(e.target.value)}
                              onKeyDown={(e) => handleKeyJump(e, pNoteRef)}
                              placeholder="主要診斷 / 病因"
                              className="w-full text-sm bg-transparent text-slate-800 focus:outline-hidden"
                              autoComplete="off"
                              title="主要診斷（問題清單多項時僅顯示第一項，完整內容請點右側詳情鈕）"
                            />
                          </div>
  
                          {renderDetailTrigger('patient', 'indigo')}
                        </div>
  
                        {bedFillOn && renderHisBedAssist(pBed, '', () => {}, 'patient')}
  
                        {/* Merged: note (left, always editable) + orders (right, with add) */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] text-slate-400 font-medium">備註</span>
                              <VoiceMicButton size={13} onTranscript={(text) => setPNote(prev => prev.trim() ? `${prev.trim()}\n${text}` : text)} />
                            </div>
                            <textarea
                              ref={pNoteRef}
                              rows={4}
                              value={pNote}
                              onChange={(e) => setPNote(e.target.value)}
                              onKeyDown={(e) => handleTextAreaKeyDown(e, () => {
                                handleAddPatientSubmit({ preventDefault: () => {} } as React.FormEvent);
                              })}
                              placeholder="備註..."
                              className="w-full text-xs text-slate-600 p-2.5 border rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-200 font-medium resize-none"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] text-slate-400 font-medium">醫囑</span>
                            <div className="flex flex-col gap-1">
                              {pBed.trim() && generalOrders.filter(o => o.bed.trim().toUpperCase() === pBed.trim().toUpperCase()).map(o => (
                                <OrderRow key={o.id} order={o} onToggle={() => updateOrder(o.id, { isCompleted: !o.isCompleted })} />
                              ))}
                              <div className="flex gap-1 mt-0.5">
                                <input
                                  type="text"
                                  value={inlineOrderText}
                                  onChange={e => setInlineOrderText(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter' && inlineOrderText.trim() && pBed.trim()) { e.preventDefault(); addOrder({ id: `order-${Date.now()}`, bed: pBed.trim().toUpperCase(), name: '', diagnosis: pDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}}
                                  placeholder="新增醫囑..."
                                  className="flex-1 min-w-0 text-xs px-2 py-1 border rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-300"
                                />
                                <button
                                  type="button"
                                  disabled={!pBed.trim() || !inlineOrderText.trim()}
                                  onClick={() => { if (!inlineOrderText.trim() || !pBed.trim()) return; addOrder({ id: `order-${Date.now()}`, bed: pBed.trim().toUpperCase(), name: '', diagnosis: pDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}
                                  className="flex items-center justify-center w-6 h-6 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white rounded-lg shrink-0"
                                >
                                  <Plus size={11} className="stroke-[3]" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
  
                        {pError && (
                          <p className="shake text-xs text-rose-600 bg-rose-50 dark:bg-rose-150 px-3 py-2 rounded-lg flex items-center gap-1.5 border border-rose-100">
                            <AlertCircle size={14} />
                            {pError}
                          </p>
                        )}
                      </div>
                    </form>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {/* Patients Checklist Content */}
            <SlideList data-turn className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain flex flex-col gap-2 *:shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]" id="column-new-patients-list">
              {filteredNew.length === 0 ? (
                <div className="my-auto py-12 text-center flex flex-col items-center justify-center text-slate-400">
                  <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center mb-2.5">
                    <Users size={18} className="text-slate-300" />
                  </div>
                  <p className="text-xs font-medium">尚無今日收治之新病人</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 max-w-[200px] leading-relaxed">
                    請點選右上角 [+ 新病人] 來進行追蹤。
                  </p>
                </div>
              ) : (
                filteredNew.map((p) => {
                  const tasksCompleted = [p.orderDone, p.visited, p.chartDone].filter(Boolean).length;
                  const allDone = tasksCompleted === 3;

                  return (
                    <div
                      key={p.id}
                      id={`compact-new-patient-${p.id}`}
                      draggable={isPatientEditMode}
                      onDragStart={isPatientEditMode ? (e) => { e.dataTransfer.effectAllowed = 'move'; setDragPatientId(p.id); } : undefined}
                      onDragOver={isPatientEditMode ? (e) => { e.preventDefault(); setDragOverPatientId(p.id); } : undefined}
                      onDragLeave={isPatientEditMode ? () => setDragOverPatientId(null) : undefined}
                      onDrop={isPatientEditMode ? (e) => {
                        e.preventDefault();
                        if (!dragPatientId || dragPatientId === p.id) { setDragOverPatientId(null); return; }
                        const ids = filteredNew.map(x => x.id);
                        const from = ids.indexOf(dragPatientId);
                        const to = ids.indexOf(p.id);
                        if (from === -1 || to === -1) { setDragOverPatientId(null); return; }
                        const next = [...ids];
                        next.splice(from, 1);
                        next.splice(to, 0, dragPatientId);
                        setUserPatientOrder(next);
                        setSortNewPatients('user');
                        setDragPatientId(null);
                        setDragOverPatientId(null);
                      } : undefined}
                      onClick={isPatientEditMode ? undefined : () => {
                        editFocusFieldRef.current = null;
                        setEditingPatientId(p.id);
                        setPBed(p.bed);
                        setPName(p.name || '');
                        setPMrn(p.mrn || '');
                        setPVs(p.vs || '');
                        setPDiagnosis(p.diagnosis);
                        setPProblems(p.problems || []);
                        setPNote(p.note || '');
                        setShowAddPatient(true);
                      }}
                      className={`border rounded-xl px-2.5 py-1.5 ${isPatientEditMode ? 'cursor-grab active:cursor-grabbing' : 'tap'} ${
                        dragOverPatientId === p.id ? 'border-indigo-400 bg-indigo-50/50 dark:bg-indigo-50' :
                        allDone
                          ? 'card-done grayscale hover:*:opacity-100 hover:grayscale-0'
                          : 'border-slate-150/80 bg-[var(--sheet)] hover:border-slate-200 hover:shadow-3xs'
                      }`}
                    >
                      {/* Compact bed, name, diagnosis, triggers, and action buttons in one line */}
                      <div className="transition-opacity flex items-center justify-between gap-1.5 w-full">
                        {/* Left: Bed, name, and diagnosis — grip inside so justify-between always has 2 items */}
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          {isPatientEditMode && (
                            <GripVertical size={14} className="text-slate-300 shrink-0" />
                          )}
                          {/* Bed tag — wrapper expands hit zone to prevent accidental card-click */}
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              editFocusFieldRef.current = 'bed';
                              setEditingPatientId(p.id);
                              setPBed(p.bed);
                              setPName(p.name || '');
                              setPMrn(p.mrn || '');
                              setPVs(p.vs || '');
                              setPDiagnosis(p.diagnosis);
                              setPProblems(p.problems || []);
                              setPNote(p.note || '');
                              setShowAddPatient(true);
                            }}
                            className="tap shrink-0 p-1.5 -m-1.5"
                          >
                            <span className="font-mono text-sm font-bold px-1.5 py-0.5 bg-indigo-150 text-indigo-700 border border-indigo-100/30 rounded-md hover:bg-indigo-100 dark:bg-indigo-150 dark:text-indigo-950 dark:border-indigo-300/40">
                              {renderBed(p.bed)}
                            </span>
                          </div>
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              editFocusFieldRef.current = 'diagnosis';
                              setEditingPatientId(p.id);
                              setPBed(p.bed);
                              setPName(p.name || '');
                              setPMrn(p.mrn || '');
                              setPVs(p.vs || '');
                              setPDiagnosis(p.diagnosis);
                              setPProblems(p.problems || []);
                              setPNote(p.note || '');
                              setShowAddPatient(true);
                            }}
                            className="tap text-sm text-slate-700 truncate font-medium leading-tight hover:text-slate-900"
                          >
                            {p.diagnosis}
                          </span>
                          {!!p.note?.trim() && (
                            <span
                              title={p.note}
                              onClick={(e) => { e.stopPropagation(); setInlineOrderText(''); setExpandedControlPatientId(expandedControlPatientId === p.id ? null : p.id); }}
                              className="tap shrink-0 text-[#a9bac9] hover:text-[#7f97ab] p-1 -m-1"
                            >
                              <FileText size={12} />
                            </span>
                          )}
                        </div>

                        {/* Right: morphing dot→pill buttons */}
                        <div data-tour="patient-dots" className="flex items-center shrink-0 ml-auto select-none min-w-[28px]">
                          {isPatientEditMode ? (
                            /* Edit mode: unique key prevents React from reusing circle button DOM nodes (avoids transition-all height animation jitter) */
                            <button
                              key="patient-edit-trash"
                              onClick={(e) => { e.stopPropagation(); setNewPatients((prev) => prev.filter((pItem) => pItem.id !== p.id)); }}
                              className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg shrink-0"
                              title="刪除"
                            >
                              <Trash2 size={13} />
                            </button>
                          ) : (
                            <>
                              {/* 平常是圓點，展開後變成可以按的文字膠囊 */}
                              {TASK_DOTS.map(({ key, label, dot, pill, text }) => {
                                const done = p[key], open = expandedControlPatientId === p.id;
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={!!done}
                                    title={label}
                                    onClick={(e) => { e.stopPropagation(); setNewPatients((prev) => prev.map((item) => item.id === p.id ? { ...item, [key]: !item[key] } : item)); }}
                                    className={`widen relative overflow-hidden flex items-center justify-center h-5 rounded-full border shrink-0 not-first:ml-1.5 ${open ? 'w-[38px]' : 'w-5'} ${open && !done ? pill : 'border-transparent'}`}
                                  >
                                    <span className={`absolute w-2.5 h-2.5 rounded-full transition ${done ? 'bg-slate-200' : dot} ${open ? 'opacity-0 scale-50' : ''}`} />
                                    <span className={`absolute text-xs font-semibold whitespace-nowrap transition ${done ? 'text-slate-300' : text} ${open ? '' : 'opacity-0 scale-75'}`}>{label}</span>
                                  </button>
                                );
                              })}
                              {/* Single toggle button: extends to card's right edge, vertical hit zone via card padding */}
                              <button
                                key="patient-dot-toggle"
                                onClick={(e) => { e.stopPropagation(); setInlineOrderText(''); setExpandedControlPatientId(expandedControlPatientId === p.id ? null : p.id); }}
                                className="group relative ml-0.5 -mr-2.5 pr-1 flex items-center justify-center rounded-r-xl shrink-0 self-stretch"
                                title={expandedControlPatientId === p.id ? '收起' : '展開 Toggle'}
                              >
                                <span className="relative w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 group-hover:text-slate-600 group-hover:bg-slate-100">
                                  <MoreVertical
                                    size={13}
                                    className={`absolute ${expandedControlPatientId === p.id ? 'opacity-0 scale-50 rotate-90' : 'opacity-100'}`}
                                  />
                                  <X
                                    size={12}
                                    className={`absolute ${expandedControlPatientId === p.id ? 'opacity-100' : 'opacity-0 scale-50 -rotate-90'}`}
                                  />
                                </span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <AnimatePresence initial={false}>
                      {expandedControlPatientId === p.id && (
                        <motion.div {...anim.fold} onClick={e => e.stopPropagation()}><div className="mt-2 pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] text-slate-400 font-medium">備註</span>
                            <textarea
                              data-autosave="live"
                              value={p.note || ''}
                              onChange={e => updatePatient(p.id, { note: e.target.value })}
                              rows={3}
                              placeholder="備註..."
                              className="w-full text-xs text-slate-600 p-2 border rounded-lg resize-none focus:outline-none focus:ring-1 focus:ring-slate-300"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] text-slate-400 font-medium">醫囑</span>
                            <div className="flex flex-col gap-1">
                              {generalOrders.filter(o => o.bed.toUpperCase() === p.bed.toUpperCase()).map(o => (
                                <OrderRow key={o.id} order={o} onToggle={() => updateOrder(o.id, { isCompleted: !o.isCompleted })} />
                              ))}
                              <div className="flex gap-1 mt-0.5">
                                <input
                                  type="text"
                                  value={inlineOrderText}
                                  onChange={e => setInlineOrderText(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter' && inlineOrderText.trim()) { e.preventDefault(); addOrder({ id: `order-${Date.now()}`, bed: p.bed, name: '', diagnosis: p.diagnosis, orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}}
                                  placeholder="新增醫囑..."
                                  className="flex-1 min-w-0 text-xs px-2 py-1 border rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-300"
                                />
                                <button
                                  type="button"
                                  onClick={e => { e.stopPropagation(); if (!inlineOrderText.trim()) return; addOrder({ id: `order-${Date.now()}`, bed: p.bed, name: '', diagnosis: p.diagnosis, orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}
                                  className="flex items-center justify-center w-6 h-6 bg-amber-500 hover:bg-amber-600 text-white rounded-lg shrink-0"
                                >
                                  <Plus size={11} className="stroke-[3]" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div></motion.div>
                      )}
                      </AnimatePresence>
                    </div>
                  );
                })
              )}
            </SlideList>
          </div>

          {/* ================= COLUMN 2: 一般醫囑開立 ================= */}
          <div
            id="panel-general-orders"
            className={`relative flex-1 min-h-0 flex flex-col gap-2 rounded-t-xl md:rounded-b-xl px-2.5 pt-2.5 ${
              mobileTab !== 'orders' ? 'hidden' : 'flex'
            }`}
          >
            {/* Top compact button row */}
            <div className="flex items-center gap-2 h-7 pl-1 pr-24" id="panel-general-orders-top-action">
              <div className="flex items-center gap-0.5">
                <button type="button" onClick={() => setSortOrders('bed')} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortOrders === 'bed' ? 'text-amber-500 bg-amber-50 dark:bg-amber-150' : 'text-slate-400 hover:text-slate-600'}`} title="依床號排序"><Hash size={12} strokeWidth={2.5} /></button>
                <button type="button" onClick={() => setSortOrders('user')} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortOrders === 'user' ? 'text-amber-500 bg-amber-50 dark:bg-amber-150' : 'text-slate-400 hover:text-slate-600'}`} title="依自訂順序排序"><UserIcon size={12} strokeWidth={2.5} /></button>
                <button type="button" onClick={() => setSortOrders('time')} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortOrders === 'time' ? 'text-amber-500 bg-amber-50 dark:bg-amber-150' : 'text-slate-400 hover:text-slate-600'}`} title="依時間排序"><Clock size={12} strokeWidth={2.5} /></button>
              </div>
              <div className="w-px h-3.5 bg-slate-200 shrink-0" />
              <button type="button" onClick={() => setHideCompletedOrders(h => !h)} className={`flex items-center gap-1 h-6 px-1 rounded shrink-0 ${hideCompletedOrders ? 'text-amber-500 bg-amber-50 dark:bg-amber-150' : 'text-slate-400 hover:text-slate-600'}`} title={hideCompletedOrders ? '顯示所有醫囑' : '隱藏已完成醫囑'}>
                {hideCompletedOrders ? <EyeOff size={12} strokeWidth={2.5} /> : <Eye size={12} strokeWidth={2.5} />}
                <span className="text-xs font-semibold tabular-nums leading-none">{generalOrders.filter(o => o.isCompleted).length}</span>
              </button>
              <div className="w-px h-3.5 bg-slate-200 shrink-0" />
              <button type="button" onClick={() => setIsOrderEditMode(m => !m)} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${isOrderEditMode ? 'text-amber-600 bg-amber-50 dark:bg-amber-150' : 'text-slate-400 hover:text-slate-600'}`} title={isOrderEditMode ? '結束編輯' : '編輯排序與刪除'}>
                <Pencil size={12} strokeWidth={2.5} />
              </button>
            </div>

            {/* Floating Overflow Add Button with dynamic hover scaling and layered drop-shadow */}
            <button
              type="button"
              id="btn-add-order-top"
              data-tour="add"
              onClick={() => {
                setShowAddOrder(!showAddOrder);
              }}
              className="absolute top-2 right-2.5 z-20 h-8 px-3 rounded-full flex items-center justify-center gap-1 text-xs font-semibold bg-amber-150/60 text-amber-700 cursor-pointer hover:brightness-95"
              title="新增醫囑"
            >
              <Plus size={14} className="stroke-[3]" /><span>新增</span>
            </button>

            {/* Inline Add Order Form at the top (全螢幕加大版) */}
            <AnimatePresence>
              {showAddOrder && (
                <div 
                  id="inline-add-order-form-modal"
                  className="fixed inset-0 z-50 flex items-start justify-center pt-[calc(env(safe-area-inset-top)+1rem)] px-3 md:pt-8 md:px-6"
                >
                  <motion.div {...anim.scrim} className="absolute inset-0 scrim" />
                  <motion.div {...anim.drop} className="relative w-full max-w-2xl glass-modal rounded-2xl flex flex-col max-h-[92vh]">
                    <form onSubmit={handleAddOrderSubmit} autoComplete="off" className="flex flex-col flex-grow overflow-hidden">
                      <div className="flex items-center justify-end gap-1.5 px-4 py-2 border-b border-[var(--glass-line)] shrink-0">
                        <FavoriteButton onClick={() => openFavPrompt(oBed, oDiagnosis, [oTask, oNote].filter(Boolean).join('\n'))} justSaved={favJustSaved} />
                        <button
                          type="button"
                          id="btn-import-order-to-handover"
                          onClick={importOrderToHandover}
                          disabled={bedInHandover(oBed)}
                          className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg shrink-0 mr-auto ${
                            bedInHandover(oBed)
                              ? 'bg-rose-100 text-rose-400 cursor-default'
                              : 'bg-rose-500 hover:bg-rose-600 text-white cursor-pointer'
                          }`}
                          title={bedInHandover(oBed) ? '此床號已在交班清單' : '匯入到交班清單'}
                        >
                          {bedInHandover(oBed) ? <Check size={11} className="draw stroke-[3]" /> : <Plus size={11} className="stroke-[3]" />}
                          <span>{bedInHandover(oBed) ? '已在交班' : '交班'}</span>
                        </button>
                        <button type="submit" className="w-8 h-8 rounded-full flex items-center justify-center bg-amber-500 hover:bg-amber-600 text-white cursor-pointer" title="確認">
                          <Check size={15} className="stroke-[3]" />
                        </button>
                        <button type="button" onClick={closeOrderModal} className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-lg font-bold" title="關閉">✕</button>
                      </div>
                      <div className="p-4 md:p-6 flex flex-col gap-3 overflow-y-auto flex-grow">
                        {/* compact Bed, Diagnosis, and Detail popup button */}
                        <div className="flex flex-wrap items-center gap-x-1.5 w-full">
                          <div className="w-[4.75rem] shrink-0 flex items-center field px-1.5 py-1.5 rounded-xl border">
                            <input
                              ref={oBedRef}
                              required
                              type="text"
                              pattern="[0-9A-Za-z-]*"
                              inputMode="text"
                              value={oBed}
                              onChange={(e) => {
                                const val = bedInputValue(e);
                                setOBed(val);
                                setOError('');
                                setHisBedHint(null);
                                checkAndAutofillBed(val, 'order');
                              }}
                              onKeyDown={(e) => handleKeyJump(e, oDiagnosisRef)}
                              onCompositionEnd={(e) => { const val = formatBedInput(e.currentTarget.value); setOBed(val); checkAndAutofillBed(val, 'order'); }}
                              placeholder="床號*"
                              className="w-full text-center font-mono text-sm font-bold bg-transparent text-amber-850 focus:outline-hidden animate-pulse-once"
                              autoComplete="off"
                              title="床號 (必填)"
                            />
                          </div>
  
                          <div className="flex-1 min-w-0 flex items-center field px-2.5 py-1.5 rounded-xl border">
                            <input
                              ref={oDiagnosisRef}
                              type="text"
                              value={oDiagnosis}
                              onChange={(e) => setODiagnosis(e.target.value)}
                              onKeyDown={(e) => handleKeyJump(e, oTaskRef)}
                              placeholder="主要診斷 / 病因"
                              className="w-full text-sm bg-transparent text-slate-800 focus:outline-hidden"
                              autoComplete="off"
                              title="主要診斷"
                            />
                          </div>
  
                          {renderDetailTrigger('order', 'amber')}
                        </div>
                        {bedFillOn && renderHisBedAssist(oBed, oName, setOName, 'order')}
  
                        {/* Task Detail (內容) */}
                        <div className="relative flex flex-col gap-1.5 w-full">
                          <textarea
                            ref={oTaskRef}
                            required
                            rows={2}
                            value={oTask}
                            onChange={(e) => {
                              setOTask(e.target.value);
                              setOError('');
                            }}
                            onKeyDown={(e) => handleTextAreaKeyDown(e, () => {
                              handleAddOrderSubmit({ preventDefault: () => {} } as React.FormEvent);
                            })}
                            placeholder="內容"
                            className="w-full text-sm text-slate-800 p-4 pr-10 border rounded-xl focus:outline-hidden focus:ring-4 focus:ring-amber-100 placeholder-slate-400 font-bold resize-none"
                            title="醫囑內容 (必填)"
                          />
                          <VoiceMicButton
                            className="absolute right-2.5 bottom-2.5"
                            onTranscript={(text) => { setOTask(prev => prev.trim() ? `${prev.trim()}\n${text}` : text); setOError(''); }}
                          />
                        </div>
  
                        {/* Merged: oNote (left) + orders at bed (right, with add) */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] text-slate-400 font-medium">備註</span>
                              <VoiceMicButton size={13} onTranscript={(text) => setONote(prev => prev.trim() ? `${prev.trim()}\n${text}` : text)} />
                            </div>
                            <textarea
                              rows={3}
                              value={oNote}
                              onChange={e => setONote(e.target.value)}
                              placeholder="備註..."
                              className="w-full text-xs text-slate-600 p-2.5 border rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-200 font-medium resize-none"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] text-slate-400 font-medium">醫囑</span>
                            <div className="flex flex-col gap-1">
                              {oBed.trim() && generalOrders.filter(o => o.bed.trim().toUpperCase() === oBed.trim().toUpperCase()).map(o => (
                                <OrderRow key={o.id} order={o} onToggle={() => updateOrder(o.id, { isCompleted: !o.isCompleted })} />
                              ))}
                              <div className="flex gap-1 mt-0.5">
                                <input
                                  type="text"
                                  value={inlineOrderText}
                                  onChange={e => setInlineOrderText(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter' && inlineOrderText.trim() && oBed.trim()) { e.preventDefault(); addOrder({ id: `order-${Date.now()}`, bed: oBed.trim().toUpperCase(), name: '', diagnosis: oDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}}
                                  placeholder="新增醫囑..."
                                  className="flex-1 min-w-0 text-xs px-2 py-1 border rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-300"
                                />
                                <button
                                  type="button"
                                  disabled={!oBed.trim() || !inlineOrderText.trim()}
                                  onClick={() => { if (!inlineOrderText.trim() || !oBed.trim()) return; addOrder({ id: `order-${Date.now()}`, bed: oBed.trim().toUpperCase(), name: '', diagnosis: oDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}
                                  className="flex items-center justify-center w-6 h-6 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white rounded-lg shrink-0"
                                >
                                  <Plus size={11} className="stroke-[3]" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
  
                        {/* Priority and Nurse name fields removed by request */}
  
                        {oError && (
                          <p className="shake text-xs text-rose-600 bg-rose-50 dark:bg-rose-150 px-3 py-2 rounded-lg flex items-center gap-1.5 border border-rose-100">
                            <AlertCircle size={14} />
                            {oError}
                          </p>
                        )}
                      </div>
                    </form>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>



            {/* Orders Checklist list */}
            <SlideList data-turn className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain flex flex-col gap-2 *:shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]" id="column-general-orders-list">
              {filteredOrders.length === 0 ? (
                <div className="my-auto py-12 text-center flex flex-col items-center justify-center text-slate-400">
                  <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center mb-2.5">
                    <ListTodo size={18} className="text-slate-300" />
                  </div>
                  <p className="text-xs font-medium">尚無此分類下之醫囑</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 max-w-[200px] leading-relaxed">
                    請使用右上方 [+ 加開醫囑] 按鈕。
                  </p>
                </div>
              ) : (
                filteredOrders.map((o) => {
                  return (
                    <div
                      key={o.id}
                      id={`compact-order-card-${o.id}`}
                      draggable={isOrderEditMode}
                      onDragStart={isOrderEditMode ? (e) => { e.dataTransfer.effectAllowed = 'move'; setDragOrderId(o.id); } : undefined}
                      onDragOver={isOrderEditMode ? (e) => { e.preventDefault(); setDragOverOrderId(o.id); } : undefined}
                      onDragLeave={isOrderEditMode ? () => setDragOverOrderId(null) : undefined}
                      onDrop={isOrderEditMode ? (e) => {
                        e.preventDefault();
                        if (!dragOrderId || dragOrderId === o.id) { setDragOverOrderId(null); return; }
                        const ids = filteredOrders.map(x => x.id);
                        const from = ids.indexOf(dragOrderId); const to = ids.indexOf(o.id);
                        if (from === -1 || to === -1) { setDragOverOrderId(null); return; }
                        const next = [...ids]; next.splice(from, 1); next.splice(to, 0, dragOrderId);
                        setUserOrdersOrder(next); setSortOrders('user');
                        setDragOrderId(null); setDragOverOrderId(null);
                      } : undefined}
                      onClick={isOrderEditMode ? undefined : () => {
                        oEditFocusFieldRef.current = null;
                        setEditingOrderId(o.id); setOBed(o.bed); setOName(o.name && o.name !== '不具名' ? o.name : ''); setOMrn(o.mrn || ''); setOVs(o.vs || ''); setOProblems(o.problems || []);
                        setOTask(o.orderTask); setODiagnosis(o.diagnosis || '');
                        setONote(o.note || '');
                        setOPriority(o.priority || 'normal'); setShowAddOrder(true);
                      }}
                      className={`border rounded-xl px-2.5 py-2 flex items-center gap-2 ${isOrderEditMode ? 'cursor-grab active:cursor-grabbing' : 'tap'} ${
                        dragOverOrderId === o.id ? 'border-amber-400 bg-amber-50/50 dark:bg-amber-50' :
                        o.isCompleted
                          ? 'card-done'
                          : 'border-slate-150/80 bg-[var(--sheet)] hover:border-slate-200 shadow-3xs'
                      }`}
                    >
                      {/* Edit mode grip */}
                      {isOrderEditMode && <GripVertical size={14} className="text-slate-300 shrink-0 -ml-0.5" />}
                      {/* Content flow */}
                      <div className="transition-opacity flex-grow min-w-0 flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                oEditFocusFieldRef.current = 'bed';
                                setEditingOrderId(o.id); setOBed(o.bed); setOName(o.name && o.name !== '不具名' ? o.name : ''); setOMrn(o.mrn || ''); setOVs(o.vs || ''); setOProblems(o.problems || []);
                                setOTask(o.orderTask); setODiagnosis(o.diagnosis || '');
                                setONote(o.note || '');
                                setOPriority(o.priority || 'normal'); setShowAddOrder(true);
                              }}
                              className="tap font-mono text-sm font-bold px-1.5 py-0.5 bg-amber-150 text-amber-800 border border-amber-100/30 rounded-md shrink-0 hover:bg-amber-100 dark:bg-amber-150 dark:text-amber-950 dark:border-amber-300/40"
                            >
                              {renderBed(o.bed)}
                            </span>
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                oEditFocusFieldRef.current = 'task';
                                setEditingOrderId(o.id); setOBed(o.bed); setOName(o.name && o.name !== '不具名' ? o.name : ''); setOMrn(o.mrn || ''); setOVs(o.vs || ''); setOProblems(o.problems || []);
                                setOTask(o.orderTask); setODiagnosis(o.diagnosis || '');
                                setONote(o.note || '');
                                setOPriority(o.priority || 'normal'); setShowAddOrder(true);
                              }}
                              className={`tap strike text-sm font-semibold leading-relaxed truncate hover:opacity-70 ${o.isCompleted ? 'done text-slate-400 font-normal' : 'text-amber-950 font-bold'}`}
                            >
                              {o.orderTask}
                            </span>
                          </div>
                          {isOrderEditMode && (
                            <button
                              id={`del-o-btn-${o.id}`}
                              onClick={(e) => { e.stopPropagation(); setGeneralOrders((prev) => prev.filter((item) => item.id !== o.id)); }}
                              className="text-slate-300 hover:text-rose-500 p-0.5 rounded shrink-0"
                              title="刪除"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                      {/* Interactive compact checkbox — wrapper expands hit zone to prevent accidental edit trigger */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="transition-opacity flex-shrink-0 flex items-center justify-center p-2 -m-2"
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={o.isCompleted}
                          aria-label="完成"
                          id={`order-checkbox-tgl-${o.id}`}
                          onClick={() => {
                            setGeneralOrders((prev) =>
                              prev.map((item) => item.id === o.id ? { ...item, isCompleted: !item.isCompleted } : item)
                            );
                          }}
                          className={`w-4 h-4 rounded flex items-center justify-center border cursor-pointer ${
                            o.isCompleted
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-3xs'
                              : 'border-slate-305 hover:border-slate-400 bg-white shadow-3xs'
                          }`}
                        >
                          <Check size={8} className="check stroke-[3]" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </SlideList>
          </div>

          {/* ================= COLUMN 3: 交班病人特別關注 ================= */}
          <div
            id="panel-handovers"
            className={`relative flex-1 min-h-0 flex flex-col gap-2 rounded-tl-xl md:rounded-b-xl px-2.5 pt-2.5 ${
              mobileTab !== 'handovers' ? 'hidden' : 'flex'
            }`}
          >
            {/* Top compact button row */}
            <div className="flex items-center gap-2 h-7 pl-1 pr-24" id="panel-handovers-top-action">
              <div className="flex items-center gap-0.5">
                <button type="button" onClick={() => setSortHandovers('bed')} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortHandovers === 'bed' ? 'text-rose-500 bg-rose-50 dark:bg-rose-150' : 'text-slate-400 hover:text-slate-600'}`} title="依床號排序"><Hash size={12} strokeWidth={2.5} /></button>
                <button type="button" onClick={() => setSortHandovers('user')} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortHandovers === 'user' ? 'text-rose-500 bg-rose-50 dark:bg-rose-150' : 'text-slate-400 hover:text-slate-600'}`} title="依自訂順序排序"><UserIcon size={12} strokeWidth={2.5} /></button>
                <button type="button" onClick={() => setSortHandovers('time')} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${sortHandovers === 'time' ? 'text-rose-500 bg-rose-50 dark:bg-rose-150' : 'text-slate-400 hover:text-slate-600'}`} title="依時間排序"><Clock size={12} strokeWidth={2.5} /></button>
              </div>
              <div className="w-px h-3.5 bg-slate-200 shrink-0" />
              <button type="button" onClick={() => setHideHandledHandovers(h => !h)} className={`flex items-center gap-1 h-6 px-1 rounded shrink-0 ${hideHandledHandovers ? 'text-rose-500 bg-rose-50 dark:bg-rose-150' : 'text-slate-400 hover:text-slate-600'}`} title={hideHandledHandovers ? '顯示所有交班' : '隱藏已交班'}>
                {hideHandledHandovers ? <EyeOff size={12} strokeWidth={2.5} /> : <Eye size={12} strokeWidth={2.5} />}
                <span className="text-xs font-semibold tabular-nums leading-none">{handoverPatients.filter(h => h.isHandedOver).length}</span>
              </button>
              <div className="w-px h-3.5 bg-slate-200 shrink-0" />
              <button type="button" onClick={() => setIsHandoverEditMode(m => !m)} className={`flex items-center justify-center w-6 h-6 rounded shrink-0 ${isHandoverEditMode ? 'text-rose-600 bg-rose-50 dark:bg-rose-150' : 'text-slate-400 hover:text-slate-600'}`} title={isHandoverEditMode ? '結束編輯' : '編輯排序與刪除'}>
                <Pencil size={12} strokeWidth={2.5} />
              </button>
            </div>
            {/* Floating Overflow Add Button with dynamic hover scaling and layered drop-shadow */}
            <button
              type="button"
              id="btn-add-handover-top"
              data-tour="add"
              onClick={() => {
                setShowAddHandover(!showAddHandover);
              }}
              className="absolute top-2 right-2.5 z-20 h-8 px-3 rounded-full flex items-center justify-center gap-1 text-xs font-semibold bg-rose-150/60 text-rose-700 cursor-pointer hover:brightness-95"
              title="新增交班"
            >
              <Plus size={14} className="stroke-[3]" /><span>新增</span>
            </button>

            <AnimatePresence>
              {showAddHandover && (
                <div 
                  id="inline-add-handover-form-modal"
                  className="fixed inset-0 z-50 flex items-start justify-center pt-[calc(env(safe-area-inset-top)+1rem)] px-3 md:pt-8 md:px-6"
                >
                  <motion.div {...anim.scrim} className="absolute inset-0 scrim" />
                  <motion.div {...anim.drop} className="relative w-full max-w-2xl glass-modal rounded-2xl flex flex-col max-h-[92vh]">
                    <form onSubmit={handleAddHandoverSubmit} autoComplete="off" className="flex flex-col flex-grow overflow-hidden">
                      <div className="flex items-center justify-end gap-1.5 px-4 py-2 border-b border-[var(--glass-line)] shrink-0">
                        <FavoriteButton onClick={() => openFavPrompt(hBed, hDiagnosis, hNote)} justSaved={favJustSaved} />
                        <div className="mx-auto flex items-center gap-1.5">
                          {handoverStatus}
                        </div>
                        <button type="submit" className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center bg-rose-500 hover:bg-rose-600 text-white cursor-pointer" title="確認">
                          <Check size={15} className="stroke-[3]" />
                        </button>
                        <button type="button" onClick={closeHandoverModal} className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-lg font-bold" title="關閉">✕</button>
                      </div>
                      <div className="p-4 md:p-6 flex flex-col gap-3 overflow-y-auto flex-grow">
                        {/* compact Bed, Diagnosis, and Detail popup button */}
                        <div className="flex flex-wrap items-center gap-x-1.5 w-full">
                          <div className="w-[4.75rem] shrink-0 flex items-center field px-1.5 py-1.5 rounded-xl border">
                            <input
                              ref={hBedRef}
                              required
                              type="text"
                              pattern="[0-9A-Za-z-]*"
                              inputMode="text"
                              value={hBed}
                              onChange={(e) => {
                                const val = bedInputValue(e);
                                setHBed(val);
                                setHError('');
                                setHisBedHint(null);
                                checkAndAutofillBed(val, 'handover');
                              }}
                              onKeyDown={(e) => handleKeyJump(e, hDiagnosisRef)}
                              onCompositionEnd={(e) => { const val = formatBedInput(e.currentTarget.value); setHBed(val); checkAndAutofillBed(val, 'handover'); }}
                              placeholder="床號*"
                              className="w-full text-center font-mono text-sm font-bold bg-transparent text-rose-850 focus:outline-hidden"
                              autoComplete="off"
                              title="床號 (必填)"
                            />
                          </div>
  
                          <div className="flex-1 min-w-0 flex items-center field px-2.5 py-1.5 rounded-xl border">
                            <input
                              ref={hDiagnosisRef}
                              type="text"
                              value={hDiagnosis}
                              onChange={(e) => setHDiagnosis(e.target.value)}
                              onKeyDown={(e) => handleKeyJump(e, hNoteRef)}
                              placeholder="主要診斷 / 病因"
                              className="w-full text-sm bg-transparent text-slate-800 focus:outline-hidden"
                              autoComplete="off"
                              title="主要診斷"
                            />
                          </div>
  
                          {renderDetailTrigger('handover', 'rose')}
                        </div>
                        {bedFillOn && renderHisBedAssist(hBed, hName, setHName, 'handover')}
  
                        {/* Merged: hNote (left) + orders at bed (right, with add) */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] text-slate-400 font-medium">備註</span>
                              <VoiceMicButton size={13} onTranscript={(text) => setHNote(prev => prev.trim() ? `${prev.trim()}\n${text}` : text)} />
                            </div>
                            <textarea
                              ref={hNoteRef}
                              rows={3}
                              value={hNote}
                              onChange={e => setHNote(e.target.value)}
                              onKeyDown={(e) => handleTextAreaKeyDown(e, () => {
                                handleAddHandoverSubmit({ preventDefault: () => {} } as React.FormEvent);
                              })}
                              placeholder="備註..."
                              className="w-full text-xs text-slate-600 p-2.5 border rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-200 font-medium resize-none"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] text-slate-400 font-medium">醫囑</span>
                            <div className="flex flex-col gap-1">
                              {hBed.trim() && generalOrders.filter(o => o.bed.trim().toUpperCase() === hBed.trim().toUpperCase()).map(o => (
                                <OrderRow key={o.id} order={o} onToggle={() => updateOrder(o.id, { isCompleted: !o.isCompleted })} />
                              ))}
                              <div className="flex gap-1 mt-0.5">
                                <input
                                  type="text"
                                  value={inlineOrderText}
                                  onChange={e => setInlineOrderText(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter' && inlineOrderText.trim() && hBed.trim()) { e.preventDefault(); addOrder({ id: `order-${Date.now()}`, bed: hBed.trim().toUpperCase(), name: '', diagnosis: hDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}}
                                  placeholder="新增醫囑..."
                                  className="flex-1 min-w-0 text-xs px-2 py-1 border rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-300"
                                />
                                <button
                                  type="button"
                                  disabled={!hBed.trim() || !inlineOrderText.trim()}
                                  onClick={() => { if (!inlineOrderText.trim() || !hBed.trim()) return; addOrder({ id: `order-${Date.now()}`, bed: hBed.trim().toUpperCase(), name: '', diagnosis: hDiagnosis.trim(), orderTask: inlineOrderText.trim(), note: '', isCompleted: false, priority: 'normal', createdAt: new Date().toISOString() }); setInlineOrderText(''); }}
                                  className="flex items-center justify-center w-6 h-6 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white rounded-lg shrink-0"
                                >
                                  <Plus size={11} className="stroke-[3]" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
  
                        {hError && (
                          <p className="shake text-xs text-rose-600 bg-rose-50 dark:bg-rose-150 px-3 py-2 rounded-lg flex items-center gap-1.5 border border-rose-100">
                            <AlertCircle size={14} />
                            {hError}
                          </p>
                        )}
                      </div>
                    </form>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>



            {/* List Handovers cards */}
            <SlideList data-turn className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain flex flex-col gap-2 *:shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]" id="column-handovers-list">
              {filteredHandovers.length === 0 ? (
                <div className="my-auto py-12 text-center flex flex-col items-center justify-center text-slate-400">
                  <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center mb-2.5">
                    <Clipboard size={18} className="text-slate-300" />
                  </div>
                  <p className="text-xs font-medium">尚無交班之病人</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 max-w-[200px] leading-relaxed">
                    請點選 [+ 加入關注] 鈕。
                  </p>
                </div>
              ) : (
                filteredHandovers.map((h) => {
                  const critical = h.status === 'critical';
                  const unstable = h.status === 'unstable';

                  return (
                    <div
                      key={h.id}
                      id={`compact-handover-card-${h.id}`}
                      draggable={isHandoverEditMode}
                      onDragStart={isHandoverEditMode ? (e) => { e.dataTransfer.effectAllowed = 'move'; setDragHandoverId(h.id); } : undefined}
                      onDragOver={isHandoverEditMode ? (e) => { e.preventDefault(); setDragOverHandoverId(h.id); } : undefined}
                      onDragLeave={isHandoverEditMode ? () => setDragOverHandoverId(null) : undefined}
                      onDrop={isHandoverEditMode ? (e) => {
                        e.preventDefault();
                        if (!dragHandoverId || dragHandoverId === h.id) { setDragOverHandoverId(null); return; }
                        const ids = filteredHandovers.map(x => x.id);
                        const from = ids.indexOf(dragHandoverId); const to = ids.indexOf(h.id);
                        if (from === -1 || to === -1) { setDragOverHandoverId(null); return; }
                        const next = [...ids]; next.splice(from, 1); next.splice(to, 0, dragHandoverId);
                        setUserHandoversOrder(next); setSortHandovers('user');
                        setDragHandoverId(null); setDragOverHandoverId(null);
                      } : undefined}
                      onClick={isHandoverEditMode ? undefined : () => {
                        hEditFocusFieldRef.current = null;
                        setEditingHandoverId(h.id); setHBed(h.bed); setHName(h.name && h.name !== '不具名' ? h.name : ''); setHMrn(h.mrn || ''); setHVs(h.vs || ''); setHProblems(h.problems || []);
                        setHDiagnosis(h.diagnosis || '');
                        setHNote([h.attentionPoints, h.note].filter(Boolean).join('\n')); setHStatus(h.status); setHConsult(!!h.isConsult); setShowAddHandover(true);
                      }}
                      className={`border rounded-xl px-2.5 py-2 flex items-start gap-2 ${isHandoverEditMode ? 'cursor-grab active:cursor-grabbing' : 'tap'} ${
                        dragOverHandoverId === h.id ? 'border-rose-400 bg-rose-50/50 dark:bg-rose-50' :
                        h.isHandedOver ? 'card-done grayscale hover:*:opacity-100 hover:grayscale-0' :
                        h.isConsult ? 'border-violet-300 bg-violet-100/40 dark:bg-violet-100 shadow-3xs' :
                        critical
                          ? 'border-rose-200 bg-rose-50/25 dark:bg-rose-50 shadow-3xs'
                          : 'border-slate-150 bg-[var(--sheet)] hover:border-slate-200 shadow-3xs'
                      }`}
                    >
                      {/* Edit mode grip */}
                      {isHandoverEditMode && <GripVertical size={14} className="text-slate-300 shrink-0 mt-0.5" />}
                      {/* Content flow */}
                      <div className="transition-opacity flex-grow min-w-0 flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-1 flex-wrap">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                hEditFocusFieldRef.current = 'bed';
                                setEditingHandoverId(h.id); setHBed(h.bed); setHName(h.name && h.name !== '不具名' ? h.name : ''); setHMrn(h.mrn || ''); setHVs(h.vs || ''); setHProblems(h.problems || []);
                                setHDiagnosis(h.diagnosis || '');
                                setHNote([h.attentionPoints, h.note].filter(Boolean).join('\n')); setHStatus(h.status); setHConsult(!!h.isConsult); setShowAddHandover(true);
                              }}
                              className={`tap font-mono text-sm font-bold px-1.5 py-0.5 rounded-md border shrink-0 hover:opacity-80 ${
                                critical ? 'bg-rose-150 text-rose-800 border-rose-200 dark:bg-rose-150 dark:text-rose-950 dark:border-rose-300/40'
                                  : unstable ? 'bg-amber-150 text-amber-700/90 border-amber-100 dark:bg-amber-150 dark:text-amber-950 dark:border-amber-300/30'
                                  : 'bg-emerald-150 text-emerald-700/90 border-emerald-100 dark:bg-emerald-150 dark:text-emerald-950 dark:border-emerald-300/30'
                              }`}
                            >
                              {renderBed(h.bed)}
                            </span>
                            {h.name && h.name !== '不具名' && (
                              <span className="font-bold text-sm text-slate-850 shrink-0">{h.name}</span>
                            )}
                            {h.diagnosis && h.diagnosis !== '無' && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  hEditFocusFieldRef.current = 'diagnosis';
                                  setEditingHandoverId(h.id); setHBed(h.bed); setHName(h.name && h.name !== '不具名' ? h.name : ''); setHMrn(h.mrn || ''); setHVs(h.vs || ''); setHProblems(h.problems || []);
                                  setHDiagnosis(h.diagnosis || '');
                                  setHNote([h.attentionPoints, h.note].filter(Boolean).join('\n')); setHStatus(h.status); setHConsult(!!h.isConsult); setShowAddHandover(true);
                                }}
                                className="tap text-sm font-semibold leading-relaxed truncate text-slate-900 hover:opacity-70"
                              >
                                {h.diagnosis}
                              </span>
                            )}
                          </div>

                          {isHandoverEditMode && (
                            <button
                              id={`del-h-btn-${h.id}`}
                              onClick={(e) => { e.stopPropagation(); setHandoverPatients((prev) => prev.filter((item) => item.id !== h.id)); }}
                              className="text-slate-300 hover:text-rose-500 p-0.5 rounded shrink-0"
                              title="刪除"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>

                        {/* Secondary details context */}
                        {(h.attentionPoints || h.note) && (
                          <div className="text-xs text-slate-500 leading-normal flex items-start gap-1.5">
                            {h.attentionPoints && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  hEditFocusFieldRef.current = 'note';
                                  setEditingHandoverId(h.id); setHBed(h.bed); setHName(h.name && h.name !== '不具名' ? h.name : ''); setHMrn(h.mrn || ''); setHVs(h.vs || ''); setHProblems(h.problems || []);
                                  setHDiagnosis(h.diagnosis || '');
                                  setHNote([h.attentionPoints, h.note].filter(Boolean).join('\n')); setHStatus(h.status); setHConsult(!!h.isConsult); setShowAddHandover(true);
                                }}
                                className="tap truncate hover:opacity-70"
                              >
                                {h.attentionPoints}
                              </span>
                            )}
                            {h.note && (
                              <span className="truncate text-slate-600">{h.note}</span>
                            )}
                          </div>
                        )}
                      </div>
                      {/* Handed-over check */}
                      {!isHandoverEditMode && (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={h.isHandedOver}
                          id={`compact-handover-done-btn-${h.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setHandoverPatients((prev) =>
                              prev.map((item) => item.id === h.id ? { ...item, isHandedOver: !item.isHandedOver } : item)
                            );
                          }}
                          className={`shrink-0 mt-0.5 w-[18px] h-[18px] rounded-md border flex items-center justify-center cursor-pointer ${
                            h.isHandedOver
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-300 hover:border-emerald-400'
                          }`}
                          title={h.isHandedOver ? '取消已交班標記' : '標記已交班'}
                        >
                          <Check size={11} className="check stroke-[3]" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </SlideList>
          </div>
          </div>

        </div>
        </div>
      </main>
    </div>
    </>
  );
}
