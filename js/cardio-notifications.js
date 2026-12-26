(function (root) {
  'use strict';
  var TAG = 'pots-cardio-status';
  var SEGMENT_TAG = 'pots-cardio-segment';
  var ICON = 'assets/icons/notification-icon.png';
  var BADGE = 'assets/icons/notification-badge.png';
  var INTERVAL = 1000;
  var ALERT_HOLDOFF = 3500;
  var MAX_TRANSIENT_ERRORS = 4;

  function formatTime(seconds) {
    seconds = Math.max(0, Math.floor(seconds));
    var minutes = Math.floor(seconds / 60), remainder = seconds % 60;
    return minutes + ':' + (remainder < 10 ? '0' : '') + remainder;
  }

  function nativeBridge(env) {
    return (env && env.AndroidCardio) || (typeof window !== 'undefined' && window.AndroidCardio) || null;
  }

  function create(env, onError, opts) {
    opts = opts || {};
    var webOnly = !!opts.webOnly;
    var activeTag = opts.tag || TAG;
    var registration = null, enabled = false, generation = 0, lastTime = -Infinity, lastKey = null, lastBridgePulse = undefined;
    var queue = Promise.resolve(), queuedUpdate = null, latestSegment = 0;
    var holdoffUntil = -Infinity, consecutiveErrors = 0;
    function getBridge() { return webOnly ? null : nativeBridge(env); }
    async function report(error) {
      var revoked = env && env.Notification && env.Notification.permission === 'denied';
      if (enabled && !revoked && consecutiveErrors < MAX_TRANSIENT_ERRORS) {
        consecutiveErrors++;
        return;
      }
      enabled = false;
      generation++;
      holdoffUntil = -Infinity;
      consecutiveErrors = 0;
      try { await closeNotifications(); }
      catch (cleanupError) { console.error('Kunde inte ta bort konditionsaviseringen', cleanupError); }
      onError(error);
    }
    function enqueue(action) {
      queue = queue.then(action).catch(report);
      return queue;
    }
    function closeNotifications() {
      lastBridgePulse = undefined;
      var bridge = getBridge();
      if (bridge && typeof bridge.stopWorkout === 'function') {
        try { bridge.stopWorkout(); } catch (e) {}
      }
      if (!registration) return Promise.resolve();
      var tags = activeTag === TAG ? [TAG, SEGMENT_TAG] : [activeTag];
      return Promise.all(tags.map(function (tag) {
        return registration.getNotifications({ tag: tag }).then(function (items) {
          items.forEach(function (item) { item.close(); });
        });
      }));
    }
    return {
      isNative: function () {
        return !!getBridge();
      },
      supported: function () {
        if (getBridge()) return true;
        return !!(env.isSecureContext && env.Notification && env.navigator && env.navigator.serviceWorker);
      },
      enable: async function () {
        var tr = function (sv, en) { return (root.I18N && root.I18N.isEn && root.I18N.isEn()) ? en : sv; };
        var bridge = getBridge();
        if (bridge) {
          if (typeof bridge.requestPermission === 'function') {
            var ok = bridge.requestPermission();
            if (ok === false) throw new Error(tr('Aviseringar är inte tillåtna i Android-appen.', 'Notifications are not allowed in the Android app.'));
          }
          enabled = true;
          generation++;
          lastTime = -Infinity;
          lastKey = null;
          lastBridgePulse = undefined;
          holdoffUntil = -Infinity;
          consecutiveErrors = 0;
          return;
        }
        if (!this.supported()) throw new Error(tr('Systemaviseringar stöds inte här. Använd HTTPS och en webbläsare med stöd för aviseringar.', 'System notifications are not supported here. Use HTTPS and a browser that supports notifications.'));
        var enableGen = ++generation;
        var permission = env.Notification.permission;
        if (permission === 'default') permission = await env.Notification.requestPermission();
        if (generation !== enableGen) return;
        if (permission !== 'granted') throw new Error(tr('Aviseringar är inte tillåtna. Ändra webbplatsens aviseringsbehörighet i webbläsaren.', 'Notifications are not allowed. Update the site notification permission in your browser.'));
        await env.navigator.serviceWorker.register('cardio-notification-worker.js');
        if (generation !== enableGen) return;
        var timeout;
        var reg;
        try {
          reg = await Promise.race([
            env.navigator.serviceWorker.ready,
            new Promise(function (_, reject) { timeout = setTimeout(function () { reject(new Error(tr('Aviseringstjänsten startade inte. Försök igen.', 'The notification service did not start. Please try again.'))); }, 10000); })
          ]);
        } finally { clearTimeout(timeout); }
        if (generation !== enableGen) return;
        registration = reg;
        enabled = true;
        generation++;
        lastTime = -Infinity;
        lastKey = null;
        lastBridgePulse = undefined;
        holdoffUntil = -Infinity;
        consecutiveErrors = 0;
      },
      syncPlan: function (plan) {
        if (!enabled) return;
        generation++;
        lastBridgePulse = undefined;
        var bridge = getBridge();
        if (bridge && typeof bridge.syncWorkout === 'function') {
          try { bridge.syncWorkout(JSON.stringify(plan)); } catch (e) {}
        }
      },
      update: function (status) {
        if (!enabled) return;
        var bridge = getBridge();
        if (bridge) {
          var nextP = status.pulse == null ? -1 : status.pulse;
          if (nextP !== lastBridgePulse && typeof bridge.updatePulse === 'function') {
            lastBridgePulse = nextP;
            try { bridge.updatePulse(nextP); } catch (e) {}
          }
          return;
        }
        var now = Date.now(), key = status.phase + '|' + status.segmentIndex + '|' + status.positionKey + '|' + (status.pulse == null ? 'none' : 'pulse');
        if (now < holdoffUntil) return;
        if (key === lastKey && now - lastTime < INTERVAL) return;
        lastTime = now;
        lastKey = key;
        var update = { status: Object.assign({}, status), time: now, version: generation };
        if (queuedUpdate && queuedUpdate.version === generation) {
          queuedUpdate.status = update.status;
          queuedUpdate.time = update.time;
          return;
        }
        queuedUpdate = update;
        enqueue(function () {
          if (queuedUpdate === update) queuedUpdate = null;
          if (!enabled || update.version !== generation || Date.now() < holdoffUntil) return;
          var current = update.status;
          var isEn = !!(root.I18N && root.I18N.isEn && root.I18N.isEn());
          var stamp = new Date(update.time).toLocaleTimeString(isEn ? 'en-US' : 'sv-SE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          var body = (isEn ? 'Time: ' : 'Tid: ') + formatTime(current.elapsed) + (isEn ? ' · Left in segment: ' : ' · Kvar i segment: ') + formatTime(Math.ceil(current.remaining)) +
            (isEn ? '\nHR: ' : '\nPuls: ') + (current.pulse == null ? (isEn ? 'unavailable' : 'inte tillgänglig') : current.pulse + ' bpm') + (isEn ? '\nUpdated: ' : '\nUppdaterad: ') + stamp;
          return registration.showNotification(current.activity + ' · ' + current.phase, {
            body: body, tag: activeTag, icon: ICON, badge: BADGE,
            silent: true, renotify: false, requireInteraction: true
          }).then(function () { consecutiveErrors = 0; });
        });
      },
      updateCustom: function (status) {
        if (!enabled) return;
        var bridge = getBridge();
        if (bridge) {
          if (status && status.pulse !== undefined && typeof bridge.updatePulse === 'function') {
            var nextP = status.pulse == null ? -1 : status.pulse;
            if (nextP !== lastBridgePulse) {
              lastBridgePulse = nextP;
              try { bridge.updatePulse(nextP); } catch (e) {}
            }
          }
          return;
        }
        var now = Date.now(), key = String(status.key || status.title || '');
        if (now < holdoffUntil) return;
        if (key === lastKey && now - lastTime < INTERVAL) return;
        lastTime = now;
        lastKey = key;
        var update = { status: Object.assign({}, status), time: now, version: generation };
        if (queuedUpdate && queuedUpdate.version === generation) {
          queuedUpdate.status = update.status;
          queuedUpdate.time = update.time;
          return;
        }
        queuedUpdate = update;
        enqueue(function () {
          if (queuedUpdate === update) queuedUpdate = null;
          if (!enabled || update.version !== generation || Date.now() < holdoffUntil) return;
          var current = update.status;
          var isEn = !!(root.I18N && root.I18N.isEn && root.I18N.isEn());
          return registration.showNotification(current.title || (isEn ? 'Workout' : 'Träning'), {
            body: current.body || '', tag: activeTag, icon: ICON, badge: BADGE,
            silent: true, renotify: false, requireInteraction: true
          }).then(function () { consecutiveErrors = 0; });
        });
      },
      alertCustom: function (status, isMuted, isBackground) {
        if (!enabled) return;
        if (getBridge()) return; // Native foreground service sköter ljud/banner i bakgrunden
        var now = Date.now();
        var version = generation, sequence = ++latestSegment;
        if (isBackground()) {
          holdoffUntil = now + ALERT_HOLDOFF;
          queuedUpdate = null;
        }
        enqueue(function () {
          if (!enabled || version !== generation || sequence !== latestSegment || !isBackground()) return;
          var silent = isMuted();
          holdoffUntil = Date.now() + ALERT_HOLDOFF;
          var notifOpts = {
            body: status.body || '',
            tag: activeTag, icon: ICON, badge: BADGE,
            silent: silent, renotify: !silent, requireInteraction: true
          };
          if (!silent && status.vibrate) notifOpts.vibrate = Array.isArray(status.vibrate) ? status.vibrate : [180, 90, 180];
          var isEn = !!(root.I18N && root.I18N.isEn && root.I18N.isEn());
          return registration.showNotification(status.title || (isEn ? 'Workout' : 'Träning'), notifOpts)
            .then(function () { consecutiveErrors = 0; });
        });
      },
      segmentChanged: function (status, isMuted, isBackground) {
        if (!enabled) return;
        if (getBridge()) return; // Native foreground service sköter segmentbyten själv
        var now = Date.now();
        var version = generation, sequence = ++latestSegment, endsAt = now + status.remaining * 1000;
        if (isBackground()) {
          holdoffUntil = now + ALERT_HOLDOFF;
          queuedUpdate = null;
        }
        enqueue(function () {
          if (!enabled || version !== generation || sequence !== latestSegment || !isBackground()) return;
          var remaining = (endsAt - Date.now()) / 1000;
          if (remaining <= 0) return;
          var silent = isMuted();
          holdoffUntil = Date.now() + ALERT_HOLDOFF;
          var isEn = !!(root.I18N && root.I18N.isEn && root.I18N.isEn());
          var notifOpts = {
            body: (isEn ? 'New segment · ' : 'Nytt segment · ') + formatTime(Math.ceil(remaining)) + (isEn ? ' left\n' : ' kvar\n') + status.target,
            tag: activeTag, icon: ICON, badge: BADGE,
            silent: silent, renotify: !silent, requireInteraction: true
          };
          if (!silent && status.vibrate !== false) notifOpts.vibrate = Array.isArray(status.vibrate) ? status.vibrate : [200, 100, 200];
          return registration.showNotification(status.activity + ' · ' + status.phase, notifOpts)
            .then(function () { consecutiveErrors = 0; });
        });
      },
      completed: function (activity, isMuted, isBackground, opts) {
        if (!enabled) return;
        if (getBridge()) return; // Native foreground service sköter slutförandet själv
        var version = generation, sequence = ++latestSegment;
        holdoffUntil = Date.now() + ALERT_HOLDOFF;
        queuedUpdate = null;
        return enqueue(function () {
          if (!enabled || version !== generation || sequence !== latestSegment) return;
          if (!isBackground()) return closeNotifications();
          var silent = isMuted();
          var isEn = !!(root.I18N && root.I18N.isEn && root.I18N.isEn());
          var notifOpts = {
            body: isEn ? 'Workout complete! Great job — open the app to save.' : 'Passet är klart! Bra jobbat – öppna appen för att spara.',
            tag: activeTag, icon: ICON, badge: BADGE,
            silent: silent, renotify: !silent, requireInteraction: true
          };
          if (!silent && (!opts || opts.vibrate !== false)) notifOpts.vibrate = (opts && Array.isArray(opts.vibrate)) ? opts.vibrate : [250, 100, 250, 100, 400];
          return registration.showNotification((activity || (isEn ? 'Cardio' : 'Kondition')) + (isEn ? ' · Done!' : ' · Klart!'), notifOpts)
            .then(function () { consecutiveErrors = 0; });
        });
      },
      hide: function () {
        generation++;
        var hideGen = generation;
        lastTime = -Infinity;
        lastKey = null;
        lastBridgePulse = undefined;
        holdoffUntil = -Infinity;
        queuedUpdate = null;
        var bridge = getBridge();
        if (bridge && typeof bridge.stopWorkout === 'function') {
          try { bridge.stopWorkout(); } catch (e) {}
        }
        if (!registration) return Promise.resolve();
        return enqueue(function () {
          if (hideGen !== generation) return;
          var tags = activeTag === TAG ? [TAG, SEGMENT_TAG] : [activeTag];
          return Promise.all(tags.map(function (tag) {
            return registration.getNotifications({ tag: tag }).then(function (items) {
              items.forEach(function (item) { item.close(); });
            });
          }));
        });
      },
      disable: function () {
        enabled = false;
        consecutiveErrors = 0;
        return this.hide();
      }
    };
  }
  root.CardioNotifications = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api_export(create);
  function api_export(c) { return { create: c }; }
})(typeof window !== 'undefined' ? window : globalThis);
