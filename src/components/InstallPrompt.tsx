import { useEffect, useState } from 'react';
import { JUST_MOVED, ASKED_INSTALL, MOVED_INSTALL, MOVED_PLATFORM, movedGuide, type IconStyle } from '../homeIcon';
import HomeIconGuide from './HomeIconGuide';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as anim from '../motion';
import { INSTALL_OFF_KEY, isInstallOff, useInstalled } from '../installState';

export function detectInstallOs(): 'ios' | 'android' | 'desktop' {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

// 精簡安裝流程（方案 B）：不主動彈出選圖示視窗；只在手動按「安裝 App」時於同一張視窗選好圖示並安裝。
const CONTINUE_KEY = 'pheluna_install_continue';

function readFlag(store: () => Storage, key: string): boolean {
  try { return store().getItem(key) !== null; } catch { return false; }
}

interface PickerProps {
  appName: string;
  isDarkMode: boolean;
  iconStyle: IconStyle;
  icons: Record<IconStyle, string>;
  hasDeferredPrompt: boolean;
  onInstall: () => void;
  onClose: () => void;
}

export function InstallIconPicker({ appName, isDarkMode, iconStyle, icons, hasDeferredPrompt, onInstall, onClose }: PickerProps) {
  const [ready] = useState(() => readFlag(() => sessionStorage, CONTINUE_KEY)); // 選好圖示、重新載入後回來
  const [pick, setPick] = useState<IconStyle>(() =>
    iconStyle === 'mascot' ? 'mascot' : (iconStyle === 'pro-light' ? 'pro-light' : (isDarkMode ? 'pro' : 'pro-light')),
  );
  const os = detectInstallOs();

  useEffect(() => {
    try {
      sessionStorage.removeItem(CONTINUE_KEY);
    } catch {
      // ignore storage errors
    }
    if (ready && !hasDeferredPrompt && os !== 'desktop') {
      onClose();
      onInstall();
    }
  }, []);

  if (ready && !hasDeferredPrompt && os !== 'desktop') return null;

  const next = () => {
    if (!ready && pick !== iconStyle) {
      try {
        sessionStorage.setItem(CONTINUE_KEY, '1');
      } catch {
        // 存不了就只換圖示，重新載入後由安裝提醒接手
      }
      window.location.replace(new URL(`./?icon=${pick}`, window.location.href).href);
      return;
    }
    onClose();
    onInstall();
  };

  const actionLabel = ready
    ? (hasDeferredPrompt ? '安裝' : '看安裝步驟')
    : pick !== iconStyle
      ? '套用圖示並安裝'
      : (hasDeferredPrompt ? '安裝' : '看安裝步驟');

  return (
    <div
      className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+9vh)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-icon-title"
    >
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className={`relative w-full max-w-sm rounded-3xl glass-modal p-5 space-y-4 text-center ${isDarkMode ? 'text-[#eaeade]' : 'text-[#33332d]'}`}>
        <div>
          <h3 id="install-icon-title" className="text-base font-bold">{ready ? '圖示已準備好' : `安裝 ${appName}`}</h3>
          <p className="text-xs mt-1 opacity-70">{ready ? '點下方按鈕完成安裝' : '選擇桌面圖示後即可安裝'}</p>
        </div>
        {ready ? (
          <img src={icons[iconStyle]} alt="" className="w-24 h-24 mx-auto rounded-[25%] shadow-sm" />
        ) : (
          <div role="radiogroup" aria-labelledby="install-icon-title" className="grid grid-cols-3 gap-2.5">
            {([
              ['pro', '深色標誌'],
              ['pro-light', '淺色標誌'],
              ['mascot', '角色圖示'],
            ] as const).map(([style, label]) => (
              <button
                key={style}
                type="button"
                role="radio"
                aria-checked={pick === style}
                aria-label={label}
                onClick={() => setPick(style)}
                className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 cursor-pointer bg-black/5 dark:bg-white/5 ${pick === style ? 'ring-2 ring-[#5b7993]' : ''}`}
              >
                <img src={icons[style]} alt="" className="w-16 h-16 rounded-[24%] shadow-sm" />
                <span className="text-[11px] font-medium opacity-80">{label}</span>
              </button>
            ))}
          </div>
        )}
        <div className="space-y-2">
          <button type="button" onClick={next} className="w-full h-10 rounded-full cursor-pointer bg-[#5b7993] text-white hover:brightness-110">
            <span className="text-xs font-bold">{actionLabel}</span>
          </button>
          <button type="button" onClick={onClose} className="w-full h-9 rounded-full cursor-pointer opacity-70">
            <span className="text-xs font-bold">取消</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}

interface BannerProps {
  onPickIcon: () => void;
  appName: string;
  isDarkMode: boolean;
  installed: boolean;
  hasDeferredPrompt: boolean;
  onInstall: () => void;
}

export default function InstallPrompt({
  onPickIcon,
  appName,
  isDarkMode,
  installed,
  hasDeferredPrompt,
  onInstall,
}: BannerProps) {
  const [visible, setVisible] = useState(false);
  const os = detectInstallOs();

  useEffect(() => {
    let inIframe = false;
    try { inIframe = window.self !== window.top; } catch { inIframe = true; }
    const goOn = readFlag(() => sessionStorage, CONTINUE_KEY); // 選好圖示、重新載入回來，接著裝
    if (inIframe || (!goOn && (installed || (isInstallOff() && !ASKED_INSTALL) || MOVED_PLATFORM))) {
      setVisible(false);
      return;
    }
    if (os === 'ios' || os === 'android' || hasDeferredPrompt || MOVED_INSTALL) {
      const wait = os === 'android' && !hasDeferredPrompt && !MOVED_INSTALL && !goOn ? 4000 : 800;
      const t = window.setTimeout(() => (MOVED_INSTALL || goOn ? onPickIcon() : setVisible(true)), wait);
      return () => window.clearTimeout(t);
    }
  }, [installed, os, hasDeferredPrompt]);

  const subtitle =
    os === 'ios'
      ? '點「分享」，再點「加入主畫面」'
      : '安裝到主畫面，像 App 一樣全螢幕使用';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div {...anim.rise}
          role="region"
          aria-label="安裝提醒"
          className={`fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] md:left-auto md:right-4 md:w-[360px] z-[90] glass-modal rounded-2xl p-3.5 flex items-center gap-3 ${
            isDarkMode ? 'text-[#eaeade]' : 'text-[#33332d]'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
            {os === 'ios' ? <Share size={16} /> : <Smartphone size={16} />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold leading-tight">安裝 {appName}</p>
            <p className="text-[11px] mt-0.5 leading-snug opacity-70">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setVisible(false);
              onInstall();
            }}
            className="shrink-0 h-8 px-3 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer hover:brightness-110"
          >
            <Download size={14} />
            <span className="text-xs font-bold">{hasDeferredPrompt ? '安裝' : '步驟'}</span>
          </button>
          <button
            type="button"
            aria-label="關閉安裝提醒"
            onClick={() => {
              try { localStorage.setItem(INSTALL_OFF_KEY, '1'); } catch { /* ignore */ }
              setVisible(false);
            }}
            className="p-1 rounded-full shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface GuideProps {
  appName: string;
  isDarkMode: boolean;
  onClose: () => void;
}

export function InstallGuideModal({ appName, isDarkMode, onClose }: GuideProps) {
  const os = detectInstallOs();

  const steps =
    os === 'ios'
      ? [
          '用 Safari 開啟此網頁，點「分享」（方框加向上箭頭）；沒看到的話先點「⋯」。',
          '往下滑動選單，點擊「加入主畫面」。',
          '點右上角「新增」，即可從主畫面全螢幕開啟 ' + appName + '。',
        ]
      : os === 'android'
      ? [
          '點擊右上角「⋮」選單；下一步的選項沒出現的話，先選「使用 Chrome 瀏覽器開啟」。',
          '選擇「安裝並建立捷徑」（有些手機是「安裝應用程式」或「加到主畫面」）。',
          '確認安裝後，即可從主畫面全螢幕開啟 ' + appName + '。',
        ]
      : [
          '使用 Chrome 或 Edge 開啟此網頁，點擊網址列右側的「安裝」圖示。',
          '或在瀏覽器右上角選單選擇「安裝 ' + appName + '」。',
        ];

  return (
    <div
      className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+9vh)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
    >
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal}
        className={`relative w-full max-w-md rounded-3xl glass-modal p-5 space-y-4 ${
          isDarkMode ? 'text-[#eaeade]' : 'text-[#33332d]'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <Smartphone size={16} />
            </div>
            <div>
              <h3 id="install-guide-title" className="text-base font-bold leading-tight">
                安裝 {appName}
              </h3>
              <p className="text-[11px] mt-0.5 opacity-60">
                {os === 'ios' ? 'iOS（Safari）' : os === 'android' ? 'Android（Chrome）' : '電腦瀏覽器'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="p-1.5 -mr-1 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <ol className="space-y-3 text-sm leading-relaxed">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-6 h-6 shrink-0 rounded-full text-xs font-bold flex items-center justify-center bg-black/5 dark:bg-white/10">
                {i + 1}
              </span>
              <span className="flex-1 min-w-0">{step}</span>
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-10 rounded-full bg-indigo-600 text-white cursor-pointer hover:brightness-110"
        >
          <span className="text-xs font-bold">知道了</span>
        </button>
      </motion.div>
    </div>
  );
}

interface BeforeLoginProps {
  appName: string;
  isDarkMode: boolean;
  iconStyle: IconStyle;
  icons: Record<IconStyle, string>;
}

/** 登入畫面就能先選圖示並安裝；iPhone 的網頁版和主畫面 app 不共用登入，先裝才不用登入兩次。 */
export function InstallBeforeLogin({ appName, isDarkMode, iconStyle, icons }: BeforeLoginProps) {
  const [prompt, setPrompt] = useState<any>(() => (window as any).__installPrompt ?? null);
  const [open, setOpen] = useState<'picker' | 'guide' | 'moved' | null>(JUST_MOVED && MOVED_PLATFORM && !movedGuide.seen && !isInstallOff() ? 'moved' : null);

  useEffect(() => { movedGuide.seen = true; }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const install = () => {
    if (!prompt) {
      setOpen('guide');
      return;
    }
    prompt.prompt();
    // 安裝視窗一次只能開一次，登入後的畫面也不能再用這一個
    (window as any).__installPrompt = null;
    setPrompt(null);
  };

  return (
    <div className="relative z-[210]">{/* 要蓋過登入畫面 */}
      <InstallPrompt
        appName={appName}
        isDarkMode={isDarkMode}
        installed={useInstalled()}
        hasDeferredPrompt={!!prompt}
        onInstall={() => setOpen('picker')}
        onPickIcon={() => setOpen('picker')}
      />
      <AnimatePresence>
        {open === 'picker' && (
          <InstallIconPicker appName={appName} isDarkMode={isDarkMode} iconStyle={iconStyle} icons={icons} hasDeferredPrompt={!!prompt} onInstall={install} onClose={() => setOpen(null)} />
        )}
        {open === 'guide' && <InstallGuideModal appName={appName} isDarkMode={isDarkMode} onClose={() => setOpen(null)} />}
        {open === 'moved' && <HomeIconGuide platform={MOVED_PLATFORM!} moved iconStyle={iconStyle} iconSrc={icons[iconStyle]} isDarkMode={isDarkMode} hasDeferredPrompt={!!prompt} onInstall={() => setOpen('picker')} onClose={() => setOpen(null)} />}
      </AnimatePresence>
    </div>
  );
}
