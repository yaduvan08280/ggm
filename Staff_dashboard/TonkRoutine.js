// =========================================================================
//  TONK CHECKLIST TASKS IN THE STAFF DASHBOARD  (added 23 Nov 2026)
//
//  A Tonk person on the Staff Dashboard (doer name "TONK - NAME (DEPT) - MOBILE",
//  e.g. "TONK - LALA (STORE) - 9001230134") has their daily / weekly / monthly
//  checklist in the TONK CHECKLIST spreadsheet. The Staff Dashboard used to read
//  only the Jaipur (and Newai) checklist, so these people saw no routine tasks.
//  Same rules as the Tonk Checklist app (tonk_checklist/Code.js):
//   - tasks come from the Tonk "Monthly Master" tab, matched by the Tonk Doer List
//     name on the same mobile as the doer name (column D "Username"), else by name;
//   - Done / note is saved on the Monthly Master row with that Task ID (column D),
//     else on Master. The Tonk sheet copies Monthly Master to Master before it
//     rebuilds Monthly Master, so nothing saved here is lost;
//   - the rows are kept in the script cache grouped by person (one read for all),
//     rebuilt every TK_TTL seconds, on a new day, on a save here or on a pull-to-refresh.
// =========================================================================

var TONK_ROUTINE_SHEET_ID = '1FT2ZCdzMIpqw2LQjs5l5zbCX6d1ir5mpm6Bux3dlA3Q';
var TK_TTL = 600;
var TK_TZ = 'Asia/Kolkata';
var TK_CHUNK = 25000;   // characters per cache value: Hindi is 3 bytes a character, a value is max 100 KB

function _tkPut(key, obj) {
  var s = JSON.stringify(obj), n = Math.ceil(s.length / TK_CHUNK) || 1, map = {};
  for (var i = 0; i < n; i++) map[key + '|' + i] = s.substr(i * TK_CHUNK, TK_CHUNK);
  map[key + '|n'] = String(n);
  _cache().putAll(map, TK_TTL);
}

function _tkGet(key) {
  try {
    var c = _cache(), n = parseInt(c.get(key + '|n'), 10);
    if (!n) return null;
    var keys = [];
    for (var i = 0; i < n; i++) keys.push(key + '|' + i);
    var got = c.getAll(keys), s = '';
    for (var j = 0; j < n; j++) { if (got[keys[j]] == null) return null; s += got[keys[j]]; }
    return JSON.parse(s);
  } catch (e) { return null; }
}

/** True for the people whose checklist is the Tonk one. */
function _tkWanted(doer) { return /^\s*TONK\s*-/i.test(String(doer || '')); }

function _tkEpoch() {
  var c = _cache(), e = c.get('TK_RT_EP');
  if (!e) { e = String(Date.now()); c.put('TK_RT_EP', e, TK_TTL); }
  return e + '|' + Utilities.formatDate(new Date(), TK_TZ, 'yyyyMMdd');
}

function _tkReset() { try { _cache().put('TK_RT_EP', String(Date.now()), TK_TTL); } catch (e) {} }

/** Tonk Monthly Master → { groups: { key: [row A..M as text] }, doers: [[name, mobile]] }. */
function _tkBuild() {
  var groups = {}, doers = [];
  var ss = SpreadsheetApp.openById(TONK_ROUTINE_SHEET_ID);
  var dl = ss.getSheetByName('Doer List');
  if (dl && dl.getLastRow() > 1) {
    doers = dl.getRange(2, 1, dl.getLastRow() - 1, 4).getValues()
      .filter(function (r) { return String(r[0] || '').trim(); })
      .map(function (r) { return [String(r[0]).trim(), _nwDigits(r[3])]; });
  }
  var sh = ss.getSheetByName('Monthly Master');
  if (!sh || sh.getLastRow() < 2) return { groups: groups, doers: doers };
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 15).getValues();
  var txt = function (v, fmt) { return v instanceof Date ? Utilities.formatDate(v, TK_TZ, fmt) : String(v == null ? '' : v).trim(); };
  for (var i = 0; i < vals.length; i++) {
    var r = vals[i], name = String(r[0] || '').trim();
    if (!name || String(r[8] || '').trim().toLowerCase() === 'cancelled') continue;
    var row = [name, '', '', String(r[3] || '').trim() || ('ROW_' + (i + 2)), txt(r[4]), String(r[5] || ''),
               txt(r[6], 'dd/MM/yyyy'), txt(r[7], 'dd/MM/yyyy HH:mm:ss'), txt(r[8]), '', '',
               txt(r[11]) || txt(r[14]), txt(r[12])];
    _nwRowKeys(name).forEach(function (k) { (groups[k] = groups[k] || []).push(row); });
  }
  return { groups: groups, doers: doers };
}

/** The signed-in person's Tonk rows (shaped like Monthly Master A..M) and their cache keys. */
function _tkLoad(doer, phone) {
  var base = 'TK|' + _tkEpoch() + '|';
  var rows = [], seen = {}, add = function (list) {
    (list || []).forEach(function (r) { if (!seen[r[3]]) { seen[r[3]] = true; rows.push(r); } });
  };
  var idx = _tkGet(base + '~idx');           // { doers, keys: the person keys that have rows }
  if (idx) {
    var keys = _nwUserKeys(doer, phone, idx.doers), ok = true;
    for (var i = 0; i < keys.length && ok; i++) {
      if (idx.keys.indexOf(keys[i]) < 0) continue;       // no Tonk rows under this key
      var g = _tkGet(base + keys[i]);
      if (g === null) ok = false; else add(g);           // evicted: read the sheet again
    }
    if (ok) return { rows: rows, keys: keys };
    rows = []; seen = {};
  }
  var built = _tkBuild(), gk = Object.keys(built.groups);
  try {
    gk.forEach(function (k) { _tkPut(base + k, built.groups[k]); });
    _tkPut(base + '~idx', { doers: built.doers, keys: gk });   // written last
  } catch (e) { console.error('_tkLoad cache: ' + e); }
  var mine = _nwUserKeys(doer, phone, built.doers);
  mine.forEach(function (k) { add(built.groups[k]); });
  return { rows: rows, keys: mine };
}

/** Saves Done / note on the person's Tonk tasks. items: [{ id, done, remark, files }].
 *  → { saved, missed: [{ taskId, why }] }. */
function _tkSave(sess, items) {
  var out = { saved: 0, missed: [] };
  if (!items || !items.length) return out;
  var ss = SpreadsheetApp.openById(TONK_ROUTINE_SHEET_ID);
  var mm = ss.getSheetByName('Monthly Master'), ms = ss.getSheetByName('Master');
  var keys = {};
  _tkLoad(sess.full, sess.phone).keys.forEach(function (k) { keys[k] = true; });
  var stamp = Utilities.formatDate(new Date(), TK_TZ, 'dd/MM/yyyy HH:mm:ss');
  items.forEach(function (it) {
    var id = String(it.id || '').trim(), sheet = null, row = -1;
    [mm, ms].some(function (s) {
      if (!s || !id) return false;
      var r = _getFastRow(s, 'D', id);
      if (r > 1) { sheet = s; row = r; return true; }
      return false;
    });
    if (!sheet) { out.missed.push({ taskId: 'TONK_' + id, why: 'This task is no longer in the Tonk checklist. Refresh and try again.' }); return; }
    var owner = sheet.getRange(row, 1).getValue();
    if (!_nwRowKeys(owner).some(function (k) { return keys[k]; })) {
      out.missed.push({ taskId: 'TONK_' + id, why: 'This Tonk task belongs to ' + owner + '.' }); return;
    }
    if (it.done) {
      var had = sheet.getRange(row, 8).getValue();
      if (!had || String(had).trim() === '') sheet.getRange(row, 8).setValue(stamp);
      sheet.getRange(row, 9).setValue('Done');
    }
    if (it.remark) sheet.getRange(row, 12).setValue(it.remark);
    if (it.files) sheet.getRange(row, 13).setValue(it.files);
    out.saved++;
  });
  if (out.saved) { SpreadsheetApp.flush(); _tkReset(); }
  return out;
}

/** Run from the editor: shows what a Tonk doer gets (default: LALA). */
function staffTonkSelfTest() {
  var doer = 'TONK - LALA  (STORE)- 9001230134';
  var r = getAllTasksForUser_(staffCleanName_(doer), true, doer, '9001230134');
  var tonk = r.routineTasks.filter(function (t) { return t.location === 'tonk'; });
  console.log('keys=' + JSON.stringify(_tkLoad(doer, '9001230134').keys) + ' tonk tasks=' + tonk.length +
              ' today=' + tonk.filter(function (t) { return t.isToday; }).length + ' error=' + r.error);
  return tonk.length;
}
