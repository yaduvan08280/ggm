/**********************************************************************
 * File: 14_StockOut.gs  —  The stock manager's manual stock out
 *                          (added 24 Nov 2026)
 *
 *  Goods sometimes leave the shelf with no indent behind them: somebody
 *  needed a part in a hurry and the indent was never raised. The stock
 *  manager (role STOCK_MANAGER, one site) writes it down afterwards:
 *  which item, how many, the DAY it was taken, and WHO took it.
 *
 *  It is an ordinary ledger line (Stock_Logs), so it shows in Goods
 *  Movement and the Item Ledger, takes the shelf figure down and counts
 *  as consumption, like an issue:
 *    Transaction_Type MANUAL_OUT, Quantity −qty, Timestamp = the day taken,
 *    Issued_To = who took it, Actor = the stock manager,
 *    Remarks = "Manual stock out: <reason> · written <when>".
 *  A wrong entry is not deleted: Undo writes MANUAL_OUT_UNDO (+qty) on the
 *  same day with "Undo of TXN-…", so the record shows both.
 *********************************************************************/

var STOCK_OUT_ROLES = ['STOCK_MANAGER', 'ADMIN'];
var STOCK_OUT_TZ = 'Asia/Kolkata';

function stockOutToday_() { return Utilities.formatDate(now_(), STOCK_OUT_TZ, 'yyyy-MM-dd'); }

/** What the Stock Out screen needs: the items with what is on the shelf,
 *  the people of the site (for "taken by"), and the recent manual outs. */
function stockOutMeta_(token, p) {
  var actor = requireRole_(token, STOCK_OUT_ROLES);
  p = p || {};
  var site = inventorySiteFor_(actor, p.site);
  var totals = ledgerTotals_();
  var items = invRows_(site).map(function (r) {
    var t = totalsFor_(totals, site, r.Item_Name);
    return { code: safeStr_(r.Item_Code), name: safeStr_(r.Item_Name),
             partNumber: safeStr_(r.Part_Number), unit: safeStr_(r.Unit) || 'NOS',
             section: safeStr_(r.Section), stock: num_(r.Initial_Stock, 0) + t.in - t.out };
  }).sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });

  var seen = {}, people = [];
  readAll_(SH.USERS).forEach(function (u) {
    if (!truthy_(u.Active)) return;
    if (String(u.Site || '').toUpperCase().trim() !== site) return;
    var n = safeStr_(u.Name);
    if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = true; people.push(n); }
  });
  people.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });

  return { site: site, sites: sitesVisibleTo_(actor), items: items, people: people,
           recent: recentManualOuts_(site, actor), today: stockOutToday_(),
           maxDays: stockOutMaxDays_() };
}

function stockOutMaxDays_() {
  var n = num_(getSetting_('MANUAL_OUT_MAX_DAYS'), 31);
  return n > 0 ? Math.floor(n) : 31;
}

/** The last 30 manual outs at a site, newest day first, with whether each was undone. */
function recentManualOuts_(site, actor) {
  var undone = {}, rows = [];
  readAll_(SH.STOCK).forEach(function (x) {
    if (String(x.Site || '').toUpperCase().trim() !== site) return;
    var type = String(x.Transaction_Type).toUpperCase();
    if (type === STOCK_TXN.MANUAL_OUT_UNDO) {
      var m = safeStr_(x.Remarks).match(/^Undo of (TXN-[\w-]+)/);
      if (m) undone[m[1]] = safeStr_(x.Actor_Name) || true;
    } else if (type === STOCK_TXN.MANUAL_OUT) rows.push(x);
  });
  rows.sort(function (a, b) { return (toDate_(b.Timestamp) || 0) - (toDate_(a.Timestamp) || 0); });
  var admin = String(actor.Role).toUpperCase() === 'ADMIN';
  return rows.slice(0, 30).map(function (x) {
    var id = safeStr_(x.Transaction_ID);
    return { id: id, at: iso_(x.Timestamp), dayLabel: fmtDay_(toDate_(x.Timestamp)),
             item: safeStr_(x.Product_Name), partNumber: safeStr_(x.Part_Number),
             qty: -num_(x.Quantity, 0), takenBy: safeStr_(x.Issued_To),
             byWhom: safeStr_(x.Actor_Name), remarks: safeStr_(x.Remarks),
             undone: !!undone[id],
             canUndo: !undone[id] && (admin || String(x.Actor_ID) === String(actor.User_ID)) };
  });
}

/** Record goods that left the shelf without an indent.
 *  p: { site, code (Item_Code), qty, date 'yyyy-MM-dd', takenBy, reason } */
function manualStockOut_(token, p) {
  var actor = requireRole_(token, STOCK_OUT_ROLES);
  p = p || {};
  return withLock_(function () {
    var site = inventorySiteFor_(actor, p.site, true);
    var code = safeStr_(p.code);
    var item = code ? findBy_(invSheet_(site), 'Item_Code', code) : null;
    if (!item || !truthy_(item.Active)) throw new Error('Pick the item from the ' + site + ' list.');

    var qty = num_(p.qty, NaN);
    if (!isFinite(qty) || qty <= 0) throw new Error('Enter how many were taken (more than 0).');

    var ds = safeStr_(p.date), m = ds.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) throw new Error('Enter the date the goods were taken.');
    var today = stockOutToday_();
    if (ds > today) throw new Error('The date the goods were taken cannot be in the future.');
    var day = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0);
    if (isNaN(day.getTime()) || Utilities.formatDate(day, STOCK_OUT_TZ, 'yyyy-MM-dd') !== ds) {
      throw new Error('"' + ds + '" is not a real date.');
    }
    var t = today.split('-'), todayNoon = new Date(+t[0], +t[1] - 1, +t[2], 12, 0, 0);
    var back = Math.round((todayNoon - day) / 86400000), maxDays = stockOutMaxDays_();
    if (back > maxDays) {
      throw new Error('That is ' + back + ' days ago. A manual stock out can be dated at most ' + maxDays +
                      ' days back (Settings → MANUAL_OUT_MAX_DAYS).');
    }

    var takenBy = safeStr_(p.takenBy).replace(/\s+/g, ' ');
    if (!takenBy) throw new Error('Write who took the goods.');
    if (takenBy.length > 80) throw new Error('The name of who took it is too long.');
    var reason = safeStr_(p.reason);

    var written = now_();
    var at = ds === today ? written : day;
    var note = 'Manual stock out' + (reason ? ': ' + reason : '') + ' · written ' +
               Utilities.formatDate(written, STOCK_OUT_TZ, 'dd/MM/yyyy HH:mm') + ' by ' + actor.Name;

    // adjustStock_ refuses to take the shelf below zero
    var balance = adjustStock_(site, '', safeStr_(item.Item_Name), safeStr_(item.Part_Number), -qty,
                               STOCK_TXN.MANUAL_OUT, actor, note, takenBy, at);
    return { ok: true, txnId: _LAST_TXN_ID, site: site, item: safeStr_(item.Item_Name),
             unit: safeStr_(item.Unit) || 'NOS', qty: qty, takenBy: takenBy,
             dayLabel: fmtDay_(at), balance: balance };
  });
}

/** Put a wrongly written manual out back. The stock manager who wrote it, or an admin.
 *  p: { txnId, reason } */
function undoManualStockOut_(token, p) {
  var actor = requireRole_(token, STOCK_OUT_ROLES);
  p = p || {};
  return withLock_(function () {
    var id = safeStr_(p.txnId);
    var row = id ? findBy_(SH.STOCK, 'Transaction_ID', id) : null;
    if (!row || String(row.Transaction_Type).toUpperCase() !== STOCK_TXN.MANUAL_OUT) {
      throw new Error('That manual stock out was not found.');
    }
    var site = inventorySiteFor_(actor, safeStr_(row.Site), true);
    if (String(actor.Role).toUpperCase() !== 'ADMIN' && String(row.Actor_ID) !== String(actor.User_ID)) {
      throw new Error('Only ' + (safeStr_(row.Actor_Name) || 'the person who wrote it') +
                      ' or an administrator can undo this entry.');
    }
    var done = readWhere_(SH.STOCK, function (x) {
      return String(x.Transaction_Type).toUpperCase() === STOCK_TXN.MANUAL_OUT_UNDO &&
             safeStr_(x.Remarks).indexOf('Undo of ' + id) === 0;
    });
    if (done.length) throw new Error('This entry was already undone.');
    var reason = safeStr_(p.reason);
    if (!reason) throw new Error('Say why it is being undone.');

    var qty = -num_(row.Quantity, 0);
    var balance = adjustStock_(site, '', safeStr_(row.Product_Name), safeStr_(row.Part_Number), qty,
                               STOCK_TXN.MANUAL_OUT_UNDO, actor,
                               'Undo of ' + id + ': ' + reason + ' · by ' + actor.Name + ' ' +
                               Utilities.formatDate(now_(), STOCK_OUT_TZ, 'dd/MM/yyyy HH:mm'),
                               safeStr_(row.Issued_To), toDate_(row.Timestamp) || now_());
    return { ok: true, txnId: _LAST_TXN_ID, undid: id, qty: qty, balance: balance };
  });
}
