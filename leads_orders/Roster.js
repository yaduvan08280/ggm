/*******************************************************
 * Roster.js — Production roster (23 Nov 2026), server side. The page is RosterUi.html.
 *   Fresh orders       = orders at "Confirm at station" (answered with submitStep, as on the board).
 *   Orders to be fulfilled = "Confirm at station" done, production not marked ready yet.
 *   Completed orders   = production marked ready.
 * "Ready" is a READY event in the Events tab (UNREADY takes it back); eventAgg_ puts it on the lead as
 * lead.rdy = { u, n, t, v: note, f: the station fields when it was marked }. The FMS sheet is not touched.
 *******************************************************/

var ROSTER_FID = 'O2D', ROSTER_STEP = 'STATION';

/** A "Only their steps" Executive who works the station step keeps the orders they accepted on screen. */
function rosterSees_(me, fid, lead) {
  if (fid !== ROSTER_FID || !lead.s || !(lead.s[ROSTER_STEP] || {}).a) return false;
  return canAct_(me, fid, lead, ROSTER_STEP);
}

/** ready = true: production of the order is done. ready = false: undo a mark made by mistake. */
function markProductionReady(token, id, ready, note) {
  var me = staff_(token);
  id = String(id || '').trim();
  note = String(note || '').trim().slice(0, 300);
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var lead = freshLead_(ROSTER_FID, id), x = lead.s[ROSTER_STEP] || {};
    if (!canAct_(me, ROSTER_FID, lead, ROSTER_STEP)) throw new Error('Production of ' + id + ' is not assigned to you.');
    var cur = (eventAgg_(ROSTER_FID)[id] || {}).rdy || null;
    if (ready) {
      if (!x.a) throw new Error(id + ' is not accepted at "' + stepCfg_(ROSTER_FID)[ROSTER_STEP].label + '" yet.');
      if (lead.closed && lead.closed.o === 'lost') throw new Error(id + ' is closed as lost.');
      if (cur) throw new Error(id + ' was already marked ready by ' + cur.n + '.');
      logEvent_(me, ROSTER_FID, id, ROSTER_STEP, 'READY', note, { ownerUser: (usersForName_(lead.owner)[0] || ''), detail: { f: x.f || {} } });
    } else {
      if (!cur) throw new Error(id + ' is not marked ready.');
      logEvent_(me, ROSTER_FID, id, ROSTER_STEP, 'UNREADY', note || ('was marked by ' + cur.n), {});
    }
    var det = leadDetailFor_(me, ROSTER_FID, id);
    bumpVer_(patchOf_(ROSTER_FID, det.lead));
    return { ok: true, msg: ready ? id + ' — production ready ✓' : id + ' — back in Orders to be fulfilled', detail: det };
  } finally { lock.releaseLock(); }
}
