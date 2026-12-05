/*******************************************************
 * Products.js — the fixed product list that helps the executives (19 Nov 2026).
 *
 *   Products       one row per product: the names in the new-lead PRODUCT NAME dropdown,
 *                  its category (fills Product Category), a selling price range and the
 *                  report PDF (Drive). Kept by Managers / Admins in the "Products" tab of the app.
 *   Product Notes  use cases, industries… added by Managers and Executives; everyone sees them.
 *   Report History every report PDF ever uploaded (the current one and all earlier versions).
 *
 * Admins: everything (also the mines a product is sold from and whether it is in the dropdown).
 * Managers: name, category, prices, report of an existing product (only an Admin adds one). Executives: look, download the report, add notes.
 *
 * In the app every PRODUCT NAME that matches a product is a link: the report opens on the
 * left, the price range and the notes on the right.
 *******************************************************/

// tabs Products / Product Notes: TABS.PRODUCTS, TABS.PRODUCT_NOTES in Config.js
var PRODUCT_PDF_MAX = 15 * 1024 * 1024;

function prodKey_(s) { return String(s == null ? '' : s).trim().replace(/\s+/g, ' ').toUpperCase(); }
function isAdmin_(me) { return roleOf_(me) === 'admin'; }
function dlUrl_(id) { return id ? 'https://drive.google.com/uc?export=download&id=' + id : ''; }
function mustBoss_(me) {
  var r = roleOf_(me);
  if (r !== 'admin' && r !== 'manager') throw new Error('Only a Manager or an Admin can change the product list.');
}

/** Every product (also switched-off ones), cached until the next change. */
function products_() {
  if (MEMO_.products) return MEMO_.products;
  var hit = null;
  try { hit = JSON.parse(cache_().get('products_v2') || 'null'); } catch (e) {}
  if (!hit) {
    hit = rows_(TABS.PRODUCTS).map(function (r, i) {
      return { row: i + 2, n: String(r[0] || '').trim(), c: String(r[1] || '').trim(), min: r[2] === '' ? '' : Number(r[2]),
               max: r[3] === '' ? '' : Number(r[3]), u: String(r[4] || '').trim(), f: String(r[5] || '').trim(),
               fn: String(r[6] || '').trim(), on: !/^(false|no|0|off)$/i.test(String(r[7]).trim()),
               by: String(r[8] || ''), at: r[9] instanceof Date ? r[9].getTime() : (Number(r[9]) || ''), m: minesOf_(r[10]) };
    }).filter(function (p) { return p.n; });
    try { cache_().put('products_v2', JSON.stringify(hit), 21600); } catch (e) {}
  }
  return (MEMO_.products = hit);
}
/** "AMARGARH MINES, SAWARIYA MINES" → ['AMARGARH MINES', 'SAWARIYA MINES'] (the mines that sell a product). */
function minesOf_(v) {
  var seen = {};
  return (Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,;\n]+/)).map(function (x) { return String(x).trim().replace(/\s+/g, ' '); })
    .filter(function (x) { var k = prodKey_(x); if (!k || seen[k]) return false; seen[k] = 1; return true; });
}
/** The active products a mine sells (an order's Material must be one of them once the mine has any). */
function productsOfMine_(mine) {
  var k = prodKey_(mine);
  if (!k) return [];
  return products_().filter(function (p) { return p.on && (p.m || []).some(function (x) { return prodKey_(x) === k; }); });
}
function forgetProducts_() { try { cache_().remove('products_v2'); } catch (e) {} delete MEMO_.products; delete MEMO_['rows_' + TABS.PRODUCTS.name]; }
function productByName_(name) {
  var k = prodKey_(name), list = products_();
  for (var i = 0; i < list.length; i++) if (prodKey_(list[i].n) === k) return list[i];
  return null;
}
/** Names offered in the new-lead dropdown (switched-off products are not offered). */
function productNames_() {
  return products_().filter(function (p) { return p.on; }).map(function (p) { return p.n; }).sort(function (a, b) { return a.localeCompare(b); });
}
/** What every page gets at start: enough to show the dropdown, fill the category and draw the links. */
function productsPublic_() {
  return products_().map(function (p) { return { n: p.n, c: p.c, min: p.min, max: p.max, u: p.u, pdf: !!p.f, on: p.on, m: p.m || [] }; });
}

/** Manager / Admin "Products" tab: the list, the note counts, and the names already typed in leads. */
function productsData(token) {
  var me = staff_(token);
  var notes = {};
  rows_(TABS.PRODUCT_NOTES).forEach(function (r) { var k = prodKey_(r[5]); notes[k] = (notes[k] || 0) + 1; });
  return {
    canEdit: ['admin', 'manager'].indexOf(roleOf_(me)) > -1, isAdmin: isAdmin_(me),
    list: products_().map(function (p) {
      return { n: p.n, c: p.c, min: p.min, max: p.max, u: p.u, pdf: !!p.f, fn: p.fn, on: p.on, by: p.by, at: p.at, m: p.m || [], notes: notes[prodKey_(p.n)] || 0 };
    })
  };
}

/** Everything the viewer shows for one product: the report link, the price range and all notes. */
function productInfo(token, name) {
  var me = staff_(token), p = productByName_(name);
  if (!p) throw new Error('"' + name + '" is not in the product list.');
  var k = prodKey_(p.n), mine = String(me.username).toLowerCase(), boss = ['admin', 'manager'].indexOf(roleOf_(me)) > -1;
  var notes = rows_(TABS.PRODUCT_NOTES).map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return prodKey_(x.r[5]) === k; }).map(function (x) {
    var r = x.r;
    return { id: String(r[0]), t: r[1] instanceof Date ? r[1].getTime() : Number(r[1]) || 0, u: String(r[2]), n: String(r[3]), r: String(r[4]),
             x: String(r[6]), del: boss || String(r[2]).toLowerCase() === mine, i: x.i };
  }).sort(function (a, b) { return (b.t - a.t) || (b.i - a.i); });   // newest first (a later row wins a tie)
  return { n: p.n, c: p.c, min: p.min, max: p.max, u: p.u, on: p.on, fn: p.fn, by: p.by, at: p.at, m: p.m || [],
           pdf: p.f ? 'https://drive.google.com/file/d/' + p.f + '/preview' : '',
           open: p.f ? 'https://drive.google.com/file/d/' + p.f + '/view' : '', dl: dlUrl_(p.f),
           notes: notes, canEdit: boss, isAdmin: isAdmin_(me), older: boss ? olderReports_(p) : [] };
}

/** The current report's bytes (base64) for the viewer's "Copy" button, which draws the pages into one
 *  picture and puts it on the clipboard (browsers cannot copy a PDF file itself). Anyone who can see it. */
function productPdfData(token, name) {
  staff_(token);
  var p = productByName_(name);
  if (!p) throw new Error('"' + name + '" is not in the product list.');
  if (!p.f) throw new Error('No report uploaded for this product yet.');
  return { n: p.n, fn: p.fn, b64: Utilities.base64Encode(DriveApp.getFileById(p.f).getBlob().getBytes()) };
}

/** Earlier report versions of a product (newest first) — the current file is not in it. */
function olderReports_(p) {
  var k = prodKey_(p.n);
  return rows_(TABS.PRODUCT_REPORTS).map(function (r, i) { return { r: r, i: i }; })
    .filter(function (x) { return prodKey_(x.r[1]) === k && String(x.r[3]) && String(x.r[3]) !== String(p.f); })
    .map(function (x) { var r = x.r; return { at: r[0] instanceof Date ? r[0].getTime() : Number(r[0]) || 0, fn: String(r[2]), by: String(r[5]), dl: dlUrl_(String(r[3])), i: x.i }; })
    .sort(function (a, b) { return (b.at - a.at) || (b.i - a.i); });
}

/**
 * Manager / Admin: add or change a product. p = { old, name, category, min, max, unit, active, mines }
 * Renaming keeps the notes and the report history (they follow the new name); leads already saved keep the text they have.
 * Only an Admin changes the mines and whether the product is in the dropdown; a Manager's save keeps them as they are.
 */
function saveProduct(token, p) {
  var me = staff_(token); mustBoss_(me);
  p = p || {};
  var name = String(p.name || '').trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Enter the product name.');
  if (name.length > 120) throw new Error('Keep the product name under 120 characters.');
  var min = String(p.min == null ? '' : p.min).trim(), max = String(p.max == null ? '' : p.max).trim();
  if (min !== '' && !(Number(min) >= 0)) throw new Error('"Price from" must be a number.');
  if (max !== '' && !(Number(max) >= 0)) throw new Error('"Price to" must be a number.');
  if (min !== '' && max !== '' && Number(max) < Number(min)) throw new Error('"Price to" cannot be below "Price from".');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    forgetProducts_();
    var old = p.old ? productByName_(p.old) : null;
    if (p.old && !old) throw new Error('"' + p.old + '" is no longer in the list. Refresh and try again.');
    if (!old && !isAdmin_(me)) throw new Error('Only an Admin can add a product.');
    var clash = productByName_(name);
    if (clash && (!old || clash.row !== old.row)) throw new Error('"' + clash.n + '" is already in the list.');
    var sh = tab_(TABS.PRODUCTS), admin = isAdmin_(me);
    if (!admin) { p.mines = old ? old.m : []; p.active = old ? old.on : true; }
    var row = [name, String(p.category || '').trim(), min === '' ? '' : Number(min), max === '' ? '' : Number(max),
               String(p.unit || '').trim(), old ? old.f : '', old ? old.fn : '', p.active === false ? 'FALSE' : 'TRUE', me.username, new Date(),
               minesOf_(p.mines == null ? (old ? old.m : []) : p.mines).join(', ')];
    if (old) {
      sh.getRange(old.row, 1, 1, row.length).setValues([row]);
      if (prodKey_(old.n) !== prodKey_(name)) {             // notes follow the product's new name
        var nsh = tab_(TABS.PRODUCT_NOTES), nr = rows_(TABS.PRODUCT_NOTES);
        nr.forEach(function (r, i) { if (prodKey_(r[5]) === prodKey_(old.n)) nsh.getRange(i + 2, 6).setValue(name); });
        delete MEMO_['rows_' + TABS.PRODUCT_NOTES.name];
        var hsh = tab_(TABS.PRODUCT_REPORTS);                // so does the report history
        rows_(TABS.PRODUCT_REPORTS).forEach(function (r, i) { if (prodKey_(r[1]) === prodKey_(old.n)) hsh.getRange(i + 2, 2).setValue(name); });
        delete MEMO_['rows_' + TABS.PRODUCT_REPORTS.name];
      }
    } else {
      sh.appendRow(row);
    }
    forgetProducts_();
    return { ok: true, msg: old ? 'Saved “' + name + '”.' : '“' + name + '” added to the product list.', products: productsPublic_(), names: productNames_() };
  } finally { lock.releaseLock(); }
}

/** The report folder (made once). Files are viewable by link so the report opens inside the app on any phone. */
function productFolder_() {
  var pr = PropertiesService.getScriptProperties(), id = pr.getProperty('PRODUCT_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('Leads & Orders — product reports');
  pr.setProperty('PRODUCT_FOLDER', f.getId());
  return f;
}

/** Manager / Admin: upload (or replace) a product's report. dataUrl = 'data:application/pdf;base64,…' */
function uploadProductReport(token, name, dataUrl, fileName) {
  var me = staff_(token); mustBoss_(me);
  var m = String(dataUrl || '').match(/^data:application\/pdf;base64,(.+)$/);
  if (!m) throw new Error('Choose a PDF file.');
  var bytes = Utilities.base64Decode(m[1]);
  if (bytes.length > PRODUCT_PDF_MAX) throw new Error('The PDF is too big (max 15 MB).');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    forgetProducts_();
    var p = productByName_(name);
    if (!p) throw new Error('"' + name + '" is not in the product list.');
    var shown = String(fileName || (p.n + '.pdf')).replace(/[\\\/:*?"<>|]+/g, ' ').slice(0, 120);
    var file = productFolder_().createFile(Utilities.newBlob(bytes, 'application/pdf', p.n + ' — ' + shown));
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { console.warn('report sharing: ' + e); }
    var fid = file.getId(), now = new Date(), hist = rows_(TABS.PRODUCT_REPORTS), hsh = tab_(TABS.PRODUCT_REPORTS), had = -1;
    if (p.f) {                                             // the report being replaced: mark it (log it first if it predates the history)
      for (var j = 0; j < hist.length; j++) if (String(hist[j][3]) === String(p.f)) had = j;
      if (had < 0) append_(TABS.PRODUCT_REPORTS, [p.at ? new Date(p.at) : '', p.n, p.fn, p.f, 'https://drive.google.com/file/d/' + p.f + '/view', p.by, now, me.username]);
      else { hsh.getRange(had + 2, 7, 1, 2).setValues([[now, me.username]]); hist[had][6] = now; hist[had][7] = me.username; }
    }
    append_(TABS.PRODUCT_REPORTS, [now, p.n, shown, fid, 'https://drive.google.com/file/d/' + fid + '/view', me.username, '', '']);
    tab_(TABS.PRODUCTS).getRange(p.row, 6, 1, 5).setValues([[fid, shown, p.on ? 'TRUE' : 'FALSE', me.username, now]]);
    forgetProducts_();
    return { ok: true, msg: 'Report uploaded for “' + p.n + '”.' + (p.f ? ' The earlier one is kept in Report History.' : ''), products: productsPublic_() };
  } finally { lock.releaseLock(); }
}

/** Anyone working leads (Executive, Manager, Admin): add a note to a product. Everyone sees it. */
function addProductNote(token, name, text) {
  var me = staff_(token), p = productByName_(name);
  if (!p) throw new Error('"' + name + '" is not in the product list.');
  text = String(text || '').trim();
  if (!text) throw new Error('Write the note first.');
  if (text.length > 1500) throw new Error('Keep a note under 1500 characters.');
  append_(TABS.PRODUCT_NOTES, ['N' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), new Date(), me.username, me.name, me.role, p.n, text]);
  return productInfo(token, p.n);
}

/** The writer of a note, or a Manager / Admin, may remove it. */
function deleteProductNote(token, id) {
  var me = staff_(token), boss = ['admin', 'manager'].indexOf(roleOf_(me)) > -1;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var all = rows_(TABS.PRODUCT_NOTES), i = -1;
    for (var j = 0; j < all.length; j++) if (String(all[j][0]) === String(id)) { i = j; break; }
    if (i < 0) throw new Error('That note is already gone.');
    if (!boss && String(all[i][2]).toLowerCase() !== String(me.username).toLowerCase()) throw new Error('Only the writer or a Manager can remove this note.');
    var name = all[i][5];
    tab_(TABS.PRODUCT_NOTES).deleteRow(i + 2);
    delete MEMO_['rows_' + TABS.PRODUCT_NOTES.name];
    return productInfo(token, name);
  } finally { lock.releaseLock(); }
}
