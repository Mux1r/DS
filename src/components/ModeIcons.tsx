import { createLucideIcon } from 'lucide-react';

/** 切換選單的兩個圖示，從標誌簡化來的：Pheluna 是月亮和那顆圓，Selene 是滿月裡的兩行病歷 */
export const PhelunaIcon = createLucideIcon('pheluna', [
  ['path', { d: 'M20.4 14.2A9 9 0 1 1 9.8 3.6a7.2 7.2 0 0 0 10.6 10.6Z', key: 'moon' }],
  ['circle', { cx: '17', cy: '6.5', r: '2.4', fill: 'currentColor', stroke: 'none', key: 'dot' }],
]);
export const SeleneIcon = createLucideIcon('selene', [
  ['circle', { cx: '12', cy: '12', r: '9', key: 'moon' }],
  ['path', { d: 'M8.5 10.2h7M8.5 14h4.2', key: 'lines' }],
]);
