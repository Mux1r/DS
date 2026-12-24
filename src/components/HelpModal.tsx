import { ChevronRight, CircleQuestionMark, X } from 'lucide-react';
import { CHANGELOG } from '../changelog';
import { motion } from 'motion/react';
import * as anim from '../motion';

export default function HelpModal({ isDarkMode, onClose, onStartTour }: { isDarkMode: boolean; onClose: () => void; onStartTour?: () => void }) {
  return (
    <div className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+7vh)]" role="dialog" aria-modal="true" aria-labelledby="help-title">
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className={`relative w-full max-w-md max-h-[80vh] flex flex-col rounded-3xl glass-modal ${isDarkMode ? 'text-[#eaeade]' : 'text-[#33332d]'}`}>
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 id="help-title" className="text-base font-bold">更新紀錄</h3>
          <button type="button" onClick={onClose} aria-label="關閉" className="p-1.5 -mr-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer">
            <X size={18} />
          </button>
        </div>
        <ol className="flex-1 overflow-y-auto px-5 pb-4 space-y-5">
          {CHANGELOG.map(({ version, date, items }) => (
            <li key={version}>
              <p className="flex items-baseline gap-2">
                <span className="text-sm font-bold">v{version}</span>
                <span className="text-xs opacity-60">{date.replaceAll('-', '/')}</span>
              </p>
              <ul className="mt-1.5 space-y-1.5 pl-4 list-disc text-sm leading-relaxed opacity-90">
                {items.map(t => <li key={t}>{t}</li>)}
              </ul>
            </li>
          ))}
        </ol>
        {onStartTour && (
          <div className="p-4 border-t border-inherit">
            <button type="button" onClick={onStartTour} className="w-full flex items-center gap-2 h-11 px-4 rounded-2xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer">
              <CircleQuestionMark size={16} className="shrink-0" />
              <span className="text-sm font-bold flex-1 text-left">使用教學</span>
              <ChevronRight size={16} className="shrink-0" />
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
