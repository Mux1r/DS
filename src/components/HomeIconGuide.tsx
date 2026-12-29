import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import OffCheck from './OffCheck';
import { INSTALL_OFF_KEY } from '../installState';
import { homeIconLink, type IconStyle, type InstallPlatform } from '../homeIcon';
import { motion } from 'motion/react';
import * as anim from '../motion';

interface Props {
  platform: InstallPlatform;
  moved: boolean;
  iconStyle: IconStyle;
  iconSrc: string;
  isDarkMode: boolean;
  hasDeferredPrompt: boolean;
  onInstall: () => void;
  onClose: () => void;
}

// 圖示在安裝時就固定了，系統不允許網頁自己換，只能引導使用者重新安裝。
export default function HomeIconGuide({ platform, moved, iconStyle, iconSrc, isDarkMode, hasDeferredPrompt, onInstall, onClose }: Props) {
  const [copied, setCopied] = useState(false);
  const link = homeIconLink(window.location.href, iconStyle);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 複製被擋時，連結就顯示在旁邊，可以長按自己選取
    }
  };

  // Android 從舊圖示過來是 app 裡的 Chrome 視窗，連結跳不出去，但「⋮」裡就能裝，所以留在這裡先選圖示；Windows 才另開瀏覽器
  const installHere = hasDeferredPrompt || platform === 'android';
  const reinstall = moved && platform !== 'ios';
  const steps: ReactNode[] =
    reinstall
      ? [
          installHere ? '按下面的「安裝 Pheluna」，選好圖示後安裝' : '按下面的「用瀏覽器安裝」，選好圖示後安裝',
          '打開新的 Pheluna，確認沒問題',
          platform === 'windows' ? '在「開始」選單對舊的 Pheluna 按右鍵，選「解除安裝」' : '長按舊的 Pheluna 圖示，選「解除安裝」',
        ]
      : platform === 'ios'
      ? [
          '點下方「複製專用連結」，用 Safari 開啟',
          '點「分享」→「加入主畫面」，登入確認後再刪舊圖示',
        ]
      : [
          platform === 'windows'
            ? '在開始選單對 Pheluna 按右鍵 →「解除安裝」（勿勾清除資料）'
            : '長按主畫面上的 Pheluna →「解除安裝」（勿勾清除資料）',
          '點下方「複製專用連結」用瀏覽器開啟，進設定點「安裝 App」',
        ];

  return (
    <div className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+7vh)]" role="dialog" aria-modal="true" aria-labelledby="home-icon-title">
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className={`relative w-full max-w-md max-h-[86vh] overflow-y-auto rounded-3xl glass-modal p-5 space-y-4 ${isDarkMode ? 'text-[#eaeade]' : 'text-[#33332d]'}`}>
        <div className="flex items-center gap-3">
          <img src={iconSrc} alt="" className="w-14 h-14 rounded-[22%] shadow-sm shrink-0" />
          <div>
            <h3 id="home-icon-title" className="text-base font-bold">{moved ? '網址換了，請重新安裝' : platform === 'windows' ? '更換 App 圖示' : '更換主畫面圖示'}</h3>
            {moved ? (
              <p className="text-xs mt-0.5 opacity-70">舊圖示每次都要多按一下，重新安裝後就能直接打開。</p>
            ) : (
              platform === 'windows' && <p className="text-xs mt-0.5 opacity-70">視窗上方有更新提示的話，按更新就好。</p>
            )}
          </div>
        </div>
        <ol className="space-y-3 text-sm leading-relaxed">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-bold bg-black/5 dark:bg-white/10">{i + 1}</span>
              <div className="flex-1 min-w-0">{step}</div>
            </li>
          ))}
        </ol>
        {!reinstall && (
          <div className="break-all select-all rounded-xl px-3 py-2 text-[11px] bg-black/5 dark:bg-white/10 opacity-80">{link}</div>
        )}
        {platform === 'ios' && (
          <p className="text-xs leading-relaxed opacity-70">上線號碼和院內連線設定不會帶過去，請先記下來。</p>
        )}
        {reinstall ? (
          installHere ? (
            <button type="button" onClick={onInstall} className="w-full h-10 rounded-full cursor-pointer btn-main">
              <span className="text-xs font-bold">安裝 Pheluna</span>
            </button>
          ) : (
            <a href="./?moved=install" target="_blank" rel="noopener" className="w-full h-10 rounded-full flex items-center justify-center btn-main">
              <span className="text-xs font-bold">用瀏覽器安裝</span>
            </a>
          )
        ) : (
          <button type="button" onClick={copy} className="w-full h-10 rounded-full flex items-center justify-center gap-1.5 text-white bg-[#5b7993] cursor-pointer hover:brightness-110">
            {copied ? <Check className="draw w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="text-xs font-bold" aria-live="polite">{copied ? '已複製連結' : '複製專用連結'}</span>
          </button>
        )}
        {moved && <OffCheck offKey={INSTALL_OFF_KEY} />}
        <button type="button" onClick={onClose} className="w-full h-9 rounded-full opacity-70 cursor-pointer">
          <span className="text-xs font-bold">{moved ? '之後再說' : '關閉'}</span>
        </button>
      </motion.div>
    </div>
  );
}
