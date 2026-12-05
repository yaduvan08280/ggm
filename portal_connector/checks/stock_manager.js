// Purchase & Stock: role STOCK_MANAGER (24 Nov 2026). Records goods taken without an indent —
// item, quantity, the DAY it was taken and WHO took it. It is a MANUAL_OUT ledger line, so it takes
// the shelf down, shows in Goods Movement and the Item Ledger, counts as consumption, and can be
// undone (MANUAL_OUT_UNDO) without deleting anything.
process.env.TZ = 'Asia/Kolkata';
const vm = require('vm'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', '..', 'indent_flow');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };

const NOW = new Date(2026, 10, 24, 15, 30, 0);          // 24 Nov 2026 15:30 IST
const DB = {}, tab = n => (DB[n] = DB[n] || []);
const USERS = {
  sm: { User_ID: 'SM1', Name: 'Mahesh', Role: 'STOCK_MANAGER', Site: 'TONK', Active: 'TRUE' },
  sm2: { User_ID: 'SM2', Name: 'Suresh', Role: 'STOCK_MANAGER', Site: 'TONK', Active: 'TRUE' },
  smN: { User_ID: 'SM3', Name: 'Naresh', Role: 'STOCK_MANAGER', Site: 'NEWAI', Active: 'TRUE' },
  store: { User_ID: 'ST1', Name: 'Deepak', Role: 'STORE', Site: 'TONK', Active: 'TRUE' },
  purch: { User_ID: 'P1', Name: 'Vinod', Role: 'PURCHASE', Site: 'ALL', Active: 'TRUE' },
  user: { User_ID: 'U1', Name: 'Ramesh Fitter', Role: 'USER', Site: 'TONK', Active: 'TRUE' },
  admin: { User_ID: 'A1', Name: 'Nakul', Role: 'ADMIN', Site: 'ALL', Active: 'TRUE' },
  smAll: { User_ID: 'SM9', Name: 'Kamal', Role: 'STOCK_MANAGER', Site: 'ALL', Active: 'TRUE' },
  smBlank: { User_ID: 'SM8', Name: 'Hari', Role: 'STOCK_MANAGER', Site: '', Active: 'TRUE' }
};
const pad = n => String(n).padStart(2, '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const Utilities = { formatDate: (d, tz, f) => f.replace('yyyy', d.getFullYear()).replace('MMM', MON[d.getMonth()]).replace('MM', pad(d.getMonth() + 1))
  .replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds())).replace(/\byy\b/, String(d.getFullYear()).slice(2)) };
const ctx = vm.createContext({ console, JSON, String, Number, Object, Array, Math, Date, Error, RegExp, isFinite, isNaN, parseInt, parseFloat, Utilities });
for (const f of ['00_Config.js', '02_Lib.js', '03_Auth.js', '01_Setup.js', '10_Sites.js', '11_Inventory.js', '14_StockOut.js', '13_Portal.js']) {
  try { vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx); } catch (e) { console.log('FAIL loading ' + f + ': ' + e.message); bad++; }
}
let seq = 0;
Object.assign(ctx, {
  DB, _MEMO: {},
  readAll_: n => tab(n), readWhere_: (n, f) => tab(n).filter(f),
  findBy_: (n, col, v) => tab(n).find(r => String(r[col]) === String(v)) || null,
  update_: (n, row, patch) => Object.assign(tab(n).find(r => r.__row === row), patch),
  insert_: (n, o) => { o.__row = tab(n).length + 2; tab(n).push(o); return o; },
  now_: () => new Date(NOW), uuid_: () => ('u' + (++seq) + 'abcdefghij'), iso_: v => v instanceof Date ? v.toISOString() : String(v || ''),
  getSetting_: k => SETTINGS[k] || '', withLock_: fn => fn(), afterLock_: () => {}, memoClear_: () => {},
  requireAuth_: tok => { const u = USERS[tok]; if (!u) throw new Error('SESSION'); return u; },
  requireRole_: (tok, roles) => { const u = USERS[tok]; if (!u) throw new Error('SESSION'); if (roles.indexOf(u.Role) < 0) throw new Error('Your role (' + u.Role + ') is not allowed to do this.'); return u; },
  refreshItemFigures_: () => {}, bumpIfDirty_: () => {}
});
const SETTINGS = {};
tab('Users').push(...Object.values(USERS).map((u, i) => Object.assign({ __row: i + 2 }, u)), { __row: 20, User_ID: 'OLD', Name: 'Left Company', Role: 'USER', Site: 'TONK', Active: 'FALSE' });
tab('INV_TONK').push(
  { __row: 2, Item_Code: 'ITM-0001', Item_Name: 'V-Belt B-52', Part_Number: 'B52', Unit: 'NOS', Section: 'Plant', Active: 'TRUE', Initial_Stock: 10 },
  { __row: 3, Item_Code: 'ITM-0002', Item_Name: 'Grease EP2', Part_Number: 'GR2', Unit: 'KG', Section: 'Plant', Active: 'TRUE', Initial_Stock: 50 });
tab('INV_NEWAI').push({ __row: 2, Item_Code: 'ITM-0001', Item_Name: 'Bearing 6205', Part_Number: '6205', Unit: 'NOS', Section: '', Active: 'TRUE', Initial_Stock: 4 });

const call = (fn, tok, p) => { try { return ctx[fn](tok, p); } catch (e) { return { error: e.message }; } };
const OUT = (tok, p) => call('manualStockOut_', tok, Object.assign({ code: 'ITM-0001', qty: 2, date: '2026-11-20', takenBy: 'Ramesh Fitter', reason: 'breakdown at crusher' }, p));
const stock = (site, name) => { ctx.clearLedgerCache_(); const r = ctx.findItem_(site, name, ''); return ctx.derivedStockOf_(site, r); };
const lines = () => tab('Stock_Logs');

// ── role
t('STOCK_MANAGER is a role; its site is optional (a site, or blank / ALL = every site)', ctx.ROLES.indexOf('STOCK_MANAGER') >= 0 && !ctx.roleNeedsSite_('STOCK_MANAGER')
  && ctx.normaliseUserSite_('STOCK_MANAGER', 'tonk') === 'TONK' && ctx.normaliseUserSite_('STOCK_MANAGER', '') === 'ALL' && ctx.normaliseUserSite_('STOCK_MANAGER', 'ALL') === 'ALL'
  && /not one of the four sites/.test((() => { try { ctx.normaliseUserSite_('STOCK_MANAGER', 'JAIPUR'); return ''; } catch (e) { return e.message; } })()));
t('GGM Portal gets the new role and does not demand a site for it', (() => { const m = ctx.portalAdapter_().meta(); return m.roles.indexOf('STOCK_MANAGER') >= 0 && m.siteRoles.indexOf('STOCK_MANAGER') < 0; })());
t('the yearly site tidy-up keeps a stock manager on their site', (() => { const row = { __row: 99, User_ID: 'SMX', Role: 'STOCK_MANAGER', Site: 'TONK' }, row2 = { __row: 98, User_ID: 'SMY', Role: 'STOCK_MANAGER', Site: '' };
  tab('Users').push(row, row2); try { ctx.migrateToSites_(); } catch (e) {} tab('Users').splice(tab('Users').indexOf(row), 1); tab('Users').splice(tab('Users').indexOf(row2), 1);
  return row.Site === 'TONK' && row2.Site === 'ALL'; })());
t('the stock manager can open the stock screens', !call('itemLedger_', 'sm', {}).error && !call('stockHistory_', 'sm', {}).error && !call('reorderList_', 'sm', {}).error
  && call('listInventory_', 'sm', {}).canEdit === false);

// ── who may write
t('store, purchase and a requester cannot record a manual stock out', ['store', 'purch', 'user'].every(k => /not allowed/.test(OUT(k).error)));
t('a TONK stock manager cannot take NEWAI stock out', /You look after TONK/.test(OUT('sm', { site: 'NEWAI' }).error));
t('a TONK stock manager only ever sees TONK', call('stockOutMeta_', 'sm', { site: 'NEWAI' }).site === 'TONK');

// ── checks
t('0 or a non-number is refused', /more than 0/.test(OUT('sm', { qty: 0 }).error) && /more than 0/.test(OUT('sm', { qty: 'abc' }).error));
t('a future date is refused', /cannot be in the future/.test(OUT('sm', { date: '2026-11-25' }).error));
t('more than 31 days back is refused (setting)', /32 days ago/.test(OUT('sm', { date: '2026-10-23' }).error) && !OUT('sm', { date: '2026-10-24', qty: 1 }).error);
t('an impossible date is refused', /not a real date/.test(OUT('sm', { date: '2026-02-30' }).error) && /Enter the date/.test(OUT('sm', { date: '' }).error));
t('who took it is required', /who took/.test(OUT('sm', { takenBy: '  ' }).error));
t('an item not on the list is refused', /Pick the item/.test(OUT('sm', { code: 'ITM-9999' }).error));
t('more than the shelf holds is refused', /only 9 NOS/i.test(OUT('sm', { qty: 50 }).error));
lines().length = 0; ctx.clearLedgerCache_();

// ── a backdated stock out
const before = stock('TONK', 'V-Belt B-52');
const r1 = OUT('sm', {});
const L1 = lines()[0];
t('recorded: the shelf goes down by 2', r1.ok && stock('TONK', 'V-Belt B-52') === before - 2 && r1.balance === before - 2);
t('ledger line: MANUAL_OUT −2, dated the day taken (20 Nov), no indent', L1.Transaction_Type === 'MANUAL_OUT' && L1.Quantity === -2 && L1.Moves_Stock === 'Y'
  && L1.Timestamp.getFullYear() === 2026 && L1.Timestamp.getMonth() === 10 && L1.Timestamp.getDate() === 20 && L1.Indent_ID === '');
t('who took it, who wrote it, why and when it was written', L1.Issued_To === 'Ramesh Fitter' && L1.Actor_Name === 'Mahesh' && L1.Actor_ID === 'SM1'
  && L1.Remarks === 'Manual stock out: breakdown at crusher · written 24/11/2026 15:30 by Mahesh' && r1.txnId === L1.Transaction_ID);
const r2 = OUT('sm', { code: 'ITM-0002', qty: 5, date: '2026-11-24', takenBy: 'Contractor Raju', reason: '' });
t('dated today = the time it was written', lines()[1].Timestamp.getTime() === NOW.getTime() && lines()[1].Remarks === 'Manual stock out · written 24/11/2026 15:30 by Mahesh');

// ── Goods Movement and Item Ledger
const gm = ctx.stockHistory_('sm', { range: 'MONTH' });
const g1 = gm.rows.find(r => r.type === 'MANUAL_OUT' && r.item === 'V-Belt B-52');
t('Goods Movement shows it: out 2, issued to Ramesh Fitter, by Mahesh, on 20 Nov', g1 && g1.outQty === 2 && g1.issuedTo === 'Ramesh Fitter' && g1.byWhom === 'Mahesh'
  && g1.dayLabel === '20 Nov 26' && g1.moves === true && /breakdown at crusher/.test(g1.remarks) && gm.totalOut === 7);
const led = ctx.itemLedger_('sm', { code: 'ITM-0001', range: 'MONTH' });
t('Item Ledger shows it with the running balance', led.rows.length === 1 && led.rows[0].outQty === 2 && led.rows[0].issuedTo === 'Ramesh Fitter'
  && led.rows[0].balance === before - 2 && led.totalOut === 2 && led.closing === before - 2 && led.rows[0].type === 'MANUAL_OUT');
const gmToday = ctx.stockHistory_('sm', { range: 'CUSTOM', from: '2026-11-20', to: '2026-11-20' });
t('a date range on the day taken finds it', gmToday.rows.some(r => r.type === 'MANUAL_OUT' && r.item === 'V-Belt B-52'));

// ── consumption
const tb = DB['INV_TONK'];
ctx.updateConsumption(30);
const adc1 = tb[0].Avg_Daily_Consumption;
t('it counts as consumption (2 over 30 days)', adc1 === Math.round(2 / 30 * 100) / 100);

// ── undo
const u0 = call('undoManualStockOut_', 'sm2', { txnId: r1.txnId, reason: 'x' });
t('another stock manager cannot undo it', /Only Mahesh or an administrator/.test(u0.error));
t('a NEWAI stock manager cannot undo a TONK entry', /You look after NEWAI/.test(call('undoManualStockOut_', 'smN', { txnId: r1.txnId, reason: 'x' }).error));
t('a reason is required', /why it is being undone/.test(call('undoManualStockOut_', 'sm', { txnId: r1.txnId, reason: ' ' }).error));
const u1 = call('undoManualStockOut_', 'sm', { txnId: r1.txnId, reason: 'wrong item' });
const U = lines().find(l => l.Transaction_Type === 'MANUAL_OUT_UNDO');
t('undo puts it back, same day, both lines kept', u1.ok && stock('TONK', 'V-Belt B-52') === before && U.Quantity === 2 && U.Timestamp.getDate() === 20
  && /^Undo of TXN-/.test(U.Remarks) && U.Issued_To === 'Ramesh Fitter' && lines().filter(l => l.Transaction_Type === 'MANUAL_OUT').length === 2);
t('cannot be undone twice', /already undone/.test(call('undoManualStockOut_', 'admin', { txnId: r1.txnId, reason: 'again' }).error));
t('only a manual stock out can be undone', /not found/.test(call('undoManualStockOut_', 'admin', { txnId: 'TXN-nope', reason: 'r' }).error));
ctx.updateConsumption(30);
t('the undo takes it back off the consumption', tb[0].Avg_Daily_Consumption === 0);
const r3 = OUT('sm', { qty: 1 });
t('an admin can undo the stock manager\'s entry', call('undoManualStockOut_', 'admin', { txnId: r3.txnId, reason: 'checked' }).ok === true);

// ── the screen's data
const meta = ctx.stockOutMeta_('sm', {});
const vb = meta.items.find(i => i.code === 'ITM-0001');
t('items with what is on the shelf now', vb && vb.stock === before && meta.items.find(i => i.code === 'ITM-0002').stock === 45 && vb.unit === 'NOS');
t('"taken by" suggestions: active TONK people only', meta.people.indexOf('Ramesh Fitter') >= 0 && meta.people.indexOf('Deepak') >= 0
  && meta.people.indexOf('Left Company') < 0 && meta.people.indexOf('Naresh') < 0 && meta.people.indexOf('Vinod') < 0);
const rec = meta.recent;
t('recent list: newest day first, undone marked, own entries can be undone', rec.length === 3 && rec[0].item === 'Grease EP2' && rec[0].canUndo
  && rec.find(r => r.id === r1.txnId).undone && !rec.find(r => r.id === r1.txnId).canUndo && meta.today === '2026-11-24' && meta.maxDays === 31);
t('another stock manager sees them but cannot undo', ctx.stockOutMeta_('sm2', {}).recent.every(r => !r.canUndo));
SETTINGS.MANUAL_OUT_MAX_DAYS = '7';
t('the back-dating limit follows the setting', /at most 7 days back/.test(OUT('sm', { date: '2026-11-10', qty: 1 }).error));

// ── a stock manager with no site manages every site
SETTINGS.MANUAL_OUT_MAX_DAYS = '';
const mAll = ctx.stockOutMeta_('smAll', {});
t('no site: every site offered, starts on the first', mAll.sites.join() === 'TONK,NEWAI,SANWARIYA,KHAKHUNDA' && mAll.site === 'TONK');
t('no site: can switch to NEWAI and sees NEWAI items / people', (() => { const m = ctx.stockOutMeta_('smAll', { site: 'NEWAI' }); return m.site === 'NEWAI' && m.items.length === 1 && m.items[0].name === 'Bearing 6205' && m.people.indexOf('Naresh') >= 0; })());
const nb = stock('NEWAI', 'Bearing 6205');
const rA = OUT('smAll', { site: 'NEWAI', code: 'ITM-0001', qty: 1, date: '2026-11-22', takenBy: 'Naresh' });
t('no site: takes NEWAI stock out', rA.ok && stock('NEWAI', 'Bearing 6205') === nb - 1 && lines().slice(-1)[0].Site === 'NEWAI' && lines().slice(-1)[0].Actor_Name === 'Kamal');
t('no site: also TONK', OUT('smAll', { site: 'TONK', qty: 1 }).ok === true);
t('blank site works the same as All sites', OUT('smBlank', { site: 'NEWAI', code: 'ITM-0001', qty: 1, takenBy: 'X' }).ok === true
  && ctx.stockHistory_('smBlank', { site: 'NEWAI', range: 'MONTH' }).site === 'NEWAI' && ctx.itemLedger_('smBlank', { site: 'NEWAI' }).sites.length === 4);
t('no site: undoes their own NEWAI entry', call('undoManualStockOut_', 'smAll', { txnId: rA.txnId, reason: 'typo' }).ok === true && stock('NEWAI', 'Bearing 6205') === nb - 1);
t('no site: Goods Movement / Item Ledger open any site', ctx.stockHistory_('smAll', { site: 'KHAKHUNDA' }).site === 'KHAKHUNDA'
  && ctx.stockHistory_('smAll', {}).sites.length === 4 && ctx.itemLedger_('smAll', { site: 'NEWAI' }).site === 'NEWAI');
t('a TONK stock manager is still kept to TONK', ctx.stockOutMeta_('sm', {}).sites.join() === 'TONK' && /You look after TONK/.test(OUT('sm', { site: 'NEWAI' }).error));

// ── the page
const page = fs.readFileSync(path.join(DIR, 'Scripts.html'), 'utf8'), lang = fs.readFileSync(path.join(DIR, 'Lang.html'), 'utf8'), api = fs.readFileSync(path.join(DIR, '08_Api.js'), 'utf8');
t('api routes', /case 'stockOutMeta': return stockOutMeta_\(token, p\);/.test(api) && /case 'stockOut'\s*: return manualStockOut_\(token, p\);/.test(api) && /case 'stockOutUndo': return undoManualStockOut_\(token, p\);/.test(api));
t('page: stock manager menu, opens on Stock Out, admin has it too', /role === 'STOCK_MANAGER'\)\{[\s\S]{0,200}id:'stockout'/.test(page) && /if \(r === 'STOCK_MANAGER'\) return 'stockout';/.test(page)
  && /case 'stockout':\s*return viewStockOut\(\);/.test(page) && /id:'stockout',label:'Stock Out'/.test(page));
t('page: Users form offers the role with All sites or one site', /'USER','STOCK_MANAGER'\];/.test(page) && (page.match(/\['USER','STORE','STOCK_MANAGER'\]/g) || []).length === 2
  && /forRole === 'STOCK_MANAGER'\)\{[\s\S]{0,120}value="ALL"/.test(page) && /S\.user\.role === 'STOCK_MANAGER' && !!mySite\(\)/.test(page));
t('page: the reason shows under "manual" in both tables', (page.match(/manualNote\(r\)\)\+'<\/td>'/g) || []).length === 2 && /MANUAL_OUT\s*: 'Manual stock out'/.test(page));
t('Hindi for the new screen', ['STOCK_MANAGER', 'Stock Out', 'Take out of stock', 'Taken by *', 'Date it was taken *', 'Undo this stock out?', 'Manual stock out'].every(k => lang.indexOf("'" + k + "':") >= 0));

console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
