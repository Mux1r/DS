/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DutyState } from '../types';
import { Clipboard, Users, ListTodo } from 'lucide-react';

type Tab = 'new' | 'orders' | 'handovers';

interface StatsBannerProps {
  state: DutyState;
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
}

/** 資料夾式分頁：目前的分頁和下方面板連成一片（與 Vitas 相同），功能顏色只用在文字和數字。 */
export default function StatsBanner({ state, activeTab, onTabChange }: StatsBannerProps) {
  const tabs = [
    { key: 'new', id: 'tab-btn-new-patients', label: '新病人', Icon: Users, text: 'text-[#60788c] dark:text-indigo-600', badge: 'bg-indigo-150 text-indigo-700',
      count: state.newPatients.filter(p => !p.orderDone || !p.visited || !p.chartDone).length },
    { key: 'orders', id: 'tab-btn-general-orders', label: '醫囑', Icon: ListTodo, text: 'text-[#82735f] dark:text-amber-600', badge: 'bg-amber-150 text-amber-700',
      count: state.generalOrders.filter(o => !o.isCompleted).length },
    { key: 'handovers', id: 'tab-btn-handovers', label: '交班', Icon: Clipboard, text: 'text-[#99696e] dark:text-rose-600', badge: 'bg-rose-150 text-rose-700',
      count: state.handoverPatients.filter(h => !h.isHandedOver).length },
  ] as const;

  return (
    <div
      className="folder-tab-tray flex gap-1 px-2.5 pt-1.5 rounded-t-xl border border-b-0 border-slate-150/80 overflow-hidden"
      id="stats-tab-banner-container"
      data-tour="tabs"
    >
      {tabs.map(({ key, id, label, Icon, text, badge, count }) => {
        const active = activeTab === key;
        return (
          <button
            key={key}
            type="button"
            id={id}
            onClick={() => onTabChange(key)}
            aria-pressed={active}
            className={`flex-1 flex items-center justify-center gap-1.5 h-9 text-sm font-semibold cursor-pointer select-none transition-colors ${
              active ? `folder-tab-active ${text}` : 'rounded-t-xl text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon size={14} className="shrink-0" />
            {label}
            <span className={`min-w-[18px] px-1 py-0.5 rounded-md text-[11px] text-center tabular-nums leading-none shrink-0 ${badge}`}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
