// Purchase & Stock: the item name of an indent for something nobody keeps can be corrected by
// the store (Store Verification) AND, since 24 Nov 2026, by purchase (Purchase / Quotations).
// The stock must land under the corrected name: the store's waiting "add it to the item list"
// request is renamed with the indent (or closed when the new name is already listed), and goods
// received later are booked under the new name.
const vm = require('vm'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', '..', 'indent_flow');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };

const DB = {};
const tab = n => (DB[n] = DB[n] || []);
const USERS = {
  store: { User_ID: 'U3', Name: 'Deepak', Role: 'STORE', Site: 'TONK' },
  store2: { User_ID: 'U4', Name: 'Ravi', Role: 'STORE', Site: 'NEWAI' },
  purch: { User_ID: 'U2', Name: 'Vinod', Role: 'PURCHASE', Site: 'ALL' },
  admin: { User_ID: 'U1', Name: 'Nakul', Role: 'ADMIN', Site: 'ALL' },
  user: { User_ID: 'U9', Name: 'Fitter', Role: 'USER', Site: 'TONK' }
};
const ctx = vm.createContext({ console, JSON, String, Number, Object, Array, Math, Date, Error, RegExp, isFinite, parseInt, parseFloat });
for (const f of ['00_Config.js', '02_Lib.js', '10_Sites.js', '11_Inventory.js', '04_Indents.js']) {
  try { vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx); } catch (e) { console.log('FAIL loading ' + f + ': ' + e.message); bad++; }
}
let seq = 0;
Object.assign(ctx, {
  DB, USERS, HIST: [], NOTES: [], _MEMO: {},
  readAll_: n => tab(n), readWhere_: (n, f) => tab(n).filter(f),
  findBy_: (n, col, v) => tab(n).find(r => String(r[col]) === String(v)) || null,
  update_: (n, row, patch) => Object.assign(tab(n).find(r => r.__row === row), patch),
  insert_: (n, o) => { o.__row = tab(n).length + 2; tab(n).push(o); return o; },
  nextId_: (n, f, prefix) => prefix + '-' + String(tab(n).length + 1).padStart(4, '0'),
  now_: () => 'NOW', uuid_: () => 'uuid' + (++seq) + 'abcdefgh', iso_: v => String(v || ''), toDate_: v => v,
  safeStr_: v => v == null ? '' : String(v).trim(),
  num_: (v, d) => { const n = Number(v); return v !== '' && v != null && isFinite(n) ? n : d; },
  truthy_: v => v === true || /^(true|yes|y|1)$/i.test(String(v)),
  getSetting_: () => '', withLock_: fn => fn(),
  requireAuth_: tok => { const u = USERS[tok]; if (!u) throw new Error('SESSION'); return u; },
  requireRole_: (tok, roles) => { const u = USERS[tok]; if (roles.indexOf(u.Role) < 0) throw new Error('Your role (' + u.Role + ') is not allowed to do this.'); return u; },
  requireStageRole_: (tok, st) => { const u = USERS[tok]; if (!u) throw new Error('SESSION');
    const owner = { STORE_VERIFY: 'STORE', PURCHASE_MODE: 'PURCHASE', RECEIVE_CHECK: 'STORE' }[st];
    if (u.Role !== 'ADMIN' && u.Role !== owner) throw new Error('Your role (' + u.Role + ') does not work the "' + st + '" step.'); return u; },
  getIndentOrThrow_: id => { const r = tab('Indents').find(x => x.Indent_ID === id); if (!r) throw new Error('Indent ' + id + ' not found.'); return r; },
  notify_: () => {}, landTransfersWaitingOn_: () => [], returnTransfersWaitingOn_: () => [],
  refreshItemFigures_: () => {}, invSheet_: s => 'INV_' + String(s).toUpperCase(), sectionsFor_: () => ['Plant'], memoClear_: () => {}
});
vm.runInContext(`logHistory_ = function () { HIST.push(Array.prototype.slice.call(arguments)); };`, ctx);

// The TONK list keeps a conveyor motor; nothing else.
tab('INV_TONK').push({ __row: 2, Item_Code: 'ITM-0001', Item_Name: 'Conveyor motor 1.5 kW', Part_Number: 'CM-15', Unit: 'NOS',
  Section: 'Plant', Active: 'TRUE', Initial_Stock: 2 });
const indent = (id, name, stage, extra) => ctx.insert_('Indents', Object.assign({ Indent_ID: id, Site: 'TONK', Part_Name: name, Part_Number: '',
  Unit: 'PCS', Quantity: '4', Current_Stage: stage, Status: 'OPEN' }, extra || {}));
const R = (tok, p) => { try { return ctx.relabelIndentItem_(tok, p); } catch (e) { return { error: e.message }; } };
const ind = id => tab('Indents').find(x => x.Indent_ID === id);
const req = id => tab('Item_Requests').find(x => x.Request_ID === id);
const stockOf = name => { ctx.clearLedgerCache_(); const r = ctx.findItem_('TONK', name, ''); return r ? ctx.derivedStockOf_('TONK', r) : null; };

// ── 1. purchase can correct an unlisted item's name, store-side rules still hold
indent('IND-1', 'gear oil 90', 'PURCHASE_MODE');
t('a requester cannot rename', /does not work/.test(R('user', { indentId: 'IND-1', name: 'X' }).error));
t('a storekeeper cannot rename once it is at purchase', /does not work/.test(R('store', { indentId: 'IND-1', name: 'X' }).error));
const r1 = R('purch', { indentId: 'IND-1', name: 'Gear oil EP 90 (20 L)', partNumber: 'GO-90', remarks: 'supplier name' });
t('purchase renames at Purchase / Quotations', r1.changed === true && ind('IND-1').Part_Name === 'Gear oil EP 90 (20 L)' && ind('IND-1').Part_Number === 'GO-90' && !r1.listed);
const h1 = ctx.HIST[ctx.HIST.length - 1];
t('history records it under the purchase step', h1[1] === 'PURCHASE_MODE' && h1[3] === 'PURCHASE' && /renamed from "gear oil 90" to "Gear oil EP 90 \(20 L\)"/.test(h1[2]) && h1[8] === 'supplier name');
t('an empty name is refused', /needs a name/.test(R('purch', { indentId: 'IND-1', name: ' ' }).error));

// ── 2. past purchase the name is locked
indent('IND-2', 'something', 'SET_ETA');
t('past purchase it cannot be renamed by anyone', /only be corrected at Store Verification or at Purchase/.test(R('purch', { indentId: 'IND-2', name: 'Y' }).error)
  && /only be corrected/.test(R('admin', { indentId: 'IND-2', name: 'Y' }).error));
indent('IND-2b', 'something', 'PURCHASE_MODE', { Status: 'CANCELLED' });
t('a cancelled indent cannot be renamed', /already CANCELLED/.test(R('purch', { indentId: 'IND-2b', name: 'Y' }).error));

// ── 3. a listed item is never renamed on an indent
indent('IND-3', 'Conveyor motor 1.5 kW', 'PURCHASE_MODE');
const r3 = R('purch', { indentId: 'IND-3', name: 'Motor' });
t('listed item: refused at purchase, told to ask the store', /already on the TONK item list/.test(r3.error) && /Ask the store to rename it under Stock/.test(r3.error) && ind('IND-3').Part_Name === 'Conveyor motor 1.5 kW');
indent('IND-3s', 'Conveyor motor 1.5 kW', 'STORE_VERIFY');
t('listed item: refused at store too', /Rename it under Stock/.test(R('store', { indentId: 'IND-3s', name: 'Motor' }).error));

// ── 4. store still can, and only for its own site
indent('IND-4', 'convayer moter', 'STORE_VERIFY');
t('another site\'s storekeeper is refused', /belongs to TONK/.test(R('store2', { indentId: 'IND-4', name: 'Z' }).error));
const r4 = R('store', { indentId: 'IND-4', name: 'Conveyor motor 1.5 kW' });
t('store renames to a listed item: indent becomes a listed-item indent (unit from the list)', r4.listed === true && ind('IND-4').Unit === 'NOS' && ctx.HIST[ctx.HIST.length - 1][3] === 'STORE');

// ── 5. the waiting "add it to the item list" request follows the rename → stock lands right
indent('IND-5', 'v belt b52', 'STORE_VERIFY');
const add = ctx.addInventoryItem_('store', { name: 'v belt b52', partNumber: 'B52', section: 'Plant', site: 'TONK', indentId: 'IND-5' });
t('store asks the admin to list the item (request waits)', add.pending === true && req(add.requestId).Status === 'PENDING' && req(add.requestId).Indent_ID === 'IND-5');
ind('IND-5').Current_Stage = 'PURCHASE_MODE';           // store forwarded it to purchase
const r5 = R('purch', { indentId: 'IND-5', name: 'V-Belt B-52 (Fenner)', partNumber: 'B52-F' });
const q5 = req(add.requestId), ch5 = JSON.parse(q5.Changes_JSON);
t('the waiting request is renamed with the indent', r5.request && r5.request.closed === false && q5.Status === 'PENDING'
  && q5.Item_Name === 'V-Belt B-52 (Fenner)' && q5.Part_Number === 'B52-F' && ch5.Item_Name === 'V-Belt B-52 (Fenner)' && ch5.Part_Number === 'B52-F' && ch5.Section === 'Plant');
t('history mentions the request', /item list request REQ-0001 renamed too/.test(ctx.HIST[ctx.HIST.length - 1][2]));
ctx.decideItemRequest_('admin', { requestId: add.requestId, decision: 'APPROVE' });
t('admin approves: the item is listed under the NEW name, not the old one', !!ctx.findItem_('TONK', 'V-Belt B-52 (Fenner)', '') && !tab('INV_TONK').some(r => /v belt b52/i.test(r.Item_Name)));
ind('IND-5').Current_Stage = 'RECEIVE_CHECK';
ctx.adjustStock_('TONK', 'IND-5', ind('IND-5').Part_Name, ind('IND-5').Part_Number, 4, 'RECEIVED_AT_PLANT', USERS.store, 'Received');
t('goods received are booked under the new name: stock shows 4', stockOf('V-Belt B-52 (Fenner)') === 4);

// ── 6. renamed to something already listed → the request is closed, no duplicate item
indent('IND-6', 'motor for conveyer', 'STORE_VERIFY');
const add6 = ctx.addInventoryItem_('store', { name: 'motor for conveyer', partNumber: 'MC-1', section: 'Plant', site: 'TONK', indentId: 'IND-6' });
ind('IND-6').Current_Stage = 'PURCHASE_MODE';
const before = stockOf('Conveyor motor 1.5 kW');
const r6 = R('purch', { indentId: 'IND-6', name: 'Conveyor motor 1.5 kW', partNumber: 'CM-15' });
t('renamed to a listed item: its request is closed as not needed', r6.listed && r6.request && r6.request.closed && req(add6.requestId).Status === 'REJECTED'
  && /already on the TONK list/.test(req(add6.requestId).Decision_Note) && /Vinod \(renamed on IND-6\)/.test(req(add6.requestId).Decided_By));
t('nothing left for the admin to approve by mistake', /already rejected/.test((() => { try { ctx.decideItemRequest_('admin', { requestId: add6.requestId, decision: 'APPROVE' }); return ''; } catch (e) { return e.message; } })()));
ctx.adjustStock_('TONK', 'IND-6', ind('IND-6').Part_Name, ind('IND-6').Part_Number, 3, 'RECEIVED_AT_PLANT', USERS.store, 'Received');
t('goods land on the existing shelf (2 + 0 + 3)', stockOf('Conveyor motor 1.5 kW') === before + 3);

// ── 7. renamed to a name another request is already waiting for → this one closed, the other kept
indent('IND-7a', 'grease lithium', 'STORE_VERIFY'); indent('IND-7', 'grees', 'STORE_VERIFY');
const a7 = ctx.addInventoryItem_('store', { name: 'Grease lithium EP2', partNumber: 'GR-2', section: 'Plant', site: 'TONK', indentId: 'IND-7a' });
const b7 = ctx.addInventoryItem_('store', { name: 'grees', partNumber: 'GR-X', section: 'Plant', site: 'TONK', indentId: 'IND-7' });
ind('IND-7').Current_Stage = 'PURCHASE_MODE';
const r7 = R('purch', { indentId: 'IND-7', name: 'Grease lithium EP2', partNumber: 'GR-2' });
t('duplicate waiting request: this one closed, the other still waiting', r7.request.closed && req(b7.requestId).Status === 'REJECTED'
  && /already waiting as REQ-/.test(req(b7.requestId).Decision_Note) && req(a7.requestId).Status === 'PENDING');

// ── 8. a ledger line already written for the indent under the old name is re-filed
indent('IND-8', 'pump seal', 'PURCHASE_MODE');
ctx.logStock_('TONK', 'IND-8', 'pump seal', '', 1, 'ADJUSTED', '', USERS.admin, 'test line', true);
ctx.logStock_('TONK', 'IND-9', 'pump seal', '', 5, 'ADJUSTED', '', USERS.admin, 'other indent', true);
const r8 = R('purch', { indentId: 'IND-8', name: 'Mechanical seal 32 mm' });
const lines = tab('Stock_Logs');
t('only this indent\'s old-name ledger lines move to the new name', r8.ledgerRows === 1
  && lines.find(l => l.Indent_ID === 'IND-8').Product_Name === 'Mechanical seal 32 mm' && lines.find(l => l.Indent_ID === 'IND-9').Product_Name === 'pump seal');

// ── 9. same name again = nothing written
const n = ctx.HIST.length;
t('no change → nothing written', R('purch', { indentId: 'IND-8', name: 'Mechanical seal 32 mm', partNumber: '' }).changed === false && ctx.HIST.length === n);

// ── 10. the page
const page = fs.readFileSync(path.join(DIR, 'Scripts.html'), 'utf8'), lang = fs.readFileSync(path.join(DIR, 'Lang.html'), 'utf8');
const pm = page.slice(page.indexOf("if (k === 'PURCHASE_MODE'){"), page.indexOf("if (k === 'ADMIN_APPROVAL'){"));
t('page: purchase panel shows "Correct the name" only for an unlisted item', /var unlisted = !\(i\.stockNow && i\.stockNow\.known\);/.test(pm) && /\(unlisted\s*\?[\s\S]*data-relabel=/.test(pm));
t('page: dialog wording for purchase; toast mentions the request', /ind\.currentStage === 'PURCHASE_MODE'/.test(page) && /the waiting item-list request was renamed too/.test(page));
t('Hindi for every new line', ['This item is not on the stock list. If the supplier knows it by another name, correct it before ordering.',
  'the waiting item-list request is no longer needed and was closed', 'the waiting item-list request was renamed too'].every(s => lang.indexOf("'" + s + "':") >= 0));

console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
