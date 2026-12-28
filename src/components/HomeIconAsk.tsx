import { useState } from 'react';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import * as anim from '../motion';
import type { InstallPlatform } from '../homeIcon';

const OFF_KEY = 'duty_icon_ask_off';

export const isIconAskOff = () => {
  try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; }
};

interface Props {
  platform: InstallPlatform;
  iconSrc: string;
  textClass: string;
  onShowSteps: () => void;
  onClose: () => void;
}

/** 在已安裝的 app 裡切換圖示後先問一聲，要換主畫面圖示才打開教學。Synaphis 的 #iconAskModal 是同一套，要一起改。 */
export default function HomeIconAsk({ platform, iconSrc, textClass, onShowSteps, onClose }: Props) {
  const [off, setOff] = useState(isIconAskOff);
  const windows = platform === 'windows';
  const toggleOff = (next: boolean) => {
    setOff(next);
    try {
      if (next) localStorage.setItem(OFF_KEY, '1');
      else localStorage.removeItem(OFF_KEY);
    } catch {
      // 存不了就下次再問
    }
  };

  return (
    <div className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+7vh)]" role="dialog" aria-modal="true" aria-labelledby="icon-ask-title">
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className={`relative w-full max-w-sm max-h-[86vh] overflow-y-auto rounded-3xl glass-modal p-5 space-y-4 text-center ${textClass}`}>
        <div>
          <h3 id="icon-ask-title" className="text-base font-bold">{windows ? '也要換電腦桌面的圖示嗎？' : '也要換手機主畫面的圖示嗎？'}</h3>
          <p className="text-xs mt-1 opacity-70">App 裡已經換好了，{windows ? '桌面' : '主畫面'}的要重新安裝才會變</p>
        </div>
        <svg viewBox={windows ? '0 0 240 168' : '0 0 240 176'} role="img" aria-label={windows ? '電腦桌面換成新圖示的樣子' : '手機主畫面換成新圖示的樣子'} className="block w-full max-w-[272px] mx-auto rounded-b-2xl">
          <defs>
          <linearGradient id="ask-bg" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#4a6a8c"/>
          <stop offset="1" stopColor="#8a6a94"/>
          </linearGradient>
          <clipPath id="ask-app" clipPathUnits="objectBoundingBox">
          <rect width="1" height="1" rx=".25"/>
          </clipPath>
          </defs>
          {windows ? <g><rect x="4" y="4" width="232" height="160" rx="10" fill="#20242c"/>
          <rect x="9" y="9" width="222" height="150" rx="6" fill="url(#ask-bg)"/>
          <rect x="22" y="82" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="29" y="124" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="19" y="19" width="42" height="42" rx="12.5" fill="none" stroke="#fff" strokeWidth="2"/>
          <image x="22" y="22" width="36" height="36" href={iconSrc} clipPath="url(#ask-app)"/>
          <text x="40" y="71" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">Pheluna 值班</text>
          <path d="M9 139h222v14a6 6 0 0 1-6 6H15a6 6 0 0 1-6-6z" fill="#fff" opacity=".55"/>
          <rect x="84" y="143" width="12" height="12" rx="3" fill="#20242c" opacity="0.7"/>
          <rect x="102" y="143" width="12" height="12" rx="3" fill="#20242c" opacity="0.35"/>
          <rect x="120" y="143" width="12" height="12" rx="3" fill="#20242c" opacity="0.35"/>
          <rect x="138" y="143" width="12" height="12" rx="3" fill="#20242c" opacity="0.35"/></g> : <g><rect x="14" y="4" width="212" height="260" rx="32" fill="#20242c"/>
          <rect x="20" y="10" width="200" height="260" rx="26" fill="url(#ask-bg)"/>
          <text x="40" y="27" fontSize="9" fontWeight="700" fill="#fff">9:41</text>
          <rect x="100" y="17" width="40" height="11" rx="5.5" fill="#20242c"/>
          <rect x="184" y="19" width="17" height="8" rx="2.5" fill="#fff" opacity=".85"/>
          <rect x="30" y="46" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="37" y="88" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="126" y="46" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="133" y="88" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="174" y="46" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="181" y="88" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="30" y="108" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="37" y="150" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="78" y="108" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="85" y="150" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="126" y="108" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="133" y="150" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="174" y="108" width="36" height="36" rx="9.5" fill="#fff" opacity="0.5"/>
          <rect x="181" y="150" width="22" height="4" rx="2" fill="#fff" opacity="0.5"/>
          <rect x="75" y="43" width="42" height="42" rx="12.5" fill="none" stroke="#fff" strokeWidth="2"/>
          <image x="78" y="46" width="36" height="36" href={iconSrc} clipPath="url(#ask-app)"/>
          <text x="96" y="95" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">Pheluna 值班</text></g>}
        </svg>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="h-10 rounded-full cursor-pointer border border-[var(--glass-line)]">
            <span className="text-sm font-bold">否</span>
          </button>
          <button type="button" onClick={onShowSteps} className="h-10 rounded-full cursor-pointer btn-main">
            <span className="text-sm font-bold">是</span>
          </button>
        </div>
        <button type="button" role="checkbox" aria-checked={off} onClick={() => toggleOff(!off)} className="mx-auto h-9 px-3 rounded-full flex items-center gap-2 cursor-pointer">
          <span className={`w-[18px] h-[18px] rounded-md border shrink-0 flex items-center justify-center transition-colors ${off ? 'bg-[var(--main)] border-[var(--main)]' : 'bg-white border-slate-300'}`}>
            <Check className="check w-3 h-3 text-white" strokeWidth={3} />
          </span>
          <span className="text-xs">不再提醒</span>
        </button>
      </motion.div>
    </div>
  );
}
