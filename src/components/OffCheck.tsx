import { useState } from 'react';
import { Check } from 'lucide-react';

/** 「不再提醒」勾選框，勾了馬上記住。Synaphis 是 .icon-ask-off，要一起改。 */
export default function OffCheck({ offKey }: { offKey: string }) {
  const [off, setOff] = useState(() => {
    try { return localStorage.getItem(offKey) === '1'; } catch { return false; }
  });
  const toggle = () => {
    setOff(!off);
    try {
      if (off) localStorage.removeItem(offKey);
      else localStorage.setItem(offKey, '1');
    } catch {
      // 存不了就下次再問
    }
  };

  return (
    <button type="button" role="checkbox" aria-checked={off} onClick={toggle} className="flex mx-auto h-9 px-3 rounded-full items-center gap-2 cursor-pointer">
      <span className={`w-[18px] h-[18px] rounded-md border shrink-0 flex items-center justify-center transition-colors ${off ? 'bg-[var(--main)] border-[var(--main)]' : 'bg-white border-slate-300'}`}>
        <Check className="check w-3 h-3 text-white" strokeWidth={3} />
      </span>
      <span className="text-xs">不再提醒</span>
    </button>
  );
}
