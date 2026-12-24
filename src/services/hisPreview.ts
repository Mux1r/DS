// 本機預覽（?preview）用的假院內資料，全部是編的。只有開發版會載入。
// 測試 PIN：1＝一般、2＝耳鼻喉科、3＝管理員
const ROLES: Record<string, string> = { '1': 'general', '2': 'ent', '3': 'admin' };

const DIVISIONS = [
  ['101', '一內', '一般內科'], ['102', '心內', '心臟內科'], ['103', '胸內', '胸腔內科'], ['201', '一外', '一般外科'],
  ['204', '泌尿', '泌尿科'], ['270', '骨科', '骨科'], ['330', '耳鼻', '耳鼻喉科'], ['340', '眼科', '眼科'],
].map(([code, shortName, fullName]) => ({ code, shortName, fullName }));

const PATIENTS = [
  ['101', '1201-1', '測試甲', 'CAP'], ['101', '1502-2', '測試乙', 'UTI'], ['102', '1203-1', '測試丙', 'CHF；AF'],
  ['103', '1611-1', '測試丁', 'COPD with AE'], ['201', '1102-3', '測試戊', 'Acute appendicitis'], ['204', '1505-1', '測試己', 'BPH'],
  ['270', '1007-2', '測試庚', 'Hip fracture'], ['330', '1701-1', '測試辛', 'Deep neck infection；DM'], ['330', '1503-1', '測試壬', 'Epistaxis'],
  ['340', '1705-2', '測試癸', 'Orbital cellulitis'],
].map(([division, bedNumber, name, fallbackDiagnosis], i) => ({
  chartNumber: String(9000001 + i), vsn: '1', idNo: '', name, bedNumber, ward: '', gender: 'Other', age: 60,
  admissionDate: '2026-12-20', doctorCode: '00000', doctorName: '測試醫師', division, fallbackDiagnosis,
}));

export async function previewHisFetch(path: string, pin: string): Promise<unknown> {
  await new Promise(r => setTimeout(r, 300));
  const { HisPinError } = await import('./hisService');
  const role = ROLES[pin.trim()];
  if (!role) throw new HisPinError('PIN 碼不正確（測試版請用 1、2 或 3）');
  const url = new URL(path, 'http://preview');
  if (url.pathname === '/api/auth') return { ok: true, requirePin: true, role };
  if (url.pathname === '/api/meta') return { divisions: DIVISIONS, doctors: [], rooms: [], requirePin: true };
  if (url.pathname === '/api/mo/patients') return { patients: PATIENTS.filter(p => p.division === url.searchParams.get('div')) };
  if (url.pathname === '/api/query') return { rows: [] };
  throw new Error('測試版沒有這項假資料');
}
