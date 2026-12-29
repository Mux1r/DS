/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createPortal } from 'react-dom';
import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { DutyState, SyncStatus, Shift, FavoritePatient, LostShift } from '../types';
import { generateHandoverText } from '../utils';
import Tour, { TourStep } from './Tour';
import Feedback from './Feedback';
import BrandMark from './BrandMark';
import BrandName from './BrandName';
import SettingsCommon from './SettingsCommon';
import ControlTile from './ControlTile';
import HomeIconGuide from './HomeIconGuide';
import HomeIconAsk, { isIconAskOff } from './HomeIconAsk';
import HelpModal from './HelpModal';
import InstallPrompt, { InstallGuideModal, InstallIconPicker } from './InstallPrompt';
import { installPlatform, JUST_MOVED, MOVED_PLATFORM, movedGuide, type IconStyle } from '../homeIcon';
import { isInstallOff, useInstalled } from '../installState';
import ShiftManager, { shiftLabel } from './ShiftManager';
import { FavoritesManager } from './Favorites';
import { HIS_ROLE_LABEL, HisSettingsModal } from './HisModals';
import { getHisRole, isBedFillOn } from '../services/hisService';
import { version } from '@/package.json';
import {
  ClipboardCopy,
  Check,
  X,
  CalendarDays,
  Star,
  Building2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as anim from '../motion';

interface HeaderProps {
  state: DutyState;
  syncStatus: SyncStatus;
  /** PIN 畫面蓋著 */
  isLocked: boolean;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (open: boolean) => void;
  isDarkMode: boolean;
  onChangeDarkMode: (dark: boolean) => void;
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
  onHisPin: () => void;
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


export default function Header({ state, syncStatus, isLocked, isSidebarOpen, setIsSidebarOpen, isDarkMode, onChangeDarkMode, iconStyle, onChangeIconStyle, user, onSignOut, availableShifts = [], selectedShiftId = '', onSelectShift, onEditShift, onDeleteShift, onFindLostShifts, onRestoreShifts, favorites, onFavoritesChange, appMode, onHisSettingsChange, onHisPin, isHelpOpen, setIsHelpOpen }: HeaderProps) {
  const appIconSrc = `${import.meta.env.BASE_URL}${iconStyle === 'mascot' ? 'mascot-192.png?v=5' : 'icon-192.png?v=4'}`;
  const [copiedHandover, setCopiedHandover] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const installed = useInstalled();
  const [deferredPrompt, setDeferredPrompt] = useState<any>(() => (window as any).__installPrompt ?? null);
  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);
  const [isInstallPickerOpen, setIsInstallPickerOpen] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const handleInstallApp = () => {
    if (!deferredPrompt) {
      setIsInstallGuideOpen(true);
      return;
    }
    deferredPrompt.prompt();
    // 安裝視窗一次只能開一次，取消後要等瀏覽器再給
    setDeferredPrompt(null);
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
  // 已安裝的 app 圖示不會跟著變，切換後先問要不要重新安裝
  const [isIconAskOpen, setIsIconAskOpen] = useState(false);
  const [isIconGuideOpen, setIsIconGuideOpen] = useState(JUST_MOVED && !!MOVED_PLATFORM && !movedGuide.seen && !isInstallOff());
  const [isMovedGuide, setIsMovedGuide] = useState(isIconGuideOpen);
  useEffect(() => { movedGuide.seen = true; }, []);
  const iconGuidePlatform = installed ? installPlatform(navigator.userAgent, navigator.maxTouchPoints) : null;
  // 設定的同一顆按鈕：裝好了是更換圖示，還沒裝是安裝；舊圖示開的視窗要到瀏覽器才裝得了
  const openInstall = () => {
    setIsMovedGuide(!iconGuidePlatform);
    if (iconGuidePlatform ?? MOVED_PLATFORM) setIsIconGuideOpen(true);
    else setIsInstallPickerOpen(true);
  };
  const chooseIconStyle = (style: IconStyle) => {
    onChangeIconStyle(style);
    setIsMovedGuide(false);
    // 拿掉專用連結的參數，不然重新整理會蓋掉剛選的
    if (new URLSearchParams(window.location.search).has('icon')) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    if (iconGuidePlatform && !isIconAskOff()) setIsIconAskOpen(true);
  };
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
  const [isShiftSectionOpen, setIsShiftSectionOpen] = useState(false);
  const [isHisSettingsOpen, setIsHisSettingsOpen] = useState(false);
  // 教學講的是值班列表的畫面，病歷紀錄模式不提供
  const startTour = appMode === 'duty' ? () => {
    setIsHelpOpen(false);
    setIsSidebarOpen(false);
    setTimeout(() => setIsTourOpen(true), 300); // 等設定頁收完
  } : undefined;
  const selectedShift = availableShifts.find(s => s.id === selectedShiftId);

  // Esc 關掉最上層：先回報視窗，再設定頁（教學自己處理 Esc）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isFeedbackOpen) setIsFeedbackOpen(false);
      else if (isIconAskOpen) setIsIconAskOpen(false);
      else if (isIconGuideOpen) setIsIconGuideOpen(false);
      else if (isInstallGuideOpen) setIsInstallGuideOpen(false);
      else if (isInstallPickerOpen) setIsInstallPickerOpen(false);
      else if (isHelpOpen) setIsHelpOpen(false);
      else if (isHisSettingsOpen) setIsHisSettingsOpen(false);
      else if (isFavoritesOpen) setIsFavoritesOpen(false);
      else if (isShiftSectionOpen) setIsShiftSectionOpen(false);
      else if (isSidebarOpen && !isTourOpen) setIsSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isFeedbackOpen, isIconAskOpen, isIconGuideOpen, isInstallGuideOpen, isInstallPickerOpen, isHelpOpen, setIsHelpOpen, isHisSettingsOpen, isFavoritesOpen, isShiftSectionOpen, isSidebarOpen, isTourOpen, setIsSidebarOpen]);

  const handleCopyHandover = () => {
    const text = generateHandoverText(state);
    navigator.clipboard.writeText(text);
    setCopiedHandover(true);
    setTimeout(() => setCopiedHandover(false), 2000);
  };

  return (
    <>
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div {...anim.shade}
            id="sidebar-drawer-portal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="page-wash fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          >
            <div className="shrink-0 border-b border-slate-200 dark:border-white/10">
              <div className="max-w-md mx-auto px-4 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <BrandMark mascot={iconStyle === 'mascot'} className="w-9 h-9 shrink-0" />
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
                      <span className="w-10 h-10 rounded-full border border-[var(--glass-line)] bg-[var(--glass-modal)] flex items-center justify-center shrink-0 text-sm font-bold text-slate-700">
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
                  <ControlTile kind="big" className="row-span-2" icon={<CalendarDays size={18} />} tone="indigo" label={selectedShift ? shiftLabel(selectedShift) : '還沒有值班'} sub="值班管理" aria-haspopup="dialog" onClick={() => setIsShiftSectionOpen(true)} />
                  <ControlTile kind="pill" icon={<Star size={18} className={favorites.length ? 'fill-current' : ''} />} tone="gold" label="收藏病人" sub={`${favorites.length} 位`} aria-haspopup="dialog" onClick={() => setIsFavoritesOpen(true)} />
                  <ControlTile kind="pill" icon={<Building2 size={18} />} tone="teal" label="院內連線" sub={HIS_ROLE_LABEL[getHisRole()] + (isBedFillOn() ? ' · 自動帶入' : '')} aria-haspopup="dialog" onClick={() => setIsHisSettingsOpen(true)} />
                  <ControlTile kind="slim" className="col-span-2" id="copy-handover-text-btn" icon={copiedHandover ? <Check size={15} className="draw" /> : <ClipboardCopy size={15} />} tone="lime" label={copiedHandover ? '已複製交班簡報' : '複製交班簡報'} onClick={handleCopyHandover} />
                </div>
  
                {/* 四個 app 都相同 */}
                <SettingsCommon
                  dark={isDarkMode}
                  onDark={onChangeDarkMode}
                  mascot={iconStyle === 'mascot'}
                  onMascot={mascot => chooseIconStyle(mascot ? 'mascot' : 'pro')}
                  copied={copiedLink}
                  onShare={shareApp}
                  installed={!!iconGuidePlatform}
                  onInstall={openInstall}
                  onTour={startTour}
                  onChangelog={() => setIsHelpOpen(true)}
                  onFeedback={() => setIsFeedbackOpen(true)}
                />
  
                {/* 關於 */}
                <div className="pt-1 text-center text-[11px] text-slate-600">
                  <p className="flex items-center justify-center gap-1.5">
                    <span className="text-xs font-bold text-slate-800"><BrandName /> 值班</span>
                    v{version}
                  </p>
                  <p className="mt-1">僅供個人值班紀錄使用</p>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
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
      </AnimatePresence>
      <AnimatePresence>
        {isFavoritesOpen && (
          <FavoritesManager isDarkMode={isDarkMode} favorites={favorites} onChange={onFavoritesChange} onClose={() => setIsFavoritesOpen(false)} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isHisSettingsOpen && (
          <HisSettingsModal
            isDarkMode={isDarkMode}
            onClose={() => setIsHisSettingsOpen(false)}
            onSaved={onHisSettingsChange}
            onPin={() => { setIsHisSettingsOpen(false); onHisPin(); }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isIconAskOpen && iconGuidePlatform && (
          <HomeIconAsk
            platform={iconGuidePlatform}
            iconSrc={appIconSrc}
            textClass={isDarkMode ? 'text-[#eaeade]' : 'text-[#33332d]'}
            onShowSteps={() => { setIsIconAskOpen(false); setIsIconGuideOpen(true); }}
            onClose={() => setIsIconAskOpen(false)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isFeedbackOpen && <Feedback user={user} isDarkMode={isDarkMode} onClose={() => setIsFeedbackOpen(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {isHelpOpen && (
          <HelpModal
            isDarkMode={isDarkMode}
            onClose={() => setIsHelpOpen(false)}
            onStartTour={startTour}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isTourOpen && <Tour steps={TOUR_STEPS} className="text-slate-800" onClose={() => setIsTourOpen(false)} />}
      </AnimatePresence>
      {/* PIN 畫面會鎖住主畫面，安裝視窗放到外面，還沒輸入也能先安裝 */}
      {createPortal(
        <div className={isLocked ? 'relative z-[210]' : undefined}>
          <AnimatePresence>
            {isIconGuideOpen && (isMovedGuide ? MOVED_PLATFORM : iconGuidePlatform) && (
              <HomeIconGuide
                platform={(isMovedGuide ? MOVED_PLATFORM : iconGuidePlatform)!}
                moved={isMovedGuide}
                hasDeferredPrompt={!!deferredPrompt}
                onInstall={() => { setIsIconGuideOpen(false); setIsInstallPickerOpen(true); }}
                iconStyle={iconStyle}
                iconSrc={appIconSrc}
                isDarkMode={isDarkMode}
                onClose={() => setIsIconGuideOpen(false)}
              />
            )}
          </AnimatePresence>
          <InstallPrompt
            appName="Pheluna"
            isDarkMode={isDarkMode}
            installed={installed}
            hasDeferredPrompt={!!deferredPrompt}
            onInstall={() => setIsInstallPickerOpen(true)}
            onPickIcon={() => setIsInstallPickerOpen(true)}
          />
          <AnimatePresence>
            {isInstallPickerOpen && (
              <InstallIconPicker
                appName="Pheluna"
                isDarkMode={isDarkMode}
                iconStyle={iconStyle}
                icons={{ pro: `${import.meta.env.BASE_URL}icon-192.png?v=4`, mascot: `${import.meta.env.BASE_URL}mascot-192.png?v=5` }}
                hasDeferredPrompt={!!deferredPrompt}
                onInstall={handleInstallApp}
                onClose={() => setIsInstallPickerOpen(false)}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>
            {isInstallGuideOpen && (
              <InstallGuideModal
                appName="Pheluna"
                isDarkMode={isDarkMode}
                onClose={() => setIsInstallGuideOpen(false)}
              />
            )}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </>
  );
}
