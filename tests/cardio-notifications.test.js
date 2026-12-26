// Körs med: node tests/cardio-notifications.test.js
const assert = require('assert');
const { create } = require('../js/cardio-notifications.js');
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const calls = [], closed = [], errors = [];
  const registration = {
    showNotification: async (title, options) => { calls.push({ title, options }); },
    getNotifications: async ({ tag }) => [{ close: () => closed.push(tag) }]
  };
  const notification = { permission: 'default', requestPermission: async () => 'granted' };
  const serviceWorker = { register: async path => { assert.strictEqual(path, 'cardio-notification-worker.js'); }, ready: Promise.resolve(registration) };
  return { calls, closed, errors, registration, notification, env: { isSecureContext: true, Notification: notification, navigator: { serviceWorker } } };
}

(async () => {
  const originalNow = Date.now;
  let now = 1763226000000;
  Date.now = () => now;
  try {
    const f = fixture();
    const controller = create(f.env, e => f.errors.push(e));
    const status = { activity: 'Cykling', phase: 'Uppvärmning', segmentIndex: 0, positionKey: 0, elapsed: 61, remaining: 538.1, pulse: 98 };
    await controller.enable();
    controller.update(status);
    await tick();
    assert.strictEqual(f.calls.length, 1);
    assert.strictEqual(f.calls[0].title, 'Cykling · Uppvärmning');
    assert.match(f.calls[0].options.body, /Tid: 1:01 · Kvar i segment: 8:59/);
    assert.match(f.calls[0].options.body, /Puls: 98 bpm/);
    assert.match(f.calls[0].options.body, /Uppdaterad:/);
    assert.strictEqual(f.calls[0].options.silent, true);
    assert.strictEqual(f.calls[0].options.tag, 'pots-cardio-status');
    assert.strictEqual(f.calls[0].options.icon, 'assets/icons/notification-icon.png');
    assert.strictEqual(f.calls[0].options.badge, 'assets/icons/notification-badge.png');
    controller.update({ ...status, pulse: 100 });
    await tick();
    assert.strictEqual(f.calls.length, 1, 'pulsvärden ska inte skapa ständiga aviseringar');
    now += 1000;
    controller.update({ ...status, elapsed: 62, remaining: 537.1, pulse: 100 });
    await tick();
    assert.strictEqual(f.calls.length, 2);
    assert.match(f.calls[1].options.body, /Puls: 100 bpm/);
    assert.match(f.calls[1].options.body, /Tid: 1:02 · Kvar i segment: 8:58/);
    controller.update({ ...status, phase: 'Base Pace', pulse: null });
    await tick();
    assert.strictEqual(f.calls.length, 3, 'segmentbyte ska uppdateras direkt');
    assert.match(f.calls[2].options.body, /Puls: inte tillgänglig/);
    controller.update({ ...status, phase: 'Base Pace', pulse: 111 });
    await tick();
    assert.strictEqual(f.calls.length, 4, 'ny tillgänglig puls ska uppdateras direkt');
    controller.update({ ...status, phase: 'Base Pace', positionKey: 600, pulse: 111 });
    await tick();
    assert.strictEqual(f.calls.length, 5, 'manuell navigering ska uppdateras direkt');
    await controller.hide();
    assert.deepStrictEqual(f.closed, ['pots-cardio-status', 'pots-cardio-segment']);
    controller.update(status);
    await tick();
    assert.strictEqual(f.calls.length, 6, 'återupptagning ska visa en ny avisering');
    await controller.disable();
    controller.update(status);
    await tick();
    assert.strictEqual(f.calls.length, 6);
    assert.strictEqual(f.errors.length, 0);

    const denied = fixture();
    denied.notification.requestPermission = async () => 'denied';
    await assert.rejects(create(denied.env, () => {}).enable(), /inte tillåtna/);
    await assert.rejects(create({ isSecureContext: false }, () => {}).enable(), /stöds inte/);

    const failure = fixture();
    let failCount = 0;
    failure.registration.showNotification = async () => {
      failCount++;
      throw new Error('systemfel ' + failCount);
    };
    const failing = create(failure.env, e => failure.errors.push(e));
    await failing.enable();
    for (let i = 0; i < 4; i++) {
      now += 1000;
      failing.update({ ...status, elapsed: 70 + i });
      await tick();
    }
    assert.strictEqual(failure.errors.length, 0, 'enstaka tillfälliga fel i bakgrunden ska inte stänga av aviseringen');
    now += 1000;
    failing.update({ ...status, elapsed: 80 });
    await tick();
    assert.strictEqual(failure.errors[0].message, 'systemfel 5');
    assert.deepStrictEqual(failure.closed, ['pots-cardio-status', 'pots-cardio-segment']);

    const race = fixture();
    let finishShow;
    race.registration.showNotification = () => new Promise(resolve => { finishShow = resolve; });
    const racing = create(race.env, e => race.errors.push(e));
    await racing.enable();
    racing.update(status);
    await tick();
    const stopped = racing.disable();
    finishShow();
    await stopped;
    assert.deepStrictEqual(race.closed, ['pots-cardio-status', 'pots-cardio-segment'], 'avstängning städar även en pågående visning');
    assert.strictEqual(race.errors.length, 0);

    const slow = fixture();
    let finishFirst;
    slow.registration.showNotification = (title, options) => {
      slow.calls.push({ title, options });
      if (slow.calls.length === 1) return new Promise(resolve => { finishFirst = resolve; });
      return Promise.resolve();
    };
    const coalescing = create(slow.env, e => slow.errors.push(e));
    await coalescing.enable();
    coalescing.update(status);
    await tick();
    for (let second = 1; second <= 5; second++) {
      now += 1000;
      coalescing.update({ ...status, elapsed: 61 + second, pulse: 98 + second });
    }
    finishFirst();
    await tick();
    assert.strictEqual(slow.calls.length, 2, 'långsamma aviseringar ska samlas till den senaste uppdateringen');
    assert.match(slow.calls[1].options.body, /Tid: 1:06/);
    assert.match(slow.calls[1].options.body, /Puls: 103 bpm/);
    await coalescing.disable();
    assert.strictEqual(slow.errors.length, 0);

    const alert = fixture();
    const alerts = create(alert.env, e => alert.errors.push(e));
    const segment = { activity: 'Cykling', phase: 'Base Pace', remaining: 179.1, target: 'Pulsmål: 125–145 bpm' };
    await alerts.enable();
    alerts.segmentChanged(segment, () => false, () => true);
    // Tyst statusuppdatering i samma tick/sekund ska INTE skriva över segmentaviseringen.
    alerts.update({ ...status, phase: 'Base Pace', segmentIndex: 1 });
    await tick();
    assert.strictEqual(alert.calls.length, 1, 'tyst statusuppdatering under holdoff ska inte tysta segmentbytet');
    assert.strictEqual(alert.calls[0].title, 'Cykling · Base Pace');
    assert.match(alert.calls[0].options.body, /Nytt segment · 3:00 kvar/);
    assert.match(alert.calls[0].options.body, /Pulsmål: 125–145 bpm/);
    assert.strictEqual(alert.calls[0].options.tag, 'pots-cardio-status', 'fasbyte ska ersätta statusaviseringen');
    assert.strictEqual(alert.calls[0].options.silent, false);
    assert.strictEqual(alert.calls[0].options.renotify, true);
    assert.deepStrictEqual(alert.calls[0].options.vibrate, [200, 100, 200]);
    now += 4000;
    alerts.update({ ...status, phase: 'Base Pace', segmentIndex: 1, elapsed: 65 });
    await tick();
    assert.strictEqual(alert.calls.length, 2, 'statusuppdateringar återupptas efter holdoff');
    alerts.segmentChanged(segment, () => true, () => true);
    await tick();
    assert.strictEqual(alert.calls[2].options.silent, true);
    assert.strictEqual(alert.calls[2].options.renotify, false);
    assert.strictEqual(alert.calls[2].options.vibrate, undefined);
    alerts.segmentChanged(segment, () => false, () => false);
    await tick();
    assert.strictEqual(alert.calls.length, 3, 'ingen extra avisering i förgrunden');
    alerts.completed('Cykling', () => false, () => true);
    await tick();
    assert.strictEqual(alert.calls[3].title, 'Cykling · Klart!');
    assert.strictEqual(alert.calls[3].options.silent, false);
    assert.strictEqual(alert.calls[3].options.renotify, true);
    await alerts.disable();
    alerts.segmentChanged(segment, () => false, () => true);
    await tick();
    assert.strictEqual(alert.calls.length, 4, 'avstängda aviseringar ska inte visas');
    assert.strictEqual(alert.errors.length, 0);

    const queued = fixture();
    let release, muted = false;
    queued.registration.showNotification = (title, options) => {
      queued.calls.push({ title, options });
      if (queued.calls.length === 1) return new Promise(resolve => { release = resolve; });
      return Promise.resolve();
    };
    const queuedAlerts = create(queued.env, e => queued.errors.push(e));
    await queuedAlerts.enable();
    queuedAlerts.update(status);
    await tick();
    queuedAlerts.segmentChanged(segment, () => muted, () => true);
    muted = true;
    release();
    await tick();
    assert.strictEqual(queued.calls[1].options.silent, true, 'ljudvalet kontrolleras när aviseringen faktiskt visas');
    await queuedAlerts.disable();
    assert.strictEqual(queued.errors.length, 0);

    const cancelled = fixture();
    let releasePending;
    cancelled.registration.showNotification = (title, options) => {
      cancelled.calls.push({ title, options });
      return new Promise(resolve => { releasePending = resolve; });
    };
    const cancelledAlerts = create(cancelled.env, e => cancelled.errors.push(e));
    await cancelledAlerts.enable();
    cancelledAlerts.update(status);
    await tick();
    cancelledAlerts.segmentChanged(segment, () => false, () => true);
    const disablePending = cancelledAlerts.disable();
    releasePending();
    await disablePending;
    assert.strictEqual(cancelled.calls.length, 1, 'köad segmentavisering ska inte visas efter avstängning');
    assert.strictEqual(cancelled.errors.length, 0);

    const expired = fixture();
    let releaseExpired;
    expired.registration.showNotification = (title, options) => {
      expired.calls.push({ title, options });
      return new Promise(resolve => { releaseExpired = resolve; });
    };
    const expiredAlerts = create(expired.env, e => expired.errors.push(e));
    await expiredAlerts.enable();
    expiredAlerts.update(status);
    await tick();
    expiredAlerts.segmentChanged({ ...segment, remaining: 1 }, () => false, () => true);
    now += 2000;
    releaseExpired();
    await tick();
    assert.strictEqual(expired.calls.length, 1, 'utgångna segment ska inte aviseras');
    await expiredAlerts.disable();
    assert.strictEqual(expired.errors.length, 0);

    const workout = fixture();
    const workoutNotif = create(workout.env, e => workout.errors.push(e), { webOnly: true, tag: 'pots-workout-status' });
    await workoutNotif.enable();
    workoutNotif.updateCustom({ key: 'WORK|0|1', title: 'CHOP Styrka A · Höftlyft', body: 'Arbete · Set 1/3 · 12 s kvar\nÖvning 1/8' });
    await tick();
    assert.strictEqual(workout.calls.length, 1);
    assert.strictEqual(workout.calls[0].title, 'CHOP Styrka A · Höftlyft');
    assert.strictEqual(workout.calls[0].options.tag, 'pots-workout-status');
    assert.strictEqual(workout.calls[0].options.silent, true);
    workoutNotif.alertCustom({ title: 'CHOP Styrka A · Nästa: Plankan', body: 'Övningsvila · 45 s kvar\nÖvning 2/8' }, () => false, () => true);
    await tick();
    assert.strictEqual(workout.calls.length, 2);
    assert.strictEqual(workout.calls[1].options.silent, false);
    assert.strictEqual(workout.calls[1].options.renotify, true);
    await workoutNotif.disable();
    assert.deepStrictEqual(workout.closed, ['pots-workout-status']);
    assert.strictEqual(workout.errors.length, 0);

    const nativeEvents = [];
    const nativeEnv = {
      AndroidCardio: {
        requestPermission: () => true,
        syncWorkout: json => nativeEvents.push(['sync', JSON.parse(json).mode]),
        stopWorkout: () => nativeEvents.push(['stop'])
      }
    };
    const nativeErrors = [];
    const nativeNotif = create(nativeEnv, e => nativeErrors.push(e), { tag: 'pots-workout-status' });
    await nativeNotif.enable();
    nativeNotif.hide();
    nativeNotif.syncPlan({ running: true, mode: 'workout' });
    await tick();
    assert.deepStrictEqual(nativeEvents, [['stop'], ['sync', 'workout']], 'hide() får aldrig anropa stopWorkout efter ett efterföljande syncPlan()');
    await nativeNotif.disable();
    assert.deepStrictEqual(nativeEvents, [['stop'], ['sync', 'workout'], ['stop']]);
    assert.strictEqual(nativeErrors.length, 0);

    // vibrate: false / true / omitted på segmentChanged och completed
    const vib = fixture();
    const vibNotif = create(vib.env, e => vib.errors.push(e));
    await vibNotif.enable();
    vibNotif.segmentChanged({ ...segment, vibrate: false }, () => false, () => true);
    await tick();
    assert.strictEqual(vib.calls[0].options.vibrate, undefined, 'segmentChanged ska inte vibrera när vibrate: false');
    vibNotif.segmentChanged({ ...segment, vibrate: [90, 45] }, () => false, () => true);
    await tick();
    assert.deepStrictEqual(vib.calls[1].options.vibrate, [90, 45], 'segmentChanged ska använda angivet vibrationsmönster');
    vibNotif.completed('Cykling', () => false, () => true, { vibrate: false });
    await tick();
    assert.strictEqual(vib.calls[2].options.vibrate, undefined, 'completed ska inte vibrera när opts.vibrate: false');
    vibNotif.completed('Cykling', () => false, () => true, { vibrate: true });
    await tick();
    assert.deepStrictEqual(vib.calls[3].options.vibrate, [250, 100, 250, 100, 400], 'completed ska vibrera när opts.vibrate: true');
    vibNotif.completed('Cykling', () => false, () => true);
    await tick();
    assert.deepStrictEqual(vib.calls[4].options.vibrate, [250, 100, 250, 100, 400], 'completed ska vibrera som standard när opts utelämnas');
    await vibNotif.disable();
    assert.strictEqual(vib.errors.length, 0);

    // hide() ska nollställa lastBridgePulse så att samma puls skickas igen vid återupptagning
    const pulseEvents = [];
    const pulseEnv = {
      AndroidCardio: {
        requestPermission: () => true,
        updatePulse: p => pulseEvents.push(['pulse', p]),
        stopWorkout: () => pulseEvents.push(['stop'])
      }
    };
    const pulseNotif = create(pulseEnv, () => {});
    await pulseNotif.enable();
    pulseNotif.update({ ...status, pulse: 112 });
    pulseNotif.update({ ...status, pulse: 112 });
    pulseNotif.hide();
    await tick();
    pulseNotif.update({ ...status, pulse: 112 });
    pulseNotif.updateCustom({ key: 'k', title: 'T', pulse: 112 });
    pulseNotif.hide();
    await tick();
    pulseNotif.updateCustom({ key: 'k', title: 'T', pulse: 112 });
    assert.deepStrictEqual(pulseEvents, [['pulse', 112], ['stop'], ['pulse', 112], ['stop'], ['pulse', 112]], 'hide() ska nollställa lastBridgePulse');

    // disable() under pågående async enable() ska hindra att aviseringar aktiveras i efterhand
    let resolvePerm;
    const permRace = fixture();
    permRace.notification.requestPermission = () => new Promise(resolve => { resolvePerm = resolve; });
    const permRaceNotif = create(permRace.env, e => permRace.errors.push(e));
    const enabling = permRaceNotif.enable();
    await permRaceNotif.disable();
    resolvePerm('granted');
    await enabling;
    permRaceNotif.update(status);
    await tick();
    assert.strictEqual(permRace.calls.length, 0, 'avbruten enable() får inte lämna aviseringar aktiva');
    assert.strictEqual(permRace.errors.length, 0);

    console.log('Cardio notification tests passed');
  } finally { Date.now = originalNow; }
})().catch(error => { console.error(error); process.exitCode = 1; });
