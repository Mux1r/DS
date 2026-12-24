/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { DutyState, SyncStatus, Shift, FavoritePatient, LostShift } from '../types';
import { generateHandoverText } from '../utils';
import Tour, { TourStep } from './Tour';
import Feedback from './Feedback';
import BrandMark from './BrandMark';
import HomeIconGuide from './HomeIconGuide';
import HelpModal from './HelpModal';
import InstallPrompt, { InstallGuideModal, isAppStandalone } from './InstallPrompt';
import { installedPlatform, type IconStyle } from '../homeIcon';
import ShiftManager, { shiftLabel } from './ShiftManager';
import { FavoritesManager } from './Favorites';
import { HIS_ROLE_LABEL, HisSettingsModal } from './HisModals';
import { getHisRole, isBedFillOn, isHisFeatureEnabled } from '../services/hisService';
import { version } from '@/package.json';
import {
  ClipboardCopy,
  Check,
  X,
  RotateCw,
  CalendarDays,
  Sun,
  Moon,
  HelpCircle,
  History,
  MessageSquareWarning,
  Sparkles,
  Star,
  Building2,
  Smartphone,
} from 'lucide-react';

interface HeaderProps {
  state: DutyState;
  syncStatus: SyncStatus;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (open: boolean) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  iconStyle: IconStyle;
  onChangeIconStyle: (style: IconStyle) => void;
  user?: User | null;
  onSignOut?: () => void;
  availableShifts?: Shift[];
  selectedShiftId?: string;
  onSelectShift?: (id: string) => void;
  onEditShift?: (id: string, startDate: string, endDate: string) => void;
  onDeleteShift?: (id: string) => void;
  onFindLostShifts?: () => Promise<LostShift[]>;
  onRestoreShifts?: (ids: string[]) => boolean;
  favorites: FavoritePatient[];
  onFavoritesChange: (next: FavoritePatient[]) => boolean;
  appMode: 'duty' | 'charts';
  onHisSettingsChange: () => void;
  isHelpOpen: boolean;
  setIsHelpOpen: (open: boolean) => void;
}

// 設定頁照 HMSS 控制中心：框線、透明度、排版都相同。不能單寫 bg-white，深色模式會被 index.css 強制改成實色
const GLASS = 'bg-white/60 dark:bg-white/5 border border-slate-200 dark:border-white/10';
const GLASS_HOVER = 'hover:bg-white/80 dark:hover:bg-white/10';
// 設定清單的一列：有沒有切換鈕，高度都一樣
const ROW = 'w-full min-h-14 flex items-center justify-between gap-3 px-4 py-2 text-left';

// 使用教學的步驟（target 對應畫面元素的 data-tour）
const TOUR_STEPS: TourStep[] = [
  { target: 'shift', title: '值班區間', body: '目前的值班。今天還沒有值班時，按旁邊的「＋」新增。' },
  { target: 'phone', title: '電話速記', body: '來電時按這裡，記下床號和內容，再選要存到哪一區。' },
  { target: 'tabs', title: '三個功能', body: '數字是還沒完成的項目數。' },
  { target: 'patient-dots', click: '#tab-btn-new-patients', title: '新病人的三個點', body: '紅＝醫囑、黃＝探視、綠＝病歷，做完點一下變灰。按旁邊的 ⋮ 可以直接寫備註。' },
  { target: 'add', title: '新增', body: '在目前的分頁新增一筆。點卡片可以編輯。' },
  { target: 'settings', title: '設定', body: '值班管理、收藏病人、院內連線、安裝 App、使用教學與更新紀錄都在這裡。' },
];

export default function Header({ state, syncStatus, isSidebarOpen, setIsSidebarOpen, isDarkMode, onToggleDarkMode, iconStyle, onChangeIconStyle, user, onSignOut, availableShifts = [], selectedShiftId = '', onSelectShift, onEditShift, onDeleteShift, onFindLostShifts, onRestoreShifts, favorites, onFavoritesChange, appMode, onHisSettingsChange, isHelpOpen, setIsHelpOpen }: HeaderProps) {
  const appIconSrc = `${import.meta.env.BASE_URL}${iconStyle === 'mascot' ? 'mascot-192.png?v=5' : 'icon-192.png?v=4'}`;
  const [copiedHandover, setCopiedHandover] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isStandalone] = useState(isAppStandalone);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const handleInstallApp = async () => {
    if (!deferredPrompt) {
      setIsInstallGuideOpen(true);
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setDeferredPrompt(null);
  };
  // 已安裝的 app 圖示不會跟著變，切換後引導使用者重新安裝
  const [isIconGuideOpen, setIsIconGuideOpen] = useState(false);
  const [iconGuidePlatform] = useState(installedPlatform);
  const chooseIconStyle = (style: IconStyle) => {
    if (style === iconStyle) return;
    onChangeIconStyle(style);
    // 拿掉專用連結的參數，不然重新整理會蓋掉剛選的
    if (new URLSearchParams(window.location.search).has('icon')) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    if (iconGuidePlatform && localStorage.getItem('duty_icon_guide_off') !== '1') setIsIconGuideOpen(true);
  };
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
  const [isShiftSectionOpen, setIsShiftSectionOpen] = useState(false);
  const [isHisSettingsOpen, setIsHisSettingsOpen] = useState(false);
  const hisEnabled = isHisFeatureEnabled();
  const selectedShift = availableShifts.find(s => s.id === selectedShiftId);

  // Live digital clock
  const [currentTime, setCurrentTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Esc 關掉最上層：先回報視窗，再設定頁（教學自己處理 Esc）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isFeedbackOpen) setIsFeedbackOpen(false);
      else if (isHelpOpen) setIsHelpOpen(false);
      else if (isHisSettingsOpen) setIsHisSettingsOpen(false);
      else if (isFavoritesOpen) setIsFavoritesOpen(false);
      else if (isShiftSectionOpen) setIsShiftSectionOpen(false);
      else if (isSidebarOpen && !isTourOpen) setIsSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isFeedbackOpen, isHelpOpen, setIsHelpOpen, isHisSettingsOpen, isFavoritesOpen, isShiftSectionOpen, isSidebarOpen, isTourOpen, setIsSidebarOpen]);

  const formatLocalDate = (d: Date) => {
    const options: Intl.DateTimeFormatOptions = { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric', 
      weekday: 'short' 
    };
    return d.toLocaleDateString('zh-TW', options);
  };

  const formatLocalTime = (d: Date) => {
    return d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  };

  const handleCopyHandover = () => {
    const text = generateHandoverText(state);
    navigator.clipboard.writeText(text);
    setCopiedHandover(true);
    setTimeout(() => setCopiedHandover(false), 2000);
  };

  return (
    <>
      {isSidebarOpen && (
        <div
          id="sidebar-drawer-portal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
          className="fixed inset-0 z-50 flex flex-col bg-white/30 dark:bg-[#232320]/30 backdrop-blur-md pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] animate-fade-in"
        >
          <div className="shrink-0 border-b border-slate-200 dark:border-white/10">
            <div className="max-w-md mx-auto px-4 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BrandMark mascot={iconStyle === 'mascot'} className="w-8 h-8 shrink-0 text-indigo-600" />
                <div>
                  <h2 id="settings-title" className="text-base font-bold leading-tight text-slate-800">設定</h2>
                  <p className="text-[11px] text-slate-600">Pheluna</p>
                </div>
              </div>
              <button
                type="button"
                id="close-sidebar-btn"
                onClick={() => setIsSidebarOpen(false)}
                aria-label="關閉設定"
                className="p-2 rounded-full text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar">
            {/* 字級寫在 span 上：index.css 對 button 設了 font-size: inherit */}
            <div className="max-w-md mx-auto px-4 py-6 space-y-5">
              {/* 帳號：直接一列，不包卡片 */}
              {user && (
                <div className="flex items-center gap-3 px-1">
                  {user.photoURL ? (
                    <img src={user.photoURL} referrerPolicy="no-referrer" alt="" className="w-10 h-10 rounded-full shrink-0" />
                  ) : (
                    <span className="w-10 h-10 rounded-full bg-indigo-150 flex items-center justify-center shrink-0 text-sm font-bold text-indigo-700">
                      {(user.displayName || user.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-800 truncate">{user.displayName || user.email}</p>
                    <p className="flex items-center gap-1.5 text-[11px] text-slate-600">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncStatus.error ? 'bg-rose-500' : syncStatus.isSyncing ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                      {syncStatus.error ? '同步失敗，請檢查網路' : syncStatus.isSyncing ? '同步中…' : '已同步'}
                    </p>
                  </div>
                  <button type="button" onClick={onSignOut} className="shrink-0 cursor-pointer">
                    <span className="text-xs font-bold text-rose-500 hover:underline">登出</span>
                  </button>
                </div>
              )}

              {/* 值班管理、收藏病人：兩張並排，用日期和數字說話 */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setIsShiftSectionOpen(true)}
                  aria-haspopup="dialog"
                  className={`p-4 rounded-2xl text-left cursor-pointer ${GLASS} ${GLASS_HOVER}`}
                >
                  <CalendarDays size={16} className="text-indigo-600" />
                  <span className="flex items-center h-6 text-sm font-bold mt-3 text-slate-800">{selectedShift ? shiftLabel(selectedShift) : '還沒有值班'}</span>
                  <span className="block text-[11px] mt-1 text-slate-600">值班管理</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsFavoritesOpen(true)}
                  aria-haspopup="dialog"
                  className={`p-4 rounded-2xl text-left cursor-pointer ${GLASS} ${GLASS_HOVER}`}
                >
                  <Star size={16} className={`text-amber-600 ${favorites.length ? 'fill-current' : ''}`} />
                  <span className="block text-2xl font-bold mt-3 leading-none text-slate-800">{favorites.length}</span>
                  <span className="block text-[11px] mt-1 text-slate-600">收藏病人</span>
                </button>
              </div>

              {/* 其餘設定：一組分隔列表 */}
              <div className={`rounded-2xl divide-y divide-slate-200 dark:divide-white/10 ${GLASS}`}>
                <div className={ROW}>
                  <span className="text-sm font-bold text-slate-800">外觀</span>
                  {/* 滑動式主題切換（同 HMSS） */}
                  <div className="relative w-32 h-10 p-1 rounded-xl flex items-center gap-1 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                    <span
                      aria-hidden
                      className="absolute top-1 bottom-1 left-1 w-[calc(50%-6px)] rounded-lg bg-[#fafaf9] dark:bg-[#3a3a34] border border-slate-200 dark:border-white/10 shadow-md transition-transform duration-[260ms] ease-[cubic-bezier(0.3,0.9,0.3,1)]"
                      style={{ transform: isDarkMode ? 'translateX(calc(100% + 4px))' : 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => isDarkMode && onToggleDarkMode()}
                      aria-label="淺色"
                      aria-pressed={!isDarkMode}
                      className={`relative flex-1 h-full flex items-center justify-center cursor-pointer ${!isDarkMode ? 'text-amber-500' : 'text-slate-600'}`}
                    >
                      <Sun size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => !isDarkMode && onToggleDarkMode()}
                      aria-label="深色"
                      aria-pressed={isDarkMode}
                      className={`relative flex-1 h-full flex items-center justify-center cursor-pointer ${isDarkMode ? 'text-indigo-500' : 'text-slate-600'}`}
                    >
                      <Moon size={16} />
                    </button>
                  </div>
                </div>
                <div className={ROW}>
                  <span className="text-sm font-bold text-slate-800">圖示風格</span>
                  <div className="relative w-44 h-10 p-1 rounded-xl flex items-center gap-1 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                    <span
                      aria-hidden
                      className="absolute top-1 bottom-1 left-1 w-[calc(50%-6px)] rounded-lg bg-[#fafaf9] dark:bg-[#3a3a34] border border-slate-200 dark:border-white/10 shadow-md transition-transform duration-[260ms] ease-[cubic-bezier(0.3,0.9,0.3,1)]"
                      style={{ transform: iconStyle === 'mascot' ? 'translateX(calc(100% + 4px))' : 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => chooseIconStyle('pro')}
                      aria-pressed={iconStyle === 'pro'}
                      className={`relative flex-1 h-full flex items-center justify-center gap-1.5 cursor-pointer ${iconStyle === 'pro' ? 'text-slate-800' : 'text-slate-600'}`}
                    >
                      <BrandMark mascot={false} className="w-[18px] h-[18px] shrink-0" />
                      <span className="text-xs font-bold">原始</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => chooseIconStyle('mascot')}
                      aria-pressed={iconStyle === 'mascot'}
                      className={`relative flex-1 h-full flex items-center justify-center gap-1.5 cursor-pointer ${iconStyle === 'mascot' ? 'text-slate-800' : 'text-slate-600'}`}
                    >
                      <BrandMark mascot className="w-[18px] h-[18px] shrink-0" />
                      <span className="text-xs font-bold">醫療姬</span>
                    </button>
                  </div>
                </div>
                <button type="button" onClick={() => setIsHisSettingsOpen(true)} aria-haspopup="dialog" className={`${ROW} cursor-pointer`}>
                  <span className="text-sm font-bold text-slate-800">院內連線</span>
                  <span className="ml-auto text-[11px] text-slate-600">{HIS_ROLE_LABEL[getHisRole()]}{isBedFillOn() ? ' · 自動帶入' : ''}</span>
                  <Building2 size={16} className="text-indigo-600 shrink-0" />
                </button>
                <button type="button" id="copy-handover-text-btn" onClick={handleCopyHandover} className={`${ROW} cursor-pointer`}>
                  <span className="text-sm font-bold text-slate-800" aria-live="polite">{copiedHandover ? '已複製交班簡報' : '複製交班簡報'}</span>
                  {copiedHandover ? <Check size={16} className="text-emerald-600 stroke-[3] shrink-0" /> : <ClipboardCopy size={16} className="text-indigo-600 shrink-0" />}
                </button>
                {iconGuidePlatform && (
                  <button type="button" onClick={() => setIsIconGuideOpen(true)} aria-haspopup="dialog" className={`${ROW} cursor-pointer`}>
                    <span className="text-sm font-bold text-slate-800">{iconGuidePlatform === 'windows' ? '更換 App 圖示' : '更換主畫面圖示'}</span>
                    <Smartphone size={16} className="text-indigo-600 shrink-0" />
                  </button>
                )}
                {!isStandalone && (
                  <button type="button" onClick={() => { setIsSidebarOpen(false); handleInstallApp(); }} className={`${ROW} cursor-pointer`}>
                    <span className="text-sm font-bold text-slate-800">安裝 App</span>
                    <Smartphone size={16} className="text-indigo-600 shrink-0" />
                  </button>
                )}
                {appMode === 'duty' && (
                  <button type="button" onClick={() => { setIsSidebarOpen(false); setIsTourOpen(true); }} className={`${ROW} cursor-pointer`}>
                    <span className="text-sm font-bold text-slate-800">使用教學</span>
                    <Sparkles size={16} className="text-indigo-600 shrink-0" />
                  </button>
                )}
                <button type="button" onClick={() => { setIsSidebarOpen(false); setIsHelpOpen(true); }} aria-haspopup="dialog" className={`${ROW} cursor-pointer`}>
                  <span className="text-sm font-bold text-slate-800">更新紀錄</span>
                  <History size={16} className="text-indigo-600 shrink-0" />
                </button>
                <button type="button" onClick={() => window.location.reload()} className={`${ROW} cursor-pointer`}>
                  <span className="text-sm font-bold text-slate-800">重新整理</span>
                  <RotateCw size={16} className="text-indigo-600 shrink-0" />
                </button>
              </div>

              {/* 意見回報 */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsFeedbackOpen(true)}
                  className={`flex-1 flex items-center justify-center gap-1.5 h-10 rounded-full cursor-pointer ${GLASS} ${GLASS_HOVER}`}
                >
                  <MessageSquareWarning size={16} className="text-rose-600" />
                  <span className="text-xs font-bold text-slate-700">意見回報</span>
                </button>
              </div>

              {/* 關於 */}
              <div className="flex flex-col items-center pt-4">
                <BrandMark mascot={iconStyle === 'mascot'} className="w-12 h-12 text-indigo-600" />
                <p className="text-sm font-bold mt-2.5 text-slate-800">Phe<span className="text-indigo-600">luna</span> 值班</p>
              </div>
              <p className="text-center text-[10px] text-slate-600">v{version} · 僅供個人值班紀錄使用</p>
            </div>
          </div>
        </div>
      )}

      {isShiftSectionOpen && (
        <ShiftManager
          shifts={availableShifts}
          selectedShiftId={selectedShiftId}
          isDarkMode={isDarkMode}
          onSelect={id => { onSelectShift?.(id); setIsShiftSectionOpen(false); setIsSidebarOpen(false); }}
          onEdit={(id, start, end) => onEditShift?.(id, start, end)}
          onDelete={id => onDeleteShift?.(id)}
          onFindLost={onFindLostShifts}
          onRestore={onRestoreShifts}
          onClose={() => setIsShiftSectionOpen(false)}
        />
      )}
      {isFavoritesOpen && (
        <FavoritesManager isDarkMode={isDarkMode} favorites={favorites} onChange={onFavoritesChange} onClose={() => setIsFavoritesOpen(false)} />
      )}
      {isHisSettingsOpen && (
        <HisSettingsModal
          isDarkMode={isDarkMode}
          onClose={() => setIsHisSettingsOpen(false)}
          onSaved={onHisSettingsChange}
        />
      )}
      {isIconGuideOpen && iconGuidePlatform && (
        <HomeIconGuide
          platform={iconGuidePlatform}
          iconStyle={iconStyle}
          iconSrc={appIconSrc}
          his={hisEnabled}
          isDarkMode={isDarkMode}
          onClose={() => setIsIconGuideOpen(false)}
          onLater={() => { localStorage.setItem('duty_icon_guide_off', '1'); setIsIconGuideOpen(false); }}
        />
      )}
      {isFeedbackOpen && <Feedback user={user} isDarkMode={isDarkMode} onClose={() => setIsFeedbackOpen(false)} />}
      {isHelpOpen && (
        <HelpModal
          isDarkMode={isDarkMode}
          onClose={() => setIsHelpOpen(false)}
          // 教學講的是值班列表的畫面，病歷紀錄模式不提供
          onStartTour={appMode === 'duty' ? () => { setIsHelpOpen(false); setIsTourOpen(true); } : undefined}
        />
      )}
      {isTourOpen && <Tour steps={TOUR_STEPS} isDarkMode={isDarkMode} onClose={() => setIsTourOpen(false)} />}
      <InstallPrompt
        appName="Pheluna"
        isDarkMode={isDarkMode}
        isStandalone={isStandalone}
        hasDeferredPrompt={!!deferredPrompt}
        onInstall={handleInstallApp}
      />
      <InstallGuideModal
        open={isInstallGuideOpen}
        appName="Pheluna"
        isDarkMode={isDarkMode}
        onClose={() => setIsInstallGuideOpen(false)}
      />
    </>
  );
}
