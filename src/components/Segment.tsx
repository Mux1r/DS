import type { ReactNode } from 'react';

interface Option<T extends string> {
  value: T;
  label: string;
  content: ReactNode;
  activeClass?: string;
}

interface Props<T extends string> {
  label: string;
  options: [Option<T>, Option<T>];
  value: T;
  onChange: (value: T) => void;
}

/** 設定裡的二選一切換鈕：滑塊停在選中的那一邊（同 HMSS）。 */
export default function Segment<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="relative w-[4.5rem] h-8 p-1 shrink-0 rounded-full flex items-center gap-1 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-1 w-[calc(50%-6px)] rounded-full bg-[#fafaf9] dark:bg-[#3a3a34] border border-slate-200 dark:border-white/10 shadow-sm transition-transform duration-300"
        style={{ transform: value === options[1].value ? 'translateX(calc(100% + 4px))' : 'none' }}
      />
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-label={o.label}
          aria-pressed={value === o.value}
          className={`relative flex-1 h-full flex items-center justify-center cursor-pointer ${value === o.value ? o.activeClass || 'text-slate-800' : 'text-slate-600'}`}
        >
          {o.content}
        </button>
      ))}
    </div>
  );
}
