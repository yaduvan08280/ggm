/**********************************************************************
 * File: 15_Scrap.gs  —  Scrap: what comes back when stock is issued
 *                       (added 28 Nov 2026)
 *
 *  Some items leave an old one behind every time a new one is issued: a
 *  tyre, a battery, a bearing, a belt. The old one is scrap, and the
 *  purchase team sells it.
 *
 *  1. Somebody puts an item from the stock list on the scrap list
 *     (tab Scrap_Items). From that moment every issue of that item at
 *     that site adds the same quantity to its scrap. It is read straight
 *     from the stock ledger (Stock_Logs), never typed:
 *        ISSUED, TAKEN_BY_REQUESTER, MANUAL_OUT          add
 *        RETURNED_TO_STOCK, MANUAL_OUT_UNDO              take back off
 *     Old scrap already lying at the site can go in once as Opening_Scrap.
 *  2. Over a month the scrap therefore equals what was issued.
 *  3. Purchase sells it (tab Scrap_Sales): quantity sold, total kg, total
 *     amount, the date, who bought it, photos. A sale cannot be for more
 *     than is waiting. A wrong sale is cancelled with a reason, never
 *     deleted, and its quantity is waiting again.
 *
 *  Taking an item off the list stops new scrap from counting; what is
 *  already waiting stays until it is sold. Putting it on again starts a
 *  new row from that moment.
 *********************************************************************/

var SCRAP_VIEW_ROLES = ['ADMIN', 'STORE', 'PURCHASE', 'STOCK_MANAGER'];
var SCRAP_LIST_ROLES = ['ADMIN', 'STORE', 'PURCHASE', 'STOCK_MANAGER'];   // put on / take off the list
var SCRAP_SELL_ROLES = ['ADMIN', 'PURCHASE'];
var SCRAP_TZ = 'Asia/Kolkata';
/* Ledger lines that make scrap. Quantity is negative for an issue, so scrap = −Quantity. */
var SCRAP_TXN = ['ISSUED', 'TAKEN_BY_REQUESTER', 'MANUAL_OUT', 'RETURNED_TO_STOCK', 'MANUAL_OUT_UNDO'];

function scrapToday_() { return Utilities.formatDate(now_(), SCRAP_TZ, 'yyyy-MM-dd'); }
function scrapRole_(actor) { return String(actor.Role || '').toUpperCase(); }

/** 'yyyy-MM' → { key, label, from, to } (to = first moment of the next month). */
function scrapMonth_(m) {
  var s = safeStr_(m), x = s.match(/^(\d{4})-(\d{2})$/);
  if (!x) { s = scrapToday_().slice(0, 7); x = s.match(/^(\d{4})-(\d{2})$/); }
  var y = +x[1], mo = +x[2];
  if (mo < 1 || mo > 12) throw new Error('"' + m + '" is not a month.');
  var from = new Date(y, mo - 1, 1, 0, 0, 0), to = new Date(y, mo, 1, 0, 0, 0);
  return { key: s, label: Utilities.formatDate(from, SCRAP_TZ, 'MMM yyyy'), from: from, to: to };
}

/** The scrap list rows of a site (active and stopped). */
function scrapRows_(site) {
  return readAll_(SH.SCRAP_ITEMS).filter(function (r) {
    return String(r.Site || '').toUpperCase().trim() === site && safeStr_(r.Item_Code);
  });
}

/** Every scrap item of a site with its figures, for the month asked for.
 *  One read of the ledger and one of the sales. */
function scrapFigures_(site, month) {
  var rows = scrapRows_(site);
  var inv = {};
  invRows_(site).forEach(function (r) { inv[safeStr_(r.Item_Code)] = r; });

  // group the list rows by item (an item put on, taken off and put on again has two rows)
  var items = {}, order = [];
  rows.forEach(function (r) {
    var code = safeStr_(r.Item_Code);
    if (!items[code]) {
      var cur = inv[code];
      items[code] = { code: code, name: cur ? safeStr_(cur.Item_Name) : safeStr_(r.Item_Name),
                      partNumber: cur ? safeStr_(cur.Part_Number) : safeStr_(r.Part_Number),
                      unit: cur ? (safeStr_(cur.Unit) || 'NOS') : (safeStr_(r.Unit) || 'NOS'),
                      names: {}, windows: [], active: false, rowId: '', addedBy: '', addedById: '', addedAt: '',
                      start: 0, added: 0, opening: 0, sold: 0, soldKg: 0, soldAmount: 0, end: 0, now: 0 };
      order.push(code);
    }
    var it = items[code];
    it.names[itemKey_(r.Item_Name)] = true;
    it.names[itemKey_(it.name)] = true;
    var from = toDate_(r.Tracked_From) || toDate_(r.Added_At);
    var on = truthy_(r.Active);
    var stop = on ? null : (toDate_(r.Stopped_At) || from);
    it.windows.push({ from: from, to: stop, opening: num_(r.Opening_Scrap, 0) });
    if (on) { it.active = true; it.rowId = safeStr_(r.Scrap_Item_ID); it.addedBy = safeStr_(r.Added_By);
              it.addedById = safeStr_(r.Added_By_ID); it.addedAt = iso_(from); }
  });

  // what came in: the opening scrap, then every issue inside a window
  function bucket(it, at, q, isOpening) {
    if (!at) return;
    it.now += q;
    if (at < month.from) it.start += q;
    else if (at < month.to) { it.added += q; if (isOpening) it.opening += q; }
  }
  order.forEach(function (code) {
    var it = items[code];
    it.windows.forEach(function (w) { if (w.opening) bucket(it, w.from, w.opening, true); });
  });
  readAll_(SH.STOCK).forEach(function (x) {
    if (String(x.Site || '').toUpperCase().trim() !== site) return;
    if (SCRAP_TXN.indexOf(String(x.Transaction_Type).toUpperCase()) === -1) return;
    var key = itemKey_(x.Product_Name), at = toDate_(x.Timestamp);
    if (!at) return;
    order.forEach(function (code) {
      var it = items[code];
      if (!it.names[key]) return;
      var inside = it.windows.some(function (w) { return w.from && at >= w.from && (!w.to || at < w.to); });
      if (inside) bucket(it, at, -num_(x.Quantity, 0), false);
    });
  });

  // what went out: the sales
  var sales = [];
  readAll_(SH.SCRAP_SALES).forEach(function (s) {
    if (String(s.Site || '').toUpperCase().trim() !== site) return;
    var it = items[safeStr_(s.Item_Code)];
    var cancelled = String(s.Status).toUpperCase() === 'CANCELLED';
    var at = toDate_(s.Sale_Date) || toDate_(s.Entered_At);
    var inMonth = at && at >= month.from && at < month.to;
    if (!cancelled && it && at) {
      var q = num_(s.Qty_Sold, 0);
      it.now -= q;
      if (at < month.from) it.start -= q;
      else if (at < month.to) { it.sold += q; it.soldKg += num_(s.Total_Kg, 0); it.soldAmount += num_(s.Total_Amount, 0); }
    }
    if (inMonth) sales.push(s);
  });

  var list = order.map(function (code) {
    var it = items[code];
    it.end = it.start + it.added - it.sold;
    ['start', 'added', 'opening', 'sold', 'soldKg', 'soldAmount', 'end', 'now'].forEach(function (k) { it[k] = Math.round(it[k] * 1000) / 1000; });
    delete it.names; delete it.windows;
    return it;
  }).filter(function (it) { return it.active || it.now !== 0 || it.added || it.sold || it.start; })
    .sort(function (a, b) {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
    });
  return { items: list, sales: sales, byCode: items };
}

function shapeScrapSale_(s, actor) {
  var role = scrapRole_(actor), cancelled = String(s.Status).toUpperCase() === 'CANCELLED';
  var kg = num_(s.Total_Kg, 0), amt = num_(s.Total_Amount, 0);
  return {
    id: safeStr_(s.Sale_ID), code: safeStr_(s.Item_Code), item: safeStr_(s.Item_Name),
    partNumber: safeStr_(s.Part_Number), unit: safeStr_(s.Unit) || 'NOS',
    qty: num_(s.Qty_Sold, 0), kg: kg, amount: amt, perKg: kg ? Math.round(amt / kg * 100) / 100 : 0,
    soldTo: safeStr_(s.Sold_To), remarks: safeStr_(s.Remarks),
    date: iso_(s.Sale_Date), dayLabel: fmtDay_(toDate_(s.Sale_Date)),
    by: safeStr_(s.Entered_By), at: iso_(s.Entered_At),
    photos: safeStr_(s.Photo_URLs).split(/\s+/).filter(function (u) { return /^https:\/\//.test(u); }),
    cancelled: cancelled, cancelledBy: safeStr_(s.Cancelled_By), cancelReason: safeStr_(s.Cancel_Reason),
    canCancel: !cancelled && (role === 'ADMIN' || (role === 'PURCHASE' && String(s.Entered_By_ID) === String(actor.User_ID)))
  };
}

/** The Scrap screen: p { site, month 'yyyy-MM' } */
function scrapView_(token, p) {
  var actor = requireRole_(token, SCRAP_VIEW_ROLES);
  p = p || {};
  var site = inventorySiteFor_(actor, p.site);
  var month = scrapMonth_(p.month);
  var f = scrapFigures_(site, month);
  var role = scrapRole_(actor);

  var tracked = {};
  f.items.forEach(function (it) { if (it.active) tracked[it.code] = true; });
  var canList = SCRAP_LIST_ROLES.indexOf(role) !== -1;
  var pick = canList ? itemPickList_(site).filter(function (i) { return !tracked[i.code]; }) : [];

  var sales = f.sales.map(function (s) { return shapeScrapSale_(s, actor); })
    .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.at < b.at ? 1 : -1); });
  var tot = { added: 0, sold: 0, kg: 0, amount: 0, waiting: 0, waitingItems: 0, sales: 0 };
  f.items.forEach(function (it) {
    tot.added += it.added; tot.sold += it.sold; tot.kg += it.soldKg; tot.amount += it.soldAmount;
    if (it.now > 0) { tot.waiting += it.now; tot.waitingItems++; }
    it.canStop = it.active && (role === 'ADMIN' || String(it.addedById) === String(actor.User_ID));
  });
  sales.forEach(function (s) { if (!s.cancelled) tot.sales++; });
  Object.keys(tot).forEach(function (k) { tot[k] = Math.round(tot[k] * 100) / 100; });

  return { site: site, sites: sitesVisibleTo_(actor), month: month.key, monthLabel: month.label,
           thisMonth: scrapToday_().slice(0, 7), today: scrapToday_(),
           items: f.items, sales: sales, totals: tot, pick: pick,
           canList: canList, canSell: SCRAP_SELL_ROLES.indexOf(role) !== -1 };
}

/** Put a stock item on the scrap list. p { site, code, opening, remarks } */
function scrapAddItem_(token, p) {
  var actor = requireRole_(token, SCRAP_LIST_ROLES);
  p = p || {};
  return withLock_(function () {
    var site = inventorySiteFor_(actor, p.site, true);
    var code = safeStr_(p.code);
    var item = code ? findBy_(invSheet_(site), 'Item_Code', code) : null;
    if (!item || !truthy_(item.Active)) throw new Error('Pick the item from the ' + site + ' stock list.');
    var already = scrapRows_(site).filter(function (r) { return safeStr_(r.Item_Code) === code && truthy_(r.Active); });
    if (already.length) throw new Error('"' + safeStr_(item.Item_Name) + '" is already on the ' + site + ' scrap list.');

    var raw = safeStr_(p.opening), opening = raw === '' ? 0 : num_(raw, NaN);
    if (!isFinite(opening) || opening < 0) throw new Error('Old scrap already lying there must be 0 or more.');

    var at = now_();
    insert_(SH.SCRAP_ITEMS, {
      Scrap_Item_ID: 'SCR-' + uuid_().slice(0, 8), Site: site, Item_Code: code,
      Item_Name: safeStr_(item.Item_Name), Part_Number: safeStr_(item.Part_Number),
      Unit: safeStr_(item.Unit) || 'NOS', Opening_Scrap: opening, Tracked_From: at,
      Added_By_ID: actor.User_ID, Added_By: actor.Name, Added_At: at, Active: 'TRUE',
      Stopped_By: '', Stopped_At: '', Remarks: safeStr_(p.remarks)
    });
    return { ok: true, site: site, item: safeStr_(item.Item_Name), opening: opening };
  });
}

/** Take an item off the scrap list (new issues stop counting; waiting scrap stays).
 *  The person who put it on, or an admin. p { site, code, reason } */
function scrapStopItem_(token, p) {
  var actor = requireRole_(token, SCRAP_LIST_ROLES);
  p = p || {};
  return withLock_(function () {
    var site = inventorySiteFor_(actor, p.site, true);
    var code = safeStr_(p.code);
    var row = scrapRows_(site).filter(function (r) { return safeStr_(r.Item_Code) === code && truthy_(r.Active); })[0];
    if (!row) throw new Error('That item is not on the ' + site + ' scrap list.');
    if (scrapRole_(actor) !== 'ADMIN' && String(row.Added_By_ID) !== String(actor.User_ID)) {
      throw new Error('Only ' + (safeStr_(row.Added_By) || 'the person who put it on') + ' or an administrator can take it off the scrap list.');
    }
    var reason = safeStr_(p.reason);
    update_(SH.SCRAP_ITEMS, row.__row, {
      Active: 'FALSE', Stopped_By: actor.Name, Stopped_At: now_(),
      Remarks: (safeStr_(row.Remarks) ? safeStr_(row.Remarks) + ' · ' : '') + 'Taken off by ' + actor.Name + (reason ? ': ' + reason : '')
    });
    return { ok: true, item: safeStr_(row.Item_Name) };
  });
}

/** Purchase sells scrap.
 *  p { site, code, qty, kg, amount, date 'yyyy-MM-dd', soldTo, remarks, photos:[{data,mimeType,name}] } */
function scrapSell_(token, p) {
  var actor = requireRole_(token, SCRAP_SELL_ROLES);
  p = p || {};
  var shots = (p.photos || []).filter(function (x) { return x && x.data; }).slice(0, 3);
  // photos go to Drive before the lock, so a slow upload does not hold everybody else up
  var urls = shots.map(function (ph) { return savePhoto_(ph, actor); }).filter(Boolean);
  return withLock_(function () {
    var site = inventorySiteFor_(actor, p.site, true);
    var code = safeStr_(p.code);
    var f = scrapFigures_(site, scrapMonth_(''));
    var it = f.byCode[code];
    if (!it) throw new Error('That item is not on the ' + site + ' scrap list.');

    var qty = num_(p.qty, NaN);
    if (!isFinite(qty) || qty <= 0) throw new Error('Enter the quantity sold (more than 0).');
    var waiting = Math.round(it.now * 1000) / 1000;
    if (qty > waiting) {
      throw new Error('Only ' + waiting + ' ' + it.unit + ' of "' + it.name + '" scrap is waiting at ' + site +
                      ', so ' + qty + ' cannot be sold.');
    }
    var kg = num_(p.kg, NaN);
    if (!isFinite(kg) || kg <= 0) throw new Error('Enter the total weight in kg (more than 0).');
    var amount = num_(p.amount, NaN);
    if (!isFinite(amount) || amount <= 0) throw new Error('Enter the total amount received (more than 0).');

    var ds = safeStr_(p.date), m = ds.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) throw new Error('Enter the date it was sold.');
    if (ds > scrapToday_()) throw new Error('The sale date cannot be in the future.');
    var day = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0);
    if (isNaN(day.getTime()) || Utilities.formatDate(day, SCRAP_TZ, 'yyyy-MM-dd') !== ds) throw new Error('"' + ds + '" is not a real date.');

    var soldTo = safeStr_(p.soldTo).replace(/\s+/g, ' ');
    if (soldTo.length > 120) throw new Error('The buyer name is too long.');

    var id = nextId_(SH.SCRAP_SALES, 'Sale_ID', 'SCS', 4);
    insert_(SH.SCRAP_SALES, {
      Sale_ID: id, Site: site, Item_Code: code, Item_Name: it.name, Part_Number: it.partNumber, Unit: it.unit,
      Qty_Sold: qty, Total_Kg: kg, Total_Amount: amount, Sold_To: soldTo, Sale_Date: day,
      Remarks: safeStr_(p.remarks), Photo_URLs: urls.join('\n'),
      Entered_By_ID: actor.User_ID, Entered_By: actor.Name, Entered_At: now_(),
      Status: 'SOLD', Cancelled_By: '', Cancelled_At: '', Cancel_Reason: ''
    });
    return { ok: true, id: id, site: site, item: it.name, unit: it.unit, qty: qty, kg: kg, amount: amount,
             left: Math.round((waiting - qty) * 1000) / 1000, photos: urls.length, photosAsked: shots.length };
  });
}

/** Cancel a wrong sale: the quantity is waiting again. Admin, or the purchaser who entered it.
 *  p { id, reason } */
function scrapCancelSale_(token, p) {
  var actor = requireRole_(token, SCRAP_SELL_ROLES);
  p = p || {};
  return withLock_(function () {
    var s = findBy_(SH.SCRAP_SALES, 'Sale_ID', safeStr_(p.id));
    if (!s) throw new Error('That scrap sale was not found.');
    inventorySiteFor_(actor, safeStr_(s.Site), true);
    if (String(s.Status).toUpperCase() === 'CANCELLED') throw new Error('This sale was already cancelled.');
    if (scrapRole_(actor) !== 'ADMIN' && String(s.Entered_By_ID) !== String(actor.User_ID)) {
      throw new Error('Only ' + (safeStr_(s.Entered_By) || 'the person who entered it') + ' or an administrator can cancel this sale.');
    }
    var reason = safeStr_(p.reason);
    if (!reason) throw new Error('Say why the sale is being cancelled.');
    update_(SH.SCRAP_SALES, s.__row, { Status: 'CANCELLED', Cancelled_By: actor.Name, Cancelled_At: now_(), Cancel_Reason: reason });
    return { ok: true, id: safeStr_(s.Sale_ID), qty: num_(s.Qty_Sold, 0) };
  });
}
