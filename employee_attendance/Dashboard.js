/*******************************************************
 * Dashboard.gs — the "Supervisor Dashboard" tab (25 Nov 2026).
 *
 * A date in C3 (tick "Refresh" in F3 to read again). For that date:
 *   1. App vs punch report, site by site: Full / Half / Absent counted from the marks (app) and from
 *      the punch report (punch), and App − Punch. A punch that fits the mark counts as the mark
 *      (one punch fits Full or Half); one that does not counts as what the punches say first.
 *      Also: marks that do not fit the punches, people who punched but have no mark, and marked
 *      people the punch report does not have.
 *   2. One section per site (26 Nov 2026): who marked how many there (from AuditLog MARK / RESUBMIT, the
 *      last one per person) as "Total (fulls / halves / absent)"; HR's own marks (HR_OVERRIDE on a person
 *      nobody marked), the auto Absent at closing time, people still not marked; then that day's
 *      differences one by one: employee, who marked, marked, what the punches say it should be, punches.
 *
 * The punch report is not kept in the site tabs (only its green / purple verdict), so each upload is
 * also saved per day in the hidden tab "Punch Data" (Punch.gs → punchSave_). Days uploaded before
 * this was added have no punch figures until their report is uploaded again.
 *
 * Built by an installable on-edit trigger (dashEdited) when C3 / F3 change, every 5 minutes by
 * warmCaches while the date is today, and after every punch upload.
 *******************************************************/

var DASH_TAB = 'Supervisor Dashboard', PUNCH_TAB = 'Punch Data';
var DASH_DATE_ROW = 3, DASH_DATE_COL = 3, DASH_REFRESH_COL = 6, DASH_STATUS_COL = 8;
var DASH_T1 = 5, DASH_T1_HEAD = 7, DASH_T1_FIRST = 8;          // table 1: title, group band, header, rows
var DASH_COLS = 13;
var DASH_INK = '#232220', DASH_CREAM = '#FCFAF5', DASH_SOFT = '#6C685D', DASH_BAD = '#F8E2DB', DASH_OK = '#E3F1E7', DASH_WASH = '#FBEFCB';
var PUNCH_CHUNK = 40000;   // a cell holds 50,000 characters; longer days go on in the next columns

/* ---------------- punch data, one row per day ---------------- */

function punchIso_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v == null ? '' : v).trim();
}

/** Saves an upload's punches. days = [{ i (column in the upload), iso }], report = { id: [punch per upload column] }. */
function punchSave_(ss, days, report, file, by) {
  if (!days.length) return;
  var sh = ss.getSheetByName(PUNCH_TAB);
  if (!sh) {
    sh = ss.insertSheet(PUNCH_TAB);
    sh.getRange(1, 1, 1, 5).setValues([['Date', 'File', 'Uploaded by', 'Uploaded at', 'Punches by Employee ID (JSON; a long day goes on in the next columns) — written by the app, do not edit']])
      .setFontWeight('bold');
    sh.setFrozenRows(1);
    try { sh.hideSheet(); } catch (e) {}
  }
  var last = sh.getLastRow(), width = Math.max(5, sh.getLastColumn());
  var rows = last > 1 ? sh.getRange(2, 1, last - 1, width).getValues() : [];
  var at = {};
  rows.forEach(function (r, i) { var k = punchIso_(r[0]); if (k) at[k] = i; });
  var now = new Date();
  days.forEach(function (d) {
    var i = at[d.iso], map = i === undefined ? {} : punchMapOf_(rows[i]);
    Object.keys(report).forEach(function (id) { var v = report[id][d.i]; map[id] = v == null ? '' : String(v); });
    var json = JSON.stringify(map), chunks = [];
    for (var k = 0; k < json.length; k += PUNCH_CHUNK) chunks.push(json.slice(k, k + PUNCH_CHUNK));
    var row = [d.iso, String(file || ''), String(by || ''), now].concat(chunks);
    if (i === undefined) { at[d.iso] = rows.length; rows.push(row); } else rows[i] = row;
  });
  rows.sort(function (a, b) { return punchIso_(a[0]) < punchIso_(b[0]) ? -1 : 1; });
  var w = Math.max(width, Math.max.apply(null, rows.map(function (r) { return r.length; })));
  if (sh.getMaxColumns() < w) sh.insertColumnsAfter(sh.getMaxColumns(), w - sh.getMaxColumns());
  var grid = rows.map(function (r) { var x = r.slice(); while (x.length < w) x.push(''); return x.slice(0, w); });
  sh.getRange(2, 1, grid.length, 1).setNumberFormat('@');
  sh.getRange(2, 1, grid.length, w).setValues(grid);
}

function punchMapOf_(row) {
  var json = row.slice(4).map(function (x) { return String(x == null ? '' : x); }).join('');
  if (!json) return {};
  try { return JSON.parse(json); } catch (e) { return {}; }
}

/** The punches saved for one day: { file, by, at, map: { id: punch } } or null. */
function punchDay_(ss, iso) {
  var sh = ss.getSheetByName(PUNCH_TAB);
  if (!sh || sh.getLastRow() < 2) return null;
  var width = Math.max(5, sh.getLastColumn()), rows = sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (punchIso_(rows[i][0]) !== iso) continue;
    return { file: String(rows[i][1] || ''), by: String(rows[i][2] || ''), at: rows[i][3], map: punchMapOf_(rows[i]) };
  }
  return null;
}

/* ---------------- what the tables show ---------------- */

var DASH_LETTER = { 'Full Day': 'F', 'Half Day': 'H', 'Absent': 'A' };

/** AuditLog rows of one day (read from the bottom up, 5,000 rows at a time). */
function dashAuditDay_(ss, iso) {
  var sh = ss.getSheetByName(SHEET_AUDIT), out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  var start = Date.parse(iso + 'T00:00:00+05:30'), end = start + 864e5, CH = 5000;   // TZ is India (no summer time)
  for (var hi = sh.getLastRow(); hi >= 2; hi -= CH) {
    var lo = Math.max(2, hi - CH + 1), block = sh.getRange(lo, 1, hi - lo + 1, 9).getValues(), older = false;
    for (var i = block.length - 1; i >= 0; i--) {
      var ts = block[i][0] instanceof Date ? block[i][0].getTime() : NaN;
      if (isNaN(ts)) continue;
      if (ts < start) { older = true; continue; }
      if (ts < end) out.push(block[i]);
    }
    if (older) break;
  }
  return out.reverse();   // oldest first
}

/** Everything both tables need for a date (yyyy-MM-dd). */
function dashCompute_(ss, iso) {
  var p = iso.split('-').map(Number), year = p[0], col = dayCol_(year, p[1], p[2]);
  var t = todayParts_(), future = iso > t.iso;
  var punch = punchDay_(ss, iso);
  var names = {};
  try { var g = ggmRows_(); Object.keys(g).forEach(function (k) { names[k] = g[k].name; }); } catch (e) {}
  var nameOf = function (u) { return names[String(u).toLowerCase()] || u; };

  // who marked: the last MARK / RESUBMIT per person; HR's change counts for HR only where nobody marked
  var log = dashAuditDay_(ss, iso), sup = {}, hr = {};
  log.forEach(function (r) {
    var action = String(r[5]), id = String(r[3] == null ? '' : r[3]).trim(), d = r[2] instanceof Date ? Utilities.formatDate(r[2], TZ, 'yyyy-MM-dd') : String(r[2]);
    if (!id || (d && d !== iso)) return;
    var x = { user: String(r[7] || ''), role: String(r[8] || ''), site: String(r[1] || ''), st: String(r[6] || '') };
    if (action === 'MARK' || action === 'RESUBMIT') sup[id] = x;
    else if (action === 'HR_OVERRIDE') hr[id] = x;
  });
  var markerOf = function (id) { return sup[id] || (hr[id] && DASH_LETTER[hr[id].st] ? hr[id] : null); };

  var sites = [], bySite = {}, blank = 0, auto = 0, siteOf = {};
  SITES.forEach(function (site) {
    var o = { site: site, app: { F: 0, H: 0, A: 0 }, pun: { F: 0, H: 0, A: 0 }, diff: 0, punchedNotMarked: 0, notInReport: 0, people: 0,
              auto: 0, blank: 0, list: [], by: {}, markers: [] };
    sites.push(o); bySite[site] = o;
    var sh = ss.getSheetByName(yearTabName_(site, year));
    if (!sh || sh.getLastRow() < FIRST_DATA_ROW || sh.getMaxColumns() < col) return;
    var n = sh.getLastRow() - FIRST_DATA_ROW + 1, cfg = getSiteSetting_(site);
    var ids = sh.getRange(FIRST_DATA_ROW, 1, n, 2).getValues(), rng = sh.getRange(FIRST_DATA_ROW, col, n, 1);
    var vals = rng.getValues(), bgs = rng.getBackgrounds(), notes = rng.getNotes();
    for (var r = 0; r < n; r++) {
      var id = String(ids[r][0] == null ? '' : ids[r][0]).trim();
      if (!id || String(bgs[r][0]).toLowerCase() === CLR_INACTIVE) continue;
      if (!siteOf[id]) siteOf[id] = site;
      o.people++;
      var st = statusFromCode_(vals[r][0]);
      if (st) o.app[DASH_LETTER[st]]++;
      else if (!future) { blank++; o.blank++; }
      var isAuto = st === 'Absent' && String(notes[r][0] || '').indexOf(AUTO_ABSENT_NOTE) > -1;
      if (isAuto) { auto++; o.auto++; }
      if (!punch) continue;
      if (!Object.prototype.hasOwnProperty.call(punch.map, id)) { if (st) o.notInReport++; continue; }
      var raw = punch.map[id];
      if (raw === PUNCH_SKIP) continue;
      var ex = punchExpect_(raw, cfg), fits = !!st && ex.fit.indexOf(st) > -1, gap = false;
      o.pun[DASH_LETTER[fits ? st : ex.fit[0]]]++;
      if (!st) { if (raw && raw !== 'A') { o.punchedNotMarked++; gap = true; } }
      else if (!fits) { o.diff++; gap = true; }
      if (gap) {
        var m = markerOf(id);
        o.list.push({ id: id, n: String(ids[r][1] || ''), by: isAuto ? 'Auto Absent' : m ? nameOf(m.user) : '—',
                      marked: st || 'not marked', should: ex.fit.join(' or '), punch: ex.label });
      }
    }
    o.list.sort(function (a, b) { return a.by.localeCompare(b.by) || (Number(a.id) - Number(b.id)) || a.id.localeCompare(b.id); });
  });

  // marks per person who marked, overall and per site (the site of the employee's row)
  var all = {};
  var add = function (x, id) {
    var k = DASH_LETTER[x.st];
    if (!k || !x.user) return;
    var key = x.user.toLowerCase(), o = all[key] || (all[key] = { user: x.user, role: x.role, sites: [], F: 0, H: 0, A: 0 });
    o[k]++;
    var site = siteOf[id] || x.site, so = bySite[site];
    if (site && o.sites.indexOf(site) === -1) o.sites.push(site);
    if (!so) return;
    var b = so.by[key] || (so.by[key] = { user: x.user, role: x.role, F: 0, H: 0, A: 0 });
    b[k]++;
  };
  Object.keys(sup).forEach(function (id) { add(sup[id], id); });
  Object.keys(hr).forEach(function (id) { if (!sup[id]) add(hr[id], id); });
  var order = function (a, b) { return (b.F + b.H + b.A) - (a.F + a.H + a.A) || a.name.localeCompare(b.name); };
  sites.forEach(function (o) {
    o.markers = Object.keys(o.by).map(function (k) { var x = o.by[k]; x.name = nameOf(x.user); return x; }).sort(order);
  });
  var people = Object.keys(all).map(function (k) { var o = all[k]; o.name = nameOf(o.user); return o; }).sort(order);
  return { iso: iso, future: future, punch: punch, sites: sites, people: people, auto: auto, blank: blank };
}

/* ---------------- the tab ---------------- */

function dashTotalText_(o) { return (o.F + o.H + o.A) + '  (' + o.F + ' / ' + o.H + ' / ' + o.A + ')'; }

/** Makes the tab (once) with today in C3, then fills it. */
function dashEnsure_(ss) {
  var sh = ss.getSheetByName(DASH_TAB);
  if (sh) return sh;
  sh = ss.insertSheet(DASH_TAB);
  try { sh.setTabColor(DASH_WASH); } catch (e) {}
  sh.getRange(1, 1).setValue('Supervisor Dashboard').setFontSize(16).setFontWeight('bold').setFontColor(DASH_INK);
  sh.getRange(2, 1).setValue('Pick a date in C3: both tables follow it. Tick "Refresh" to read the sheet again. Filled by the app — do not type in the tables.')
    .setFontColor(DASH_SOFT).setFontStyle('italic');
  sh.getRange(DASH_DATE_ROW, 2).setValue('Date ▸').setFontWeight('bold').setHorizontalAlignment('right');
  var t = todayParts_();
  sh.getRange(DASH_DATE_ROW, DASH_DATE_COL).setValue(new Date(t.year, t.month - 1, t.day)).setNumberFormat('ddd, dd mmm yyyy')
    .setBackground(DASH_WASH).setFontWeight('bold').setFontSize(12)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).setHelpText('Pick a date').build());
  sh.getRange(DASH_DATE_ROW, DASH_REFRESH_COL - 1).setValue('Refresh').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange(DASH_DATE_ROW, DASH_REFRESH_COL).insertCheckboxes();
  sh.setRowHeight(1, 34); sh.setRowHeight(DASH_DATE_ROW, 30);
  sh.setColumnWidth(1, 250);
  for (var c = 2; c <= DASH_COLS; c++) sh.setColumnWidth(c, c <= 10 ? 72 : 120);
  sh.setColumnWidth(DASH_DATE_COL, 150);
  sh.setFrozenRows(DASH_DATE_ROW);
  sh.setHiddenGridlines(true);
  return sh;
}

/** Reads the date in C3 and rewrites both tables. Returns what it wrote (for the checks). */
function dashBuild_(ss) {
  ss = ss || ss_();
  var sh = dashEnsure_(ss);
  var v = sh.getRange(DASH_DATE_ROW, DASH_DATE_COL).getValue(), iso = '';
  if (v instanceof Date && !isNaN(v)) iso = Utilities.formatDate(v, ss.getSpreadsheetTimeZone ? ss.getSpreadsheetTimeZone() || TZ : TZ, 'yyyy-MM-dd');
  else { var m = String(v || '').match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); if (m) iso = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
  if (!iso) { sh.getRange(DASH_DATE_ROW, DASH_STATUS_COL).setValue('Type a date in C3, e.g. 25/11/2026.').setFontColor('#8A3A1E'); return null; }
  // Work everything out first (several seconds of reading), then write over the old tables in one go and clear
  // only the rows left over below: until 25 Nov 2026 the tables were cleared first, so the tab looked empty
  // for those seconds at every 5-minute refresh. The lock keeps two refreshes from writing at once.
  var lk = LockService.getDocumentLock();
  if (!lk.tryLock(30000)) return null;   // another refresh is writing it right now
  try { return dashWrite_(sh, iso, dashCompute_(ss, iso)); } finally { lk.releaseLock(); }
}

function dashWrite_(sh, iso, d) {
  var lastBefore = Math.max(sh.getLastRow(), DASH_T1_FIRST);
  sh.setColumnWidth(1, 250);
  var status = sh.getRange(DASH_DATE_ROW, DASH_STATUS_COL);
  status.setValue('Updated ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm') + ' · punch report: ' +
    (d.punch ? (d.punch.file || 'uploaded') + ' (by ' + d.punch.by + (d.punch.at instanceof Date ? ', ' + Utilities.formatDate(d.punch.at, TZ, 'dd/MM HH:mm') : '') + ')' : 'none kept for this date'))
    .setFontColor(DASH_SOFT).setFontStyle('italic');

  // table 1
  var P = !!d.punch, dash = '—';
  sh.getRange(DASH_T1, 1).setValue('1 · App vs punch report, site by site').setFontSize(12).setFontWeight('bold');
  var band = ['Site', 'Full days', '', '', 'Half days', '', '', 'Absent', '', '', 'Marked ≠ punches', 'Punched, not marked', 'Marked, not in punch report'];
  sh.getRange(DASH_T1 + 1, 1, 1, DASH_COLS).setValues([band]).setFontWeight('bold').setBackground(DASH_WASH).setHorizontalAlignment('center');
  var head = ['', 'App', 'Punch', 'Diff', 'App', 'Punch', 'Diff', 'App', 'Punch', 'Diff', 'people', 'people', 'people'];
  sh.getRange(DASH_T1_HEAD, 1, 1, DASH_COLS).setValues([head]).setFontWeight('bold').setBackground(DASH_INK).setFontColor('#FFFFFF').setHorizontalAlignment('center');
  var tot = { app: { F: 0, H: 0, A: 0 }, pun: { F: 0, H: 0, A: 0 }, diff: 0, punchedNotMarked: 0, notInReport: 0 };
  var rows = d.sites.map(function (o) {
    ['F', 'H', 'A'].forEach(function (k) { tot.app[k] += o.app[k]; tot.pun[k] += o.pun[k]; });
    tot.diff += o.diff; tot.punchedNotMarked += o.punchedNotMarked; tot.notInReport += o.notInReport;
    return o;
  }).concat([{ site: 'TOTAL', app: tot.app, pun: tot.pun, diff: tot.diff, punchedNotMarked: tot.punchedNotMarked, notInReport: tot.notInReport }]);
  var grid = rows.map(function (o) {
    var r = [o.site];
    ['F', 'H', 'A'].forEach(function (k) { r.push(o.app[k], P ? o.pun[k] : dash, P ? o.app[k] - o.pun[k] : dash); });
    return r.concat(P ? [o.diff, o.punchedNotMarked, o.notInReport] : [dash, dash, dash]);
  });
  var body = sh.getRange(DASH_T1_FIRST, 1, grid.length, DASH_COLS);
  body.setValues(grid).setHorizontalAlignment('center');
  var bg = grid.map(function (r, i) {
    var total = i === grid.length - 1;
    return r.map(function (x, j) {
      if (total) return DASH_WASH;
      if (P && (j === 3 || j === 6 || j === 9)) return x === 0 ? DASH_OK : DASH_BAD;
      if (P && j >= 10 && x) return DASH_BAD;
      return i % 2 ? '#FFFFFF' : DASH_CREAM;
    });
  });
  body.setBackgrounds(bg);
  sh.getRange(DASH_T1_FIRST, 1, grid.length, 1).setHorizontalAlignment('left').setFontWeight('bold');
  sh.getRange(DASH_T1_FIRST + grid.length - 1, 1, 1, DASH_COLS).setFontWeight('bold');
  var after = DASH_T1_FIRST + grid.length;
  sh.getRange(after, 1).setValue(P ? 'Diff = App − Punch. A punch that fits the mark counts as the mark (one punch fits Full or Half).'
    : 'No punches kept for this date yet: HR uploads the punch report in the app. A report uploaded before 25/11/2026 12:50 was only used to colour the cells, so upload it once more. Only the app figures are shown.').setFontColor(DASH_SOFT).setFontStyle('italic');

  // 2: one section per site — who marked how many, then that day's differences one by one
  var t2 = after + 2, W = DASH_COLS, out = [], bgs2 = [], fw = [], fc = [];
  var line = function (cells, bg, bold, color) {
    var r = []; for (var i = 0; i < W; i++) r.push(cells[i] === undefined ? '' : cells[i]);
    var b = [], w = [], c = []; for (var j = 0; j < W; j++) { b.push(bg || '#FFFFFF'); w.push(bold ? 'bold' : 'normal'); c.push(color || DASH_INK); }
    out.push(r); bgs2.push(b); fw.push(w); fc.push(c);
  };
  // columns: A supervisor · B username / employee ID · C marked · D total · E should be · H employee · K punches (text runs on into empty cells)
  line(['2 · Site by site: who marked how many, and the day\'s differences'], '#FFFFFF', true);
  line([]);
  d.sites.forEach(function (o) {
    if (!o.people) return;
    var sum = o.markers.reduce(function (s2, x) { s2.F += x.F; s2.H += x.H; s2.A += x.A; return s2; }, { F: 0, H: 0, A: 0 });
    sum.A += o.auto;
    line([o.site.toUpperCase(), '', '', (sum.F + sum.H + sum.A) + ' marked · ' + (P ? (o.diff + o.punchedNotMarked) + ' different from the punch report' : 'no punch report') +
          (o.blank ? ' · ' + o.blank + ' not marked yet' : '')], DASH_INK, true, '#FFFFFF');
    line(['Marked by', 'Username', '', 'Total (fulls / halves / absent)'], DASH_WASH, true);
    o.markers.forEach(function (x, i) {
      line([x.name + (x.role && x.role !== 'Supervisor' ? ' (' + x.role + ')' : ''), x.user, '', dashTotalText_(x)], i % 2 ? '#FFFFFF' : DASH_CREAM);
    });
    if (o.auto) line(['Auto Absent (not marked by closing time)', 'system', '', o.auto + '  (0 / 0 / ' + o.auto + ')'], DASH_CREAM);
    if (!o.markers.length && !o.auto) line(['Nobody marked on this date' + (d.future ? ' (it has not come yet)' : '')], DASH_CREAM);
    line(['TOTAL marked', '', '', dashTotalText_(sum)], DASH_WASH, true);
    if (o.blank) line(['Not marked yet', '', '', String(o.blank)], DASH_BAD);
    line([]);
    line(['Differences: marked vs punch report' + (P ? ' (' + o.list.length + ')' : '')], '#FFFFFF', true);
    if (!P) line(['No punch report for this date yet — the list fills in once HR uploads it.'], '#FFFFFF', false, DASH_SOFT);
    else if (!o.list.length) line(['None — every mark fits the punches.'], DASH_OK);
    else {
      line(['Supervisor (marked by)', 'Employee ID', 'Marked', '', 'Should be (as per punch)', '', '', 'Employee', '', '', 'Punches'], DASH_WASH, true);
      o.list.slice(0, 400).forEach(function (x, i) {
        line([x.by, x.id, x.marked, '', x.should, '', '', x.n, '', '', x.punch], i % 2 ? '#FFFFFF' : DASH_BAD);
      });
      if (o.list.length > 400) line(['… and ' + (o.list.length - 400) + ' more'], '#FFFFFF', false, DASH_SOFT);
    }
    line([]);
  });
  var r2 = sh.getRange(t2, 1, out.length, W);
  r2.setValues(out).setBackgrounds(bgs2).setFontWeights(fw).setFontColors(fc).setHorizontalAlignment('left').setWrap(false).setFontSize(10).setFontStyle('normal');
  sh.getRange(t2, 1).setFontSize(12);
  var end = t2 + out.length;   // what the last refresh wrote further down goes
  if (lastBefore >= end) sh.getRange(end, 1, lastBefore - end + 1, DASH_COLS).clearContent().setBackground(null).setFontWeight('normal')
    .setFontColor(DASH_INK).setFontSize(10).setFontStyle('normal');
  var list = out;
  return { iso: iso, sites: d.sites, people: d.people, auto: d.auto, blank: d.blank, punch: !!d.punch, rows: list };
}

/** Installable on-edit trigger: C3 (date) or F3 (Refresh tick) on the dashboard rebuilds it. */
function dashEdited(e) {
  try {
    var r = e && e.range;
    if (!r || r.getSheet().getName() !== DASH_TAB || r.getRow() !== DASH_DATE_ROW) return;
    var c = r.getColumn();
    if (c !== DASH_DATE_COL && c !== DASH_REFRESH_COL) return;
    if (c === DASH_REFRESH_COL && r.getValue() !== true) return;
    var ss = r.getSheet().getParent();
    dashBuild_(ss);
    if (c === DASH_REFRESH_COL) r.setValue(false);
  } catch (err) {
    console.error('dashEdited: ' + err);
  }
}

function ensureDashTrigger_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ATT_DASH_TRIGGER') === '1') return;
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dashEdited'; });
  if (!has) ScriptApp.newTrigger('dashEdited').forSpreadsheet(ss_()).onEdit().create();
  props.setProperty('ATT_DASH_TRIGGER', '1');
}

/** warmCaches: make the tab and the trigger once; keep it current while it shows today. */
function dashWarm_() {
  var ss = ss_(), made = !ss.getSheetByName(DASH_TAB);
  ensureDashTrigger_();
  var sh = dashEnsure_(ss), v = sh.getRange(DASH_DATE_ROW, DASH_DATE_COL).getValue();
  if (made || (v instanceof Date && Utilities.formatDate(v, TZ, 'yyyy-MM-dd') === todayParts_().iso)) dashBuild_(ss);
}
