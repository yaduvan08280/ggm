// Purchase & Stock: Scrap (28 Nov 2026). An item on the scrap list collects the same quantity as
// scrap every time it is issued (read from the stock ledger: issues add, returns / undos take back).
// Purchase sells it: quantity, total kg, total amount, date, buyer, photos. A sale cannot be more
// than is waiting, and a wrong one is cancelled, never deleted.
process.env.TZ = 'Asia/Kolkata';
const vm = require('vm'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', '..', 'indent_flow');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };

const NOW = new Date(2026, 10, 28, 12, 0, 0);          // 28 Nov 2026 12:00 IST
const DB = {}, tab = n => (DB[n] = DB[n] || []);
const USERS = {
  store: { User_ID: 'ST1', Name: 'Deepak', Role: 'STORE', Site: 'TONK', Active: 'TRUE' },
  store2: { User_ID: 'ST2', Name: 'Mukesh', Role: 'STORE', Site: 'TONK', Active: 'TRUE' },
  storeN: { User_ID: 'ST3', Name: 'Naresh', Role: 'STORE', Site: 'NEWAI', Active: 'TRUE' },
  purch: { User_ID: 'P1', Name: 'Vinod', Role: 'PURCHASE', Site: 'ALL', Active: 'TRUE' },
  purch2: { User_ID: 'P2', Name: 'Ajay', Role: 'PURCHASE', Site: 'ALL', Active: 'TRUE' },
  sm: { User_ID: 'SM1', Name: 'Mahesh', Role: 'STOCK_MANAGER', Site: 'TONK', Active: 'TRUE' },
  user: { User_ID: 'U1', Name: 'Ramesh', Role: 'USER', Site: 'TONK', Active: 'TRUE' },
  pc: { User_ID: 'C1', Name: 'Kiran', Role: 'PC', Site: 'ALL', Active: 'TRUE' },
  admin: { User_ID: 'A1', Name: 'Nakul', Role: 'ADMIN', Site: 'ALL', Active: 'TRUE' }
};
const pad = n => String(n).padStart(2, '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const Utilities = { formatDate: (d, tz, f) => f.replace('yyyy', d.getFullYear()).replace('MMM', MON[d.getMonth()]).replace('MM', pad(d.getMonth() + 1))
  .replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds())).replace(/\byy\b/, String(d.getFullYear()).slice(2)) };
const ctx = vm.createContext({ console, JSON, String, Number, Object, Array, Math, Date, Error, RegExp, isFinite, isNaN, parseInt, parseFloat, Utilities });
for (const f of ['00_Config.js', '02_Lib.js', '03_Auth.js', '10_Sites.js', '11_Inventory.js', '15_Scrap.js']) {
  try { vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx); } catch (e) { console.log('FAIL loading ' + f + ': ' + e.message); bad++; }
}
let seq = 0, photosSaved = 0;
Object.assign(ctx, {
  DB, _MEMO: {},
  readAll_: n => tab(n), readWhere_: (n, f) => tab(n).filter(f),
  findBy_: (n, col, v) => tab(n).find(r => String(r[col]) === String(v)) || null,
  update_: (n, row, patch) => Object.assign(tab(n).find(r => r.__row === row), patch),
  insert_: (n, o) => { o.__row = tab(n).length + 2; tab(n).push(o); return o; },
  now_: () => new Date(NOW), uuid_: () => ('u' + (++seq) + 'abcdefghij'), iso_: v => v instanceof Date ? v.toISOString() : String(v || ''),
  getSetting_: k => '', withLock_: fn => fn(), afterLock_: () => {}, memoClear_: () => {},
  requireAuth_: tok => { const u = USERS[tok]; if (!u) throw new Error('SESSION'); return u; },
  requireRole_: (tok, roles) => { const u = USERS[tok]; if (!u) throw new Error('SESSION'); if (roles.indexOf(u.Role) < 0) throw new Error('Your role (' + u.Role + ') is not allowed to do this.'); return u; },
  savePhoto_: ph => ph.data === 'BROKEN' ? '' : 'https://drive.google.com/file/d/F' + (++photosSaved) + '/view',
  refreshItemFigures_: () => {}, bumpIfDirty_: () => {}
});
tab('Users').push(...Object.values(USERS).map((u, i) => Object.assign({ __row: i + 2 }, u)));
tab('INV_TONK').push(
  { __row: 2, Item_Code: 'ITM-0001', Item_Name: 'Tyre 10.00-20', Part_Number: 'TY20', Unit: 'NOS', Section: 'Plant', Active: 'TRUE', Initial_Stock: 40 },
  { __row: 3, Item_Code: 'ITM-0002', Item_Name: 'Battery 150AH', Part_Number: 'B150', Unit: 'NOS', Section: 'Plant', Active: 'TRUE', Initial_Stock: 10 },
  { __row: 4, Item_Code: 'ITM-0003', Item_Name: 'Old part', Part_Number: '', Unit: 'NOS', Section: '', Active: 'FALSE', Initial_Stock: 0 });
tab('INV_NEWAI').push({ __row: 2, Item_Code: 'ITM-0001', Item_Name: 'Tyre 10.00-20', Part_Number: 'TY20', Unit: 'NOS', Section: '', Active: 'TRUE', Initial_Stock: 9 });

const call = (fn, tok, p) => { try { return ctx[fn](tok, p); } catch (e) { return { error: e.message }; } };
const L = (type, q, d, extra) => tab('Stock_Logs').push(Object.assign({ Transaction_ID: 'TXN-' + (++seq), Product_Name: 'Tyre 10.00-20', Quantity: q,
  Transaction_Type: type, Site: 'TONK', Timestamp: d, Moves_Stock: 'Y' }, extra || {}));
const view = (tok, p) => call('scrapView_', tok, Object.assign({ site: 'TONK' }, p));
const tyre = v => (v.items || []).find(i => i.code === 'ITM-0001');
const SELL = (tok, p) => call('scrapSell_', tok, Object.assign({ site: 'TONK', code: 'ITM-0001', qty: 4, kg: 120, amount: 3000, date: '2026-11-27', soldTo: 'Shiv Scrap', remarks: 'weighbridge 120 kg', photos: [{ data: 'AAA', name: 'slip.jpg' }] }, p));

// ── who may look, who may change
t('a requester and a coordinator cannot open Scrap', /not allowed/.test(view('user').error) && /not allowed/.test(view('pc').error));
t('store, purchase, stock manager and admin can open it', ['store', 'purch', 'sm', 'admin'].every(k => !view(k).error));
t('the TONK store only ever sees TONK', view('store', { site: 'NEWAI' }).site === 'TONK' && view('store').sites.join() === 'TONK');
t('purchase can switch sites', view('purch', { site: 'NEWAI' }).site === 'NEWAI' && view('purch').sites.length === 4);
t('only purchase and admin get the Sell button', view('purch').canSell && view('admin').canSell && !view('store').canSell && !view('sm').canSell);
t('empty list: nothing to show, the stock items to pick from', view('store').items.length === 0 && view('store').pick.map(i => i.code).sort().join() === 'ITM-0001,ITM-0002');

// ── put an item on the list
t('an item not on the stock list (or switched off) is refused', /Pick the item/.test(call('scrapAddItem_', 'store', { site: 'TONK', code: 'ITM-9999' }).error)
  && /Pick the item/.test(call('scrapAddItem_', 'store', { site: 'TONK', code: 'ITM-0003' }).error));
t('the TONK store cannot add to NEWAI', /You look after TONK/.test(call('scrapAddItem_', 'store', { site: 'NEWAI', code: 'ITM-0001' }).error));
t('a requester cannot add', /not allowed/.test(call('scrapAddItem_', 'user', { site: 'TONK', code: 'ITM-0001' }).error));
t('old scrap below 0 is refused', /0 or more/.test(call('scrapAddItem_', 'store', { site: 'TONK', code: 'ITM-0001', opening: -1 }).error));
const add = call('scrapAddItem_', 'store', { site: 'TONK', code: 'ITM-0001', opening: 2, remarks: 'old tyres to the dealer' });
t('the store puts Tyre on the list with 2 old tyres', add.ok && tab('Scrap_Items').length === 1 && tab('Scrap_Items')[0].Opening_Scrap === 2 && tab('Scrap_Items')[0].Added_By === 'Deepak');
t('the same item twice is refused', /already on the TONK scrap list/.test(call('scrapAddItem_', 'purch', { site: 'TONK', code: 'ITM-0001' }).error));
t('once on the list it is no longer offered to add', view('store').pick.map(i => i.code).join() === 'ITM-0002');

// tracking started 25 Oct for this test
tab('Scrap_Items')[0].Tracked_From = new Date(2026, 9, 25, 10, 0, 0);
L('ISSUED', -4, new Date(2026, 9, 20, 11, 0));                 // before it was on the list: no
L('ISSUED', -1, new Date(2026, 9, 28, 11, 0));                 // Oct
L('ISSUED', -3, new Date(2026, 10, 5, 11, 0));                 // Nov
L('TAKEN_BY_REQUESTER', -1, new Date(2026, 10, 10, 9, 0));
L('RETURNED_TO_STOCK', 1, new Date(2026, 10, 11, 9, 0));
L('MANUAL_OUT', -2, new Date(2026, 10, 12, 12, 0));
L('MANUAL_OUT_UNDO', 2, new Date(2026, 10, 12, 12, 0));
L('TRANSFER_OUT', -5, new Date(2026, 10, 13, 12, 0));          // a transfer is not use
L('RECEIVED_AT_PLANT', 6, new Date(2026, 10, 14, 12, 0));      // goods coming in are not scrap
L('ISSUED', -7, new Date(2026, 10, 15, 12, 0), { Product_Name: 'Battery 150AH' });   // not on the list
L('ISSUED', -9, new Date(2026, 10, 16, 12, 0), { Site: 'NEWAI' });                   // other site

const nov = tyre(view('store'));
t('November: start 3 (2 old + 1 Oct issue), issued 3 (3 + 1 − 1 + 2 − 2), sold 0, end 6',
  nov && nov.start === 3 && nov.added === 3 && nov.sold === 0 && nov.end === 6 && nov.now === 6, JSON.stringify(nov));
const oct = tyre(view('store', { month: '2026-10' }));
t('October: start 0, added 3 (2 old + 1 issue), end 3; the 20 Oct issue (before the list) does not count',
  oct && oct.start === 0 && oct.added === 3 && oct.opening === 2 && oct.end === 3 && oct.now === 6);
t('the totals: 6 waiting on 1 item, 3 added in November', (() => { const v = view('purch'); return v.totals.waiting === 6 && v.totals.waitingItems === 1 && v.totals.added === 3; })());
t('NEWAI has its own (empty) scrap list', view('purch', { site: 'NEWAI' }).items.length === 0);

// ── sell
t('the store cannot sell', /not allowed/.test(SELL('store').error));
t('more than is waiting is refused', /Only 6 NOS .* waiting/.test(SELL('purch', { qty: 7 }).error));
t('0 qty, 0 kg, 0 amount refused', /quantity sold/.test(SELL('purch', { qty: 0 }).error) && /weight in kg/.test(SELL('purch', { kg: 0 }).error) && /amount received/.test(SELL('purch', { amount: '' }).error));
t('a future or impossible date is refused', /future/.test(SELL('purch', { date: '2026-11-29' }).error) && /not a real date/.test(SELL('purch', { date: '2026-02-30' }).error) && /date it was sold/.test(SELL('purch', { date: '' }).error));
t('an item not on the scrap list is refused', /not on the TONK scrap list/.test(SELL('purch', { code: 'ITM-0002' }).error));
const s1 = SELL('purch', { photos: [{ data: 'AAA', name: 'slip.jpg' }, { data: 'BBB' }, { data: 'BROKEN' }] });
t('purchase sells 4 tyres: 120 kg for ₹3000, 2 of 3 photos saved', s1.ok && s1.id === 'SCS-0001' && s1.left === 2 && s1.photos === 2 && s1.photosAsked === 3);
const row = tab('Scrap_Sales')[0];
t('the sale row has everything', row.Qty_Sold === 4 && row.Total_Kg === 120 && row.Total_Amount === 3000 && row.Sold_To === 'Shiv Scrap' && row.Status === 'SOLD'
  && row.Entered_By === 'Vinod' && row.Photo_URLs.split('\n').length === 2 && row.Sale_Date.getDate() === 27 && row.Item_Name === 'Tyre 10.00-20');
const v2 = view('purch');
t('after the sale: sold 4 this month, 2 waiting; ₹3000, 120 kg, ₹25/kg', tyre(v2).sold === 4 && tyre(v2).now === 2 && tyre(v2).end === 2 && tyre(v2).soldKg === 120
  && v2.totals.amount === 3000 && v2.totals.kg === 120 && v2.sales.length === 1 && v2.sales[0].perKg === 25 && v2.sales[0].photos.length === 2);
t('only 2 left: selling 3 more is refused', /Only 2 NOS/.test(SELL('purch', { qty: 3 }).error));
t('the sale is in November, not October', view('purch', { month: '2026-10' }).sales.length === 0 && tyre(view('purch', { month: '2026-10' })).sold === 0);
t('who may cancel: the purchaser who entered it or an admin', view('purch').sales[0].canCancel && !view('purch2').sales[0].canCancel && view('admin').sales[0].canCancel);

// ── cancel
t('another purchaser cannot cancel it', /Only Vinod or an administrator/.test(call('scrapCancelSale_', 'purch2', { id: 'SCS-0001', reason: 'x' }).error));
t('a reason is needed', /Say why/.test(call('scrapCancelSale_', 'purch', { id: 'SCS-0001', reason: ' ' }).error));
t('cancelled: the 4 are waiting again, the sale stays as cancelled', call('scrapCancelSale_', 'purch', { id: 'SCS-0001', reason: 'wrong weight' }).ok
  && tyre(view('purch')).now === 6 && tyre(view('purch')).sold === 0 && view('purch').sales[0].cancelled && view('purch').sales[0].cancelReason === 'wrong weight' && view('purch').totals.amount === 0);
t('cancelling twice is refused', /already cancelled/.test(call('scrapCancelSale_', 'admin', { id: 'SCS-0001', reason: 'x' }).error));
t('admin re-enters it: next number SCS-0002', SELL('admin', { qty: 4, kg: 118 }).id === 'SCS-0002' && tyre(view('purch')).now === 2);

// ── take it off the list
t('another storekeeper / purchase cannot take it off; the one who put it on can', !view('store2').items[0].canStop && view('store').items[0].canStop && view('admin').items[0].canStop
  && /Only Deepak or an administrator/.test(call('scrapStopItem_', 'store2', { site: 'TONK', code: 'ITM-0001' }).error));
t('taken off', call('scrapStopItem_', 'store', { site: 'TONK', code: 'ITM-0001', reason: 'no longer sold' }).ok && tab('Scrap_Items')[0].Active === 'FALSE');
L('ISSUED', -5, new Date(2026, 10, 28, 15, 0));                // after it came off: no
const off = tyre(view('purch'));
t('off the list: new issues no longer add, the 2 waiting can still be sold', off && !off.active && off.now === 2 && !off.canStop && view('purch').canSell);
t('it can be put on again (new row, from now) — the 28 Nov 15:00 issue counts again', (() => {
  const r = call('scrapAddItem_', 'store', { site: 'TONK', code: 'ITM-0001' });
  tab('Scrap_Items')[1].Tracked_From = new Date(2026, 10, 28, 14, 0);
  const x = tyre(view('purch'));
  return r.ok && tab('Scrap_Items').length === 2 && x.active && x.now === 7; })());

// ── an item renamed in the stock list keeps its scrap
tab('INV_TONK')[1].Item_Name = 'Battery 150 AH (Exide)';
call('scrapAddItem_', 'sm', { site: 'TONK', code: 'ITM-0002' });
tab('Scrap_Items')[2].Item_Name = 'Battery 150AH';
tab('Scrap_Items')[2].Tracked_From = new Date(2026, 10, 1);
L('ISSUED', -1, new Date(2026, 10, 20, 12, 0), { Product_Name: 'Battery 150 AH (Exide)' });
t('the stock manager adds Battery; issues under the old and the new name both count', (() => { const b = view('sm').items.find(i => i.code === 'ITM-0002'); return b && b.now === 8 && b.name === 'Battery 150 AH (Exide)'; })());

// ── the page, the sheet, the language
const page = fs.readFileSync(path.join(DIR, 'Scripts.html'), 'utf8'), lang = fs.readFileSync(path.join(DIR, 'Lang.html'), 'utf8'),
  api = fs.readFileSync(path.join(DIR, '08_Api.js'), 'utf8'), css = fs.readFileSync(path.join(DIR, 'Styles.html'), 'utf8');
t('tabs Scrap_Items / Scrap_Sales in the schema', ctx.SH.SCRAP_ITEMS === 'Scrap_Items' && ctx.SH.SCRAP_SALES === 'Scrap_Sales'
  && ctx.SCHEMA.Scrap_Sales.join().indexOf('Qty_Sold,Total_Kg,Total_Amount,Sold_To,Sale_Date') >= 0 && ctx.SCHEMA.Scrap_Sales.indexOf('Photo_URLs') >= 0);
t('api routes', ['scrapView\'   : return scrapView_', 'scrapAdd\'    : return scrapAddItem_', 'scrapStop\'   : return scrapStopItem_',
  'scrapSell\'   : return scrapSell_', 'scrapCancel\' : return scrapCancelSale_'].every(x => api.indexOf("case '" + x) >= 0));
t('menu: Scrap for store, purchase, stock manager and admin', (page.match(/\{ id:'scrap',\s+label:'Scrap',\s+icon:ICON\.scrap \}/g) || []).length === 4
  && /case 'scrap':\s+return viewScrap\(\);/.test(page) && /if \(view === 'scrap'\) wireScrap\(root\);/.test(page) && /scrapView:1/.test(page));
t('sell form: qty, date, kg, amount, buyer, 3 photos', ['ssQty', 'ssDate', 'ssKg', 'ssAmt', 'ssTo', "photoField('scr1'", "photoField('scr3'", "api('scrapSell'"].every(x => page.indexOf(x) >= 0));
t('phone: item cards one per row, sales become cards', /@media\(max-width:640px\)\{\n  \.scrap-grid\{grid-template-columns:1fr\}/.test(css) && /table\.scrap-sales td::before\{content:attr\(data-l\)/.test(css));
t('Hindi for the new screen', ['Scrap', 'Sell scrap', 'Add item to scrap', 'Total kg *', 'Total amount (₹) *', 'Qty sold', 'Waiting to be sold', 'Cancel this sale?'].every(k => lang.indexOf("'" + k + "':") >= 0));

console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
