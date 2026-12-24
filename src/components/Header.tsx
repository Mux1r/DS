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
import Segment from './Segment';
import ControlTile from './ControlTile';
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
  Share2,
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

// 使用教學的步驟（target 對應畫面元素的 data-tour）
const TOUR_STEPS: TourStep[] = [
  { target: 'shift', title: '值班區間', body: '目前的值班。今天還沒有值班時，按旁邊的「＋」新增。' },
  { target: 'phone', title: '電話速記', body: '來電時按這裡，記下床號和內容，再選要存到哪一區。' },
  { target: 'tabs', title: '三個功能', body: '數字是還沒完成的項目數。' },
  { target: 'patient-dots', click: '#tab-btn-new-patients', title: '新病人的三個點', body: '紅＝醫囑、黃＝探視、綠＝病歷，做完點一下變灰。按旁邊的 ⋮ 可以直接寫備註。' },
  { target: 'add', title: '新增', body: '在目前的分頁新增一筆。點卡片可以編輯。' },
  { target: 'settings', title: '設定', body: '值班管理、收藏病人、院內連線、主題、圖示和更新紀錄都在這裡。' },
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
  // 手機開系統分享選單，電腦直接複製；只給首頁網址，不帶參數
  const [copiedLink, setCopiedLink] = useState(false);
  const shareApp = async () => {
    const url = new URL('./', window.location.href).href;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: 'Pheluna 值班', url }).catch(() => {}); // 使用者自己取消
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      window.prompt('請手動複製網址', url);
    }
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
            <div className="max-w-md mx-auto px-4 py-5 space-y-6 text-slate-800">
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

              {/* Luna 自己的功能：值班一大塊，旁邊收藏與院內連線，交班簡報是動作所以獨立一條 */}
              <div className="grid grid-cols-2 gap-2.5">
                <ControlTile kind="big" className="row-span-2" icon={<CalendarDays size={18} />} color="#3b82f6" label={selectedShift ? shiftLabel(selectedShift) : '還沒有值班'} sub="值班管理" aria-haspopup="dialog" onClick={() => setIsShiftSectionOpen(true)} />
                <ControlTile kind="pill" icon={<Star size={18} className={favorites.length ? 'fill-current' : ''} />} color="#f59e0b" label="收藏病人" sub={`${favorites.length} 位`} aria-haspopup="dialog" onClick={() => setIsFavoritesOpen(true)} />
                <ControlTile kind="pill" icon={<Building2 size={18} />} color="#0ea5a4" label="院內連線" sub={HIS_ROLE_LABEL[getHisRole()] + (isBedFillOn() ? ' · 自動帶入' : '')} aria-haspopup="dialog" onClick={() => setIsHisSettingsOpen(true)} />
                <ControlTile kind="slim" className="col-span-2" id="copy-handover-text-btn" icon={copiedHandover ? <Check size={15} /> : <ClipboardCopy size={15} />} color="#10b981" label={copiedHandover ? '已複製交班簡報' : '複製交班簡報'} onClick={handleCopyHandover} />
              </div>

              {/* 以下四個 app 都相同：外觀、動作、紀錄與回報 */}
              <div className="tile h-12 px-4 rounded-full justify-between">
                <span className="text-xs font-medium">主題</span>
                <Segment
                  label="主題"
                  value={isDarkMode ? 'dark' : 'light'}
                  onChange={mode => (mode === 'dark') !== isDarkMode && onToggleDarkMode()}
                  options={[
                    { value: 'light', label: '淺色', content: <Sun size={16} />, activeClass: 'text-amber-500' },
                    { value: 'dark', label: '深色', content: <Moon size={16} />, activeClass: 'text-indigo-500' },
                  ]}
                />
                <span className="w-px h-5 bg-current opacity-15" />
                <span className="text-xs font-medium">圖示</span>
                <Segment
                  label="圖示"
                  value={iconStyle}
                  onChange={chooseIconStyle}
                  options={[
                    { value: 'pro', label: '原始', content: <BrandMark mascot={false} className="w-[18px] h-[18px]" />, activeClass: 'text-indigo-600' },
                    { value: 'mascot', label: '醫療姬', content: <BrandMark mascot className="w-[18px] h-[18px]" />, activeClass: 'text-pink-500' },
                  ]}
                />
              </div>

              <div className="grid grid-flow-col auto-cols-fr">
                <ControlTile kind="round" icon={<Share2 size={20} />} color="#3b82f6" label={copiedLink ? '已複製' : '分享網址'} onClick={shareApp} />
                {iconGuidePlatform ? (
                  <ControlTile kind="round" icon={<Smartphone size={20} />} color="#22a55b" label="更換圖示" aria-haspopup="dialog" onClick={() => setIsIconGuideOpen(true)} />
                ) : (
                  <ControlTile kind="round" icon={<Smartphone size={20} />} color="#22a55b" label="安裝 App" onClick={() => { setIsSidebarOpen(false); handleInstallApp(); }} />
                )}
                <ControlTile kind="round" icon={<RotateCw size={20} />} color="#06a3b7" label="重新整理" onClick={() => window.location.reload()} />
                {appMode === 'duty' && <ControlTile kind="round" icon={<Sparkles size={20} />} color="#f59e0b" label="使用教學" onClick={() => { setIsSidebarOpen(false); setIsTourOpen(true); }} />}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <ControlTile kind="slim" icon={<History size={15} />} color="#8b5cf6" label="更新紀錄" aria-haspopup="dialog" onClick={() => { setIsSidebarOpen(false); setIsHelpOpen(true); }} />
                <ControlTile kind="slim" icon={<MessageSquareWarning size={15} />} color="#f43f5e" label="意見回報" aria-haspopup="dialog" onClick={() => setIsFeedbackOpen(true)} />
              </div>

              {/* 關於 */}
              <div className="pt-1 text-center text-[11px] text-slate-600">
                <p className="flex items-center justify-center gap-1.5">
                  <BrandMark mascot={iconStyle === 'mascot'} className="w-5 h-5 text-indigo-600" />
                  <span className="text-xs font-bold text-slate-800">Phe<span className="text-indigo-600">luna</span> 值班</span>
                  v{version}
                </p>
                <p className="mt-1">僅供個人值班紀錄使用</p>
              </div>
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
