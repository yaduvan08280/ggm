// Staff Dashboard: Tonk people (doer "TONK - …") see their Tonk checklist (TONK CHECKLIST
// Monthly Master, matched by the Tonk Doer List name on the same mobile), and Done / notes are
// saved there by Task ID. Before 23 Nov 2026 the Staff Dashboard never read the Tonk sheet, so
// LALA (TONK - LALA (STORE)) and every other Tonk person saw no daily / monthly tasks.
process.env.TZ = 'Asia/Kolkata';
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const APP = path.join(ROOT, 'Staff_dashboard');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };

const now = new Date(); const day = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
const pad = n => String(n).padStart(2, '0');
const HINDI = 'ट्रक को चारों तरफ से, बॉडी और चेसिस को चेक कर लिया है - क्या कोई टूट-फूट (डैमेज) है? '.repeat(2);

const hdr = ['Name', 'Email', 'Department', 'Task ID', 'Freq', 'Task', 'Planned', 'DATE', 'Status', 'E-mail', 'Buddy Email', 'Remark', 'File', '', ''];
const mm = [hdr], ms = [hdr];
let id = 155000;
const add = (rows, name, freq, task, d, status = '', actual = '') => { rows.push([name, '', 'X', ++id, freq, task, d, actual, status, '', '', '', '', '', '']); return String(id); };
// real sizes: a driver has ~475 Hindi rows a month, LALA ~280
for (let p = 0; p < 28; p++) for (let k = 0; k < 16; k++) for (let n = -now.getDate() + 1; n <= 30 - now.getDate(); n++) add(mm, 'DRIVER ' + p, 'D', HINDI + k, day(n));
for (let k = 0; k < 9; k++) for (let n = -now.getDate() + 1; n <= 30 - now.getDate(); n++) add(mm, 'LALA', 'D', HINDI + 'स्टोर ' + k, day(n));
const LALA_TODAY = add(mm, 'LALA', 'D', 'Store stock register check', day(0));
const LALA_W = add(mm, 'LALA', 'W', 'Weekly diesel stock report', day(2));
const LALA_M = add(mm, 'LALA', 'M', 'Monthly store audit', day(5));
const LALA_DONE = add(mm, 'LALA', 'D', 'Finished register', day(0), 'Done', new Date(2026, 0, 1, 10));
const LALA_YES = add(mm, 'LALA', 'D', 'Answered yes', day(0), 'Yes');
const LALIT_TODAY = add(mm, 'LALIT MEENA', 'D', 'Mines round', day(0));
const KALU_TODAY = add(mm, 'KALU BHEEL', 'D', 'Dumper check', day(0));
const LALA_MASTER_ONLY = add(ms, 'LALA', 'M', 'Next month audit', day(40));

class Sheet {
  constructor(name, rows) { this.name = name; this.rows = rows; this.fullReads = 0; }
  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getMaxColumns() { return 30; }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    if (typeof r === 'string') { const col = r.charCodeAt(0) - 64; r = 1; c = col; nr = sh.rows.length; nc = 1; }
    return {
      getValues() { if (c === 1 && nc >= 12 && nr > 100) sh.fullReads++;
        return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (sh.rows[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; })); },
      setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { while (sh.rows.length < r + i) sh.rows.push([]); sh.rows[r - 1 + i][c - 1 + j] = x; })); return this; },
      setValue(x) { return this.setValues([[x]]); },
      getValue() { return this.getValues()[0][0]; },
      createTextFinder(q) { return { matchEntireCell() { return this; }, findNext() {
        for (let i = 0; i < nr; i++) { const v = (sh.rows[r - 1 + i] || [])[c - 1]; if (v !== undefined && v !== '' && String(v).toUpperCase() === String(q).toUpperCase()) return { getRow: () => r + i }; }
        return null; } }; }
    };
  }
}
const book = tabs => ({ getSheetByName: n => tabs[n] || null });
const tonk = {
  'Monthly Master': new Sheet('Monthly Master', mm), Master: new Sheet('Master', ms),
  'Doer List': new Sheet('Doer List', [['Name', 'Department', 'Email', 'Username', 'Password'],
    ['LALA', 'STORE', '', '9001230134', 'x'], ['LALIT MEENA', 'MINES MANAGER', '', '8696463535', 'x'], ['KALU BHEEL', 'DUMPER DRIVER', '', '8209535905', 'x']])
};
const jaipur = { 'Monthly Master': new Sheet('Monthly Master', [hdr,
  ['LALIT MEENA', '', '', 'J1', 'D', 'Jaipur mines report', day(0), '', '', '', '', '', ''],
  ['UMESH SHARMA', '', '', 'J2', 'D', 'Jaipur accounts task', day(0), '', '', '', '', '', '']]) };
const delegated = { Master: new Sheet('Master', [['h']]), 'Doer List': new Sheet('Doer List', [['A', 'B', 'C', 'D']]) };
const newai = { Master: new Sheet('Master', [hdr]), 'Monthly Master': new Sheet('Monthly Master', [hdr]), 'Doer List': new Sheet('Doer List', [['a']]) };
const IDS = { '1FT2ZCdzMIpqw2LQjs5l5zbCX6d1ir5mpm6Bux3dlA3Q': tonk, '15KTN4Ptp_K1iRPt3fmssGjC39ttKJx-MFMWOj-SjADg': jaipur,
  '1tEUckPww1GiD-PgP7yxMxt70W1Q-ueoUGXdI8_-Aq8A': delegated, '1s51ECvMoG-H3wgUsQhGOEmhFjlH_N4ZH4N8-iH1QoJU': newai };

// ---- Apps Script services ----------------------------------------------------------
const store = new Map(); let biggest = 0;
const putOne = (k, v) => { const b = Buffer.byteLength(String(v)); if (b > 100 * 1024) throw new Error('Argument too large: value'); biggest = Math.max(biggest, b); store.set(k, String(v)); };
const cache = { get: k => store.has(k) ? store.get(k) : null, put: putOne, putAll: m => Object.keys(m).forEach(k => putOne(k, m[k])),
  getAll: ks => { const o = {}; ks.forEach(k => { if (store.has(k)) o[k] = store.get(k); }); return o; },
  remove: k => store.delete(k), removeAll: ks => ks.forEach(k => store.delete(k)) };
const fmt = (d, tz, f) => f.replace(/yyyy|MM|dd|HH|hh|mm|ss|a/g, x => ({ yyyy: d.getFullYear(), MM: pad(d.getMonth() + 1), dd: pad(d.getDate()), HH: pad(d.getHours()),
  hh: pad(d.getHours() % 12 || 12), mm: pad(d.getMinutes()), ss: pad(d.getSeconds()), a: d.getHours() < 12 ? 'AM' : 'PM' })[x]);
const ctx = vm.createContext({ console: { log() {}, error() {}, warn() {} }, Date, Math, JSON, String, Number, Object, Array, Set, Map, RegExp, parseInt, isNaN,
  CacheService: { getScriptCache: () => cache },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
  SpreadsheetApp: { flush() {}, openById: i => book(IDS[i] || {}) },
  Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
  Utilities: { formatDate: fmt, getUuid: () => 'u' } });
for (const f of ['Code.js', 'NewaiRoutine.js', 'TonkRoutine.js', 'PortalApp.js']) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), ctx, { filename: f });
vm.runInContext(`portalCheck_ = function (tok) {
  if (tok === 'lala') return { u: 'LALA', n: 'LALA', d: 'TONK - LALA  (STORE)- 9001230134', p: '9001230134' };
  if (tok === 'lala2') return { u: 'LALA9', n: 'LALA', d: 'TONK - LALA - 9001230134', p: '' };
  if (tok === 'lalit') return { u: 'LALIT', n: 'LALIT MEENA', d: 'TONK - LALIT MEENA (MINES MANAGER) - 8696463535', p: '8696463535' };
  if (tok === 'rajesh') return { u: 'RAJESH', n: 'RAJESH JI', d: 'TONK- RAJESH JI - 9602586065', p: '9602586065' };
  if (tok === 'umesh') return { u: 'UMESH', n: 'UMESH SHARMA', d: 'JPR - UMESH SHARMA (ACCOUNTS) - 9667897667', p: '9667897667' };
  throw new Error('bad'); }; portalAssertEditor_ = function () {};`, ctx);
const call = (fn, ...a) => { ctx.__a = a; return vm.runInContext(fn + '.apply(null, __a)', ctx); };
const row = tid => mm.find(r => String(r[3]) === tid) || ms.find(r => String(r[3]) === tid);
const has = (res, tid) => res.routineTasks.some(x => x.taskId === 'TONK_' + tid);
const MM = tonk['Monthly Master'];

// ---- loading ----------------------------------------------------------------------------
let res = call('getAllTasksForUser', 'lala', '', false);
t('LALA (TONK - LALA (STORE)) now gets the Tonk daily / weekly / monthly tasks', has(res, LALA_TODAY) && has(res, LALA_W) && has(res, LALA_M));
t('…today\'s daily task is marked "today"', (res.routineTasks.find(x => x.taskId === 'TONK_' + LALA_TODAY) || {}).isToday === true);
t('…and not other Tonk people\'s (KALU, LALIT)', !has(res, KALU_TODAY) && !has(res, LALIT_TODAY));
t('Tonk tasks are labelled location "tonk", Task ID "TONK_<id>"', res.routineTasks.filter(x => x.location === 'tonk').length >= 5 && res.routineTasks.every(x => x.location !== 'tonk' || /^TONK_\d+$/.test(x.taskId)));
t('a finished task keeps its time; a "Yes" answer counts as done (same as the Tonk app)', (res.routineTasks.find(x => x.taskId === 'TONK_' + LALA_DONE) || {}).actualDate === '01/01/2026 10:00 AM' && (res.routineTasks.find(x => x.taskId === 'TONK_' + LALA_YES) || {}).status === 'completed');
t('monthly stats count the Tonk tasks', res.stats.routineMonthlyTotal >= 5 && res.stats.routineMonthlyDone >= 2);
t('one read of the Tonk Monthly Master', MM.fullReads === 1);
t('…and every person\'s rows really are in the cache (none dropped for size)', [...store.keys()].some(k => /^TK\|.*\|DRIVER 3\|n$/.test(k)) && [...store.keys()].some(k => /^TK\|.*\|LALA\|n$/.test(k)));
t('every cache value stays under 100 KB (Hindi text)', biggest > 0 && biggest <= 100 * 1024);
res = call('getAllTasksForUser', 'lala2', '', false);
t('another doer spelling on the same mobile finds the same rows, from the cache', has(res, LALA_TODAY) && MM.fullReads === 1);
res = call('getAllTasksForUser', 'lalit', '', false);
t('LALIT MEENA (TONK) gets his Tonk rows AND his Jaipur rows', has(res, LALIT_TODAY) && res.routineTasks.some(x => x.taskId === 'JPR_J1') && !has(res, LALA_TODAY));
res = call('getAllTasksForUser', 'rajesh', '', false);
t('RAJESH JI (TONK, no Tonk rows) loads fine without reading the sheet again', res.routineTasks.length === 0 && !res.error && MM.fullReads === 1);
res = call('getAllTasksForUser', 'umesh', '', false);
t('a Jaipur person: Jaipur tasks only', res.routineTasks.some(x => x.taskId === 'JPR_J2') && !res.routineTasks.some(x => x.location === 'tonk'));

// ---- saving ----------------------------------------------------------------------------------
res = call('markRoutineTaskDoneBatch', 'lala', ['TONK_' + LALA_TODAY]);
t('Done is saved on the Tonk Monthly Master row (H time, I "Done")', res.success === true && res.updated === 1 && row(LALA_TODAY)[8] === 'Done' && /^\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d$/.test(row(LALA_TODAY)[7]));
res = call('getAllTasksForUser', 'lala', '', false);
t('the next load shows it done', (res.routineTasks.find(x => x.taskId === 'TONK_' + LALA_TODAY) || {}).status === 'completed');
res = call('addRemarkToTask', 'lala', 'TONK_' + LALA_W, 'diesel short by 20 L', 'routine', [], true);
t('a note only goes to Remark (L), status untouched', res.success && row(LALA_W)[11] === 'diesel short by 20 L' && row(LALA_W)[8] === '');
res = call('markRoutineTaskDone', 'lala', 'TONK_' + LALA_M, []);
t('single Done saves too', res.success === true && row(LALA_M)[8] === 'Done');
res = call('markRoutineTaskDone', 'lala', 'TONK_' + LALA_MASTER_ONLY, []);
t('a task only in Master (not this month) is saved on Master', res.success === true && row(LALA_MASTER_ONLY)[8] === 'Done');
res = call('markRoutineTaskDoneBatch', 'lala', ['TONK_' + KALU_TODAY]);
t('someone else\'s Tonk Task ID is refused', res.success === false && /belongs to KALU BHEEL/.test(res.message) && row(KALU_TODAY)[8] === '');
res = call('markRoutineTaskDoneBatch', 'lala', ['TONK_99999999', 'JPR_NOPE']);
t('missing Tonk / Jaipur tasks are reported, not "done"', res.success === false && res.missed.length === 2 && res.missed.some(m => m.taskId === 'TONK_99999999'));
const reads = MM.fullReads;
res = call('getAllTasksForUser', 'lala', '', true);
t('pull-to-refresh re-reads the Tonk sheet', MM.fullReads === reads + 1 && has(res, LALA_TODAY));
res = call('markRoutineTaskDone', 'nobody', 'TONK_' + LALA_TODAY, []);
t('no sign-in: refused', res.success === false && res.expired === true);

console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
