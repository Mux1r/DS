/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Check,
  RefreshCw,
  Settings,
  Building2,
  ClipboardCopy,
  FilePlus2,
  AlertCircle,
  FlaskConical,
  Pill,
  FileText,
  Stethoscope,
} from 'lucide-react';
import {
  DEFAULT_HIS_CONFIG,
  HisConfig,
  HisDivision,
  HisDoctor,
  HisInpatient,
  HisOrSurgery,
  HisPatientDetail,
  HisRole,
  cleanMrnDigits,
  fetchHisDivDoctors,
  fetchHisInpatients,
  fetchHisMeta,
  fetchHisOrSurgeries,
  fetchHisPatientDetail,
  fetchHisPatientSurgeries,
  formatDetailSummary,
  formatSurgeryNote,
  formatOpdNote,
  fetchHisLatestEntOpd,
  getHisRole,
  isHisFeatureEnabled,
  loadHisConfig,
  saveHisConfig,
  suggestCaselogTags,
  verifyHisAccess,
} from '../services/hisService';
import { ChartRecord, NewPatient } from '../types';

const panelClass = (dark: boolean) =>
  dark
    ? 'bg-[#2c2c27] border-white/10 text-[#eaeade]'
    : 'bg-[#fafaf9] border-[#e8e8e3] text-[#33332d]';

const fieldClass =
  'w-full px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-white text-sm outline-none focus:ring-2 focus:ring-indigo-300';

function HisModalShell({
  isDarkMode,
  title,
  subtitle,
  onClose,
  headerRight,
  maxWidth = 'max-w-lg',
  children,
}: {
  isDarkMode: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  headerRight?: React.ReactNode;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[190] flex items-start justify-center px-3 sm:px-4 pt-[calc(env(safe-area-inset-top)+5vh)] pb-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={onClose} />
      <div
        className={`relative w-full ${maxWidth} max-h-[88vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden animate-scale-up ${panelClass(isDarkMode)}`}
      >
        <div className="px-5 py-4 border-b border-inherit flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Building2 size={15} className="text-indigo-600 shrink-0" />
              <span className="truncate">{title}</span>
            </h3>
            {subtitle && <p className="text-[0.75rem] mt-0.5 opacity-60 truncate">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉"
              className="p-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="p-4 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

// ==================== 1. 院內連線設定 Modal ====================
export const HIS_ROLE_LABEL: Record<HisRole, string> = { admin: '管理員', ent: '耳鼻喉科', general: '一般', '': '未連線' };
const FLOORS = Array.from({ length: 13 }, (_, i) => String(i + 9)); // 9～21 樓

function Chip({ on, onClick, children }: { key?: string; on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`px-2.5 h-8 rounded-full border cursor-pointer ${
        on ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-black/10 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10'
      }`}
    >
      <span className="text-xs font-bold">{children}</span>
    </button>
  );
}

export function HisSettingsModal({
  isDarkMode,
  onClose,
  onSaved,
}: {
  isDarkMode: boolean;
  onClose: () => void;
  onSaved?: (cfg: HisConfig) => void;
}) {
  const [cfg, setCfg] = useState<HisConfig>(() => loadHisConfig());
  const [pin, setPin] = useState(cfg.pin);
  const [role, setRole] = useState<HisRole>(() => getHisRole());
  const [divisions, setDivisions] = useState<HisDivision[]>([]);
  const [search, setSearch] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');

  // 每個選項改了就存；關閉時（不管怎麼關）才通知外面重新抓一次名單
  const changedRef = useRef(false);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  useEffect(() => () => { if (changedRef.current) onSavedRef.current?.(loadHisConfig()); }, []);
  const save = (patch: Partial<HisConfig>) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveHisConfig(next);
    changedRef.current = true;
  };

  const loadDivisions = (withPin: string) =>
    fetchHisMeta(cfg.baseUrl, withPin)
      .then(m => setDivisions(m.divisions || []))
      .catch(e => setError(e?.message || '讀不到科別清單'));
  useEffect(() => { if (role) loadDivisions(cfg.pin); }, []); // 只在打開時讀一次

  const connect = async () => {
    setConnecting(true);
    setError('');
    try {
      setRole(await verifyHisAccess(cfg.baseUrl, pin));
      save({ pin: pin.trim() });
      await loadDivisions(pin);
    } catch (e: any) {
      setError(e?.message || '連線失敗');
    } finally {
      setConnecting(false);
    }
  };

  const toggle = (key: 'divisions' | 'floors', v: string) =>
    save({ [key]: cfg[key].includes(v) ? cfg[key].filter(x => x !== v) : [...cfg[key], v] });
  const nameOf = (code: string) => divisions.find(d => d.code === code)?.fullName || code;
  const q = search.trim();
  const shownDivisions = q ? divisions.filter(d => `${d.code} ${d.shortName} ${d.fullName}`.includes(q)) : divisions;
  const picked = [...cfg.divisions.map(nameOf), ...[...cfg.floors].sort((a, b) => +a - +b).map(x => `${x} 樓`)];

  return (
    <HisModalShell isDarkMode={isDarkMode} title="院內連線" subtitle="新增病人時，輸入床號就帶入資料" onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-4 text-xs">
        <form className="space-y-1.5" onSubmit={e => { e.preventDefault(); connect(); }}>
          <div className="flex items-center justify-between">
            <label htmlFor="his-pin" className="font-bold">PIN 碼</label>
            <span className={`flex items-center gap-1 font-bold ${role ? 'text-emerald-700' : 'opacity-60'}`}>
              {role && <Check size={12} className="stroke-[3]" />}
              {role ? `已連線：${HIS_ROLE_LABEL[role]}` : HIS_ROLE_LABEL['']}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              id="his-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={e => setPin(e.target.value)}
              className={`${fieldClass} font-mono`}
            />
            <button
              type="submit"
              disabled={connecting}
              className="shrink-0 px-4 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
            >
              <span className="text-xs font-bold">{connecting ? '連線中…' : '連線'}</span>
            </button>
          </div>
          <p className="text-[0.75rem] opacity-60">有開 Tailscale 的裝置可以不填。只存在這台裝置，登出時會清掉。</p>
        </form>

        {error && (
          <div role="alert" className="px-3 py-2 rounded-xl font-medium flex items-start gap-2 bg-rose-50 text-rose-700 border border-rose-200">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {(role || isHisFeatureEnabled()) && (
          <>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.bedFill}
              onClick={() => save({ bedFill: !cfg.bedFill })}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-black/10 dark:border-white/10 text-left cursor-pointer"
            >
              <span>
                <span className="block text-sm font-bold">輸入床號自動帶入</span>
                <span className="block text-[0.75rem] opacity-60 mt-0.5">姓名、病歷號、主治醫師和診斷</span>
              </span>
              <span aria-hidden className={`relative w-10 h-6 rounded-full shrink-0 transition-colors ${cfg.bedFill ? 'bg-emerald-600' : 'bg-black/20 dark:bg-white/20'}`}>
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-[#fff] shadow transition-transform ${cfg.bedFill ? 'translate-x-4' : ''}`} />
              </span>
            </button>

            {cfg.bedFill && (
              <div className="space-y-4">
                <p className={`leading-relaxed ${picked.length ? 'opacity-80' : 'text-rose-600 font-bold'}`}>
                  {picked.length ? `已選：${picked.join('、')}` : '請至少選一個科別或樓層'}
                </p>
                <fieldset className="space-y-2">
                  <legend className="font-bold">樓層（可多選）</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {FLOORS.map(x => <Chip key={x} on={cfg.floors.includes(x)} onClick={() => toggle('floors', x)}>{x} 樓</Chip>)}
                  </div>
                </fieldset>
                <fieldset className="space-y-2">
                  <legend className="font-bold">科別（可多選）</legend>
                  <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜尋科別" aria-label="搜尋科別" className={fieldClass} />
                  <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
                    {shownDivisions.map(d => <Chip key={d.code} on={cfg.divisions.includes(d.code)} onClick={() => toggle('divisions', d.code)}>{d.fullName || d.shortName}</Chip>)}
                    {q && !shownDivisions.length && <p className="opacity-60 py-2">找不到這個科別</p>}
                  </div>
                </fieldset>
                <p className="text-[0.75rem] leading-relaxed opacity-60">
                  科別和樓層都選時，只帶入所選科別住在這些樓層的病人。只選樓層會把全部科別查一遍，第一次要等比較久。
                </p>
              </div>
            )}
          </>
        )}

        {isHisFeatureEnabled() && (
          <details>
            <summary className="font-bold cursor-pointer opacity-70">進階</summary>
            <div className="space-y-3 pt-3">
              <label className="block space-y-1">
                <span className="font-bold">院內 API 網址</span>
                <input
                  type="url"
                  defaultValue={cfg.baseUrl}
                  onBlur={e => { if (e.target.value.trim() !== cfg.baseUrl) save({ baseUrl: e.target.value.trim() || DEFAULT_HIS_CONFIG.baseUrl }); }}
                  placeholder={DEFAULT_HIS_CONFIG.baseUrl}
                  className={`${fieldClass} font-mono`}
                />
                <span className="block text-[0.75rem] opacity-60">留空會自動挑選可用的院內電腦</span>
              </label>
              <label className="block space-y-1">
                <span className="font-bold">匯入和查報告的預設科別代碼</span>
                <input
                  type="text"
                  inputMode="numeric"
                  defaultValue={cfg.division}
                  onBlur={e => { if (e.target.value.trim() !== cfg.division) save({ division: e.target.value.trim() || DEFAULT_HIS_CONFIG.division }); }}
                  className={`${fieldClass} font-mono`}
                />
              </label>
            </div>
          </details>
        )}
      </div>
    </HisModalShell>
  );
}

// ==================== 2. OR 手術排程匯入（ChartsTab P1） ====================
function fmtIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function HisOrImportModal({
  isDarkMode,
  existingRecords,
  library,
  onImport,
  onClose,
}: {
  isDarkMode: boolean;
  existingRecords: ChartRecord[];
  library: string[];
  onImport: (newRecords: ChartRecord[]) => void;
  onClose: () => void;
}) {
  const [cfg, setCfg] = useState<HisConfig>(() => loadHisConfig());
  const [showSettings, setShowSettings] = useState(false);
  const [divisions, setDivisions] = useState<HisDivision[]>([]);
  const [division, setDivision] = useState(cfg.division || '330');
  const [d1, setD1] = useState(() => fmtIsoDate(new Date()));
  const [d2, setD2] = useState(() => fmtIsoDate(new Date()));
  const [drFilter, setDrFilter] = useState('');
  const [rows, setRows] = useState<HisOrSurgery[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [queried, setQueried] = useState(false);

  const rowKey = (r: HisOrSurgery, idx: number) => `${r.ord_no || idx}|${r.chart}|${r.opr_dat}`;
  const isAlreadyInCharts = (r: HisOrSurgery) => {
    const chartDigits = cleanMrnDigits(r.chart);
    return existingRecords.some(rec => {
      const recDigits = cleanMrnDigits(rec.mrn);
      const mrnMatch = chartDigits ? recDigits === chartDigits : rec.mrn.trim() === r.chart.trim();
      return mrnMatch && (!r.opr_dat || rec.note.includes(r.opr_dat));
    });
  };

  const loadSurgeries = async (targetCfg = cfg, targetDiv = division, start = d1, end = d2) => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchHisOrSurgeries(
        targetCfg.baseUrl,
        { mode: 'div', q: targetDiv, d1: start, d2: end },
        targetCfg.pin
      );
      // 排除已取消 (tc1 === '9') 排在後面或標示，預設不勾已取消或已匯入
      setRows(list);
      setQueried(true);
      const autoPick = new Set<string>();
      list.forEach((r, idx) => {
        if (r.tc1 !== '9' && !isAlreadyInCharts(r)) {
          autoPick.add(rowKey(r, idx));
        }
      });
      setSelected(autoPick);
    } catch (e: any) {
      setError(e?.message || '查詢失敗');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHisMeta(cfg.baseUrl, cfg.pin)
      .then(m => setDivisions(m.divisions || []))
      .catch(() => {});
    loadSurgeries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setQuickRange = (daysBack: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - daysBack);
    const s = fmtIsoDate(start);
    const e = fmtIsoDate(end);
    setD1(s);
    setD2(e);
    loadSurgeries(cfg, division, s, e);
  };

  const doctorsInList = Array.from(new Set(rows.map(r => r.emp_nam).filter(Boolean))).sort();
  const visibleRows = rows
    .map((r, idx) => ({ r, key: rowKey(r, idx) }))
    .filter(({ r }) => !drFilter || r.emp_nam === drFilter);

  const toggle = (k: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      next.has(k) ? next.delete(k) : next.add(k);
      return next;
    });

  const handleConfirmImport = () => {
    const picked = visibleRows.filter(({ key }) => selected.has(key));
    if (!picked.length) return;
    const duplicates = picked.filter(({ r }) => isAlreadyInCharts(r));
    if (duplicates.length > 0) {
      const names = duplicates
        .slice(0, 6)
        .map(({ r }) => `• ${r.chart || ''} ${r.nam || ''}${r.opr_dat ? ` (${r.opr_dat})` : ''}`.trim())
        .join('\n');
      const more = duplicates.length > 6 ? `\n…等共 ${duplicates.length} 筆` : '';
      const ok = window.confirm(
        `提醒：選取項目中有 ${duplicates.length} 筆已存在於病歷紀錄（重複病患）：\n\n${names}${more}\n\n確定仍要重複匯入嗎？`
      );
      if (!ok) return;
    }
    const now = Date.now();
    const created: ChartRecord[] = picked.map(({ r }, idx) => ({
      id: `chart-his-${now}-${idx}`,
      mrn: (r.chart || '').trim(),
      name: (r.nam || '').trim(),
      tags: suggestCaselogTags(r.sub, r.obj, library),
      note: formatSurgeryNote(r),
      createdAt: new Date(now + idx).toISOString(),
    }));
    onImport(created);
    onClose();
  };

  return (
    <>
      <HisModalShell
        isDarkMode={isDarkMode}
        title="從院內 OR 匯入手術紀錄"
        subtitle="勾選後帶入病歷號、姓名、診斷/術式與建議 Case Log 標籤"
        onClose={onClose}
        maxWidth="max-w-2xl"
        headerRight={
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            title="院內 HIS 設定"
            className="p-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
          >
            <Settings size={15} />
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          {/* 篩選列 */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1">
              {[
                ['今天', 0],
                ['近3天', 2],
                ['近7天', 6],
              ].map(([label, days]) => (
                <button
                  key={label as string}
                  type="button"
                  onClick={() => setQuickRange(days as number)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold hover:bg-indigo-100 cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={d1}
              onChange={e => setD1(e.target.value)}
              className="px-2 py-1 rounded-lg border border-black/15 dark:border-white/15 bg-white font-mono text-xs"
            />
            <span className="opacity-50">~</span>
            <input
              type="date"
              value={d2}
              onChange={e => setD2(e.target.value)}
              className="px-2 py-1 rounded-lg border border-black/15 dark:border-white/15 bg-white font-mono text-xs"
            />
            {divisions.length > 0 ? (
              <select
                value={division}
                onChange={e => setDivision(e.target.value)}
                className="px-2 py-1 rounded-lg border border-black/15 dark:border-white/15 bg-white text-xs"
              >
                {divisions.map(dv => (
                  <option key={dv.code} value={dv.code}>
                    {dv.code} {dv.shortName}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={division}
                onChange={e => setDivision(e.target.value)}
                placeholder="科別代碼"
                className="w-20 px-2 py-1 rounded-lg border border-black/15 dark:border-white/15 bg-white font-mono text-xs"
              />
            )}
            <button
              type="button"
              onClick={() => loadSurgeries()}
              disabled={loading}
              className="flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              查詢
            </button>
          </div>

          {doctorsInList.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="opacity-60 font-semibold">主治篩選：</span>
              <button
                type="button"
                onClick={() => setDrFilter('')}
                className={`px-2 py-0.5 rounded-full border cursor-pointer ${
                  !drFilter ? 'bg-indigo-600 text-white border-indigo-600' : 'border-black/15 opacity-70'
                }`}
              >
                全部 ({rows.length})
              </button>
              {doctorsInList.map(dr => (
                <button
                  key={dr}
                  type="button"
                  onClick={() => setDrFilter(dr)}
                  className={`px-2 py-0.5 rounded-full border cursor-pointer ${
                    drFilter === dr ? 'bg-indigo-600 text-white border-indigo-600' : 'border-black/15 opacity-70'
                  }`}
                >
                  {dr}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center opacity-60">正在連線院內 OR 伺服器查詢手術排程…</p>
          ) : queried && visibleRows.length === 0 ? (
            <p className="py-8 text-center opacity-60">此日期區間查無手術資料。</p>
          ) : (
            <div className="space-y-1.5 max-h-[48vh] overflow-y-auto pr-1">
              {visibleRows.map(({ r, key }) => {
                const checked = selected.has(key);
                const dup = isAlreadyInCharts(r);
                const suggested = suggestCaselogTags(r.sub, r.obj, library);
                return (
                  <label
                    key={key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-indigo-50/70 border-indigo-300'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(key)}
                      className="mt-1 accent-indigo-600"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-indigo-700">{r.chart}</span>
                        <span className="font-bold">{r.nam}</span>
                        {r.emp_nam && <span className="opacity-70">VS {r.emp_nam}</span>}
                        {r.opr_dat && <span className="font-mono text-[0.715rem] opacity-60">{r.opr_dat}</span>}
                        {r.opr_room && <span className="text-[0.715rem] opacity-60">{r.opr_room}房</span>}
                        {r.tc1 === '9' && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[0.68rem] font-bold">取消</span>
                        )}
                        {dup && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[0.68rem] font-bold">已匯入過</span>
                        )}
                      </div>
                      {r.sub && <p className="opacity-80"><span className="font-semibold">診斷：</span>{r.sub}</p>}
                      {r.obj && <p className="opacity-80"><span className="font-semibold">術式：</span>{r.obj}</p>}
                      {suggested.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap pt-0.5">
                          <span className="text-[0.68rem] opacity-50">預選標籤：</span>
                          {suggested.map(t => (
                            <span
                              key={t}
                              className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[0.68rem] font-semibold"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {/* 重複匯入即時提醒 */}
          {(() => {
            const dupCount = visibleRows.filter(({ r, key }) => selected.has(key) && isAlreadyInCharts(r)).length;
            return dupCount > 0 ? (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 flex items-center gap-2 font-semibold">
                <AlertCircle size={14} className="shrink-0" />
                <span>已勾選 {dupCount} 筆重複病患紀錄，匯入前將再次確認。</span>
              </div>
            ) : null;
          })()}

          {/* 底部動作列 */}
          <div className="flex items-center justify-between pt-2 border-t border-black/10 dark:border-white/10">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelected(new Set(visibleRows.map(v => v.key)))}
                className="font-semibold opacity-70 hover:opacity-100 cursor-pointer"
              >
                全選
              </button>
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="font-semibold opacity-70 hover:opacity-100 cursor-pointer"
              >
                全不選
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 h-9 rounded-xl font-bold opacity-70 hover:opacity-100 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={visibleRows.filter(v => selected.has(v.key)).length === 0}
                className="flex items-center gap-1 px-4 h-9 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
              >
                <Check size={14} className="stroke-[3]" />
                匯入選取 ({visibleRows.filter(v => selected.has(v.key)).length})
              </button>
            </div>
          </div>
        </div>
      </HisModalShell>

      {showSettings && (
        <HisSettingsModal
          isDarkMode={isDarkMode}
          onClose={() => setShowSettings(false)}
          onSaved={next => {
            setCfg(next);
            setDivision(next.division);
            loadSurgeries(next, next.division, d1, d2);
          }}
        />
      )}
    </>
  );
}

// ==================== 3. 院內住院病患匯入（NewPatientTab P2） ====================
export interface HisBedUpdate {
  id: string;
  mrn: string;
  bed: string;
  vs?: string;
  diagnosis?: string;
}

function getExistingPatientMrn(p: NewPatient): string {
  const direct = (p.mrn || '').trim();
  if (direct) return direct;
  const m = (p.note || '').match(/病歷號[：:]\s*(\d+)/);
  return m ? m[1] : '';
}

export function HisInpatientImportModal({
  isDarkMode,
  existingPatients,
  onImport,
  onClose,
}: {
  isDarkMode: boolean;
  existingPatients: NewPatient[];
  onImport: (items: NewPatient[], bedUpdates: HisBedUpdate[]) => void;
  onClose: () => void;
}) {
  const [cfg, setCfg] = useState<HisConfig>(() => loadHisConfig());
  const [showSettings, setShowSettings] = useState(false);
  const [divisions, setDivisions] = useState<HisDivision[]>([]);
  const [doctors, setDoctors] = useState<HisDoctor[]>([]);
  const [division, setDivision] = useState(cfg.division || '330');
  const [doctorCode, setDoctorCode] = useState(cfg.doctorCode || '');
  const [onlyToday, setOnlyToday] = useState(true);
  const [patients, setPatients] = useState<HisInpatient[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const todayIso = fmtIsoDate(new Date());
  const existingByMrn = new Map<string, NewPatient>();
  const existingNoMrnByBed = new Map<string, NewPatient>();
  existingPatients.forEach(p => {
    const mrn = getExistingPatientMrn(p);
    if (mrn) existingByMrn.set(mrn, p);
    else if (p.bed?.trim()) existingNoMrnByBed.set(p.bed.trim().toUpperCase(), p);
  });

  const findMatch = (hp: HisInpatient): { match?: NewPatient; bedChanged: boolean } => {
    const mrn = (hp.chartNumber || '').trim();
    const newBed = (hp.bedNumber || '').trim().toUpperCase();
    if (mrn && existingByMrn.has(mrn)) {
      const m = existingByMrn.get(mrn)!;
      const oldBed = (m.bed || '').trim().toUpperCase();
      return { match: m, bedChanged: !!newBed && oldBed !== newBed };
    }
    if (newBed && existingNoMrnByBed.has(newBed)) {
      return { match: existingNoMrnByBed.get(newBed)!, bedChanged: false };
    }
    return { bedChanged: false };
  };

  const loadPatients = async (targetCfg = cfg, targetDiv = division, targetDr = doctorCode) => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchHisInpatients(targetCfg.baseUrl, targetDiv, targetDr, targetCfg.pin);
      setPatients(list);
      const autoPick = new Set<string>();
      list.forEach(p => {
        const isToday = p.admissionDate === todayIso;
        const { match, bedChanged } = findMatch(p);
        if (bedChanged || (isToday && !match)) autoPick.add(p.chartNumber);
      });
      setSelected(autoPick);
    } catch (e: any) {
      setError(e?.message || '查詢失敗');
      setPatients([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHisMeta(cfg.baseUrl, cfg.pin).then(m => setDivisions(m.divisions || [])).catch(() => {});
    fetchHisDivDoctors(cfg.baseUrl, division, cfg.pin).then(setDoctors).catch(() => {});
    loadPatients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = patients.filter(p => !onlyToday || p.admissionDate === todayIso);

  const toggle = (chart: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      next.has(chart) ? next.delete(chart) : next.add(chart);
      return next;
    });

  const handleImport = () => {
    const picked = visible.filter(p => selected.has(p.chartNumber));
    if (!picked.length) return;
    const dupes = picked.filter(p => {
      const { match, bedChanged } = findMatch(p);
      return Boolean(match) && !bedChanged;
    });
    if (dupes.length > 0) {
      const names = dupes
        .slice(0, 6)
        .map(p => `• ${p.bedNumber} ${p.name}（${p.chartNumber}）`)
        .join('\n');
      const more = dupes.length > 6 ? `\n…等共 ${dupes.length} 位` : '';
      const ok = window.confirm(
        `提醒：以下 ${dupes.length} 位病患已存在於本班「新病人」清單（不會新增重複卡片，只會更新床號／主治／診斷）：\n\n${names}${more}\n\n確定繼續帶入／更新嗎？`
      );
      if (!ok) return;
    }
    const now = Date.now();
    const created: NewPatient[] = [];
    const bedUpdates: HisBedUpdate[] = [];
    picked.forEach((p, idx) => {
      const mrn = (p.chartNumber || '').trim();
      const bed = (p.bedNumber || '').trim().toUpperCase();
      const vs = (p.doctorName || '').trim();
      const dx = (p.fallbackDiagnosis || '').trim();
      const { match } = findMatch(p);
      if (match) {
        bedUpdates.push({
          id: match.id,
          mrn,
          bed: bed || match.bed,
          vs: vs || undefined,
          diagnosis: dx || undefined,
        });
      } else {
        created.push({
          id: `p-his-${now}-${idx}`,
          mrn,
          vs: vs || undefined,
          bed,
          name: '',
          diagnosis: dx || '待確認',
          note: '',
          orderDone: false,
          visited: false,
          chartDone: false,
          createdAt: new Date(now + idx).toISOString(),
        });
      }
    });
    onImport(created, bedUpdates);
    onClose();
  };

  return (
    <>
      <HisModalShell
        isDarkMode={isDarkMode}
        title="從院內帶入住院新病人"
        subtitle="依入院日或本科住院清單勾選帶入（不覆蓋現有紀錄）"
        onClose={onClose}
        maxWidth="max-w-xl"
        headerRight={
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            title="院內 HIS 設定"
            className="p-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
          >
            <Settings size={15} />
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 p-0.5 bg-black/5 dark:bg-white/10 rounded-lg">
              <button
                type="button"
                onClick={() => setOnlyToday(true)}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  onlyToday ? 'bg-white text-indigo-700 shadow-xs' : 'opacity-70'
                }`}
              >
                今日入院 ({patients.filter(p => p.admissionDate === todayIso).length})
              </button>
              <button
                type="button"
                onClick={() => setOnlyToday(false)}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  !onlyToday ? 'bg-white text-indigo-700 shadow-xs' : 'opacity-70'
                }`}
              >
                全部在院 ({patients.length})
              </button>
            </div>

            {divisions.length > 0 ? (
              <select
                value={division}
                onChange={e => {
                  const nextDiv = e.target.value;
                  setDivision(nextDiv);
                  setDoctorCode('');
                  fetchHisDivDoctors(cfg.baseUrl, nextDiv, cfg.pin).then(setDoctors).catch(() => setDoctors([]));
                  loadPatients(cfg, nextDiv, '');
                }}
                className="px-2 py-1 rounded-lg border border-black/15 dark:border-white/15 bg-white text-xs"
              >
                {divisions.map(dv => (
                  <option key={dv.code} value={dv.code}>
                    {dv.code} {dv.shortName}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={division}
                onChange={e => setDivision(e.target.value)}
                className="w-16 px-2 py-1 rounded-lg border border-black/15 bg-white font-mono text-xs"
              />
            )}

            {doctors.length > 0 && (
              <select
                value={doctorCode}
                onChange={e => {
                  setDoctorCode(e.target.value);
                  loadPatients(cfg, division, e.target.value);
                }}
                className="px-2 py-1 rounded-lg border border-black/15 dark:border-white/15 bg-white text-xs"
              >
                <option value="">全部 VS</option>
                {doctors.map(d => (
                  <option key={d.code} value={d.code}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => loadPatients()}
              disabled={loading}
              className="ml-auto flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              重新查詢
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center opacity-60">正在連線院內 MO 伺服器讀取住院清單…</p>
          ) : visible.length === 0 ? (
            <p className="py-8 text-center opacity-60">
              {onlyToday ? '今日尚無本科新入院病患，可切換「全部在院」查看。' : '查無在院病患。'}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[48vh] overflow-y-auto pr-1">
              {visible.map(p => {
                const checked = selected.has(p.chartNumber);
                const { match, bedChanged } = findMatch(p);
                return (
                  <label
                    key={p.chartNumber}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-indigo-50/70 border-indigo-300'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(p.chartNumber)}
                      className="mt-1 accent-indigo-600"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-indigo-700">{p.bedNumber}</span>
                        <span className="font-bold">{p.name}</span>
                        <span className="font-mono text-[0.715rem] opacity-60">{p.chartNumber}</span>
                        {p.doctorName && <span className="text-[0.715rem] opacity-70">VS {p.doctorName}</span>}
                        <span className="ml-auto font-mono text-[0.715rem] opacity-50">{p.admissionDate}</span>
                        {bedChanged && match ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[0.68rem] font-bold">
                            換床 {match.bed} → {p.bedNumber}
                          </span>
                        ) : match ? (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[0.68rem] font-bold">本班已有</span>
                        ) : null}
                      </div>
                      {p.fallbackDiagnosis && <p className="opacity-80">{p.fallbackDiagnosis}</p>}
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {(() => {
            const dupCount = visible.filter(p => {
              if (!selected.has(p.chartNumber)) return false;
              const { match, bedChanged } = findMatch(p);
              return Boolean(match) && !bedChanged;
            }).length;
            return dupCount > 0 ? (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 flex items-center gap-2 font-semibold">
                <AlertCircle size={14} className="shrink-0" />
                <span>已勾選 {dupCount} 位本班已存在的病患（重複病患將只更新資料，送出前會再次提醒）。</span>
              </div>
            ) : null;
          })()}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/10 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-3 h-9 rounded-xl font-bold opacity-70 hover:opacity-100 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={visible.filter(p => selected.has(p.chartNumber)).length === 0}
              className="flex items-center gap-1 px-4 h-9 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
            >
              <Check size={14} className="stroke-[3]" />
              帶入 / 更新 ({visible.filter(p => selected.has(p.chartNumber)).length})
            </button>
          </div>
        </div>
      </HisModalShell>

      {showSettings && (
        <HisSettingsModal
          isDarkMode={isDarkMode}
          onClose={() => setShowSettings(false)}
          onSaved={next => {
            setCfg(next);
            setDivision(next.division);
            loadPatients(next, next.division, '');
          }}
        />
      )}
    </>
  );
}

// ==================== 4. 院內病患報告查詢 Modal（Favorites / ChartsTab） ====================
export function HisPatientReportModal({
  isDarkMode,
  mrn,
  patientLabel,
  onAppendNote,
  onClose,
}: {
  isDarkMode: boolean;
  mrn: string;
  patientLabel?: string;
  onAppendNote?: (summary: string) => void;
  onClose: () => void;
}) {
  const [cfg, setCfg] = useState<HisConfig>(() => loadHisConfig());
  const [showSettings, setShowSettings] = useState(false);
  const [tab, setTab] = useState<'summary' | 'exams' | 'labs' | 'meds'>('exams');
  const [detail, setDetail] = useState<HisPatientDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedIdentity, setCopiedIdentity] = useState(false);

  const load = async (targetCfg = cfg) => {
    setLoading(true);
    setError('');
    try {
      const [d, surgeries, entOpd] = await Promise.all([
        fetchHisPatientDetail(targetCfg.baseUrl, mrn, { division: targetCfg.division }, targetCfg.pin),
        fetchHisPatientSurgeries(targetCfg.baseUrl, mrn, targetCfg.pin),
        fetchHisLatestEntOpd(targetCfg.baseUrl, mrn, targetCfg.pin),
      ]);
      setDetail({ ...d, surgeries, entOpd });
    } catch (e: any) {
      setError(e?.message || '查詢失敗');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mrn]);

  const resolvedMrn = (detail?.chartNumber || mrn || '').trim();
  const resolvedName = (detail?.patientName || '').trim();

  const handleCopy = async () => {
    if (!detail) return;
    try {
      await navigator.clipboard.writeText(formatDetailSummary(detail, { mrn: resolvedMrn, name: resolvedName }));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleCopyIdentity = async () => {
    const text = [resolvedMrn, resolvedName].filter(Boolean).join(' ');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdentity(true);
      setTimeout(() => setCopiedIdentity(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <HisModalShell
        isDarkMode={isDarkMode}
        title={resolvedName ? `院內報告查詢 · ${resolvedName} (${resolvedMrn})` : `院內報告查詢 · ${resolvedMrn}`}
        subtitle={patientLabel || '檢驗數值、檢查／病理報告與現行用藥'}
        onClose={onClose}
        maxWidth="max-w-2xl"
        headerRight={
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => load()}
              disabled={loading}
              title="重新整理"
              className="p-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              title="院內 HIS 設定"
              className="p-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
            >
              <Settings size={15} />
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <p className="py-10 text-center opacity-60">正在從院內系統讀取診斷、用藥、檢驗與檢查報告…</p>
          ) : detail ? (
            <>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.07] border border-black/10 dark:border-white/10">
                <div className="flex items-center gap-3 min-w-0 flex-wrap">
                  <span className="inline-flex items-center gap-1">
                    <span className="opacity-55">病歷號</span>
                    <span className="font-mono font-bold select-all">{resolvedMrn}</span>
                  </span>
                  {resolvedName && (
                    <span className="inline-flex items-center gap-1">
                      <span className="opacity-55">姓名</span>
                      <span className="font-bold select-all">{resolvedName}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCopyIdentity}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-black/15 dark:border-white/15 font-bold hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  {copiedIdentity ? <Check size={12} className="text-emerald-600 stroke-[3]" /> : <ClipboardCopy size={12} />}
                  {copiedIdentity ? '已複製' : '複製病歷/姓名'}
                </button>
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-black/5 dark:bg-white/10 rounded-xl">
                {(
                  [
                    ['exams', `檢查/病理 (${detail.examinations.length})`, FileText],
                    ['labs', `檢驗 (${detail.labTests.length})`, FlaskConical],
                    ['meds', `用藥 (${detail.medications.length})`, Pill],
                    ['summary', detail.surgeries?.length ? `診斷/手術 (${detail.surgeries.length})` : '診斷問題', Stethoscope],
                  ] as const
                ).map(([k, label, Icon]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTab(k)}
                    className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg font-bold cursor-pointer ${
                      tab === k ? 'bg-white text-indigo-700 shadow-xs' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    <Icon size={12} />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>

              <div className="max-h-[50vh] overflow-y-auto space-y-2 pr-1">
                {tab === 'summary' && (
                  <div className="p-3 rounded-xl border border-black/10 dark:border-white/10 space-y-2">
                    <p className="font-bold opacity-70">診斷 / 問題清單</p>
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {detail.diagnosis || '（此病患目前無在院問題清單診斷）'}
                    </p>
                  </div>
                )}

                {tab === 'summary' && detail.surgeries?.map(op => (
                  <div key={`${op.opr_dat}-${op.opr_seq}-${op.obj}`} className="p-3 rounded-xl border border-black/10 dark:border-white/10">
                    <p className="whitespace-pre-wrap leading-relaxed">{formatSurgeryNote(op)}</p>
                  </div>
                ))}

                {tab === 'summary' && detail.entOpd && (
                  <div className="p-3 rounded-xl border border-black/10 dark:border-white/10">
                    <p className="whitespace-pre-wrap leading-relaxed">{formatOpdNote(detail.entOpd)}</p>
                  </div>
                )}

                {tab === 'exams' && (
                  detail.examinations.length === 0 ? (
                    <p className="py-6 text-center opacity-60">近 180 天查無檢查／病理報告。</p>
                  ) : (
                    detail.examinations.map(ex => (
                      <div key={ex.id} className="p-3 rounded-xl border border-black/10 dark:border-white/10 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-indigo-700">{ex.name}</span>
                          <span className="font-mono text-[0.715rem] opacity-60">{ex.orderedDate}</span>
                        </div>
                        {ex.finding ? (
                          <p className="whitespace-pre-wrap leading-relaxed opacity-85 font-mono text-[0.75rem]">
                            {ex.finding}
                          </p>
                        ) : (
                          <p className="italic opacity-50">（尚無報告全文）</p>
                        )}
                      </div>
                    ))
                  )
                )}

                {tab === 'labs' && (
                  detail.labTests.length === 0 ? (
                    <p className="py-6 text-center opacity-60">近 90 天查無檢驗數值（已出院病患可能無 id_no 快取）。</p>
                  ) : (
                    <div className="divide-y divide-black/10 dark:divide-white/10 border border-black/10 dark:border-white/10 rounded-xl overflow-hidden">
                      {detail.labTests.map(l => {
                        const dir = l.abnormalDir || l.flag;
                        return (
                          <div key={l.id} className="flex items-center gap-2 px-3 py-1.5">
                            <span className="font-mono text-[0.715rem] opacity-50 w-20 shrink-0">{l.orderedDate}</span>
                            <span className="font-semibold flex-1 truncate">{l.name}</span>
                            <span
                              className={`font-mono font-bold ${
                                dir === 'H'
                                  ? 'text-rose-600'
                                  : dir === 'L'
                                  ? 'text-sky-600'
                                  : l.isAbnormal
                                  ? 'text-amber-600'
                                  : ''
                              }`}
                            >
                              {l.value} {l.unit}
                              {dir ? ` (${dir})` : ''}
                            </span>
                            {l.referenceRange && (
                              <span className="font-mono text-[0.68rem] opacity-50 hidden sm:inline">
                                [{l.referenceRange}]
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {tab === 'meds' && (
                  detail.medications.length === 0 ? (
                    <p className="py-6 text-center opacity-60">查無現行住院用藥。</p>
                  ) : (
                    <div className="divide-y divide-black/10 dark:divide-white/10 border border-black/10 dark:border-white/10 rounded-xl overflow-hidden">
                      {detail.medications.map(m => {
                        const meta = [m.dose || m.dosage, m.frequency, m.route].filter(Boolean).join(' · ');
                        return (
                          <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold truncate">{m.name}</p>
                              {meta && <p className="opacity-65">{meta}</p>}
                            </div>
                            <span className="font-mono text-[0.715rem] opacity-50 shrink-0">{m.startDate}</span>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1 px-3 h-9 rounded-xl border border-black/15 dark:border-white/15 font-bold hover:bg-black/5 cursor-pointer"
                >
                  {copied ? <Check size={13} className="text-emerald-600 stroke-[3]" /> : <ClipboardCopy size={13} />}
                  {copied ? '已複製摘要' : '複製摘要'}
                </button>
                {onAppendNote && (
                  <button
                    type="button"
                    onClick={() => {
                      onAppendNote(formatDetailSummary(detail, { mrn: resolvedMrn, name: resolvedName }));
                      onClose();
                    }}
                    className="flex items-center gap-1 px-3.5 h-9 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 cursor-pointer"
                  >
                    <FilePlus2 size={13} />
                    附加到筆記
                  </button>
                )}
              </div>
            </>
          ) : null}
        </div>
      </HisModalShell>

      {showSettings && (
        <HisSettingsModal
          isDarkMode={isDarkMode}
          onClose={() => setShowSettings(false)}
          onSaved={next => {
            setCfg(next);
            load(next);
          }}
        />
      )}
    </>
  );
}
