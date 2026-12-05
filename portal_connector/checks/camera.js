// GGM Camera (portal_connector/GgmCamera.js): several photos per camera tap, in every app with photo fields.
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* ---- the same files everywhere */
const CAM_APPS = ['Staff_dashboard', 'assets', 'fuel_and_car_tasks', 'indent_flow', 'leads_orders', 'main_admin_dashboard', 'newai_checklist', 'tonk_checklist'];
const master = rd('portal_connector/GgmCamera.js');
t('every app with photo fields has the same GgmCamera.js', CAM_APPS.every(a => fs.existsSync(path.join(ROOT, a, 'GgmCamera.js')) && rd(a + '/GgmCamera.js') === master));
const PORTAL_APPS = ['Staff_dashboard', 'assets', 'fuel_and_car_tasks', 'indent_flow', 'jaipur_checklist', 'main_admin_dashboard', 'newai_checklist', 'tonk_checklist'];
t('every Portal.js copy is the master (adds the camera when the file is there)', PORTAL_APPS.every(a => rd(a + '/Portal.js') === rd('portal_connector/Portal.js')) && /portalCamTag_\(\)/.test(rd('portal_connector/Portal.js')));
t('every GgmLogin.js copy is the master (adds the camera when the file is there)', ['employee_attendance', 'leads_orders', 'task delegation'].every(a => rd(a + '/GgmLogin.js') === rd('portal_connector/GgmLogin.js')) && /portalCamTag_\(\)/.test(rd('portal_connector/GgmLogin.js')));

/* ---- page gets one more script, closed once, nothing breaks out of it */
const props = { PORTAL_SECRET: 's', PORTAL_APP_ID: 'FUEL', PORTAL_HUB_URL: 'https://hub/exec' };
const ctx = vm.createContext({ HtmlService: { createHtmlOutput: h => ({ getContent: () => h, html: h }) }, JSON, String,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, getProperties: () => Object.assign({}, props) }) } });
vm.runInContext(rd('portal_connector/Portal.js'), ctx);
vm.runInContext(master, ctx);
const h = vm.runInContext(`portalInject_({ getContent: () => '<html><head><title>x</title></head><body></body></html>' }, { boot: null, info: portalInfo_() })`, ctx).html;
t('page: portal + photo + language + camera scripts, each closed once', (h.match(/<script>/g) || []).length === 4 && (h.match(/<\/script>/g) || []).length === 4);
t('page: the camera script is whole and comes before the page title', /<script>\(function portalCamKit_\(\)[\s\S]*?\)\(\);<\/script><title>/.test(h));
t('kit source never closes a script tag by itself', !/<\/script/i.test(vm.runInContext('portalCamKit_.toString()', ctx)));

/* ---- which fields the camera takes over (kit run against a tiny fake page) */
function kit(opts) {
  const listeners = {}, body = [], made = [];
  function el(tag) {
    const e = { tagName: tag.toUpperCase(), children: [], attrs: {}, style: {}, className: '', innerHTML: '', ls: {},
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null }, hasAttribute(k) { return k in this.attrs; },
      addEventListener(k, f) { this.ls[k] = f; }, appendChild(c) { this.children.push(c); return c; }, remove() { const i = body.indexOf(this); if (i > -1) body.splice(i, 1); },
      querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, click() { this.clicked = (this.clicked || 0) + 1; } };
    made.push(e); return e;
  }
  const document = { addEventListener: (k, f) => { listeners[k] = f; }, getElementById: () => null, createElement: el,
    head: { appendChild() {} }, body: { appendChild(c) { body.push(c); return c; }, contains: c => body.includes(c) },
    querySelectorAll: () => body.slice(), visibilityState: 'visible' };
  class DataTransfer { constructor() { const a = []; this.files = a; this.items = { add: f => a.push(f) }; } }
  class File { constructor(p, n, o) { this.name = n; this.type = (o || {}).type || ''; } }
  const window = { matchMedia: () => ({ matches: opts.touch !== false }), DataTransfer, File };
  const c = vm.createContext({ window, document, navigator: opts.nav || {}, DataTransfer, File, localStorage: { getItem: () => null, setItem() {} }, setTimeout, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Promise, Event: class { constructor(k) { this.type = k; } } });
  vm.runInContext(master + ';portalCamKit_();', c);
  return { GGM: window.GGMCam, click: listeners.click, body, made };
}
const inp = (attrs, multiple) => ({ tagName: 'INPUT', type: 'file', disabled: false, multiple: !!multiple, attrs, getAttribute(k) { return k in attrs ? attrs[k] : null; }, hasAttribute(k) { return k in attrs; } });
const K = kit({});
t('a camera field (capture) is taken over; several photos when it takes several', JSON.stringify(K.GGM.kindOf(inp({ accept: 'image/*', capture: 'environment' }, true))) === '{"multi":true,"direct":true,"any":false}');
t('a one-photo camera field is taken over too (shots joined into one picture)', K.GGM.kindOf(inp({ accept: 'image/*', capture: 'environment' }, false)).multi === false);
t('a photos-or-gallery field asks first (Take photos · Gallery)', K.GGM.kindOf(inp({ accept: 'image/*' }, true)).direct === false);
t('an any-file attachment field (checklists) offers the camera too', K.GGM.kindOf(inp({ accept: '*/*' }, true)).any === true);
t('left alone: one gallery pick, PDF / Excel pickers, data-ggmcam="off"', !K.GGM.kindOf(inp({ accept: 'image/*' }, false)) && !K.GGM.kindOf(inp({ accept: 'application/pdf' }, true)) &&
  !K.GGM.kindOf(inp({ accept: '.xlsx,.xls,.csv' }, true)) && !K.GGM.kindOf(inp({ accept: 'image/*', capture: 'environment', 'data-ggmcam': 'off' }, true)));
let prevented = 0;
const cam = inp({ accept: 'image/*', capture: 'environment', 'data-ggmmax': '4' }, true); cam.files = [];
K.click({ target: cam, preventDefault: () => prevented++ });
t('tapping a camera field on a phone opens our camera instead of the phone picker', prevented === 1 && K.body.length === 1);
t('…where the browser blocks the live camera, the phone camera opens at once (one photo per tap, + Take another)', K.made.some(e => e.tagName === 'INPUT' && e.attrs.capture === 'environment' && e.attrs['data-ggmcam'] === 'off' && e.clicked === 1));
const pass = inp({ accept: 'image/*' }, true); pass.__ggmPass = true; let p2 = 0;
K.click({ target: pass, preventDefault: () => p2++ });
t('"Choose from gallery" goes to the normal picker once', p2 === 0 && pass.__ggmPass === false);
const D = kit({ touch: false }); let p3 = 0;
t('computers (mouse) keep the normal file picker', !D.click && (D.click || (() => {}))({ target: cam, preventDefault: () => p3++ }) === undefined && p3 === 0);

/* ---- the photo fields of each app */
const asIdx = rd('assets/Index.html'), ma = rd('main_admin_dashboard/Index.html'), fu = rd('fuel_and_car_tasks/Index.html'), lo = rd('leads_orders/App.html');
t('Assets: the three camera buttons take up to 5 photos; the gallery buttons stay the gallery',
  ['addAssetCamera', 'transCamera', 'recCamera'].every(i => new RegExp('id="' + i + '" accept="image/\\*" capture="environment" multiple data-ggmmax="5"').test(asIdx)) &&
  ['addAssetGallery', 'transGallery', 'recGallery'].every(i => new RegExp('id="' + i + '" accept="image/\\*" multiple data-ggmcam="off"').test(asIdx)));
t('Main Admin: camera takes up to 3 (the attachment limit); gallery and documents unchanged', /id="fileInputCamera" accept="image\/\*" capture="environment" multiple data-ggmmax="3"/.test(ma) && /id="fileInputGallery"[^>]*data-ggmcam="off"/.test(ma) && /id="fileInputDocument"[^>]*data-ggmcam="off"/.test(ma) && /MAX_ATTACHMENTS = 3;/.test(ma));
t('Fuel: fuel, service and delegated-task photos up to 4', ['f_photo', 's_photo', 'dtdn_file'].every(i => new RegExp('multiple data-ggmmax="4" id="' + i + '"').test(fu)));
t('Leads & Orders: step photos and note photos up to 8', /multiple data-ggmmax="8" hidden data-addph=/.test(lo) && /multiple data-ggmmax="8" hidden id="notePh"/.test(lo));
t('Staff / Newai / Tonk task attachments: camera or files, up to 5', ['Staff_dashboard/Index.html', 'newai_checklist/index.html', 'tonk_checklist/index.html'].every(f => /id="file-input-\$\{sid\}" multiple data-ggmmax="5" accept="\*\/\*"/.test(rd(f))));
t('Indent photo fields (one photo each) keep one file: several pages become one picture', /accept="image\/\*" capture="environment" data-photoinput=/.test(rd('indent_flow/Scripts.html')));
t('Attendance face photo is not changed (its page does not load the camera)', !/portalCamTag_/.test(rd('employee_attendance/Code.js')));

console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
