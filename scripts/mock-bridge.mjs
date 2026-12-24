// 模擬院內 Bridge，給 Pheluna 和 Vitas 的測試版用。病人、醫師、檢驗全部是編的，不會連到醫院。
// 用法：node scripts/mock-bridge.mjs [port]，再讓開發伺服器把 VITE_HIS_MOCK 指到它。
// 測試 PIN：1＝一般、2＝耳鼻喉科、3＝管理員
import { createServer } from 'node:http';

const ROLES = { 1: 'general', 2: 'ent', 3: 'admin' };
const DIVS = `100 內科 101 一般內科 102 心臟內科 103 胸腔內科 104 神經內科 105 胃腸肝膽科 106 腎臟科 107 血液腫瘤科 110 感染科
200 外科 201 一般外科 202 神經外科 203 整形外科 204 泌尿科 206 胸腔外科 208 心臟血管外科 209 直腸外科
270 骨科 330 耳鼻喉科 340 眼科 350 婦產科 360 小兒科 366 新生兒科`.split(/\s+/)
  .reduce((a, x, i) => (i % 2 ? a.at(-1).push(x) : a.push([x]), a), []);
const DOCTORS = ['測試醫師甲', '測試醫師乙'];

const day = (n, sep = '-') => {
  const d = new Date(); d.setDate(d.getDate() + n);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(sep);
};

// 科別、床號、姓名、性別、年齡、住院第幾天、問題（；分隔）、手術（第幾天｜術式，+1＝明天）
const ROWS = [
  // 前三位和 Vitas 內建的假病人同病歷號，床號故意不同，匯入時會顯示「換床」
  ['330', '1701-1', '王大明', 'M', 62, 3, 'Right tonsillar SCC, cT2N1M0；Dysphagia；Hypertension', '-2|TORS + right MRND', '00991234'],
  ['330', '1760', '陳淑芬', 'F', 48, 1, 'Chronic rhinosinusitis with nasal polyps', '-1|Bilateral FESS', '00995678'],
  ['330', '9I1-5', '林志豪', 'M', 55, 3, 'Deep neck infection；Airway compromise；Type 2 DM', '-2|I&D + tracheostomy', '00998811'],
  ['330', '1503-1', '測試子', 'M', 71, 2, 'Epistaxis；Atrial fibrillation on DOAC'],
  ['330', '1752-2', '測試丑', 'F', 34, 1, 'Peritonsillar abscess, left', '0|I&D'],
  ['330', '1703-2', '測試寅', 'M', 45, 0, 'Left vocal cord polyp', '1|LMS'],
  ['330', '1655-1', '測試卯', 'F', 58, 0, 'Right parotid tumor', '1|Superficial parotidectomy'],
  ['101', '1501-1', '測試甲', 'M', 78, 4, 'CAP；COPD；CKD stage 3'],
  ['105', '1502-2', '測試乙', 'F', 66, 2, 'UGI bleeding, duodenal ulcer；Anemia'],
  ['102', '9I2-3', '測試丙', 'M', 69, 1, 'NSTEMI；Acute decompensated heart failure'],
  ['104', '1553-1', '測試丁', 'F', 73, 5, 'Acute ischemic stroke, left MCA；AF'],
  ['106', '1512-1', '測試戊', 'M', 60, 3, 'ESRD；AV graft infection'],
  ['201', '1651-1', '測試己', 'M', 41, 1, 'Acute appendicitis', '-1|Laparoscopic appendectomy'],
  ['204', '1652-2', '測試庚', 'M', 70, 2, 'BPH with AUR；UTI', '1|TURP'],
  ['340', '1705-2', '測試辛', 'F', 52, 1, 'Orbital cellulitis, right'],
  ['202', '9A01-2', '測試壬', 'M', 64, 6, 'Chronic SDH', '-5|Burr hole drainage'],
  ['350', '1002-1', '測試癸', 'F', 31, 1, 'IUP 39 weeks, s/p C/S', '-1|Cesarean section'],
  ['350', '1051-1', '測試辰', 'F', 44, 0, 'Uterine myoma', '1|Laparoscopic myomectomy'],
  ['360', '1101-3', '測試巳', 'M', 4, 2, 'Bronchiolitis；Dehydration'],
  ['366', '1152-1', '測試午', 'F', 0, 3, 'Neonatal jaundice'],
  ['270', '1601-2', '測試未', 'F', 82, 2, 'Right femoral neck fracture；Osteoporosis', '-1|Bipolar hemiarthroplasty'],
  ['270', '1605-1', '測試申', 'M', 27, 1, 'Left tibial shaft fracture', '1|ORIF'],
];
const PATIENTS = ROWS.map(([division, bedNumber, name, sex, age, stay, dx, op, chart], i) => {
  const problems = dx.split('；');
  const [opDay, opName] = op ? op.split('|') : [];
  return {
    chartNumber: chart || String(9000001 + i), vsn: String(800001 + i), idNo: '', name, bedNumber, ward: '', division,
    gender: sex === 'M' ? 'Male' : 'Female', age, admissionDate: day(-stay),
    doctorCode: `9000${i % 2}`, doctorName: DOCTORS[i % 2], fallbackDiagnosis: problems[0], problems,
    op: op && { day: Number(opDay), name: opName },
  };
});
const digits = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '');
const byChart = c => PATIENTS.find(p => digits(p.chartNumber) === digits(c));

// 檢驗：同一項目隔天一筆，數值依病人微調，才看得到趨勢和異常標記
const LABS = [
  ['WBC', 'CBC/DC', 14.2, -2.1, '10^3/uL', 3.5, 11], ['Hb', 'CBC/DC', 11.4, -0.3, 'g/dL', 12, 17.5], ['PLT', 'CBC/DC', 238, 9, '10^3/uL', 150, 400],
  ['CRP', '生化', 9.6, -3.2, 'mg/dL', 0, 0.5], ['BUN', '生化', 19, -1, 'mg/dL', 7, 20], ['CREA', '生化', 1.1, -0.1, 'mg/dL', 0.6, 1.3],
  ['ALT', '生化', 28, 2, 'U/L', 0, 40], ['Na', '電解質', 137, 1, 'mmol/L', 136, 145], ['K', '電解質', 3.3, 0.3, 'mmol/L', 3.5, 5.1],
];
const labTests = (p, i) => [-2, -1, 0].flatMap((d, k) => LABS.map(([name, category, base, step, unit, lo, hi]) => {
  const v = base * (1 + (i % 5) * 0.04) + step * k;
  return {
    id: `lab-${p.chartNumber}-${name}-${d}`, name, category, orderedDate: day(d), resultDate: day(d),
    value: v.toFixed(base < 20 ? 1 : 0), unit, referenceRange: `${lo}-${hi}`,
    isAbnormal: v < lo || v > hi, ...(v < lo ? { abnormalDir: 'L' } : v > hi ? { abnormalDir: 'H' } : {}), status: 'resulted',
  };
}));

const detail = (p) => {
  const i = PATIENTS.indexOf(p);
  const start = p.admissionDate;
  return {
    chartNumber: p.chartNumber, patientName: p.name, diagnosis: p.problems.join('；'), problems: p.problems,
    ...(p.op && p.op.day <= 0 ? { opDate: day(p.op.day), opProcedure: p.op.name } : {}),
    medications: [
      ['Acetaminophen 500mg', '1 tab', 'QID PRN', 'PO'], ['Amoxicillin/Clavulanate 1.2g', '1 vial', 'Q8H', 'IV'], ['Pantoprazole 40mg', '1 tab', 'QDAC', 'PO'],
    ].map(([name, dose, frequency, route], k) => ({ id: `med-${p.chartNumber}-${k}`, name, dose, dosage: dose, frequency, route, startDate: start })),
    labTests: labTests(p, i),
    examinations: [
      { id: `ex-${p.chartNumber}-1`, name: 'Chest PA view', category: 'X光', orderedDate: start, reportDate: start, status: 'resulted', isAbnormal: false, finding: '（測試報告）No active lung lesion.' },
      { id: `ex-${p.chartNumber}-2`, name: 'CT with contrast', category: 'CT', orderedDate: day(0), status: 'pending' },
    ],
    nursing: nursing(i),
  };
};

const nursing = (i) => {
  const one = d => ({
    vitalTime: '08:00', bt: (36.6 + (i % 4) * 0.4 - d * 0.2).toFixed(1), btMax: (37.1 + (i % 4) * 0.5 - d * 0.2).toFixed(1), hr: String(76 + i), rr: '18',
    sbp: String(118 + i * 2), dbp: '74', spo2: '97', o2Device: 'Room air', pain: '2', stool: '1',
    drainTotalMl: 30 - d * 20, drainEntries: [{ time: '06:00', ml: 30 - d * 20 }], urineMl: 1450, intakeMl: 1800,
  });
  const today = one(0);
  return {
    ...today, btMax24h: today.btMax, drains: [0, -1].map(d => ({ date: day(d), totalMl: 30 - d * 20, entries: [{ time: '06:00', ml: 30 - d * 20 }] })),
    urineDate: day(-1), intakeDate: day(-1), byDate: Object.fromEntries([0, -1, -2].map(d => [day(d), one(d)])),
  };
};

const surgery = (p) => ({
  opr_dat: day(p.op.day, '/'), opr_room: '05', opr_seq: '1', time: '0800', chart: p.chartNumber, nam: p.name, sex: p.gender === 'Male' ? '男' : '女',
  ward: p.bedNumber, emp_nam: p.doctorName, pri_typ: '', pri_code: '', status: '', tc1: '', sub: p.problems[0], obj: p.op.name, cmt: '', consent: '', ord_no: p.vsn, ord_dat: day(-1, '/'),
});
const surgeries = (q) => {
  const [mode, key, d1, d2] = ['mode', 'q', 'd1', 'd2'].map(k => q.get(k) || '');
  return PATIENTS.filter(p => p.op).filter(p => (mode === 'chart' ? digits(p.chartNumber) === digits(key) : mode === 'dr' ? p.doctorCode === key : p.division === key))
    .map(surgery).filter(r => r.opr_dat >= d1.replaceAll('-', '/') && r.opr_dat <= d2.replaceAll('-', '/'));
};

const briefing = (p) => `# 交班（模擬）

**${p.bedNumber} ${p.name}**，${p.age} 歲，${p.admissionDate} 住院。

- 診斷：${p.problems.join('；')}
${p.op ? `- 手術：${day(p.op.day)} ${p.op.name}\n` : ''}- 目前生命徵象穩定，CRP 下降中，K 偏低已補充。

===IMPORT-JSON===
${JSON.stringify({ diagnosis: p.problems[0] })}`;

const ROUTES = {
  '/api/meta': () => ({ server: 'mock', requirePin: true, divisions: DIVS.map(([code, fullName]) => ({ code, shortName: fullName.slice(0, 2), fullName })), doctors: DOCTORS.map((name, i) => ({ code: `9000${i}`, name })), rooms: ['05'] }),
  '/api/div-doctors': () => ({ doctors: DOCTORS.map((name, i) => ({ code: `9000${i}`, name })) }),
  '/api/mo/patients': q => ({ patients: PATIENTS.filter(p => p.division === q.get('div') && (!q.get('dr') || p.doctorCode === q.get('dr'))).map(({ op, ...p }) => p) }),
  '/api/mo/patient-detail': q => detail(byChart(q.get('chart'))),
  '/api/np/vitals': q => ({ nursing: nursing(PATIENTS.indexOf(byChart(q.get('chart')))) }),
  '/api/query': q => ({ rows: surgeries(q) }),
  '/api/os21/records': q => ({ records: byChart(q.get('chart')).division !== '330' ? [] : [{ date: day(-14), type: 'OPD', dept: '耳鼻喉科', doctor: DOCTORS[0], visitNo: '1', subjective: '（測試）Sore throat for 2 weeks', objective: '（測試）Tonsil Gr. II, no exudate', procedures: [], medications: [{ name: 'Acetaminophen 500mg', dose: '1 tab', frequency: 'QID PRN', route: 'PO' }] }] }),
};

const port = Number(process.argv[2]) || 3130;
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://mock');
  const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
  let body = '';
  for await (const chunk of req) body += chunk;
  await new Promise(r => setTimeout(r, url.pathname === '/api/gmr/briefing' ? 1500 : 250)); // 像真的一樣要等一下
  const role = ROLES[req.headers['x-or-pin']];
  if (!role) return send(401, { error: '需要存取密碼' });
  if (url.pathname === '/api/auth') return send(200, { ok: true, requirePin: true, role });
  try {
    if (url.pathname === '/api/gmr/briefing') return send(200, { output: briefing(byChart(JSON.parse(body).chart)), elapsedMs: 1500, dataLength: 0 });
    const route = ROUTES[url.pathname];
    return route ? send(200, route(url.searchParams)) : send(404, { error: '模擬 Bridge 沒有這個功能' });
  } catch {
    return send(404, { error: '模擬 Bridge 沒有這位病人，請用測試病人' });
  }
}).listen(port, '127.0.0.1', () => console.log(`模擬 Bridge：http://127.0.0.1:${port}（測試 PIN 1／2／3）`));
