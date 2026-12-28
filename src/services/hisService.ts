/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WARDS, wardOf } from '../utils';

const HIS_ROLE_KEY = 'ds_his_role';
const HIS_PIN_KEY = 'ds_his_pin';
const HIS_SKIP_KEY = 'ds_his_skip'; // 按過「略過」，不再主動問 PIN

/** PIN 和身分：勾了「記住」存 localStorage，沒勾只留到關掉這個分頁 */
const readAccess = (key: string) => sessionStorage.getItem(key) ?? localStorage.getItem(key) ?? '';
let accessSeq = 0; // 登出或又確認了一次就加一；還在路上的舊確認回來時不能再寫入
export const forgetHisPin = () => {
  accessSeq++;
  [HIS_PIN_KEY, HIS_ROLE_KEY].forEach(k => { sessionStorage.removeItem(k); localStorage.removeItem(k); });
};
export const isHisPinKept = () => !!localStorage.getItem(HIS_PIN_KEY);
export const skipHisPin = () => localStorage.setItem(HIS_SKIP_KEY, '1');
/** 這台裝置還不知道身分，也沒按過略過：開啟時要先問 PIN */
export const needsHisPin = () => !getHisRole() && !localStorage.getItem(HIS_SKIP_KEY);

/** 院內節點依 PIN 認出的身分（自己的 Tailscale 直連不用 PIN，就是 admin）。空字串＝還沒連過。 */
export type HisRole = 'admin' | 'ent' | 'general' | '';

export function getHisRole(): HisRole {
  try {
    return readAccess(HIS_ROLE_KEY) as HisRole;
  } catch {
    return '';
  }
}

/**
 * 全部院內功能（病歷紀錄、匯入、查報告）只給管理員；其他身分只有新增時的床號帶入。
 * 這裡只決定畫面上看不看得到，能查到什麼仍由 Bridge 把關。
 */
export const isHisFeatureEnabled = () => getHisRole() === 'admin';

export interface HisConfig {
  baseUrl: string;
  division: string;
  doctorCode: string;
  pin: string;
  bedFill: boolean; // 新增時輸入床號自動帶入
  depts: string[]; // 帶入哪些科（DEPT_CODES 的名稱；空＝全部）
  wards: string[]; // 帶入哪些病房（空＝全部）
}

/** 有值班的六大科 → Bridge 的科別代碼。牙科、門診、檢查、急診這些不列。 */
export const DEPT_CODES: Record<string, string[]> = {
  內科: ['100', '101', '102', '103', '104', '105', '106', '107', '108', '109', '110', '112'],
  外科: ['200', '201', '202', '203', '204', '206', '207', '208', '209', '212', '213', '214', '216', '217', '218', '340'], // 含泌尿科、眼科
  婦產科: ['350', '351'],
  兒科: ['358', '359', '360', '361', '362', '363', '364', '365', '366', '367', '368'],
  耳鼻喉科: ['330'],
  骨科: ['270'],
};

export interface HisDivision {
  code: string;
  shortName: string;
  fullName: string;
}

export interface HisDoctor {
  code: string;
  name: string;
}

export interface HisOrSurgery {
  opr_dat: string;
  opr_room: string;
  opr_seq: string;
  time: string;
  chart: string;
  nam: string;
  sex: string;
  ward: string;
  emp_nam: string;
  pri_typ: string;
  pri_code: string;
  status: string;
  tc1: string;
  sub: string;
  obj: string;
  cmt: string;
  consent: string;
  ord_no: string;
  ord_dat: string;
}

export interface HisInpatient {
  chartNumber: string;
  vsn: string;
  idNo: string;
  name: string;
  bedNumber: string;
  ward: string;
  gender: 'Male' | 'Female' | 'Other';
  age: number;
  admissionDate: string;
  doctorCode: string;
  doctorName: string;
  division: string;
  fallbackDiagnosis: string;
}

export interface HisMedication {
  id: string;
  name: string;
  dose?: string;
  dosage?: string; // legacy alias
  frequency: string;
  route: string;
  startDate: string;
}

export interface HisLabTest {
  id: string;
  name: string;
  category: string;
  orderedDate: string;
  resultDate?: string;
  value?: string;
  unit?: string;
  referenceRange?: string;
  isAbnormal?: boolean;
  abnormalDir?: string; // 'H' | 'L' from MoClientCore.cs
  flag?: string;        // legacy alias
  status?: string;
}

export interface HisExamination {
  id: string;
  name: string;
  category?: string;
  orderedDate: string;
  reportDate?: string;
  finding?: string;
  status?: string;
}

export interface HisPatientDetail {
  chartNumber: string;
  patientName?: string;
  diagnosis: string;
  problems: string[];
  medications: HisMedication[];
  labTests: HisLabTest[];
  examinations: HisExamination[];
  surgeries?: HisOrSurgery[]; // 報告查詢時另外用病歷號查刀表併進來
  entOpd?: HisOpdRecord; // 報告查詢時另外抓最近一次耳鼻喉科門診
  elapsedMs?: number;
}

const STORAGE_KEY = 'ds_his_config';
const MIGRATED_CLUSTER_KEY = 'ds_his_migrated_cluster_v1';

export const HIS_CLUSTER_URL = 'https://mux1r.github.io/his-bridge';
// 測試版用的模擬 Bridge（scripts/mock-bridge.mjs），由啟動測試伺服器的環境變數指定；設了就只連它，正式 build 沒有
const MOCK_BRIDGE: string = (import.meta.env.DEV && import.meta.env.VITE_HIS_MOCK) || '';
export const HIS_CLUSTER_NODES = MOCK_BRIDGE ? [MOCK_BRIDGE] : [
  'https://wpb005.tail54a813.ts.net',
  'https://wpb128.tail54a813.ts.net',
  'https://wpb265.tail54a813.ts.net',
  'https://wpi018.tail54a813.ts.net',
];
const LOCAL_BRIDGE_NODE = MOCK_BRIDGE ? '' : 'http://127.0.0.1:8080'; // 這台電腦上 TDH 內建的 Bridge，不驗 PIN

const SINGLE_NODE_URLS = new Set(HIS_CLUSTER_NODES.map(u => u.toLowerCase()));

export const DEFAULT_HIS_CONFIG: HisConfig = {
  baseUrl: HIS_CLUSTER_URL,
  division: '330',
  doctorCode: '',
  pin: '',
  bedFill: false,
  depts: [],
  wards: [],
};

/** 連過線、有打開帶入，而且至少選了一個科或病房 */
export function isBedFillOn(cfg: HisConfig = loadHisConfig()): boolean {
  return !!getHisRole() && cfg.bedFill && (cfg.depts.length > 0 || cfg.wards.length > 0);
}

export function isClusterBaseUrl(url: string): boolean {
  const clean = (url || '').trim().replace(/\/+$/, '').toLowerCase();
  return !clean || clean === 'auto' || clean === HIS_CLUSTER_URL.toLowerCase();
}

let cachedActiveNode: { url: string; at: number } | null = null;
const ACTIVE_NODE_TTL_MS = 3 * 60 * 1000;

// 節點有回應但不接受目前的 PIN（401）或已暫時鎖定（429）
export class HisPinError extends Error {
  locked = false; // 錯太多次，暫時鎖住
}

function pinErrorFor(status: number, pin: string, serverMsg?: string): HisPinError {
  if (status === 429) return Object.assign(new HisPinError(serverMsg || 'PIN 碼錯誤次數過多，請稍後再試'), { locked: true });
  return new HisPinError(pin.trim() ? 'PIN 碼不正確' : '沒有開 Tailscale 時要填 PIN 碼，請到設定的「院內連線」填寫');
}

function firstResolved<T>(promises: Promise<T>[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (promises.length === 0) {
      reject(new Error('沒有可用的院內節點'));
      return;
    }
    let pending = promises.length;
    let settled = false;
    let lastErr: unknown = null;
    for (const p of promises) {
      p.then(
        val => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        },
        err => {
          // 全部失敗時優先回報 PIN 問題，而不是其他節點的連線失敗
          if (!(lastErr instanceof HisPinError)) lastErr = err;
          pending -= 1;
          if (!settled && pending === 0) {
            reject(lastErr || new Error('全部院內節點皆無法連線'));
          }
        }
      );
    }
  });
}

function shuffledNodes(exclude?: string): string[] {
  const list = HIS_CLUSTER_NODES.filter(u => u !== exclude);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  if (LOCAL_BRIDGE_NODE && LOCAL_BRIDGE_NODE !== exclude) list.unshift(LOCAL_BRIDGE_NODE);
  return list;
}

async function probeNode(url: string, pin = '', timeoutMs = 2500): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (pin.trim()) headers['X-OR-PIN'] = pin.trim();
    const res = await fetch(`${url}/api/auth`, { signal: controller.signal, headers });
    if (res.ok) return url;
    // 401 不算可用：同一節點經 Funnel 要 PIN、直連 Tailnet 不用，應優先選能通過驗證的節點
    if (res.status === 401 || res.status === 429) {
      const data = await res.json().catch(() => null);
      throw pinErrorFor(res.status, pin, data?.error);
    }
    throw new Error(`HTTP ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveHisClusterNode(pin = '', exclude?: string): Promise<string> {
  const now = Date.now();
  if (
    !exclude &&
    cachedActiveNode &&
    now - cachedActiveNode.at < ACTIVE_NODE_TTL_MS
  ) {
    return cachedActiveNode.url;
  }
  const candidates = shuffledNodes(exclude);
  const winner = await firstResolved(candidates.map(u => probeNode(u, pin, 2500))).catch(err => {
    if (err instanceof HisPinError) throw err;
    throw new Error('無法連線至任一院內節點（wpb005 / wpb128 / wpb265 / wpi018），請確認 Tailscale 已開啟');
  });
  cachedActiveNode = { url: winner, at: Date.now() };
  return winner;
}

export function loadHisConfig(): HisConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    // 舊版把 PIN 和設定存在一起：搬出來，照舊記住
    if (typeof parsed.pin === 'string') {
      if (parsed.pin.trim()) localStorage.setItem(HIS_PIN_KEY, parsed.pin.trim());
      delete parsed.pin;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    }
    let baseUrl = typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
      ? parsed.baseUrl.trim().replace(/\/+$/, '')
      : DEFAULT_HIS_CONFIG.baseUrl;
    if (!localStorage.getItem(MIGRATED_CLUSTER_KEY)) {
      if (SINGLE_NODE_URLS.has(baseUrl.toLowerCase())) {
        baseUrl = HIS_CLUSTER_URL;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, baseUrl }));
      }
      localStorage.setItem(MIGRATED_CLUSTER_KEY, '1');
    }
    const division = typeof parsed.division === 'string' && parsed.division.trim()
      ? parsed.division.trim()
      : DEFAULT_HIS_CONFIG.division;
    const known = (v: unknown, all: string[]) => (Array.isArray(v) ? all.filter(x => v.includes(x)) : null);
    // 這個設定出現之前，院內功能開著就會自動帶入預設科別 → 照舊
    const legacyOn = parsed.bedFill === undefined && isHisFeatureEnabled();
    return {
      baseUrl,
      division,
      bedFill: legacyOn || parsed.bedFill === true,
      depts: known(parsed.depts, Object.keys(DEPT_CODES)) ?? (legacyOn ? Object.keys(DEPT_CODES).filter(k => DEPT_CODES[k].includes(division)) : []),
      wards: known(parsed.wards, WARDS) ?? [],
      doctorCode: typeof parsed.doctorCode === 'string' ? parsed.doctorCode.trim() : '',
      pin: readAccess(HIS_PIN_KEY),
    };
  } catch {
    return { ...DEFAULT_HIS_CONFIG };
  }
}

export function saveHisConfig(cfg: HisConfig): void {
  try {
    cachedActiveNode = null;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...cfg,
      baseUrl: cfg.baseUrl.trim().replace(/\/+$/, '') || HIS_CLUSTER_URL,
      division: cfg.division.trim() || DEFAULT_HIS_CONFIG.division,
      doctorCode: cfg.doctorCode.trim(),
      pin: undefined, // 另外存，見 readAccess
    }));
  } catch {
    // ignore storage errors
  }
}

/** 登出時清掉 PIN、身分和病人名單，不留給共用電腦的下一個人；選過的科、病房留著 */
export function clearHisAccess(): void {
  loadHisConfig(); // 舊版的 PIN 先搬出來才清得到
  forgetHisPin();
  localStorage.removeItem(HIS_SKIP_KEY);
  clearCachedStayOr();
  clearCachedHisInpatients();
}

async function singleHisFetch<T>(
  nodeUrl: string,
  path: string,
  pin = '',
  timeoutMs = 15000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (pin.trim()) headers['X-OR-PIN'] = pin.trim();
    const res = await fetch(`${nodeUrl}${path}`, { signal: controller.signal, headers });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 401 || res.status === 429) throw pinErrorFor(res.status, pin, data?.error);
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data as T;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('連線逾時，請確認 Tailscale 已開啟且院內電腦伺服器運行中');
    }
    if (err instanceof TypeError) {
      throw new Error('無法連線至院內伺服器（請確認 Tailscale 已開啟並已啟用 HTTPS Serve）');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function hisFetch<T>(
  baseUrl: string,
  path: string,
  pin = '',
  timeoutMs = 15000
): Promise<T> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  if (!isClusterBaseUrl(cleanBase)) {
    return singleHisFetch<T>(cleanBase, path, pin, timeoutMs);
  }
  const node = await resolveHisClusterNode(pin);
  try {
    return await singleHisFetch<T>(node, path, pin, timeoutMs);
  } catch (err: any) {
    cachedActiveNode = null;
    let fallbackNode: string;
    try {
      fallbackNode = await resolveHisClusterNode(pin, node);
    } catch {
      throw err; // 沒有其他可用節點時保留原始錯誤
    }
    return singleHisFetch<T>(fallbackNode, path, pin, timeoutMs);
  }
}

/** 用這組 PIN 連一次，成功才記下 PIN 和身分。keep = false 只留到關掉分頁 */
export async function verifyHisAccess(baseUrl: string, pin = '', keep = true): Promise<HisRole> {
  const ask = async (url: string) => {
    const auth = await hisFetch<{ role?: string }>(url, '/api/auth', pin, 8000);
    const role = (['admin', 'ent', 'general'] as const).find(r => r === auth.role);
    if (!role) throw new Error('院內伺服器沒有回傳身分，請確認版本是最新的');
    return role;
  };
  cachedActiveNode = null; // 換 PIN 後，之前選好的節點不一定還能用
  const seq = ++accessSeq;
  const checkCurrent = () => { if (seq !== accessSeq) throw new Error('這次確認已經取消'); };
  let role: HisRole;
  try {
    // 身分只認院內節點說的；本機或自訂網址的 Bridge 可能不驗 PIN，誰來都說是管理員
    role = await ask(await resolveHisClusterNode(pin, LOCAL_BRIDGE_NODE));
  } catch (err) {
    checkCurrent();
    const other = isClusterBaseUrl(baseUrl) ? LOCAL_BRIDGE_NODE : baseUrl;
    if (pin.trim() || !other) throw err;
    await ask(other).catch(() => { throw err; }); // 沒填 PIN 但那邊連得到：可以帶入，算一般身分
    role = 'general';
  }
  checkCurrent();
  forgetHisPin();
  const store = keep ? localStorage : sessionStorage;
  store.setItem(HIS_ROLE_KEY, role);
  if (pin.trim()) store.setItem(HIS_PIN_KEY, pin.trim());
  return role;
}

export async function fetchHisMeta(baseUrl: string, pin = ''): Promise<{ divisions: HisDivision[]; doctors: HisDoctor[]; rooms: string[]; requirePin: boolean }> {
  return hisFetch(baseUrl, '/api/meta', pin, 12000);
}

export async function fetchHisDivDoctors(baseUrl: string, division: string, pin = ''): Promise<HisDoctor[]> {
  const data = await hisFetch<{ doctors: HisDoctor[] }>(
    baseUrl,
    `/api/div-doctors?div=${encodeURIComponent(division)}`,
    pin,
    10000
  );
  return data.doctors || [];
}

export async function fetchHisOrSurgeries(
  baseUrl: string,
  opts: { mode?: 'div' | 'dr' | 'chart' | 'room'; q: string; d1: string; d2: string },
  pin = ''
): Promise<HisOrSurgery[]> {
  const qs = new URLSearchParams({
    mode: opts.mode || 'div',
    q: opts.q.trim(),
    d1: opts.d1,
    d2: opts.d2,
  });
  const data = await hisFetch<{ rows: HisOrSurgery[] }>(baseUrl, `/api/query?${qs.toString()}`, pin, 18000);
  return data.rows || [];
}

const INPATIENTS_CACHE_KEY = 'ds_his_inpatients_cache';
const INPATIENTS_CACHE_TTL_MS = 15 * 60 * 1000;
const STAY_OR_CACHE_KEY = 'ds_his_stay_or_cache';
const OR_CACHE_DAYS = 45; // 刀表往前抓幾天。shortcut: 住院超過 45 天的，更早的手術看不到，常遇到再改照入院日抓

interface CachedInpatientsEntry {
  scope: string;
  fetchedAt: number;
  patients: HisInpatient[];
}

interface CachedStayOrEntry {
  baseUrl: string;
  division: string;
  dateStr: string;
  fetchedAt: number;
  rows: HisOrSurgery[];
}

let memoryInpatientsCache: CachedInpatientsEntry | null = null;
let memoryStayOrCache: CachedStayOrEntry | null = null;

const slashDate = (d: Date) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;

export function getTomorrowSlashDate(now = new Date()): string {
  return slashDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}

export function getCachedStayOrSurgeries(cfg?: Pick<HisConfig, 'baseUrl' | 'division'>): HisOrSurgery[] {
  const target = cfg || loadHisConfig();
  const base = target.baseUrl.trim().replace(/\/+$/, '');
  const div = target.division.trim() || '330';
  const dateStr = getTomorrowSlashDate();
  const now = Date.now();
  if (
    memoryStayOrCache &&
    memoryStayOrCache.baseUrl === base &&
    memoryStayOrCache.division === div &&
    memoryStayOrCache.dateStr === dateStr &&
    now - memoryStayOrCache.fetchedAt < INPATIENTS_CACHE_TTL_MS
  ) {
    return memoryStayOrCache.rows;
  }
  try {
    const raw = localStorage.getItem(STAY_OR_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CachedStayOrEntry;
    if (
      parsed &&
      parsed.baseUrl === base &&
      parsed.division === div &&
      parsed.dateStr === dateStr &&
      Array.isArray(parsed.rows) &&
      now - parsed.fetchedAt < INPATIENTS_CACHE_TTL_MS
    ) {
      memoryStayOrCache = parsed;
      return parsed.rows;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function clearCachedStayOr(): void {
  memoryStayOrCache = null;
  localStorage.removeItem(STAY_OR_CACHE_KEY);
}

export async function fetchStayOrSurgeries(
  baseUrl: string,
  division: string,
  pin = ''
): Promise<HisOrSurgery[]> {
  const dateStr = getTomorrowSlashDate();
  const all = await fetchHisOrSurgeries(
    baseUrl,
    { mode: 'div', q: division.trim() || '330', d1: slashDate(new Date(Date.now() - OR_CACHE_DAYS * 86400000)), d2: dateStr },
    pin
  );
  if (!isHisFeatureEnabled()) return []; // 等待期間登出或不再是管理員，不留下來
  const entry: CachedStayOrEntry = {
    baseUrl: baseUrl.trim().replace(/\/+$/, ''),
    division: division.trim() || '330',
    dateStr,
    fetchedAt: Date.now(),
    // 一個月的刀表很大，只留對病人和顯示用得到的欄位
    rows: all.map(({ opr_dat, chart, status, sub, obj }) => ({ opr_dat, chart, status, sub, obj }) as HisOrSurgery),
  };
  memoryStayOrCache = entry;
  try {
    localStorage.setItem(STAY_OR_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
  return entry.rows;
}

// 這次住院（入院日到明天）的手術，舊到新。取消的、日子過了還停在「開立」（沒開成）的不算
export function findStaySurgeries(rows: HisOrSurgery[], chartNumber: string, admissionDate: string, now = new Date()): HisOrSurgery[] {
  const mrn = cleanMrnDigits(chartNumber);
  const since = (admissionDate || '').replace(/-/g, '/');
  if (!mrn || !since) return [];
  const today = slashDate(now);
  const seen = new Set<string>();
  return rows
    .filter(r => cleanMrnDigits(r.chart) === mrn && r.opr_dat >= since && r.status !== '取消'
      && !(isPlanned(r) && r.opr_dat < today) && !!surgeryName(r))
    .filter(r => {
      const k = `${r.opr_dat}|${surgeryName(r)}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => a.opr_dat.localeCompare(b.opr_dat));
}

const isPlanned = (r: HisOrSurgery) => r.status === '開立' || r.status === '等候手術';
export const surgeryName = (r: HisOrSurgery) => (r.obj || r.sub || '').trim();

// 病患詳情用：12/24 FESS；還沒開的標（預定）
export const surgeryLabel = (r: HisOrSurgery) => `${r.opr_dat.slice(5)} ${surgeryName(r)}${isPlanned(r) ? '（預定）' : ''}`;

// 備註用：明日OP／今日OP／OP 12/24
export function surgeryNoteLine(r: HisOrSurgery, now = new Date()): string {
  const today = slashDate(now);
  const when = r.opr_dat > today ? '明日OP' : isPlanned(r) ? '今日OP' : `OP ${r.opr_dat.slice(5)}`;
  return `${when}: ${surgeryName(r)}`;
}

export function cleanMrnDigits(mrn: string): string {
  return String(mrn ?? '').replace(/\D/g, '');
}

export function normalizeBedKey(bed: string): string {
  return String(bed ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function compactBedKey(bed: string): string {
  return normalizeBedKey(bed).replace(/-/g, '');
}

export function matchHisInpatientByBed(patients: HisInpatient[], inputBed: string): HisInpatient | undefined {
  const norm = normalizeBedKey(inputBed);
  if (!norm) return undefined;
  const exact = patients.find(p => normalizeBedKey(p.bedNumber) === norm);
  if (exact) return exact;
  const compact = compactBedKey(inputBed);
  if (!compact) return undefined;
  return patients.find(p => compactBedKey(p.bedNumber) === compact);
}

export function filterHisInpatientsByBedPrefix(patients: HisInpatient[], inputBed: string, limit = 5): HisInpatient[] {
  const compact = compactBedKey(inputBed);
  if (compact.length < 2) return [];
  const exact = matchHisInpatientByBed(patients, inputBed);
  if (exact) return [];
  return patients
    .filter(p => compactBedKey(p.bedNumber).includes(compact) || (p.name && p.name.includes(inputBed.trim())))
    .slice(0, limit);
}

/** 帶入範圍的識別字串：換了科、病房或伺服器，舊名單就不能再用 */
export function bedFillScope(cfg: HisConfig): string {
  return [cfg.baseUrl, cfg.depts.join(','), cfg.wards.join(',')].join('|');
}

export function getCachedHisInpatients(cfg: HisConfig = loadHisConfig()): HisInpatient[] {
  if (!isBedFillOn(cfg)) return [];
  const fresh = (e: CachedInpatientsEntry | null) =>
    !!e && e.scope === bedFillScope(cfg) && Array.isArray(e.patients) && Date.now() - e.fetchedAt < INPATIENTS_CACHE_TTL_MS;
  if (fresh(memoryInpatientsCache)) return memoryInpatientsCache!.patients;
  try {
    const parsed = JSON.parse(sessionStorage.getItem(INPATIENTS_CACHE_KEY) || 'null') as CachedInpatientsEntry | null;
    if (fresh(parsed)) {
      memoryInpatientsCache = parsed;
      return parsed!.patients;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

/** 名單最後更新的時間，沒有名單回傳 null */
export const hisInpatientsAt = () => (getCachedHisInpatients().length ? memoryInpatientsCache!.fetchedAt : null);

export function setCachedHisInpatients(patients: HisInpatient[], cfg: HisConfig): void {
  memoryInpatientsCache = { scope: bedFillScope(cfg), fetchedAt: Date.now(), patients };
  try {
    sessionStorage.setItem(INPATIENTS_CACHE_KEY, JSON.stringify(memoryInpatientsCache));
  } catch {
    // ignore storage errors
  }
}

export function clearCachedHisInpatients(): void {
  memoryInpatientsCache = null;
  try {
    sessionStorage.removeItem(INPATIENTS_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function filterByWards(patients: HisInpatient[], wards: string[]): HisInpatient[] {
  return wards.length ? patients.filter(p => wards.includes(wardOf(p.bedNumber))) : patients;
}

/**
 * 抓所選科別的在院名單（還沒依病房過濾）。Bridge 只能一次查一科，所以只選病房時要把全部科別查過一遍；
 * 同時最多 4 個請求，避免塞爆院內系統。部分科別失敗就用抓到的，全部失敗才丟錯。
 */
export async function fetchBedFillInpatients(cfg: HisConfig): Promise<HisInpatient[]> {
  const codes = cfg.depts.length
    ? cfg.depts.flatMap(k => DEPT_CODES[k])
    : (await fetchHisMeta(cfg.baseUrl, cfg.pin)).divisions.map(d => d.code);
  const found = new Map<string, HisInpatient>();
  const queue = [...codes];
  let failed = 0;
  let lastErr: unknown = null;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      try {
        const list = await fetchHisInpatients(cfg.baseUrl, queue.shift()!, '', cfg.pin);
        list.forEach(p => found.set(p.chartNumber || p.bedNumber, p));
      } catch (err) {
        failed += 1;
        lastErr = err;
        if (err instanceof HisPinError) queue.length = 0; // 再試只會被鎖
      }
    }
  }));
  if (lastErr && (failed === codes.length || lastErr instanceof HisPinError)) throw lastErr;
  return [...found.values()];
}

export async function fetchHisInpatients(
  baseUrl: string,
  division: string,
  doctorCode = '',
  pin = ''
): Promise<HisInpatient[]> {
  const qs = new URLSearchParams({ div: division });
  if (doctorCode.trim()) qs.set('dr', doctorCode.trim());
  const data = await hisFetch<{ patients: HisInpatient[] }>(
    baseUrl,
    `/api/mo/patients?${qs.toString()}`,
    pin,
    18000
  );
  return data.patients || [];
}

export async function fetchHisPatientDetail(
  baseUrl: string,
  chartNumber: string,
  opts?: { vsn?: string; idNo?: string; division?: string },
  pin = ''
): Promise<HisPatientDetail> {
  const cleanChart = cleanMrnDigits(chartNumber);
  if (!cleanChart) throw new Error('請提供有效數字病歷號');
  const qs = new URLSearchParams({ chart: cleanChart });
  if (opts?.vsn) qs.set('vsn', opts.vsn);
  if (opts?.idNo) qs.set('id_no', opts.idNo);
  if (opts?.division) qs.set('div', opts.division);
  return hisFetch<HisPatientDetail>(baseUrl, `/api/mo/patient-detail?${qs.toString()}`, pin, 25000);
}

// 用病歷號查近兩年的手術（新到舊）；查不到或失敗回空陣列，不擋報告本身
export async function fetchHisPatientSurgeries(baseUrl: string, chartNumber: string, pin = ''): Promise<HisOrSurgery[]> {
  const chart = cleanMrnDigits(chartNumber);
  if (!chart) return [];
  const fmt = (d: Date) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  try {
    const rows = await fetchHisOrSurgeries(
      baseUrl,
      { mode: 'chart', q: chart, d1: fmt(new Date(now.getFullYear() - 2, now.getMonth(), now.getDate())), d2: fmt(now) },
      pin
    );
    const seen = new Set<string>();
    return rows
      .filter(r => cleanMrnDigits(r.chart) === chart)
      .filter(r => {
        const k = `${r.opr_dat}|${r.obj}`;
        return seen.has(k) ? false : (seen.add(k), true);
      })
      .sort((a, b) => (b.opr_dat || '').localeCompare(a.opr_dat || ''));
  } catch {
    return [];
  }
}

// 依手術診斷 / 術式關鍵字自動預選 emyway Case Log 標籤（只回傳存在於 library 的標籤）
const CASELOG_RULES: [string, RegExp][] = [
  ['鼻竇手術', /\b(fess|ess|sinus|ethmoid|maxillary|sphenoid|frontal\s+sinus|polypectomy)\b|鼻竇|篩竇|上頷竇/i],
  ['鼻中隔成型', /\b(septoplasty|smr|turbinoplasty|turbinectomy|septomeatoplasty)\b|鼻中隔|鼻甲/i],
  ['扁桃摘除', /\b(tonsillectomy|tonsillotomy|uppp|adenotonsillectomy)\b|扁桃/i],
  ['鼓室成形', /\b(tympanoplasty|myringoplasty|ossiculoplasty)\b|鼓室成形|耳膜修補/i],
  ['乳突切除', /\b(mastoidectomy|atticotomy)\b|乳突/i],
  ['喉顯微', /\b(lms|mlms|microlaryng|laryngomicro|vocal\s+cord|vocal\s+fold)\b|喉顯微|聲帶/i],
  ['氣切', /\b(tracheostomy|tracheotomy)\b|氣切|氣管切開/i],
  ['中耳通氣管', /\b(v-?tube|ventilation\s+tube|grommet|tympanostomy)\b|通氣管/i],
  ['鼓膜切開', /\b(myringotomy)\b|鼓膜切開/i],
  ['鼻骨復位', /\b(nasal\s+bone|closed\s+reduction.*nasal)\b|鼻骨復位/i],
  ['鼻填塞', /\b(nasal\s+packing|epistaxis)\b|鼻填塞/i],
  ['食道氣管異物', /\b(foreign\s+body|esophagoscopy.*fb|bronchoscopy.*fb)\b|異物摘除|異物取出/i],
  ['頭頸外傷', /\b(laceration|facial\s+trauma|neck\s+trauma)\b|外傷|撕裂傷/i],
  ['雷射', /\b(laser|co2\s+laser)\b|雷射/i],
  ['腮腺', /\b(parotidectomy|parotid)\b|腮腺/i],
  ['顎下腺', /\b(submandibular)\b|顎下腺|頷下腺/i],
  ['頸廓清', /\b(neck\s+dissection|mrnd|snd|rnd)\b|頸廓清|頸部淋巴結廓清/i],
  ['頸部腫瘤', /\b(neck\s+mass|branchial|thyroglossal|lymph\s+node\s+excision)\b|頸部腫瘤|頸腫塊/i],
  ['鼻竇腫瘤', /\b(inverted\s+papilloma|sinonasal\s+tumor|maxillectomy)\b|鼻竇腫瘤/i],
  ['喉切除', /\b(laryngectomy)\b|喉切除/i],
  ['口腔癌複合切除', /\b(wide\s+excision.*(tongue|buccal|oral|gingiva)|glossectomy|mandibulectomy|composite\s+resection)\b|口腔癌|舌切除/i],
  ['喉氣管重建', /\b(laryngotracheal|tracheal\s+resection)\b|喉氣管重建/i],
  ['囊腫切除', /\b(preauricular|cyst\s+excision|auricular\s+cyst|epidermal\s+cyst)\b|囊腫切除|耳前瘻管/i],
  ['顏面整形重建', /\b(rhinoplasty|blepharoplasty|otoplasty|local\s+flap|free\s+flap)\b|顏面整形|重建/i],
];

export function suggestCaselogTags(sub: string, obj: string, library: string[]): string[] {
  const text = `${sub || ''} ${obj || ''}`;
  const libSet = new Set(library);
  const matched: string[] = [];
  for (const [tag, re] of CASELOG_RULES) {
    if (libSet.has(tag) && re.test(text)) {
      matched.push(tag);
    }
  }
  return matched;
}

export interface HisOpdRecord {
  date: string;
  type: 'OPD' | 'ER';
  dept: string;
  doctor: string;
  visitNo: string;
  subjective?: string;
  objective?: string;
  procedures?: { name: string; code?: string; note?: string }[];
  medications?: { name: string; dose?: string; frequency?: string; route?: string; note?: string }[];
}

// 最近一次耳鼻喉科門診（/api/os21/records 回近兩年門急診，前端只留耳鼻喉 OPD）
export async function fetchHisLatestEntOpd(baseUrl: string, chartNumber: string, pin = ''): Promise<HisOpdRecord | undefined> {
  const chart = cleanMrnDigits(chartNumber); if (!chart) return undefined;
  try {
    const data = await hisFetch<{ records?: HisOpdRecord[] }>(baseUrl, `/api/os21/records?chart=${chart}&limit=30&days=730`, pin, 25000);
    return pickLatestEntOpd(data.records || []);
  } catch { return undefined; }
}

export function pickLatestEntOpd(records: HisOpdRecord[]): HisOpdRecord | undefined {
  return records.filter(r => r.type === 'OPD' && /耳鼻|ENT/i.test(r.dept || ''))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
}

export function formatOpdNote(r: HisOpdRecord): string {
  const lines = [`門診日期：${r.date}${r.doctor ? `（${r.doctor}）` : ''}`];
  if (r.subjective) lines.push(`S：${r.subjective}`);
  if (r.objective) lines.push(`O：${r.objective}`);
  if (r.procedures?.length) lines.push(`處置：${r.procedures.map(p => p.name).join('、')}`);
  if (r.medications?.length) lines.push(`用藥：${r.medications.map(m => [m.name, m.dose, m.frequency].filter(Boolean).join(' ')).join('；')}`);
  return lines.join('\n');
}

export function formatSurgeryNote(s: HisOrSurgery): string {
  const lines: string[] = [];
  if (s.opr_dat) lines.push(`手術日期：${s.opr_dat}${s.opr_room ? `（${s.opr_room} 刀房）` : ''}`);
  if (s.emp_nam) lines.push(`主治醫師：${s.emp_nam}`);
  if (s.sub) lines.push(`手術診斷：${s.sub}`);
  if (s.obj) lines.push(`手術術式：${s.obj}`);
  if (s.cmt) lines.push(`備註：${s.cmt}`);
  return lines.join('\n');
}

export function formatDetailSummary(
  detail: HisPatientDetail,
  opts?: { mrn?: string; name?: string }
): string {
  const sections: string[] = [];
  const mrn = (opts?.mrn || detail.chartNumber || '').trim();
  const name = (opts?.name || detail.patientName || '').trim();
  const idParts: string[] = [];
  if (mrn) idParts.push(`病歷號：${mrn}`);
  if (name) idParts.push(`姓名：${name}`);
  if (idParts.length > 0) {
    sections.push(idParts.join('｜'));
  }
  if (detail.diagnosis) {
    sections.push(`【診斷】\n${detail.diagnosis}`);
  }
  if (detail.surgeries?.length) {
    sections.push(`【手術】\n${detail.surgeries.slice(0, 5).map(formatSurgeryNote).join('\n\n')}`);
  }
  if (detail.entOpd) {
    sections.push(`【最近耳鼻喉門診】\n${formatOpdNote(detail.entOpd)}`);
  }
  if (detail.medications.length > 0) {
    const meds = detail.medications
      .slice(0, 12)
      .map(m => {
        const dose = m.dose || m.dosage || '';
        return `- ${m.name}${dose ? ` ${dose}` : ''}${m.frequency ? ` ${m.frequency}` : ''}${m.route ? ` (${m.route})` : ''}`;
      });
    sections.push(`【現行用藥】\n${meds.join('\n')}`);
  }
  const abnormalLabs = detail.labTests.filter(l => l.isAbnormal);
  if (abnormalLabs.length > 0) {
    const labs = abnormalLabs
      .slice(0, 15)
      .map(l => {
        const dir = l.abnormalDir || l.flag || '';
        return `- ${l.orderedDate} ${l.name}: ${l.value ?? ''}${l.unit ? ` ${l.unit}` : ''}${dir ? ` (${dir})` : ''}`;
      });
    sections.push(`【異常檢驗】\n${labs.join('\n')}`);
  }
  if (detail.examinations.length > 0) {
    const exams = detail.examinations.slice(0, 6).map(e => {
      const head = `• ${e.orderedDate} ${e.name}`;
      return e.finding ? `${head}\n${e.finding}` : head;
    });
    sections.push(`【檢查/病理報告】\n${exams.join('\n\n')}`);
  }
  return sections.join('\n\n');
}
