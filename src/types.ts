/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface NewPatient {
  id: string;
  mrn?: string; // 病歷號（供院內同步與換床追蹤，避免床號變動出錯）
  vs?: string;  // 主治醫師 (VS)
  problems?: string[]; // 完整問題清單（診斷欄僅顯示第一項，其餘顯示於詳細資料）
  surgeries?: string[]; // 這次住院的手術，顯示於詳細資料（在院名單查得到時以名單為準）
  bed: string;
  name: string;
  diagnosis: string;
  note: string;
  orderDone: boolean; // 是否開立醫囑
  visited: boolean;   // 是否看病人
  chartDone: boolean; // 是否打完病歷
  createdAt: string;
}

export interface GeneralOrder {
  id: string;
  mrn?: string;
  vs?: string;
  problems?: string[];
  surgeries?: string[];
  bed: string;
  name: string;
  diagnosis: string;
  orderTask: string;  // 醫囑開立內容 (nurse request)
  note: string;       // 備註 / 對應狀況
  isCompleted: boolean;
  priority: 'low' | 'normal' | 'high';
  createdAt: string;
}

export interface HandoverPatient {
  id: string;
  mrn?: string;
  vs?: string;
  problems?: string[];
  surgeries?: string[];
  bed: string;
  name: string;
  diagnosis: string;
  note: string;       // 備註
  attentionPoints: string; // 關注點 / 注意事項 (e.g. 監測 BP, 觀察發燒..)
  status: 'stable' | 'unstable' | 'critical'; // 狀況
  isHandedOver: boolean; // 是否已確實交班
  isConsult?: boolean;   // 會診病人（舊資料沒有這欄 = 不是）
  createdAt: string;
}

// 病歷模式：跨值班保存的個人病歷筆記（不綁 shift）
export interface ChartRecord {
  id: string;
  mrn: string;      // 病歷號
  name: string;
  tags: string[];   // 自訂標籤（檢查、疾病…）
  note: string;     // 病歷紀錄
  memo?: string;    // 註記：自己的想法、特殊經過；Claude 寫 EPA 心得時會參考，不會照抄成病歷事實
  createdAt: string;
  caselogDone?: boolean; // 已匯出到 emyway Case Log
  epaDone?: boolean;     // 已匯出到 emyway EPA 學習評量
  // emyway 上這筆各 EPA 表單的審核狀態，key 是 EPA 標籤；由 emyway/emyway_status.js 整批覆寫
  epaReview?: Record<string, EpaReview>;
  // 待辦：登錄前還缺什麼（Claude 判斷後用 __ds.setTodo 寫），兩種表單各一句，空字串 = 沒事
  todo?: { caselog?: string; epa?: string };
}

// done = 老師評完；pending = 呈送中等老師評；todo = 在「待處理」（過期被退回或還沒送出的暫存）
export type EpaReview = 'done' | 'pending' | 'todo';

// 收藏病人：要後續追蹤的，跨值班保存（不綁 shift）
export interface FavoritePatient {
  id: string;
  mrn: string;        // 病歷號（必填）
  bed: string;
  diagnosis: string;
  note: string;       // 追蹤筆記
  createdAt: string;
}

export interface Shift {
  id: string;        // equals startDate — used as Firebase document ID (backward-compatible with dates/ path)
  startDate: string; // "2026-06-13"
  endDate: string;   // "2026-06-14"
}

// 找回值班：雲端 dates/ 有資料、但不在值班清單裡的班
export interface LostShift {
  id: string;    // = 開始日期
  count: number; // 新病人 + 醫囑 + 交班 筆數
}

export interface DutyState {
  newPatients: NewPatient[];
  generalOrders: GeneralOrder[];
  handoverPatients: HandoverPatient[];
}

export interface SyncStatus {
  lastSynced: string | null;
  isSyncing: boolean;
  statusText: string;
  error: boolean;
}
