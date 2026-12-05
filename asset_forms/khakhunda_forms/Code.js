// KHAKHUNDA Google Forms: their vehicle / machine dropdowns follow the Asset sheet by themselves,
// the same way the TONK forms do. The names come from the "For Forms" tab of the Asset sheet
// (row 2 = site, row 3 = category, names from row 4 down), read by heading, so a vehicle
// transferred in the Assets app shows up in (or drops out of) these forms within 15 minutes.
//
// One project for all the KHAKHUNDA forms (the TONK ones have a script inside each form).
// Run setup() once: it asks for permission, fills the dropdowns now and adds the 15-minute timer.
var ASSET_SHEET_ID = '1ZkXxIEP4mqUu4zF1WwVAMYHLzBG8gaGCLPxIB_kkXC8';
var FORMS_SITE = 'KHAKHUNDA';

var ALL = ['EXCAVATOR', 'TRACTORS', 'VAN & TANKERS', 'JCB', 'DUMPERS', 'CRAWLER/ COMP.', 'TIP TRAILERS', 'MISC.'];

// form id → { dropdown title: For Forms categories (in this order) }
var FORMS = [
  { name: '01. KHA. LOADING FORM', id: '1SRNQfyGtFDOT4HHlRi3ZD89pvXEDXQdXI4M3pXF_Cc8',
    lists: { 'Vehicle Number': ['DUMPERS'], 'Machine Number': ['EXCAVATOR', 'JCB', 'MISC.'] } },
  { name: '02. KHA. DIESEL FORM (Outward)', id: '1qc-HiNbB5S_Y74zAfLsU5bUj75hjVpEFDGSBKPHNUHc',
    lists: { 'TYPE OF MACHINERY': ALL } },
  { name: '04. KHA. BREAKDOWN FORM', id: '1CPn2KS2aW9544VefanZ1FJu6TB51PeQehOerhQa2sRc',
    lists: { 'VEHICLE / MACHINE NO.': ['EXCAVATOR', 'TRACTORS', 'VAN & TANKERS', 'JCB', 'DUMPERS', 'CRAWLER/ COMP.', 'TIP TRAILERS'] } },
  { name: '06. KHA. HOLE FORM', id: '1ycY4YVaRdE4ho0iEsZPdcQ1J75Xx4H-Am9baRjy3fyk',
    lists: { 'MACHINE': ['CRAWLER/ COMP.'] } },
  { name: '07. KHA. MACHINE OFF TIME', id: '1Y511lKI2XZtS5upF70iLmub2cLBLAxi2yqMb_m994dU',
    lists: { 'MACHINE NO.': ['EXCAVATOR', 'JCB'] } },
  { name: '08. KHA. DUMPER DRIVER FORM', id: '1n9F51j_RZNy525jjQU6BfbcfEwfm4eWgtMOKmUoPwc4',
    lists: { 'VEHICLE NUMBER': ['DUMPERS', 'VAN & TANKERS'] } },
  { name: '09. KHA. MACHINE OPERATOR FORM', id: '10prlwgxTgkBNOVOBT80lH8MD6mt1Oml_Rv1p4COsCcM',
    lists: { 'MACHINE NUMBER': ['EXCAVATOR', 'JCB'] } }
];

/** FORMS_SITE's For Forms names per category: { 'DUMPERS': [...], … } (no blanks, no repeats). */
function forFormsByCategory_() {
  var sh = SpreadsheetApp.openById(ASSET_SHEET_ID).getSheetByName('For Forms');
  if (!sh) throw new Error('The Asset sheet has no "For Forms" tab.');
  var width = sh.getLastColumn(), last = sh.getLastRow();
  var head = sh.getRange(2, 1, 2, width).getDisplayValues();
  var cols = {}, site = '';
  for (var c = 0; c < width; c++) {
    var s = String(head[0][c]).trim().toUpperCase(), h = String(head[1][c]).trim().toUpperCase();
    if (s) site = s;
    if (!h) { if (!s) site = ''; continue; }
    if (site === FORMS_SITE) cols[h] = c;
  }
  if (!Object.keys(cols).length) throw new Error('"For Forms" has no ' + FORMS_SITE + ' columns.');
  var rows = last >= 4 ? sh.getRange(4, 1, last - 3, width).getDisplayValues() : [];
  var out = {};
  Object.keys(cols).forEach(function (k) {
    out[k] = rows.map(function (r) { return String(r[cols[k]]).trim(); })
                 .filter(function (v) { return v !== '' && v !== '#N/A' && v !== 'Vehicle Numbers'; });
  });
  return out;
}

/** Fill every KHAKHUNDA form's dropdowns from For Forms. Only writes a dropdown when its list changed. */
function updateKhakhundaForms() {
  var cat = forFormsByCategory_(), log = [];
  FORMS.forEach(function (f) {
    var form;
    try { form = FormApp.openById(f.id); } catch (e) { log.push(f.name + ': cannot open (' + e.message + ')'); return; }
    var items = form.getItems(FormApp.ItemType.LIST);
    Object.keys(f.lists).forEach(function (title) {
      var list = [];
      f.lists[title].forEach(function (k) {
        if (!cat[k]) throw new Error('"For Forms" has no ' + k + ' column for ' + FORMS_SITE + '.');
        cat[k].forEach(function (v) { if (list.indexOf(v) === -1) list.push(v); });
      });
      var item = items.filter(function (it) { return it.getTitle() === title; })[0];
      if (!item) { log.push(f.name + ': no dropdown called "' + title + '"'); return; }
      if (!list.length) { log.push(f.name + ' · ' + title + ': nothing in For Forms, kept the old list'); return; }
      var li = item.asListItem(), now = li.getChoices().map(function (ch) { return ch.getValue(); });
      if (now.join('\n') === list.join('\n')) return;
      li.setChoiceValues(list);
      log.push(f.name + ' · ' + title + ': ' + list.length + ' names (was ' + now.length + ')');
    });
  });
  console.log(log.length ? log.join('\n') : 'No changes.');
  return log;
}

/** Run once from the editor: permission, fill now, and the 15-minute timer (only one). */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'updateKhakhundaForms') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('updateKhakhundaForms').timeBased().everyMinutes(15).create();
  return updateKhakhundaForms();
}

/** What each form would get, without changing anything (for checking). */
function preview() {
  var cat = forFormsByCategory_(), out = [];
  FORMS.forEach(function (f) {
    Object.keys(f.lists).forEach(function (title) {
      var list = [];
      f.lists[title].forEach(function (k) { (cat[k] || []).forEach(function (v) { if (list.indexOf(v) === -1) list.push(v); }); });
      out.push(f.name + ' · ' + title + ' → ' + list.join(' | '));
    });
  });
  console.log(out.join('\n'));
}
