import { Siren, Smile, TriangleAlert } from 'lucide-react';
import type { HandoverPatient } from '../types';

type Status = HandoverPatient['status'];

// 變動、危急和複製交班簡報用的 ⚠️ 🚨 是同一組符號
const OPTIONS = [
  { value: 'stable', label: '穩定', Icon: Smile, text: 'text-emerald-600', fill: 'bg-emerald-600' },
  { value: 'unstable', label: '變動', Icon: TriangleAlert, text: 'text-amber-500', fill: 'bg-amber-500' },
  { value: 'critical', label: '危急', Icon: Siren, text: 'text-rose-600', fill: 'bg-rose-600' },
] as const;

/** 交班的穩定、變動、危急三選一：底色滑到選的符號上，邊滑邊換顏色；符號等底色快到了才變色，中途不會看不見 */
export default function StatusPicker({ value, onChange }: { value: Status; onChange: (value: Status) => void }) {
  const at = OPTIONS.findIndex(o => o.value === value);
  return (
    <div role="group" aria-label="臨床安全分級" className="relative w-30 max-[340px]:w-27 h-8 flex rounded-full bg-slate-100/60">
      <span
        className={`absolute inset-y-0 left-0 w-1/3 rounded-full transition-[translate,background-color] duration-300 ease-[ease] ${OPTIONS[at].fill}`}
        style={{ translate: `${at * 100}%` }}
      />
      {OPTIONS.map(({ value: v, label, Icon, text }) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-label={label}
          aria-pressed={v === value}
          title={label}
          className={`relative flex-1 grid place-items-center rounded-full ${v === value ? 'on-fill' : text}`}
        >
          <Icon size={16} className={v === value ? 'delay-100' : ''} />
        </button>
      ))}
    </div>
  );
}
