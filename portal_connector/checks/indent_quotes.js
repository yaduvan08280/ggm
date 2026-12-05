// Purchase & Stock: while an indent waits for admin approval the purchase team may edit its
// quotations (prices, add / remove vendors); approving locks it, and an approval of a quote
// that changed under the admin's eyes is refused.
const vm = require('vm'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', '..', 'indent_flow');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };

const QUOTES = [], HIST = [], VENDORS = [{ Vendor_ID: 'V1', Vendor_Name: 'Shree Traders' }, { Vendor_ID: 'V2', Vendor_Name: 'Om Steel' }];
const IND = { __row: 2, Indent_ID: 'IND-7', Current_Stage: 'ADMIN_APPROVAL', Status: 'PENDING_APPROVAL', Purchase_Mode: 'COMPETITIVE', Quantity: '10', Site: 'TONK' };
let advanced = null;
const q = (n, vendor, amt, st) => ({ Quotation_ID: 'IND-7-Q' + n + '-ab', Indent_ID: 'IND-7', Vendor_ID: '', Vendor_Name: vendor, Brand: '', Price_Per_Unit: 0,
  Quantity: '10', Total_Amount: amt, Delivery_Days: '', Remarks: '', Status: st || 'PENDING', Created_By: 'Vinod', Created_At: 't0', Decided_By: '', Decided_At: '' });
QUOTES.push(q(1, 'Shree Traders', 5000), q(2, 'Om Steel', 5400));
QUOTES.forEach((x, i) => { x.__row = i + 2; });
const USERS = { purch: { User_ID: 'U2', Name: 'Vinod', Role: 'PURCHASE' }, admin: { User_ID: 'U1', Name: 'Nakul', Role: 'ADMIN' }, store: { User_ID: 'U3', Name: 'Deepak', Role: 'STORE' } };
let uid = 0;
const ctx = vm.createContext({ console, JSON, String, Number, Object, Array, Math, Date, Error, RegExp,
  SH: { QUOTES: 'Quotations', VENDORS: 'Vendors', INDENTS: 'Indents' }, STATUS: { APPROVED: 'APPROVED', PENDING_APPROVAL: 'PENDING_APPROVAL' },
  requireStageRole_: (tok, st) => { const u = USERS[tok]; if (!u) throw new Error('SESSION'); if (u.Role !== 'ADMIN' && !(st === 'PURCHASE_MODE' && u.Role === 'PURCHASE')) throw new Error('Your role (' + u.Role + ') does not work this step'); return u; },
  withLock_: fn => fn(), getIndentOrThrow_: () => IND, assertStage_: (i, k) => { if (i.Current_Stage !== k) throw new Error('not at ' + k); },
  getSetting_: k => k === 'MAX_QUOTES' ? '3' : '', num_: (v, d) => { const n = Number(v); return isFinite(n) && String(v).trim() !== '' ? n : d; },
  safeStr_: v => v == null ? '' : String(v).trim(), uuid_: () => 'uuid' + (++uid) + 'xxxx', now_: () => 'T',
  readWhere_: (sh, f) => sh === 'Quotations' ? QUOTES.filter(f) : [],
  update_: (sh, row, patch) => { if (sh === 'Quotations') Object.assign(QUOTES.find(x => x.__row === row), patch); else if (sh === 'Indents') Object.assign(IND, patch); },
  insertMany_: (sh, objs) => { objs.forEach(o => { o.__row = QUOTES.length + 2; QUOTES.push(o); }); return objs; },
  insert_: (sh, o) => { if (sh === 'Vendors') VENDORS.push(o); return o; },
  findBy_: (sh, col, val) => sh === 'Vendors' ? VENDORS.find(v => String(v[col]).toLowerCase() === String(val).toLowerCase()) || null : (sh === 'Indents' ? IND : null),
  logHistory_: function () { HIST.push([...arguments]); },
  advance_: (ind, from, to, actor, st, patch) => { advanced = { to, patch }; IND.Current_Stage = to; IND.Status = st; },
  notify_: () => {} });
vm.runInContext(fs.readFileSync(path.join(DIR, '04_Indents.js'), 'utf8'), ctx);
// resolveVendor_ may create a vendor; keep it simple and predictable here (logHistory_ / advance_ live in
// 04_Indents.js too and would write the real sheets, so they are replaced after loading)
vm.runInContext(`logHistory_ = function () { HIST.push(Array.prototype.slice.call(arguments)); };
  advance_ = function (ind, from, to, actor, st, patch) { ADV.to = to; IND.Current_Stage = to; IND.Status = st; };
  notify_ = function () {};`, Object.assign(ctx, { HIST, IND, ADV: (advanced = {}) }));
vm.runInContext(`resolveVendor_ = function (id, name) { name = safeStr_(name); if (!name) return '';
  var v = findBy_(SH.VENDORS, 'Vendor_Name', name); if (!v) insert_(SH.VENDORS, { Vendor_ID: 'V' + (VENDORS_N++), Vendor_Name: name }); return name; };`,
  Object.assign(ctx, { VENDORS_N: 10 }));
const E = (tok, quotes) => { try { return vm.runInContext(`editQuotes_(${JSON.stringify(tok)}, ${JSON.stringify({ indentId: 'IND-7', quotes })})`, ctx); } catch (e) { return { error: e.message }; } };
const A = (tok, p) => { try { return vm.runInContext(`adminDecision_(${JSON.stringify(tok)}, ${JSON.stringify(Object.assign({ indentId: 'IND-7', decision: 'APPROVE' }, p))})`, ctx); } catch (e) { return { error: e.message }; } };
const pending = () => QUOTES.filter(x => x.Status === 'PENDING');

t('a storekeeper cannot edit quotations', /does not work/.test(E('store', [{ id: 'IND-7-Q1-ab', vendorName: 'Shree Traders', totalAmount: 1 }]).error));
t('at least one quotation, at most MAX_QUOTES (3 here)', /at least one/.test(E('purch', []).error)
  && /At most 3/.test(E('purch', [1, 2, 3, 4].map(i => ({ vendorName: 'V' + i, totalAmount: 10 }))).error));
t('each needs a vendor and a total', /has no vendor/.test(E('purch', [{ totalAmount: 5 }]).error) && /needs a total/.test(E('purch', [{ vendorName: 'X', totalAmount: 0 }]).error));
t('an unknown / already decided quotation id is refused', /already decided or removed/.test(E('purch', [{ id: 'IND-7-Q9-zz', vendorName: 'X', totalAmount: 5 }]).error));
t('nothing written when nothing changed', E('purch', [{ id: 'IND-7-Q1-ab', vendorName: 'Shree Traders', totalAmount: 5000, quantity: '10' }, { id: 'IND-7-Q2-ab', vendorName: 'Om Steel', totalAmount: 5400, quantity: '10' }]).changed === 0 && HIST.length === 0);

const r1 = E('purch', [
  { id: 'IND-7-Q1-ab', vendorName: 'Shree Traders', totalAmount: 4800, quantity: '10', deliveryDays: '3' },
  { id: 'IND-7-Q2-ab', vendorName: 'Om Steel', totalAmount: 5400, quantity: '10' },
  { vendorName: 'Raj Hardware', totalAmount: 4950, brand: 'Tata' }]);
t('price changed in place (same Quotation_ID), a new vendor added', r1.changed === 2 && QUOTES[0].Total_Amount === 4800 && QUOTES[0].Quotation_ID === 'IND-7-Q1-ab'
  && QUOTES[0].Delivery_Days === '3' && pending().length === 3 && pending()[2].Vendor_Name === 'Raj Hardware' && /^IND-7-Q3-/.test(pending()[2].Quotation_ID) && pending()[2].Brand === 'Tata');
t('history says what changed; the indent stays waiting for approval', /Shree Traders 5000 → 4800; added Raj Hardware 4950/.test(HIST[0][2]) && IND.Current_Stage === 'ADMIN_APPROVAL' && !advanced.to);

const r2 = E('purch', [{ id: 'IND-7-Q1-ab', vendorName: 'Shree Traders', totalAmount: 4800, quantity: '10', deliveryDays: '3' },
  { id: pending()[2].Quotation_ID, vendorName: 'Raj Hardware', totalAmount: 4950, brand: 'Tata', quantity: '10' }]);
t('a vendor left out is withdrawn (SUPERSEDED), not deleted', r2.changed === 1 && QUOTES[1].Status === 'SUPERSEDED' && /withdrawn/.test(QUOTES[1].Decided_By) && pending().length === 2);

// the admin had the screen open on the old Shree Traders price
t('approving a quote whose price changed meanwhile is refused', /was just changed to 4800/.test(A('admin', { quotationId: 'IND-7-Q1-ab', expectAmount: 5000 }).error) && IND.Current_Stage === 'ADMIN_APPROVAL');
t('approving a quote that was removed meanwhile is refused (no silent pick of another)', /just changed these quotations/.test(A('admin', { quotationId: 'IND-7-Q2-ab', expectAmount: 5400 }).error));
const ap = A('admin', { quotationId: 'IND-7-Q1-ab', expectAmount: 4800 });
t('approving with the amount on screen works; the others are rejected', ap.vendor === 'Shree Traders' && QUOTES[0].Status === 'APPROVED' && pending().length === 0 && advanced && advanced.to === 'SET_ETA');
t('after approval editing is locked', /no longer waiting for approval/.test(E('purch', [{ id: 'IND-7-Q1-ab', vendorName: 'Shree Traders', totalAmount: 1 }]).error));

// direct purchase over the limit: one vendor only
IND.Current_Stage = 'ADMIN_APPROVAL'; IND.Purchase_Mode = 'DIRECT';
t('a direct purchase waiting for approval keeps exactly one vendor', /exactly one vendor/.test(E('purch', [{ vendorName: 'A', totalAmount: 1 }, { vendorName: 'B', totalAmount: 2 }]).error));

const views = fs.readFileSync(path.join(DIR, '05_Views.js'), 'utf8'), api = fs.readFileSync(path.join(DIR, '08_Api.js'), 'utf8'), page = fs.readFileSync(path.join(DIR, 'Scripts.html'), 'utf8');
t('api route + indent view tells the page who may edit', /case 'editQuotes'\s*: return editQuotes_\(token, p\);/.test(api) && /o\.canEditQuotes = String\(ind\.Current_Stage\) === 'ADMIN_APPROVAL'/.test(views));
t('page: edit card for the purchase team, form saves through editQuotes, approval sends the amount seen',
  /i\.canEditQuotes && !i\.canAct \? quoteEditCard\(d\)/.test(page) && /api\('editQuotes', \{ indentId: d\.indent\.id, quotes: quotes \}\)/.test(page) && /expectAmount: seen \? seen\.totalAmount : ''/.test(page));

// ── sent back = "edit these": the purchase form opens with the quotations that came back
t('view: a sent-back indent carries the last batch of sent-back quotes and the admin reason',
  /o\.sentBack = \{ by: safeStr_\(batch\[0\]\.Decided_By\)/.test(views) && /String\(l\.Action\) === 'Sent back to purchase'/.test(views) && /reason: log \? safeStr_\(log\.Notes\) : ''/.test(views));
t('page: purchase form shows the reason and starts from the sent-back quotes (not blank rows); rows can be removed',
  /id="sentBackNote"/.test(page) && /if \(back\.length\) back\.slice\(0, MAXQ\)\.forEach\(addRow\); else \{ addRow\(\); addRow\(\); \}/.test(page)
  && /data-qrm="1"/.test(page) && /q = \(q && q\.vendor !== undefined\) \? q : \{\};/.test(page));
t('send-back still moves the indent back to purchase (marks the quotes SENT_BACK)', /Status: 'SENT_BACK', Decided_By: actor\.Name, Decided_At: t/.test(fs.readFileSync(path.join(DIR, '04_Indents.js'), 'utf8')));

console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
