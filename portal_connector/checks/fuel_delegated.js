// Fuel & Car "Delegated Tasks": admins give a driver (or all drivers) a task for a car.
// Pending → driver "Mark done" (+ photos) → Done → admin "Verified" or "Redo" (remark required → Pending).
const vm = require('vm'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', '..', 'fuel_and_car_tasks');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };

// a tiny grid-backed sheet
function makeSheet(name, rows) {
  const g = rows;
  const put = (r, c, v) => { while (g.length < r) g.push([]); g[r - 1][c - 1] = v; };
  const self = {
    name, g,
    getName: () => name,
    getLastRow: () => g.length, getLastColumn: () => Math.max(1, ...g.map(r => r.length)),
    appendRow: r => { g.push(r.slice()); },
    setFrozenRows() {}, setColumnWidth() {},
    getRange: (r, c, nr = 1, nc = 1) => {
      if (typeof r === 'string') return { setNumberFormat() { return this; } };
      const rng = {
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (g[r - 1 + i] || [])[c - 1 + j]; return v == null ? '' : String(v); })),
        getDisplayValue: () => { const v = (g[r - 1] || [])[c - 1]; return v == null ? '' : String(v); },
        setValues: v => { v.forEach((row, i) => row.forEach((x, j) => put(r + i, c + j, x))); return rng; },
        setValue: v => { put(r, c, v); return rng; },
        setFontWeight: () => rng, setBackground: () => rng, setFontColor: () => rng, setNumberFormat: () => rng, setDataValidation: () => rng
      };
      return rng;
    }
  };
  return self;
}
const users = makeSheet('Users', [
  ['Name', 'Cars', '', '', 'EMAIL', 'PASSWORD', 'ROLE', 'STATUS', 'OTP', 'OTP_EXPIRY', 'LAST_LOGIN', 'USERNAME'],
  ['NIKHIL YADAV', 'RJ45CX2223 CRETA', '', '', 'itadmin@x.com', 'h', 'admin', 'ACTIVE', '', '', '', 'admin'],
  ['Harshit Jain', 'RJ14UP2223 FORTUNER', '', '', 'harsh@x.com', 'h', 'driver', 'ACTIVE', '', '', '', 'harshit'],
  ['Gajendra Meena', 'RJ59UA2223 INNOVA', '', '', 'gaj@x.com', 'h', 'driver', 'ACTIVE', '', '', '', 'gajendra'],
  ['Old Driver', '', '', '', 'old@x.com', 'h', 'driver', 'DISABLED', '', '', '', 'old'],
  ['Rajpal Singh', '', '', '', 'rajpal', 'h', '', 'ACTIVE', '', '', '', 'RAJPAL']
]);
const sheets = { Users: users };
const PROPS = {}, SAVED = [];
const ss = {
  getSheetByName: n => sheets[n] || null,
  insertSheet: n => (sheets[n] = makeSheet(n, []))
};
const ctx = vm.createContext({ console, Date, Math, JSON, String, Number, Object, Array, Error, RegExp, Logger: { log() {} },
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {},
    newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; } },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => PROPS[k] || null, setProperty: (k, v) => { PROPS[k] = v; } }) },
  DriveApp: { getFolderById: () => ({ getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => ({ getId: () => 'F-DT' }) }) },
  Utilities: { formatDate: (d, tz, f) => { const p = n => String(n).padStart(2, '0'); const s = p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); return f.indexOf('HH') > -1 ? s + ' 11:00' : s; } } });
vm.runInContext(fs.readFileSync(path.join(DIR, 'Config.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(DIR, 'Delegated.js'), 'utf8'), ctx);
const SESS = {
  admin: { email: 'itadmin@x.com', name: 'NIKHIL YADAV', role: 'ADMIN', username: 'admin' },
  harsh: { email: 'harsh@x.com', name: 'Harshit Jain', role: 'DRIVER', username: 'harshit' },
  gaj:   { email: 'gaj@x.com', name: 'Gajendra Meena', role: 'DRIVER', username: 'gajendra' },
  rajpal:{ email: 'rajpal', name: 'Rajpal Singh', role: 'USER', username: 'RAJPAL' }
};
Object.assign(ctx, { USERS: users, SESS, SAVED, PROPS });
vm.runInContext(`
  saveMultipleFilesToDrive_ = function (arr, prefix, folder) {
    SAVED.push({ n: arr.length, prefix: prefix, folder: folder });
    return arr.map(function (x, i) { return 'https://drive.google.com/file/d/' + prefix + '_' + i; }).join(' , \\n');
  };
  usersSheet_ = function () { return USERS; };
  requireSession_ = function (tok) { var s = SESS[tok]; if (!s) throw new Error('SESSION_EXPIRED'); return s; };`, ctx);
const J = (fn, ...a) => vm.runInContext(`${fn}(${a.map(x => JSON.stringify(x)).join(',')})`, ctx);
const P = who => vm.runInContext(`dtPayload_(SESS.${who})`, ctx);
const task = (who, id) => P(who).tasks.find(x => x.id === id);
const IMG = 'data:image/jpeg;base64,AAAA';

t('no tab yet: everyone gets an empty list, nothing is created by reading', P('admin').tasks.length === 0 && !sheets['Delegated Tasks']);
t('admin is offered only active drivers', P('admin').drivers.map(d => d.name).join() === 'Gajendra Meena,Harshit Jain');
t('drivers get no driver list and cannot manage', P('harsh').drivers.length === 0 && !P('harsh').canManage && P('harsh').isDriver);

t('someone who is neither admin nor driver cannot give tasks', /Only an admin or a driver/.test(J('apiDelegatedCreate', 'rajpal', { car: 'RJ14UP2223 FORTUNER', driverLogin: 'harsh@x.com', task: 'x', due: '20/11/2026' }).message) && !sheets['Delegated Tasks']);
t('admins and drivers may create; others not', P('admin').canCreate && P('harsh').canCreate && !P('rajpal').canCreate);
t('car, task, due date and driver are required', /car/.test(J('apiDelegatedCreate', 'admin', { driverLogin: 'harsh@x.com', task: 'x', due: '20/11/2026' }).message)
  && /task/.test(J('apiDelegatedCreate', 'admin', { car: 'C', driverLogin: 'harsh@x.com', due: '20/11/2026' }).message)
  && /due date/.test(J('apiDelegatedCreate', 'admin', { car: 'C', driverLogin: 'harsh@x.com', task: 'x', due: '' }).message)
  && /driver/.test(J('apiDelegatedCreate', 'admin', { car: 'C', driverLogin: 'old@x.com', task: 'x', due: '20/11/2026' }).message));
const c1 = J('apiDelegatedCreate', 'admin', { car: 'RJ14UP2223 FORTUNER', driverLogin: 'harsh@x.com', task: 'Get AC checked', due: '20/11/2026', remark: 'at Toyota' });
const c2 = J('apiDelegatedCreate', 'admin', { car: 'RJ59UA2223 INNOVA', driverLogin: 'GAJ@x.com', task: 'PUC renewal', due: '22/11/2026' });
const tab = sheets['Delegated Tasks'];
t('first task makes the tab with all 18 headers', tab && tab.g[0][0] === 'ID' && tab.g[0][13] === 'History' && tab.g[0][15] === 'Photos' && tab.g[0][17] === 'Redo Count');
t('IDs DT-0001, DT-0002; status Pending; given by the admin', c1.id === 'DT-0001' && c2.id === 'DT-0002' && tab.g[1][7] === 'Pending' && tab.g[1][8] === 'admin' && tab.g[1][3] === 'Harshit Jain' && tab.g[2][4] === 'gaj@x.com');

t('each driver sees only their own task', P('harsh').tasks.map(x => x.id).join() === 'DT-0001' && P('gaj').tasks.map(x => x.id).join() === 'DT-0002');
t('admin and others see every task, newest first', P('admin').tasks.map(x => x.id).join() === 'DT-0002,DT-0001' && P('rajpal').tasks.length === 2 && !P('rajpal').canManage && !P('rajpal').isDriver);

t('a driver cannot remark on a task that is not theirs', /not yours/.test(J('apiDelegatedRemark', 'harsh', 'DT-0002', 'hi').message));
t('a driver remarks on their own task; status unchanged', J('apiDelegatedRemark', 'harsh', 'DT-0001', 'going at 4 pm').success && tab.g[1][9] === 'going at 4 pm' && tab.g[1][7] === 'Pending' && tab.g[1][11] === 'harshit');
t('long text is cut to 500 characters', J('apiDelegatedRemark', 'gaj', 'DT-0002', 'x'.repeat(900)).success && tab.g[2][9].length === 500);

// ── driver: Mark done (+ photos) → admin: Verified / Redo
t('admins cannot mark done; drivers cannot verify / redo / cancel', /Only a driver/.test(J('apiDelegatedDone', 'admin', 'DT-0001', '', []).message)
  && /Only an admin/.test(J('apiDelegatedVerify', 'harsh', 'DT-0001').message) && /Only an admin/.test(J('apiDelegatedRedo', 'harsh', 'DT-0001', 'x').message)
  && /Only an admin/.test(J('apiDelegatedCancel', 'harsh', 'DT-0001').message));
t('a driver cannot mark a task done that is not theirs', /not yours/.test(J('apiDelegatedDone', 'gaj', 'DT-0001', '', []).message));
t('only a Done task can be verified or sent back', /marked done/.test(J('apiDelegatedVerify', 'admin', 'DT-0001').message) && /finished task/.test(J('apiDelegatedRedo', 'admin', 'DT-0001', 'x').message));
t('more than 4 photos refused', /At most 4/.test(J('apiDelegatedDone', 'harsh', 'DT-0001', '', [IMG, IMG, IMG, IMG, IMG]).message) && tab.g[1][7] === 'Pending');
const d1 = J('apiDelegatedDone', 'harsh', 'DT-0001', 'AC gas filled', [IMG, IMG, 'not-a-photo']);
t('driver marks done with 2 photos + remark: Done, Done By, links saved in the "Delegated Tasks" folder', d1.success && tab.g[1][7] === 'Done' && tab.g[1][14] === 'Harshit Jain'
  && SAVED.length === 1 && SAVED[0].n === 2 && SAVED[0].prefix === 'DT-0001' && SAVED[0].folder === 'F-DT' && tab.g[1][9] === 'AC gas filled'
  && task('admin', 'DT-0001').photos.length === 2 && /marked done · 2 photo/.test(tab.g[1][13]));
t('cannot be marked done twice', /Already done by Harshit Jain/.test(J('apiDelegatedDone', 'harsh', 'DT-0001', '', []).message));
t('Redo needs a remark', /Write why/.test(J('apiDelegatedRedo', 'admin', 'DT-0001', '   ').message) && tab.g[1][7] === 'Done');
t('Redo reopens it: Pending, remark shown as "Redo: …", Done By cleared, count 1', J('apiDelegatedRedo', 'admin', 'DT-0001', 'Front left still warm').success
  && tab.g[1][7] === 'Pending' && tab.g[1][10] === 'Redo: Front left still warm' && tab.g[1][14] === '' && tab.g[1][17] === 1
  && /REDO \(was Done, done by Harshit Jain\)/.test(tab.g[1][13]) && task('harsh', 'DT-0001').status === 'Pending' && task('harsh', 'DT-0001').redo === 1);
t('done again (no photos this time) → Done; admin Verified → closed, Verified By recorded', J('apiDelegatedDone', 'harsh', 'DT-0001', '', []).success && tab.g[1][15] === ''
  && J('apiDelegatedVerify', 'admin', 'DT-0001').success && tab.g[1][7] === 'Verified' && tab.g[1][16] === 'admin' && task('harsh', 'DT-0001').verifiedBy === 'admin');
t('a verified task can still be sent back (count 2)', J('apiDelegatedRedo', 'admin', 'DT-0001', 'Noise came back').success && tab.g[1][7] === 'Pending' && tab.g[1][16] === '' && tab.g[1][17] === 2);
t('admin can cancel only a pending task; a cancelled task cannot be marked done', J('apiDelegatedCancel', 'admin', 'DT-0002').success && tab.g[2][7] === 'Cancelled'
  && /pending task/.test(J('apiDelegatedCancel', 'admin', 'DT-0002').message) && /cancelled/.test(J('apiDelegatedDone', 'gaj', 'DT-0002', '', []).message));
t('unknown task id', /not found/.test(J('apiDelegatedVerify', 'admin', 'DT-0099').message));

// ── "All drivers": one shared task, the first driver to finish closes it for everyone
const a1 = J('apiDelegatedCreate', 'admin', { car: 'RJ45CN9562 KIA', driverLogin: '*ALL*', task: 'Check tyre pressure', due: '20/11/2026' });
const aRow = tab.g.findIndex(r => r[0] === a1.id);
t('All drivers: one row, driver "All drivers"', a1.success && a1.id === 'DT-0003' && tab.g[aRow][3] === 'All drivers' && tab.g[aRow][4] === '*ALL*' && tab.g.length === 4);
t('every driver sees it next to their own tasks', P('harsh').tasks.map(x => x.id).join() === 'DT-0003,DT-0001' && P('gaj').tasks.map(x => x.id).join() === 'DT-0003,DT-0002' && P('harsh').tasks[0].forAll);
t('each driver keeps their own remark line', J('apiDelegatedRemark', 'harsh', 'DT-0003', 'will do at 5').success && J('apiDelegatedRemark', 'gaj', 'DT-0003', 'checked front').success
  && J('apiDelegatedRemark', 'harsh', 'DT-0003', 'doing now').success && tab.g[aRow][9] === 'Gajendra Meena: checked front\nHarshit Jain: doing now');
t('first driver to mark done closes it for all; Done By = that driver', J('apiDelegatedDone', 'gaj', 'DT-0003', 'all 4 at 32', [IMG]).success && tab.g[aRow][7] === 'Done'
  && tab.g[aRow][14] === 'Gajendra Meena' && task('harsh', 'DT-0003').status === 'Done' && task('harsh', 'DT-0003').doneBy === 'Gajendra Meena'
  && /closed for all drivers/.test(tab.g[aRow][13]) && tab.g[aRow][9] === 'Harshit Jain: doing now\nGajendra Meena: all 4 at 32');
t('a second driver is told who already did it', /Already done by Gajendra Meena/.test(J('apiDelegatedDone', 'harsh', 'DT-0003', '', []).message));
t('Redo reopens it for every driver', J('apiDelegatedRedo', 'admin', 'DT-0003', 'Spare tyre not checked').success && task('harsh', 'DT-0003').status === 'Pending'
  && task('gaj', 'DT-0003').status === 'Pending' && J('apiDelegatedDone', 'harsh', 'DT-0003', '', []).success && tab.g[aRow][14] === 'Harshit Jain');

// ── a driver creates a task: always for all drivers; only an admin verifies it
const dc = J('apiDelegatedCreate', 'harsh', { car: 'RJ14UP2223 FORTUNER', driverLogin: 'gaj@x.com', task: 'Fortune: horn weak', due: '21/11/2026' });
const dRow = tab.g.findIndex(r => r[0] === dc.id);
t("a driver's task goes to all drivers whatever was picked; Given By = the driver", dc.success && tab.g[dRow][4] === '*ALL*' && tab.g[dRow][3] === 'All drivers' && tab.g[dRow][8] === 'harshit'
  && task('gaj', dc.id) && task('harsh', dc.id));
t("a driver still needs car, task and date", /car/.test(J('apiDelegatedCreate', 'gaj', { task: 'x', due: '21/11/2026' }).message));
t('the creator can mark it done, but cannot verify it; an admin verifies', J('apiDelegatedDone', 'harsh', dc.id, 'fixed', []).success
  && /Only an admin/.test(J('apiDelegatedVerify', 'harsh', dc.id).message) && /Only an admin/.test(J('apiDelegatedVerify', 'gaj', dc.id).message)
  && J('apiDelegatedVerify', 'admin', dc.id).success && tab.g[dRow][7] === 'Verified');

const code = fs.readFileSync(path.join(DIR, 'Code.js'), 'utf8'), page = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8');
t('dashboard data carries the delegated tasks (and still loads if the tab breaks)', /delegated: session \? safeDelegated_\(session\) : null/.test(code) && /function safeDelegated_/.test(code));
t('page: Delegated Tasks under Tasks in the sidebar + a switch on phones', /class="side-item side-sub" data-tab="delegated"/.test(page) && (page.match(/class="dt-switch"/g) || []).length === 2);
t('page: section, New Task form, buttons for admins + drivers', /id="sec-delegated"/.test(page) && /id="dtModal"/.test(page) && /dtNewBtn'\)\.style\.display = D\.canCreate/.test(page)
  && /classList\.toggle\('has-dt', !!D\.canCreate\)/.test(page) && /id="dtHeadBtn"/.test(page));
t("page: a driver's form has no Driver choice, just 'goes to all drivers'", /id="dt_driver_grp"/.test(page) && /id="dt_all_note"/.test(page)
  && /if \(!D\.canManage\) \{[^}]*value="\*ALL\*" selected/.test(page));
t('page: both loaders paint it', (page.match(/DT_DATA = data\.delegated \|\| null/g) || []).length === 2);
t('page: driver Mark done form with photos; admin Verified / Redo with a required remark; no free status dropdown',
  /id="dtDoneModal"/.test(page) && /\.apiDelegatedDone\(TOKEN, DT_ACT\.id, document\.getElementById\('dtdn_remark'\)\.value, DT_PHOTOS\)/.test(page)
  && /id="dtRedoModal"/.test(page) && /id="dtrd_remark" rows="3" maxlength="500" required/.test(page) && /dtVerify\('\$\{id\}', this\)/.test(page) && !/apiDelegatedSetStatus/.test(page));
t('page: names, remarks and photo links are escaped', /dtEsc\(x\.task\)/.test(page) && /dtEsc\(x\.driverRemark\)/.test(page) && /href="\$\{dtEsc\(u\)\}"/.test(page));

console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
