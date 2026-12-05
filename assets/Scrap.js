// ============================================================
//  CLOSED / SCRAP (22 Nov 2026)
//  A third group next to Own vehicles and Contractors, for assets that are scrapped and
//  waiting to be sold, or sold.
//    1. Admin moves an asset (at base) to Closed / Scrap → status TO BE SOLD.
//       Its name leaves the Owned By Us / Contractor Vehicles columns, so For Forms (own +
//       contractor formulas) and every Google Form dropdown drop it at once, and it can no
//       longer be transferred.
//    2. Admin fills the sale: date, money, sold to, received in Cash or Firm (+ firm name)
//       → status SOLD. The sale can be corrected later.
//    3. A TO BE SOLD asset moved by mistake can be put back at its site (RESTORED).
//  Everything lives in the "Closed / Scrap" tab of the asset sheet (one row per asset move).
// ============================================================

var SCRAP_TAB = 'Closed / Scrap';
var SCRAP_HEAD = ['Moved At', 'Asset', 'Category', 'Owner', 'Site', 'Moved By', 'Note', 'Status',
  'Sold On', 'Amount (Rs)', 'Sold To', 'Received In', 'Firm Name', 'Sale Entered By', 'Sale Entered At', 'Sale Remarks', 'Restored At', 'Restored By'];
var SCRAP_TO_SELL = 'TO BE SOLD', SCRAP_SOLD = 'SOLD', SCRAP_RESTORED = 'RESTORED';
var SCRAP_PAID = ['Cash', 'Firm'];

function scrapSheet_(ss) {
  var sh = ss.getSheetByName(SCRAP_TAB);
  if (!sh) {
    sh = ss.insertSheet(SCRAP_TAB);
    sh.getRange(1, 1, 1, SCRAP_HEAD.length).setValues([SCRAP_HEAD]);
    sh.getRange(1, 1, 1, SCRAP_HEAD.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Every row of the Closed / Scrap tab (oldest first). */
function readScrap_(ss) {
  ss = ss || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(SCRAP_TAB);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, SCRAP_HEAD.length).getValues().map(function (r, i) {
    var t = function (v) { return v instanceof Date ? v.getTime() : (v ? new Date(v).getTime() || 0 : 0); };
    return { row: i + 2, at: t(r[0]), name: String(r[1]).trim(), cat: String(r[2]).trim(), owner: String(r[3]).trim(), site: String(r[4]).trim(),
      by: String(r[5]).trim(), note: String(r[6]).trim(), status: String(r[7]).trim().toUpperCase() || SCRAP_TO_SELL,
      soldOn: t(r[8]), amount: r[9] === '' ? '' : Number(r[9]), soldTo: String(r[10]).trim(), paidIn: String(r[11]).trim(), firm: String(r[12]).trim(),
      saleBy: String(r[13]).trim(), saleAt: t(r[14]), remarks: String(r[15]).trim(), restoredAt: t(r[16]), restoredBy: String(r[17]).trim() };
  }).filter(function (x) { return x.name; });
}

/** The current (not restored) scrap row of an asset, or null. */
function scrapOf_(list, name) {
  var up = String(name || '').trim().toUpperCase(), hit = null;
  list.forEach(function (x) { if (x.name.toUpperCase() === up && x.status !== SCRAP_RESTORED) hit = x; });
  return hit;
}

/** { ASSET (upper case): time it went to scrap } — form entries from before that no longer move it (see readRemoved_). */
function scrapMoves_() {
  var map = {};
  readScrap_().forEach(function (x) { var n = x.name.toUpperCase(); if (x.at && (!map[n] || x.at > map[n])) map[n] = x.at; });
  return map;
}

/** What the page shows. Sale money and buyer only for the admin / boss. */
function scrapForPage_(sess) {
  return readScrap_().filter(function (x) {
    return x.status !== SCRAP_RESTORED && (sess.boss || x.site.toUpperCase() === String(sess.site || '').toUpperCase());
  }).map(function (x) {
    var o = { name: x.name, cat: x.cat, owner: x.owner, site: x.site, at: x.at, by: x.by, note: x.note, status: x.status };
    if (sess.boss) { o.soldOn = x.soldOn; o.amount = x.amount; o.soldTo = x.soldTo; o.paidIn = x.paidIn; o.firm = x.firm; o.saleBy = x.saleBy; o.remarks = x.remarks; }
    return o;
  }).sort(function (a, b) { return b.at - a.at; });
}

/** Admin: an asset at base → Closed / Scrap (to be sold). */
function moveToScrap(token, assetName, note) {
  try {
    var sess = assetsSession_(token);
    if (!sess.boss) return { success: false, message: 'Only the admin can move an asset to Closed / Scrap.' };
    var name = String(assetName || '').trim();
    note = String(note || '').trim().slice(0, 500);
    if (!name) return { success: false, message: 'Which asset?' };

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) return { success: false, message: 'The sheet is busy. Please try again in a moment.' };
    var a;
    try {
      a = getGlobalAssetStatus_()[name];
      if (!a) return { success: false, message: name + ' is not in the asset list.' };
      if (a.status === 'IN_TRANSIT') return { success: false, message: name + ' is on its way to ' + a.dest + '. Receive it or cancel the transfer first.' };
      var block = LOCATION_BLOCKS.find(function (b) { return b.name.toUpperCase() === String(a.location).toUpperCase(); });
      if (!block) return { success: false, message: 'Unknown site ' + a.location + '.' };

      var ss = SpreadsheetApp.openById(SHEET_ID);
      var foundOwn = clearSiteName_(readSiteTab_(ss, OWN_TAB), block.name, ALL_CATS, name);
      var foundCon = clearSiteName_(readSiteTab_(ss, CON_TAB), block.name, CON_CATS, name);
      if (!foundOwn && !foundCon) return { success: false, message: name + ' was not found in the ' + block.name + ' columns of the sheet.' };

      var row = new Array(SCRAP_HEAD.length).fill('');
      row[0] = new Date(); row[1] = name; row[2] = a.cat; row[3] = a.owner === 'CONTRACTOR' ? 'Contractor' : 'Own';
      row[4] = a.location; row[5] = sess.who; row[6] = note; row[7] = SCRAP_TO_SELL;
      scrapSheet_(ss).appendRow(row);
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }

    runMasterSync();   // after the lock is released: it takes the same lock
    return { success: true, message: name + ' moved to Closed / Scrap (to be sold). It no longer shows in the forms.' };
  } catch (e) { return { success: false, message: e.toString() }; }
}

/**
 * Admin: the sale of a scrapped asset. d = { soldOn: 'yyyy-mm-dd', amount, soldTo, paidIn: 'Cash' | 'Firm', firm, remarks }
 * Also corrects a sale already entered.
 */
function saveScrapSale(token, assetName, d) {
  try {
    var sess = assetsSession_(token);
    if (!sess.boss) return { success: false, message: 'Only the admin can enter the sale.' };
    d = d || {};
    var amount = Number(String(d.amount == null ? '' : d.amount).replace(/[,\s₹]/g, ''));
    var soldTo = String(d.soldTo || '').trim().slice(0, 200), paidIn = String(d.paidIn || '').trim(), firm = String(d.firm || '').trim().slice(0, 200);
    var m = String(d.soldOn || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var soldOn = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    if (!soldOn || isNaN(soldOn.getTime())) return { success: false, message: 'Pick the date it was sold.' };
    if (soldOn.getTime() > Date.now() + 864e5) return { success: false, message: 'The sale date cannot be in the future.' };
    if (!(amount > 0)) return { success: false, message: 'Enter the money received (more than 0).' };
    if (!soldTo) return { success: false, message: 'Enter who it was sold to.' };
    if (SCRAP_PAID.indexOf(paidIn) < 0) return { success: false, message: 'Pick how the money was received: Cash or Firm.' };
    if (paidIn === 'Firm' && !firm) return { success: false, message: 'Enter the firm name the money came to.' };
    if (paidIn === 'Cash') firm = '';

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) return { success: false, message: 'The sheet is busy. Please try again in a moment.' };
    try {
      var ss = SpreadsheetApp.openById(SHEET_ID), x = scrapOf_(readScrap_(ss), assetName);
      if (!x) return { success: false, message: String(assetName) + ' is not in Closed / Scrap.' };
      scrapSheet_(ss).getRange(x.row, 8, 1, 9).setValues([[SCRAP_SOLD, soldOn, amount, soldTo, paidIn, firm, sess.who, new Date(), String(d.remarks || '').trim().slice(0, 500)]]);
      SpreadsheetApp.flush();
      return { success: true, message: x.name + (x.status === SCRAP_SOLD ? ': sale details corrected.' : ' marked as sold.') };
    } finally { lock.releaseLock(); }
  } catch (e) { return { success: false, message: e.toString() }; }
}

/** Admin: a TO BE SOLD asset moved by mistake goes back to its site (Own or Contractors, same category). */
function restoreFromScrap(token, assetName) {
  try {
    var sess = assetsSession_(token);
    if (!sess.boss) return { success: false, message: 'Only the admin can put an asset back.' };
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) return { success: false, message: 'The sheet is busy. Please try again in a moment.' };
    var x;
    try {
      var ss = SpreadsheetApp.openById(SHEET_ID);
      x = scrapOf_(readScrap_(ss), assetName);
      if (!x) return { success: false, message: String(assetName) + ' is not in Closed / Scrap.' };
      if (x.status === SCRAP_SOLD) return { success: false, message: x.name + ' is already sold, so it cannot go back.' };
      var all = getGlobalAssetStatus_();
      for (var k in all) if (k.toUpperCase() === x.name.toUpperCase()) return { success: false, message: 'An asset named ' + k + ' is already in the list.' };
      var block = LOCATION_BLOCKS.find(function (b) { return b.name.toUpperCase() === x.site.toUpperCase(); });
      if (!block) return { success: false, message: 'Unknown site ' + x.site + '.' };
      var cat = normCat_(x.cat), con = /contractor/i.test(x.owner) && CON_CATS.indexOf(cat) > -1;
      if (!con && ALL_CATS.indexOf(cat) < 0) cat = 'MISC.';
      putSiteName_(readSiteTab_(ss, con ? CON_TAB : OWN_TAB), block.name, cat, x.name);
      scrapSheet_(ss).getRange(x.row, 8).setValue(SCRAP_RESTORED);
      scrapSheet_(ss).getRange(x.row, 17, 1, 2).setValues([[new Date(), sess.who]]);
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }
    runMasterSync();
    return { success: true, message: x.name + ' is back at ' + x.site + ' and in the forms again.' };
  } catch (e) { return { success: false, message: e.toString() }; }
}
