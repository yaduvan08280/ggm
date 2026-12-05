// GGM Assets: Closed / Scrap group (to be sold → sold) and the Tip Trailers category (22 Nov 2026).
const vm = require('vm'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', '..', 'assets');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };

/* ---------- fake sheets ---------- */
const grid = (rows, cols) => Array.from({ length: rows }, () => Array(cols).fill(''));
const SITES = ['TONK', 'SANWARIYA', 'KHAKHUNDA', 'NEWAI', 'AMARGARH', 'KACHOLA FACTORY'];
const OWNH = ['EXCAVATOR', 'TRACTORS', 'VAN & TANKERS', 'JCB', 'DUMPERS', 'CRAWLER/ COMP.', 'TIP TRAILERS', 'MISC.', 'Asset In Transfer', 'Transferred Location'];
const CONH = ['EXCAVATOR', 'TRACTORS', 'VAN & TANKERS', 'JCB', 'DUMPERS', 'CRAWLER/ COMP.', 'TIP TRAILERS'];
function siteTab(heads) {                       // row 2 site names, row 3 headings, data from row 4 (20 rows to start)
  const w = heads.length, g = grid(23, SITES.length * (w + 1));
  SITES.forEach((s, i) => { g[1][i * (w + 1)] = s; heads.forEach((h, j) => { g[2][i * (w + 1) + j] = h; }); });
  return g;
}
const book = {
  'Owned By Us': siteTab(OWNH),
  'Contractor Vehicles': siteTab(CONH),
  'Asset Transfer Form': [Array(16).fill('h')],
  'Asset Receiving Form': [Array(8).fill('h')],
  'History': grid(5, 9)
};
function sheet(name) {
  const g = () => book[name];
  const pad = (r, c) => { while (g().length < r) g().push(Array(g()[0].length).fill('')); g().forEach(x => { while (x.length < c) x.push(''); }); };
  const last = () => { for (let i = g().length; i > 0; i--) if (g()[i - 1].some(v => v !== '')) return i; return 0; };
  return {
    getName: () => name,
    getRange: (r, c, nr, nc) => ({
      getValues: () => { pad(r + (nr || 1) - 1, c + (nc || 1) - 1); return g().slice(r - 1, r - 1 + (nr || 1)).map(x => x.slice(c - 1, c - 1 + (nc || 1))); },
      getDisplayValues() { return this.getValues().map(x => x.map(String)); },
      setValues: v => { pad(r + v.length - 1, c + v[0].length - 1); v.forEach((x, i) => x.forEach((y, j) => { g()[r - 1 + i][c - 1 + j] = y; })); },
      setValue: v => { pad(r, c); g()[r - 1][c - 1] = v; },
      clearContent: () => { for (let i = r - 1; i < r - 1 + nr && i < g().length; i++) for (let j = c - 1; j < c - 1 + nc; j++) g()[i][j] = ''; },
      getValue: () => (g()[r - 1] || [])[c - 1], setFontWeight() { return this; }
    }),
    getDataRange() { return this.getRange(1, 1, g().length, g()[0].length); },
    getLastRow: () => /Owned|Contractor/.test(name) ? last() : g().length, getMaxRows: () => g().length,
    getLastColumn: () => g()[0].length,
    insertRowsAfter: (after, n) => { for (let i = 0; i < n; i++) g().push(Array(g()[0].length).fill('')); },
    appendRow: row => g().push(row.slice()), deleteRow: r => g().splice(r - 1, 1), setFrozenRows: () => {},
    clearContents: () => { book[name] = [['', '', '']]; }
  };
}
const cacheBox = {}; let vehOpens = 0;
const ss = { insertSheet: n => { book[n] = [['', '', '']]; return sheet(n); }, getSheetByName: n => (book[n] ? sheet(n) : null), getSpreadsheetTimeZone: () => 'Asia/Kolkata' };
const ctx = vm.createContext({ console, Logger: { log: () => {} }, JSON, Math, Date, String, Number, Object, Array, isNaN,
  SpreadsheetApp: { openById: id => { if (id === '194PebQBGqTmdrLgrPnpmne_kLCCyQdlKP1a1IzdG2Pw') vehOpens++; return ss; }, flush: () => {} },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  Utilities: { formatDate: d => new Date(d).toISOString(), computeDigest: (a, str) => Array.from(str).map(c => c.charCodeAt(0) % 256),
               base64Encode: b => Buffer.from(b).toString('base64'), DigestAlgorithm: { MD5: 'md5' } },
  CacheService: { getScriptCache: () => ({ get: k => (k in cacheBox ? cacheBox[k] : null), put: (k, v) => { cacheBox[k] = String(v); } }) } });
['Code.js', 'Scrap.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx));
const R = c => vm.runInContext(c, ctx);
R(`assetsSession_ = function (tok) { var s = tok.toUpperCase(); return { boss: s === 'BOSS', site: s, who: s }; };
   saveMultipleImagesToDrive_ = function () { return ''; };`);


/* ---------- Closed / Scrap + Tip Trailers (22 Nov 2026) ---------- */
const colOf = (tab, site, head) => { const heads = tab === 'Owned By Us' ? OWNH : CONH; return SITES.indexOf(site) * (heads.length + 1) + heads.indexOf(head); };
const list = (tab, site, head) => book[tab].slice(3).map(r => r[colOf(tab, site, head)]).filter(Boolean);
const put = (tab, site, head, i, v) => { while (book[tab].length < 4 + i) book[tab].push(Array(book[tab][0].length).fill('')); book[tab][3 + i][colOf(tab, site, head)] = v; };
const OWN = 'Owned By Us', CON = 'Contractor Vehicles';
put(OWN, 'TONK', 'DUMPERS', 0, 'RJ14 OLD DUMPER');
put(OWN, 'TONK', 'TIP TRAILERS', 0, 'TIP TRAILER 1');
put(CON, 'NEWAI', 'TIP TRAILERS', 0, 'MOHAN TIP TRAILER');
put(OWN, 'SANWARIYA', 'DUMPERS', 0, 'RJ26 MOVING DUMPER');
const tRow = (when, src, cat, name, dst, col) => { const r = Array(16).fill(''); r[0] = new Date(when); r[1] = 'x'; r[2] = src; r[3] = cat; r[col || 8] = name; r[12] = dst; return r; };
book['Asset Transfer Form'].push(tRow('2026-11-20T10:00', 'SANWARIYA', 'DUMPERS', 'RJ26 MOVING DUMPER', 'TONK'));
const status = () => R('getGlobalAssetStatus_()');
const bossTok = "'BOSS'";

/* Tip Trailers */
let s = status();
t('Tip Trailers is a category of its own, own and contractor', s['TIP TRAILER 1'] && s['TIP TRAILER 1'].cat === 'TIP TRAILERS' && s['TIP TRAILER 1'].owner === 'OWN' &&
  s['MOHAN TIP TRAILER'] && s['MOHAN TIP TRAILER'].cat === 'TIP TRAILERS' && s['MOHAN TIP TRAILER'].owner === 'CONTRACTOR');
t('forms spell it any way: TIP TRAILER / Trailer → TIP TRAILERS', R(`normCat_('TIP TRAILER')`) === 'TIP TRAILERS' && R(`normCat_('trailer')`) === 'TIP TRAILERS' && R(`ALL_CATS.indexOf('TIP TRAILERS') === ALL_CATS.length - 2 && CON_CATS.indexOf('TIP TRAILERS') > -1`));
let r = R(`processWebTransfer('TONK', 'TIP TRAILER 1', 'TIP TRAILERS', 'TONK', 'NEWAI', 'RAMESH', [], '', '')`);
const tr = book['Asset Transfer Form'][book['Asset Transfer Form'].length - 1];
t('a tip trailer is sent in the "Other Asset Name" column (L) of the transfer tab', r.success && tr[11] === 'TIP TRAILER 1' && tr[3] === 'TIP TRAILERS');
R('updatePresentAssetsSafe()');
t('…shows in transit from TONK, out of the TONK Tip Trailers column', status()['TIP TRAILER 1'].status === 'IN_TRANSIT' && list(OWN, 'TONK', 'TIP TRAILERS').length === 0);
r = R(`processWebReceive('NEWAI', 'TIP TRAILER 1', 'NEWAI', 'TIP TRAILERS', 'RAMESH', [], '', '')`);
R('updatePresentAssetsSafe()');
t('…received at NEWAI it lands in NEWAI\'s Tip Trailers column', r.success && list(OWN, 'NEWAI', 'TIP TRAILERS').indexOf('TIP TRAILER 1') > -1);
r = R(`processAddNewAsset('BOSS', { name: 'TT-07 NEW', cat: 'TIP TRAILERS', loc: 'KHAKHUNDA', regNo: 'RJ26TT0007', ownership: 'CONTRACTOR', files: [] })`);
t('a contractor tip trailer can be added', r.success && list(CON, 'KHAKHUNDA', 'TIP TRAILERS').indexOf('TT-07 NEW') > -1);

/* Closed / Scrap */
t('only the admin can move an asset to scrap', /Only the admin/.test(R(`moveToScrap('TONK', 'RJ14 OLD DUMPER', 'x')`).message));
t('an asset on its way cannot be scrapped', /on its way/.test(R(`moveToScrap(${bossTok}, 'RJ26 MOVING DUMPER', '')`).message));
r = R(`moveToScrap(${bossTok}, 'RJ14 OLD DUMPER', 'engine dead')`);
let sc = R('readScrap_()');
t('admin moves it: TO BE SOLD row with site, category, owner, who and note', r.success && sc.length === 1 && sc[0].status === 'TO BE SOLD' && sc[0].site === 'TONK' && sc[0].cat === 'DUMPERS' && sc[0].owner === 'Own' && sc[0].by === 'BOSS' && sc[0].note === 'engine dead');
t('…it leaves the TONK Dumpers column (so For Forms and every form drop it) and the asset list', list(OWN, 'TONK', 'DUMPERS').indexOf('RJ14 OLD DUMPER') < 0 && !status()['RJ14 OLD DUMPER']);
R('updatePresentAssetsSafe()');
t('…and a sync does not bring it back', list(OWN, 'TONK', 'DUMPERS').indexOf('RJ14 OLD DUMPER') < 0 && !status()['RJ14 OLD DUMPER']);
t('…it cannot be transferred any more', /not in the asset list/.test(R(`processWebTransfer('TONK', 'RJ14 OLD DUMPER', 'DUMPERS', 'TONK', 'NEWAI', 'X', [], '', '')`).message));
t('…nor added again while it is to be sold', /Closed \/ Scrap/.test(R(`processAddNewAsset('BOSS', { name: 'rj14 old dumper', cat: 'DUMPERS', loc: 'TONK', ownership: 'OWN', files: [] })`).message));
let page = JSON.parse(R(`getDashboardDataUI('BOSS')`));
t('page (admin): the scrap list comes with the dashboard, boss flag on', page.ok && page.boss === true && page.scrap.length === 1 && page.scrap[0].status === 'TO BE SOLD');
const today = new Date().toISOString().slice(0, 10);
t('sale: date, money, buyer, Cash / Firm are required; Firm needs the firm name', /money/.test(R(`saveScrapSale(${bossTok}, 'RJ14 OLD DUMPER', { soldOn: '${today}', amount: '0', soldTo: 'A', paidIn: 'Cash' })`).message) &&
  /who it was sold/.test(R(`saveScrapSale(${bossTok}, 'RJ14 OLD DUMPER', { soldOn: '${today}', amount: '5000', soldTo: '', paidIn: 'Cash' })`).message) &&
  /Cash or Firm/.test(R(`saveScrapSale(${bossTok}, 'RJ14 OLD DUMPER', { soldOn: '${today}', amount: '5000', soldTo: 'A', paidIn: '' })`).message) &&
  /firm name/.test(R(`saveScrapSale(${bossTok}, 'RJ14 OLD DUMPER', { soldOn: '${today}', amount: '5000', soldTo: 'A', paidIn: 'Firm', firm: '' })`).message) &&
  /date/.test(R(`saveScrapSale(${bossTok}, 'RJ14 OLD DUMPER', { soldOn: '', amount: '5000', soldTo: 'A', paidIn: 'Cash' })`).message) &&
  /Only the admin/.test(R(`saveScrapSale('TONK', 'RJ14 OLD DUMPER', { soldOn: '${today}', amount: '5000', soldTo: 'A', paidIn: 'Cash' })`).message));
r = R(`saveScrapSale(${bossTok}, 'RJ14 OLD DUMPER', { soldOn: '${today}', amount: '1,25,000', soldTo: 'Shyam Scrap Dealers', paidIn: 'Firm', firm: 'GG Minerals', remarks: 'paid by cheque' })`);
sc = R('readScrap_()');
t('admin enters the sale → SOLD with amount, buyer, firm, who and remarks', r.success && /marked as sold/.test(r.message) && sc[0].status === 'SOLD' && sc[0].amount === 125000 && sc[0].soldTo === 'Shyam Scrap Dealers' && sc[0].paidIn === 'Firm' && sc[0].firm === 'GG Minerals' && sc[0].saleBy === 'BOSS' && sc[0].remarks === 'paid by cheque');
r = R(`saveScrapSale(${bossTok}, 'RJ14 OLD DUMPER', { soldOn: '${today}', amount: '120000', soldTo: 'Shyam Scrap Dealers', paidIn: 'Cash', firm: 'ignored' })`);
sc = R('readScrap_()');
t('the sale can be corrected; Cash clears the firm name', r.success && /corrected/.test(r.message) && sc[0].amount === 120000 && sc[0].paidIn === 'Cash' && sc[0].firm === '');
t('a sold asset cannot be put back', /already sold/.test(R(`restoreFromScrap(${bossTok}, 'RJ14 OLD DUMPER')`).message));
page = JSON.parse(R(`getDashboardDataUI('TONK')`));
t('page (TONK site): sees its scrap status but not the money or buyer', page.scrap.length === 1 && page.scrap[0].status === 'SOLD' && page.scrap[0].amount === undefined && page.scrap[0].soldTo === undefined && page.boss === false);
t('page (another site): does not see TONK\'s scrap', JSON.parse(R(`getDashboardDataUI('NEWAI')`)).scrap.length === 0);
r = R(`moveToScrap(${bossTok}, 'MOHAN TIP TRAILER', '')`);
t('a contractor asset can be scrapped too (no note needed)', r.success && list(CON, 'NEWAI', 'TIP TRAILERS').indexOf('MOHAN TIP TRAILER') < 0);
r = R(`restoreFromScrap(${bossTok}, 'MOHAN TIP TRAILER')`);
R('updatePresentAssetsSafe()');
sc = R('readScrap_()');
t('"Put back" (moved by mistake): back in the same site, owner and category, row marked RESTORED', r.success && list(CON, 'NEWAI', 'TIP TRAILERS').indexOf('MOHAN TIP TRAILER') > -1 &&
  status()['MOHAN TIP TRAILER'].owner === 'CONTRACTOR' && sc.filter(x => x.name === 'MOHAN TIP TRAILER')[0].status === 'RESTORED');
t('…and it can be scrapped again later', R(`moveToScrap(${bossTok}, 'MOHAN TIP TRAILER', 'again')`).success && R(`scrapOf_(readScrap_(), 'MOHAN TIP TRAILER').status`) === 'TO BE SOLD');
const h = R('healthCheck_()');
t('health check: no complaints about scrapped assets or their old form entries', !h.some(p => /OLD DUMPER|MOHAN TIP/.test(p.join(' '))));

/* the page */
const ix = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8');
t('page: Tip Trailers in add / transfer / filter lists, icons, colours, location and analytics tables',
  /<option value="TIP TRAILERS">Tip Trailers<\/option>\s*<option value="MISC." id="addCatMisc">/.test(ix) && /<option value="TIP TRAILERS">Tip Trailers<\/option><option value="MISC.">Misc.<\/option>/.test(ix) &&
  /<option>TIP TRAILERS<\/option>/.test(ix) && /'TIP TRAILERS': 'fa-trailer'/.test(ix) && /'TIP TRAILERS': '#BE185D'/.test(ix) &&
  (ix.match(/'CRAWLER\/ COMP.','TIP TRAILERS','MISC.'/g) || []).length === 3 && /<th style="text-align:center">Tip Trailers<\/th>/.test(ix));
t('page: Closed / Scrap menu + tab + section; admin-only "Move to Closed / Scrap" in the asset panel',
  /showSection\('scrap'\)/.test(ix) && /switchTab\(this,'scrap'\)/.test(ix) && /id="sec-scrap"/.test(ix) && /if \(isBoss && a.status === 'AT_BASE'\) \{\s*actionHtml \+= '<button onclick="openScrapModal/.test(ix));
t('page: sale form = date, money, sold to, Cash / Firm (+ firm name), remarks', ['saleDate', 'saleAmount', 'saleTo', 'saleFirm', 'saleRemarks'].every(id => ix.indexOf('id="' + id + '"') > -1) && /data-paid="Cash"/.test(ix) && /data-paid="Firm"/.test(ix));

console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
