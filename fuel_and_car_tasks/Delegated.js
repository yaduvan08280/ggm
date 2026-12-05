/**
 * DELEGATED TASKS — one-off jobs an admin gives a driver for a particular car
 * ("get the KIA's AC checked", "take the van for PUC").
 *
 *   Pending ──driver: Mark done (+ photos, remark)──► Done ──admin: Verified──► Verified
 *      ▲                                               │
 *      └──────────── admin: Redo (remark required) ◄───┘
 *   An admin can also Cancel a task that is still Pending.
 *
 *   Admin (Users → ROLE admin)  gives tasks; on a Done task presses Verified or Redo (always an admin,
 *                               even for a task a driver created).
 *   Driver (ROLE driver)        sees only their tasks (+ "All drivers" ones); marks them done, writes remarks;
 *                               can create tasks too — those always go to all drivers.
 *   "All drivers" task          ONE row every driver sees; the first driver to mark it done closes it
 *                               for everyone (Done By says who). A Redo reopens it for all drivers.
 *   Anyone else                 sees every task, read-only.
 *
 * Kept in the "Delegated Tasks" tab (made on first use). Column order is fixed:
 */
var SHEET_DELEGATED = 'Delegated Tasks';
var DT_HEAD = ['ID', 'Created', 'Car', 'Driver', 'Driver Login', 'Task', 'Due', 'Status',
               'Given By', 'Driver Remark', 'Admin Remark', 'Updated By', 'Updated At', 'History',
               'Done By', 'Photos', 'Verified By', 'Redo Count'];
var DT = { ID: 0, CREATED: 1, CAR: 2, DRIVER: 3, LOGIN: 4, TASK: 5, DUE: 6, STATUS: 7,
           GIVEN_BY: 8, DRIVER_REMARK: 9, ADMIN_REMARK: 10, UPDATED_BY: 11, UPDATED_AT: 12, HISTORY: 13,
           DONE_BY: 14, PHOTOS: 15, VERIFIED_BY: 16, REDO: 17 };
var DT_STATUSES = ['Pending', 'Done', 'Verified', 'Cancelled'];
var DT_ALL = '*ALL*', DT_ALL_NAME = 'All drivers';   // Driver Login / Driver of a task for every driver
var DT_TEXT_MAX = 500, DT_MAX_PHOTOS = 4;
var DT_PHOTO_PARENT = '1FYFPRq6dfjiYtgbqqAlrBZ7zysohN6H3';   // the service-bill folder; photos go in a "Delegated Tasks" folder inside it

function dtSheet_(ss) {
  ss = ss || SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_DELEGATED);
  if (sh) {
    if (sh.getLastColumn() < DT_HEAD.length) {        // a tab made before a column was added
      var have = sh.getLastColumn();
      sh.getRange(1, have + 1, 1, DT_HEAD.length - have).setValues([DT_HEAD.slice(have)]).setFontWeight('bold')
        .setBackground('#1E293B').setFontColor('#FFFFFF');
    }
    return sh;
  }
  sh = ss.insertSheet(SHEET_DELEGATED);
  sh.getRange(1, 1, 1, DT_HEAD.length).setValues([DT_HEAD]).setFontWeight('bold')
    .setBackground('#1E293B').setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  sh.getRange('B:B').setNumberFormat('@');    // dates stay dd/MM/yyyy text
  sh.getRange('G:G').setNumberFormat('@');
  sh.getRange('M:M').setNumberFormat('@');
  sh.getRange(2, DT.STATUS + 1, 999, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(DT_STATUSES, true).setAllowInvalid(false).build());
  [70, 120, 170, 140, 170, 320, 95, 100, 110, 220, 220, 110, 125, 320, 130, 260, 110, 80].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  return sh;
}

function dtIsAdmin_(s)  { return !!s && s.role === 'ADMIN'; }
function dtIsDriver_(s) { return !!s && /DRIVER/.test(s.role || ''); }
function dtClip_(v)     { return String(v == null ? '' : v).trim().slice(0, DT_TEXT_MAX); }
function dtOpen_(st)    { return st === 'Pending'; }

/** People an admin can give a task to: Users rows with ROLE driver that are not switched off. */
function dtDrivers_() {
  var sh = usersSheet_(), cols = ensureUserCols_(sh), last = sh.getLastRow(), out = [];
  if (last < 2) return out;
  var w = Math.max(sh.getLastColumn(), cols.USERNAME);
  sh.getRange(2, 1, last - 1, w).getDisplayValues().forEach(function (r) {
    var role = String(r[cols.ROLE - 1] || '').trim().toUpperCase();
    var st = String(r[cols.STATUS - 1] || '').trim().toUpperCase();
    var login = String(r[cols.EMAIL - 1] || '').trim().toLowerCase();
    if (!login || !/DRIVER/.test(role) || st === 'DISABLED' || st === 'INACTIVE') return;
    out.push({ login: login, name: String(r[cols.NAME - 1] || '').trim() || String(r[0] || '').trim() || login });
  });
  return out.sort(function (a, b) { return a.name.localeCompare(b.name); });
}

/** Every task row as an object (row = sheet row number). */
function dtRows_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  var w = Math.min(DT_HEAD.length, Math.max(sh.getLastColumn(), DT.HISTORY + 1));
  return sh.getRange(2, 1, last - 1, w).getDisplayValues().map(function (r, i) {
    var st = String(r[DT.STATUS] || '').trim() || 'Pending';
    if (st === 'In Progress') st = 'Pending';           // older status, same meaning now
    return { row: i + 2, id: r[DT.ID], created: r[DT.CREATED], car: r[DT.CAR], driver: r[DT.DRIVER],
             login: String(r[DT.LOGIN] || '').trim().toLowerCase(), task: r[DT.TASK], due: r[DT.DUE],
             status: st, givenBy: r[DT.GIVEN_BY], driverRemark: r[DT.DRIVER_REMARK],
             adminRemark: r[DT.ADMIN_REMARK], updatedBy: r[DT.UPDATED_BY], updatedAt: r[DT.UPDATED_AT],
             doneBy: r[DT.DONE_BY] || '', verifiedBy: r[DT.VERIFIED_BY] || '', redo: parseInt(r[DT.REDO], 10) || 0,
             photos: String(r[DT.PHOTOS] || '').split(/\s*,\s*|\s*\n\s*/).filter(function (u) { return /^https?:\/\//.test(u); }),
             forAll: String(r[DT.LOGIN] || '').trim() === DT_ALL };
  }).filter(function (x) { return String(x.id || '').trim(); });
}

/** What this person may see (sent with the dashboard data). */
function dtPayload_(session) {
  if (!session) return null;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_DELEGATED);
  var rows = sh ? dtRows_(sh) : [];
  var me = String(session.email || '').trim().toLowerCase();
  var driver = dtIsDriver_(session) && !dtIsAdmin_(session);
  if (driver) rows = rows.filter(function (x) { return x.login === me || x.forAll; });
  rows.forEach(function (x) { delete x.row; });
  return {
    canManage: dtIsAdmin_(session),
    canCreate: dtIsAdmin_(session) || driver,   // drivers' tasks always go to all drivers
    isDriver: driver,
    me: me,
    drivers: dtIsAdmin_(session) ? dtDrivers_() : [],
    tasks: rows.reverse()                       // newest first
  };
}

function dtFind_(sh, id) {
  id = String(id || '').trim();
  var hit = dtRows_(sh).filter(function (x) { return x.id === id; })[0];
  if (!hit) throw new Error('Task ' + id + ' was not found. Refresh and try again.');
  return hit;
}

function dtHistory_(sh, row, line) {
  var cell = sh.getRange(row, DT.HISTORY + 1);
  var old = String(cell.getDisplayValue() || '');
  cell.setValue((old ? old + '\n' : '') + line);
}

function dtSet_(sh, row, field, value) { sh.getRange(row, DT[field] + 1).setValue(value); }

/** Runs fn(session, sheet) under the script lock; turns throws into { success:false }. */
function dtWrite_(token, fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    return fn(requireSession_(token));
  } catch (e) {
    return { success: false, message: String(e && e.message || e) };
  } finally { try { lock.releaseLock(); } catch (x) {} }
}

/** The "Delegated Tasks" photo folder (made once inside the service-bill folder). */
function dtPhotoFolderId_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('DT_PHOTO_FOLDER');
  if (id) return id;
  var parent = DriveApp.getFolderById(DT_PHOTO_PARENT);
  var it = parent.getFoldersByName('Delegated Tasks');
  id = (it.hasNext() ? it.next() : parent.createFolder('Delegated Tasks')).getId();
  props.setProperty('DT_PHOTO_FOLDER', id);
  return id;
}

/** Admin: new task. o = { car, driverLogin ('*ALL*' = every driver), task, due (dd/MM/yyyy), remark } */
function apiDelegatedCreate(token, o) {
  return dtWrite_(token, function (s) {
    var byDriver = !dtIsAdmin_(s) && dtIsDriver_(s);   // a driver's task always goes to all drivers
    if (!dtIsAdmin_(s) && !byDriver) return { success: false, message: 'Only an admin or a driver can give tasks.' };
    o = o || {};
    if (byDriver) o.driverLogin = DT_ALL;
    var car = dtClip_(o.car), task = dtClip_(o.task), due = dtClip_(o.due), login = dtClip_(o.driverLogin).toLowerCase();
    if (!car) return { success: false, message: 'Pick the car.' };
    if (!task) return { success: false, message: 'Write the task.' };
    if (!parseDMY_(due)) return { success: false, message: 'Pick the due date.' };
    var drv = o.driverLogin === DT_ALL ? { login: DT_ALL, name: DT_ALL_NAME }
      : dtDrivers_().filter(function (d) { return d.login === login; })[0];
    if (!drv) return { success: false, message: 'Pick a driver.' };

    var sh = dtSheet_();
    var max = 0;
    dtRows_(sh).forEach(function (x) { var n = parseInt(String(x.id).replace(/\D/g, ''), 10); if (n > max) max = n; });
    var id = 'DT-' + ('000' + (max + 1)).slice(-4);
    var now = fmtStamp_(new Date()), by = s.username || s.name;
    var row = new Array(DT_HEAD.length).fill('');
    row[DT.ID] = id; row[DT.CREATED] = now; row[DT.CAR] = car; row[DT.DRIVER] = drv.name; row[DT.LOGIN] = drv.login;
    row[DT.TASK] = task; row[DT.DUE] = fmtDMY_(parseDMY_(due)); row[DT.STATUS] = 'Pending'; row[DT.GIVEN_BY] = by;
    row[DT.ADMIN_REMARK] = dtClip_(o.remark); row[DT.UPDATED_BY] = by; row[DT.UPDATED_AT] = now; row[DT.REDO] = 0;
    row[DT.HISTORY] = now + ' · ' + by + ' · given to ' + drv.name;
    sh.appendRow(row);
    return { success: true, id: id };
  });
}

/** Driver: mark their task (or an "All drivers" task) done, with optional photos (data: URLs) and remark. */
function apiDelegatedDone(token, id, remark, photos) {
  return dtWrite_(token, function (s) {
    if (!dtIsDriver_(s)) return { success: false, message: 'Only a driver can mark a task done.' };
    var sh = dtSheet_(), t = dtFind_(sh, id);
    var me = String(s.email || '').trim().toLowerCase();
    if (!t.forAll && t.login !== me) return { success: false, message: 'This task is not yours.' };
    if (!dtOpen_(t.status)) {
      return { success: false, message: t.status === 'Cancelled' ? 'This task was cancelled.'
        : 'Already done' + (t.doneBy ? ' by ' + t.doneBy : '') + '.' };
    }
    photos = (photos || []).filter(function (p) { return /^data:image\//.test(String(p)); });
    if (photos.length > DT_MAX_PHOTOS) return { success: false, message: 'At most ' + DT_MAX_PHOTOS + ' photos.' };
    var urls = photos.length ? saveMultipleFilesToDrive_(photos, t.id, dtPhotoFolderId_()) : '';

    var now = fmtStamp_(new Date()), by = s.username || s.name;
    remark = dtClip_(remark);
    if (remark) dtSaveRemark_(sh, t, s, remark);
    dtSet_(sh, t.row, 'STATUS', 'Done');
    dtSet_(sh, t.row, 'DONE_BY', s.name);
    dtSet_(sh, t.row, 'PHOTOS', urls);                  // the newest attempt's photos (older ones stay in Drive + History)
    sh.getRange(t.row, DT.UPDATED_BY + 1, 1, 2).setValues([[by, now]]);
    dtHistory_(sh, t.row, now + ' · ' + by + ' · marked done' + (t.forAll ? ' (closed for all drivers)' : '')
      + (photos.length ? ' · ' + photos.length + ' photo(s): ' + urls.replace(/\s*\n\s*/g, ' ') : '') + (remark ? ' · "' + remark + '"' : ''));
    return { success: true };
  });
}

/** Admin: Verified (closes a Done task). */
function apiDelegatedVerify(token, id) {
  return dtWrite_(token, function (s) {
    if (!dtIsAdmin_(s)) return { success: false, message: 'Only an admin can verify.' };
    var sh = dtSheet_(), t = dtFind_(sh, id);
    if (t.status !== 'Done') return { success: false, message: 'Only a task the driver has marked done can be verified (this one is ' + t.status + ').' };
    var now = fmtStamp_(new Date()), by = s.username || s.name;
    dtSet_(sh, t.row, 'STATUS', 'Verified');
    dtSet_(sh, t.row, 'VERIFIED_BY', by);
    sh.getRange(t.row, DT.UPDATED_BY + 1, 1, 2).setValues([[by, now]]);
    dtHistory_(sh, t.row, now + ' · ' + by + ' · verified');
    return { success: true };
  });
}

/** Admin: Redo — reopens a Done (or Verified) task; the remark is required and shown to the driver(s). */
function apiDelegatedRedo(token, id, remark) {
  return dtWrite_(token, function (s) {
    if (!dtIsAdmin_(s)) return { success: false, message: 'Only an admin can ask for a redo.' };
    remark = dtClip_(remark);
    if (!remark) return { success: false, message: 'Write why it has to be redone.' };
    var sh = dtSheet_(), t = dtFind_(sh, id);
    if (t.status !== 'Done' && t.status !== 'Verified') return { success: false, message: 'Only a finished task can be sent back (this one is ' + t.status + ').' };
    var now = fmtStamp_(new Date()), by = s.username || s.name;
    dtSet_(sh, t.row, 'STATUS', 'Pending');
    dtSet_(sh, t.row, 'ADMIN_REMARK', 'Redo: ' + remark);
    dtSet_(sh, t.row, 'DONE_BY', '');
    dtSet_(sh, t.row, 'VERIFIED_BY', '');
    dtSet_(sh, t.row, 'REDO', t.redo + 1);
    sh.getRange(t.row, DT.UPDATED_BY + 1, 1, 2).setValues([[by, now]]);
    dtHistory_(sh, t.row, now + ' · ' + by + ' · REDO (was ' + t.status + (t.doneBy ? ', done by ' + t.doneBy : '') + ') · "' + remark + '"');
    return { success: true };
  });
}

/** Admin: cancel a task that is still Pending (given by mistake / no longer needed). */
function apiDelegatedCancel(token, id) {
  return dtWrite_(token, function (s) {
    if (!dtIsAdmin_(s)) return { success: false, message: 'Only an admin can cancel.' };
    var sh = dtSheet_(), t = dtFind_(sh, id);
    if (!dtOpen_(t.status)) return { success: false, message: 'Only a pending task can be cancelled.' };
    var now = fmtStamp_(new Date()), by = s.username || s.name;
    dtSet_(sh, t.row, 'STATUS', 'Cancelled');
    sh.getRange(t.row, DT.UPDATED_BY + 1, 1, 2).setValues([[by, now]]);
    dtHistory_(sh, t.row, now + ' · ' + by + ' · cancelled');
    return { success: true };
  });
}

/** Writes a driver's remark; on an "All drivers" task each driver keeps their own line. */
function dtSaveRemark_(sh, t, s, text) {
  var cell = text;
  if (t.forAll) {
    var tag = s.name + ': ';
    var lines = String(t.driverRemark || '').split('\n').filter(function (l) { return l && l.indexOf(tag) !== 0; });
    if (text) lines.push(tag + text.replace(/\s*\n\s*/g, ' '));
    cell = lines.join('\n');
  }
  if (cell === t.driverRemark) return false;
  dtSet_(sh, t.row, 'DRIVER_REMARK', cell);
  t.driverRemark = cell;
  return true;
}

/** Driver: remark on their own task (or an "All drivers" one) without marking it done. */
function apiDelegatedRemark(token, id, text) {
  return dtWrite_(token, function (s) {
    var sh = dtSheet_(), t = dtFind_(sh, id);
    var forAll = t.forAll && dtIsDriver_(s);
    if (!forAll && t.login !== String(s.email || '').trim().toLowerCase()) return { success: false, message: 'This task is not yours.' };
    text = dtClip_(text);
    if (!dtSaveRemark_(sh, t, s, text)) return { success: true, unchanged: true };
    var now = fmtStamp_(new Date()), by = s.username || s.name;
    sh.getRange(t.row, DT.UPDATED_BY + 1, 1, 2).setValues([[by, now]]);
    dtHistory_(sh, t.row, now + ' · ' + by + ' · driver remark "' + text + '"');
    return { success: true };
  });
}
