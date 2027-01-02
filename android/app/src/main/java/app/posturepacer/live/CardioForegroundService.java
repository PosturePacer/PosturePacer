package app.posturepacer.live;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaPlayer;
import android.media.ToneGenerator;
import android.media.audiofx.LoudnessEnhancer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;

public class CardioForegroundService extends Service {
    public static final String ACTION_SYNC = "app.posturepacer.live.ACTION_SYNC";
    public static final String ACTION_PULSE = "app.posturepacer.live.ACTION_PULSE";
    public static final String ACTION_STOP = "app.posturepacer.live.ACTION_STOP";

    private static final String CHANNEL_STATUS = "pots_cardio_status_v1";
    private static final String CHANNEL_ALERT = "pots_cardio_alert_v2";
    private static final String CHANNEL_ALERT_QUIET = "pots_cardio_alert_quiet_v1";
    private static final int NOTIF_STATUS_ID = 1001;
    private static final int NOTIF_ALERT_ID = 1002;

    private static final long PULSE_STALE_MS = 10000L;
    private static final int MAX_HR_SAMPLES = 7200;
    private static final int MAX_BLE_PACKETS = 3600;

    // Zonljud-parametrar (spegel av HR.createZoneCueTracker i js/hr-analysis.js).
    private static final long ZONE_ENTER_DELAY_MS = 2000L;
    private static final long ZONE_LEAVE_DELAY_MS = 8000L;
    private static final int ZONE_MARGIN_BPM = 3;

    private static volatile CardioForegroundService activeInstance = null;

    // Separat native BLE-puls så att en tillfällig -1 från WebView aldrig raderar färsk BLE-puls.
    private static volatile int nativePulse = -1;
    private static volatile long nativePulseAtMs = 0L;
    private static volatile int webPulse = -1;
    private static volatile long webPulseAtMs = 0L;
    private static final ArrayList<int[]> hrSamples = new ArrayList<>();
    private static final ArrayList<String> blePackets = new ArrayList<>();

    private Handler handler;
    private PowerManager.WakeLock wakeLock;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String currentTtsLang = "sv-SE";

    public static void updateNativePulse(int pulse) {
        long now = System.currentTimeMillis();
        int prev = nativePulse;
        if (pulse > 0) {
            nativePulse = pulse;
            nativePulseAtMs = now;
        } else {
            nativePulse = -1;
            nativePulseAtMs = 0L;
        }
        CardioForegroundService svc = activeInstance;
        if (svc != null && svc.running && pulse != prev) {
            svc.requestImmediateStatusRefresh();
        }
    }

    public static void updateLivePulse(int pulse) {
        long now = System.currentTimeMillis();
        int prev = webPulse;
        if (pulse > 0) {
            webPulse = pulse;
            webPulseAtMs = now;
            CardioForegroundService svc = activeInstance;
            if (svc != null && svc.running && pulse != prev) {
                svc.requestImmediateStatusRefresh();
            }
        } else {
            // Rensa endast web-puls; rör inte färsk native BLE-puls.
            webPulse = -1;
            webPulseAtMs = 0L;
        }
    }

    public static void recordBlePacket(long tsMs, String b64) {
        if (b64 == null || b64.isEmpty()) return;
        synchronized (blePackets) {
            if (blePackets.size() >= MAX_BLE_PACKETS) {
                blePackets.remove(0);
            }
            blePackets.add("[" + tsMs + ",\"" + b64 + "\"]");
        }
    }

    public static String drainBlePacketsJson() {
        synchronized (blePackets) {
            if (blePackets.isEmpty()) return "[]";
            StringBuilder sb = new StringBuilder(blePackets.size() * 32 + 2);
            sb.append('[');
            for (int i = 0; i < blePackets.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append(blePackets.get(i));
            }
            sb.append(']');
            blePackets.clear();
            return sb.toString();
        }
    }

    public static boolean syncActivePlan(String json) {
        CardioForegroundService svc = activeInstance;
        if (svc == null || json == null) return false;
        svc.applyPlan(json);
        return true;
    }

    public static void onWindowFocusChanged(boolean hasFocus) {
        CardioForegroundService svc = activeInstance;
        if (svc == null || !svc.running || !"breathing".equals(svc.mode)) return;
        if (!hasFocus && svc.handler != null) {
            svc.handler.post(() -> {
                if (!svc.running || !"breathing".equals(svc.mode)) return;
                if (System.currentTimeMillis() - svc.lastNotifPushMs >= 120L) {
                    double elapsed = svc.offsetSec + (System.currentTimeMillis() - svc.resumedAtMs) / 1000.0;
                    svc.pushStatusNotification(elapsed);
                }
            });
        }
    }

    private static boolean isContinuousBreathingAudioMode(String m) {
        return "breath_tone".equals(m) || "human_breath".equals(m) || "ocean".equals(m);
    }

    public static void onAppForegroundChanged(boolean inBackground) {
        CardioForegroundService svc = activeInstance;
        if (svc == null) return;
        if (!inBackground) {
            svc.stopBreathingAudio();
            svc.cancelAlertNotification();
            if (!svc.running && svc.pendingCompletionShutdown) {
                svc.stopForegroundAndSelf();
                return;
            }
            if (svc.running && "breathing".equals(svc.mode)) {
                svc.requestImmediateStatusRefresh();
            }
        } else if (svc.running && "breathing".equals(svc.mode) && svc.handler != null) {
            svc.handler.post(() -> {
                if (!svc.running || !"breathing".equals(svc.mode) || !MainActivity.isInBackground) return;
                double elapsed = svc.offsetSec + (System.currentTimeMillis() - svc.resumedAtMs) / 1000.0;
                if (System.currentTimeMillis() - svc.lastNotifPushMs >= 120L) {
                    svc.pushStatusNotification(elapsed);
                }
                if (!svc.soundsMuted && svc.masterVolume > 0.005 && "breath_tone".equals(svc.audioMode)) {
                    BreathState bs = svc.evaluateBreathing(elapsed);
                    if (bs != null && bs.phase != null && bs.phaseRemSec >= 1.2
                            && ("inhale".equals(bs.phase) || "inhale2".equals(bs.phase) || "exhale".equals(bs.phase))) {
                        int seekMs = Math.max(0, (int) Math.round(bs.phaseElapsedSec * 1000.0));
                        svc.playBreathingPad(bs.phase, seekMs);
                    }
                }
            });
        }
    }

    private static int getFreshPulse() {
        long now = System.currentTimeMillis();
        int np = nativePulse;
        long nts = nativePulseAtMs;
        if (np > 0 && nts > 0 && (now - nts) < PULSE_STALE_MS) {
            return np;
        }
        int wp = webPulse;
        long wts = webPulseAtMs;
        if (wp > 0 && wts > 0 && (now - wts) < PULSE_STALE_MS) {
            return wp;
        }
        return -1;
    }

    private static void recordHrSample(double elapsedSec, int pulse) {
        if (pulse <= 0) return;
        int sec = Math.max(0, (int) Math.floor(elapsedSec));
        synchronized (hrSamples) {
            if (hrSamples.size() >= MAX_HR_SAMPLES) {
                hrSamples.remove(0);
            }
            hrSamples.add(new int[]{sec, pulse});
        }
    }

    public static String drainHrSamplesJson() {
        synchronized (hrSamples) {
            if (hrSamples.isEmpty()) return "[]";
            StringBuilder sb = new StringBuilder(hrSamples.size() * 12 + 2);
            sb.append('[');
            for (int i = 0; i < hrSamples.size(); i++) {
                if (i > 0) sb.append(',');
                int[] item = hrSamples.get(i);
                sb.append('[').append(item[0]).append(',').append(item[1]).append(']');
            }
            sb.append(']');
            hrSamples.clear();
            return sb.toString();
        }
    }

    private volatile boolean running = false;
    private String mode = "cardio"; // "cardio" | "workout" | "breathing"
    private String activityName = "Kondition";
    private String langTag = "sv-SE";
    private double offsetSec = 0;
    private long resumedAtMs = 0;
    private double totalSec = 0;
    private boolean soundsMuted = false;
    private boolean voiceMuted = false;
    private boolean hrAlertsEnabled = true;
    private boolean hapticsEnabled = true;
    private boolean vibrateAlerts = false;
    private String audioMode = "chime"; // för breathing: "chime" | "bowl" | "breath_tone" | "off"
    private boolean duckOtherAudio = true;
    private double masterVolume = 0.85;
    private double brakeVolume = 0.85;

    private boolean shouldHoldBgSessionDuck() {
        return running
                && "breathing".equals(mode)
                && duckOtherAudio
                && !soundsMuted
                && masterVolume > 0.005
                && !"off".equals(audioMode);
    }
    private String doneCue = "done";
    private String rhythmLabel = "";
    private int breathOffset = 0;
    private JSONObject breathingPace = null;
    private JSONArray segments = new JSONArray();

    private PowerManager powerManager;

    private int lastSegIdx = -1;
    private int lastBrakeSegIdx = -1;
    private String lastBeepKey = "";
    private String lastBreathPhase = null;
    private long lastNotifPushMs = 0L;
    private long lastHrRecordMs = 0L;

    // Aktiv andningston / klangspår (stoppas direkt vid förgrund, fasbyte eller paus/avslut).
    private volatile AudioTrack activeGlideTrack = null;
    private volatile int activeGlideGen = 0;
    private volatile AudioTrack activeBreathCueTrack = null;
    private volatile int activeBreathCueGen = 0;

    // State för pulszonljud i bakgrunden (cardio).
    private int zoneTrackerSeg = -1;
    private boolean zoneArmed = false;
    private long zoneInSinceMs = -1L;
    private long zoneOutSinceMs = -1L;
    private String zoneOutDir = null;

    private static final long COMPLETION_SHUTDOWN_DELAY_MS = 6200L;
    private volatile boolean pendingCompletionShutdown = false;

    private final Runnable completionShutdownRunnable = new Runnable() {
        @Override
        public void run() {
            pendingCompletionShutdown = false;
            if (!running) {
                stopForegroundAndSelf();
            }
        }
    };

    private final Runnable tickRunnable = new Runnable() {
        @Override
        public void run() {
            if (!running) return;
            onTick();
            if (running) {
                long delay = "breathing".equals(mode) ? 50L : ("workout".equals(mode) ? 200L : 1000L);
                handler.postDelayed(this, delay);
            }
        }
    };

    private boolean isScreenInteractive() {
        try {
            if (powerManager == null) {
                powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
            }
            return powerManager == null || powerManager.isInteractive();
        } catch (Exception e) {
            return true;
        }
    }

    private void requestImmediateStatusRefresh() {
        if (handler == null || !running) return;
        long now = System.currentTimeMillis();
        long minGap = "breathing".equals(mode) ? 200L : 450L;
        if (now - lastNotifPushMs < minGap) return;
        handler.post(() -> {
            if (!running) return;
            double elapsed = offsetSec + (System.currentTimeMillis() - resumedAtMs) / 1000.0;
            pushStatusNotification(elapsed);
        });
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        handler = new Handler(Looper.getMainLooper());
        powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        createChannels();
        acquireWakeLock();
        try {
            tts = new TextToSpeech(getApplicationContext(), status -> {
                if (status == TextToSpeech.SUCCESS && tts != null) {
                    try {
                        tts.setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                .build());
                    } catch (Exception ignored) {}
                    applyTtsLang(langTag);
                    tts.setSpeechRate(0.95f);
                    ttsReady = true;
                }
            });
        } catch (Exception ignored) {}
    }

    private void applyTtsLang(String tag) {
        if (tts == null || tag == null || tag.isEmpty()) return;
        try {
            if (!tag.equals(currentTtsLang)) {
                tts.setLanguage(Locale.forLanguageTag(tag));
                currentTtsLang = tag;
            } else if (!ttsReady) {
                tts.setLanguage(Locale.forLanguageTag(tag));
            }
        } catch (Exception ignored) {}
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            NotificationChannel statusCh = new NotificationChannel(
                    CHANNEL_STATUS,
                    "Tränings- & andningstimer (pågående)",
                    NotificationManager.IMPORTANCE_LOW
            );
            statusCh.setDescription("Visar tid, fas och puls under pågående pass eller andningsövning.");
            statusCh.setShowBadge(false);
            statusCh.enableVibration(false);
            statusCh.setSound(null, null);
            nm.createNotificationChannel(statusCh);

            try { nm.deleteNotificationChannel("pots_cardio_alert_v1"); } catch (Exception ignored) {}
            NotificationChannel alertCh = new NotificationChannel(
                    CHANNEL_ALERT,
                    "Segmentbyten & pass klart (banner)",
                    NotificationManager.IMPORTANCE_HIGH
            );
            alertCh.setDescription("Visar banner och vibration vid nytt moment eller avslutat pass utan systemets aviseringsljud.");
            alertCh.setSound(null, null);
            alertCh.enableVibration(true);
            alertCh.setVibrationPattern(new long[]{0, 220, 100, 220});
            nm.createNotificationChannel(alertCh);

            NotificationChannel quietAlertCh = new NotificationChannel(
                    CHANNEL_ALERT_QUIET,
                    "Segmentbyten & pass klart (utan vibration)",
                    NotificationManager.IMPORTANCE_HIGH
            );
            quietAlertCh.setDescription("Visar banner vid nytt moment eller avslutat pass utan ljud eller vibration.");
            quietAlertCh.setSound(null, null);
            quietAlertCh.enableVibration(false);
            nm.createNotificationChannel(quietAlertCh);
        }
    }

    private String alertChannelId() {
        return vibrateAlerts ? CHANNEL_ALERT : CHANNEL_ALERT_QUIET;
    }

    private void acquireWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && wakeLock == null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PosturePacer::CardioTimerLock");
                wakeLock.setReferenceCounted(false);
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(90 * 60 * 1000L);
            }
        } catch (Exception ignored) {}
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
    }

    private volatile MediaPlayer activePadPlayer = null;
    private volatile LoudnessEnhancer activePadEnhancer = null;

    private void stopContinuousTone() {
        activeGlideGen++;
        AudioTrack tr = activeGlideTrack;
        activeGlideTrack = null;
        if (tr != null) {
            try { tr.stop(); } catch (Exception ignored) {}
            try { tr.release(); } catch (Exception ignored) {}
        }
        LoudnessEnhancer le = activePadEnhancer;
        activePadEnhancer = null;
        if (le != null) {
            try { le.release(); } catch (Exception ignored) {}
        }
        MediaPlayer mp = activePadPlayer;
        activePadPlayer = null;
        if (mp != null) {
            try { mp.stop(); } catch (Exception ignored) {}
            try { mp.release(); } catch (Exception ignored) {}
        }
    }

    private void stopBreathingAudio() {
        stopContinuousTone();
        activeBreathCueGen++;
        AudioTrack cue = activeBreathCueTrack;
        activeBreathCueTrack = null;
        if (cue != null) {
            try { cue.stop(); } catch (Exception ignored) {}
            try { cue.release(); } catch (Exception ignored) {}
        }
    }

    private boolean isEnglish() {
        return langTag != null && langTag.toLowerCase(Locale.US).startsWith("en");
    }

    private void cancelAlertNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(NOTIF_ALERT_ID);
        } catch (Exception ignored) {}
    }

    public static void stopActiveService(Context ctx) {
        CardioForegroundService svc = activeInstance;
        if (svc != null) {
            svc.cancelAlertNotification();
            svc.stopForegroundAndSelf();
        } else if (ctx != null) {
            try {
                NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(NOTIF_ALERT_ID);
            } catch (Exception ignored) {}
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            cancelAlertNotification();
            stopForegroundAndSelf(startId);
            return START_NOT_STICKY;
        }

        if (ACTION_PULSE.equals(intent.getAction())) {
            updateLivePulse(intent.getIntExtra("pulse", -1));
            return START_NOT_STICKY;
        }

        if (ACTION_SYNC.equals(intent.getAction())) {
            String json = intent.getStringExtra("plan");
            if (json != null) {
                applyPlan(json);
            }
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopForegroundAndSelf();
        super.onTaskRemoved(rootIntent);
    }

    private void resetZoneTracker(int segIdx) {
        zoneTrackerSeg = segIdx;
        zoneArmed = false;
        zoneInSinceMs = -1L;
        zoneOutSinceMs = -1L;
        zoneOutDir = null;
    }

    private String updateZoneCue(long nowMs, int bpm, int segIdx, JSONObject seg) {
        if (segIdx != zoneTrackerSeg) resetZoneTracker(segIdx);
        if (bpm <= 0 || seg == null) {
            zoneInSinceMs = -1L;
            zoneOutSinceMs = -1L;
            zoneOutDir = null;
            return null;
        }
        boolean hasLow = !seg.isNull("low");
        boolean hasHigh = !seg.isNull("high");
        if (!hasLow && !hasHigh) {
            zoneInSinceMs = -1L;
            zoneOutSinceMs = -1L;
            zoneOutDir = null;
            return null;
        }
        int low = hasLow ? seg.optInt("low", 0) : Integer.MIN_VALUE;
        int high = hasHigh ? seg.optInt("high", 0) : Integer.MAX_VALUE;
        boolean inside = (!hasLow || bpm >= low) && (!hasHigh || bpm <= high);
        if (inside) {
            zoneOutSinceMs = -1L;
            zoneOutDir = null;
            if (zoneArmed) return null;
            if (zoneInSinceMs < 0) zoneInSinceMs = nowMs;
            if (nowMs - zoneInSinceMs < ZONE_ENTER_DELAY_MS) return null;
            zoneArmed = true;
            return "entered";
        }
        zoneInSinceMs = -1L;
        if (!zoneArmed) return null;
        String outsideDir = null;
        if (hasHigh && bpm >= high + ZONE_MARGIN_BPM) {
            outsideDir = "above";
        } else if (hasLow && bpm <= low - ZONE_MARGIN_BPM) {
            outsideDir = "below";
        }
        if (outsideDir == null) {
            zoneOutSinceMs = -1L;
            zoneOutDir = null;
            return null;
        }
        if (!outsideDir.equals(zoneOutDir)) {
            zoneOutDir = outsideDir;
            zoneOutSinceMs = nowMs;
            return null;
        }
        if (nowMs - zoneOutSinceMs < ZONE_LEAVE_DELAY_MS) return null;
        zoneArmed = false;
        zoneOutSinceMs = -1L;
        zoneOutDir = null;
        return outsideDir;
    }

    private void applyPlan(String json) {
        try {
            JSONObject obj = new JSONObject(json);
            pendingCompletionShutdown = false;
            if (handler != null) handler.removeCallbacks(completionShutdownRunnable);
            this.running = obj.optBoolean("running", false);
            if (!this.running) {
                stopForegroundAndSelf();
                return;
            }
            String nextMode = obj.optString("mode", "cardio");
            String prevBreathPhase = "breathing".equals(this.mode) ? this.lastBreathPhase : null;
            if (!nextMode.equals(this.mode)) {
                stopBreathingAudio();
                if ("breathing".equals(this.mode)) {
                    BreathingAudioFocus.setBackgroundSessionDuck(this, false);
                }
                this.lastSegIdx = -1;
                this.lastBrakeSegIdx = -1;
                this.lastBeepKey = "";
                this.lastBreathPhase = null;
                prevBreathPhase = null;
            }
            this.mode = nextMode;
            this.activityName = obj.optString("activity", "breathing".equals(nextMode) ? "Andning" : "Kondition");
            this.langTag = obj.optString("lang", "sv-SE");
            if (ttsReady) applyTtsLang(this.langTag);

            this.offsetSec = obj.optDouble("offset", 0);
            this.resumedAtMs = obj.optLong("resumedAt", System.currentTimeMillis());
            this.totalSec = obj.optDouble("totalSec", 0);
            if (!obj.isNull("pulse")) {
                int p = obj.optInt("pulse", -1);
                if (p > 0) {
                    updateLivePulse(p);
                }
            }
            this.soundsMuted = obj.optBoolean("muted", false);
            this.voiceMuted = obj.optBoolean("voiceMuted", false);
            this.hrAlertsEnabled = obj.optBoolean("hrAlerts", "cardio".equals(nextMode));
            this.hapticsEnabled = obj.optBoolean("haptics", true);
            this.vibrateAlerts = obj.optBoolean("vibrateAlerts", false);
            this.audioMode = obj.optString("audioMode", "chime");
            this.duckOtherAudio = obj.optBoolean("duckOtherAudio", true);
            this.masterVolume = Math.max(0.0, Math.min(5.0, obj.optDouble("volume", 0.85)));
            this.brakeVolume = Math.max(0.0, Math.min(3.0, obj.optDouble("brakeVolume", this.masterVolume)));
            String dc = obj.optString("doneCue", "done");
            this.doneCue = (dc == null || dc.isEmpty()) ? "done" : dc;
            this.rhythmLabel = obj.optString("rhythmLabel", "");
            this.breathOffset = Math.max(0, obj.optInt("breathOffset", 0));
            this.breathingPace = obj.optJSONObject("pace");
            this.segments = obj.optJSONArray("segments");
            if (this.segments == null) this.segments = new JSONArray();

            double elapsed = offsetSec + (System.currentTimeMillis() - resumedAtMs) / 1000.0;
            int segIdx = findSegmentIndex(elapsed);
            if (segIdx != this.lastSegIdx) {
                resetZoneTracker(segIdx);
                this.lastBrakeSegIdx = -1;
            }
            this.lastSegIdx = segIdx;
            if ("breathing".equals(this.mode)) {
                BreathState bs = evaluateBreathing(elapsed);
                String nextPhase = bs != null ? bs.phase : null;
                this.lastBreathPhase = nextPhase;
                BreathingAudioFocus.setBackgroundSessionDuck(this, shouldHoldBgSessionDuck());
                boolean wantBgCont = MainActivity.isInBackground
                        && !this.soundsMuted
                        && this.masterVolume > 0.005
                        && isContinuousBreathingAudioMode(this.audioMode)
                        && nextPhase != null;
                if (!wantBgCont) {
                    stopContinuousTone();
                }
                if (prevBreathPhase == null && nextPhase != null && MainActivity.isInBackground) {
                    triggerBreathingPhaseCue(nextPhase, bs.phaseDurSec);
                }
            } else {
                this.lastBreathPhase = null;
                BreathingAudioFocus.setBackgroundSessionDuck(this, false);
            }

            acquireWakeLock();
            cancelAlertNotification();
            Notification initial = buildStatusNotification(elapsed);
            lastNotifPushMs = System.currentTimeMillis();
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIF_STATUS_ID, initial, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIF_STATUS_ID, initial);
            }

            handler.removeCallbacks(tickRunnable);
            long delay = "breathing".equals(mode) ? 50L : ("workout".equals(mode) ? 200L : 1000L);
            handler.postDelayed(tickRunnable, delay);
        } catch (Exception e) {
            stopForegroundAndSelf();
        }
    }

    private int findSegmentIndex(double elapsed) {
        int idx = 0;
        for (int i = 0; i < segments.length(); i++) {
            JSONObject s = segments.optJSONObject(i);
            if (s != null && elapsed >= s.optDouble("start", 0)) {
                idx = i;
            }
        }
        return idx;
    }

    private static class BreathState {
        String phase;
        double phaseDurSec;
        double phaseElapsedSec;
        double phaseRemSec;
        double phaseProgress;
        double orbScale;
        double bpm;
        int breathNumber;
        String rhythmText;
        String stageTitle;
        String stageTarget;
        double stageDurSec;
        double stageRemSec;
    }

    private String formatSecCompact(double sec) {
        double r = Math.round(sec * 10.0) / 10.0;
        if (Math.abs(r - Math.rint(r)) < 0.05) {
            return ((int) Math.rint(r)) + "s";
        }
        return String.format(Locale.US, "%.1fs", r);
    }

    private String formatPaceRhythm(JSONObject pace, boolean isEn) {
        if (pace == null) return "";
        String pattern = pace.optString("pattern", "standard");
        double in1 = Math.max(0.0, pace.optDouble("inhaleSec", 4.0));
        double in2 = "cyclic_sigh".equals(pattern) ? Math.max(0.0, pace.optDouble("inhale2Sec", 0.0)) : 0.0;
        double hIn = "cyclic_sigh".equals(pattern) ? 0.0 : Math.max(0.0, pace.optDouble("holdInSec", 0.0));
        double out = Math.max(0.0, pace.optDouble("exhaleSec", 6.0));
        double hOut = Math.max(0.0, pace.optDouble("holdOutSec", 0.0));
        String inLbl = "in";
        String outLbl = isEn ? "out" : "ut";
        if ("cyclic_sigh".equals(pattern) && in2 > 0) {
            return formatSecCompact(in1) + "+" + formatSecCompact(in2) + " " + inLbl + " · " + formatSecCompact(out) + " " + outLbl;
        }
        StringBuilder sb = new StringBuilder();
        sb.append(formatSecCompact(in1)).append(' ').append(inLbl);
        if (hIn > 0) sb.append(" · ").append(formatSecCompact(hIn)).append(isEn ? " hold" : " paus");
        sb.append(" · ").append(formatSecCompact(out)).append(' ').append(outLbl);
        if (hOut > 0) sb.append(" · ").append(formatSecCompact(hOut)).append(isEn ? " rest" : " vila");
        return sb.toString();
    }

    private BreathState evaluateBreathing(double elapsed) {
        boolean isEn = isEnglish();
        JSONObject activePace = this.breathingPace;
        double originSec = activePace != null ? activePace.optDouble("cycleOriginSec", 0.0) : 0.0;
        String stageTitle = "";
        String stageTarget = "";
        double stageDurSec = totalSec;
        double stageRemSec = totalSec > 0 ? Math.max(0.0, totalSec - elapsed) : 0.0;

        if (segments != null && segments.length() > 0) {
            int sIdx = findSegmentIndex(elapsed);
            JSONObject seg = segments.optJSONObject(sIdx);
            if (seg != null) {
                stageTitle = seg.optString("phase", "");
                stageTarget = seg.optString("target", "");
                double segStart = seg.optDouble("start", 0.0);
                stageDurSec = seg.optDouble("seconds", 0.0);
                stageRemSec = Math.max(0.0, segStart + stageDurSec - elapsed);
                if (seg.has("pace")) {
                    if (seg.isNull("pace")) {
                        activePace = null;
                    } else {
                        activePace = seg.optJSONObject("pace");
                        originSec = segStart;
                    }
                }
            }
        }

        if (activePace == null) {
            BreathState none = new BreathState();
            none.phase = null;
            none.orbScale = 0.5;
            none.stageTitle = stageTitle;
            none.stageTarget = stageTarget;
            none.stageDurSec = stageDurSec;
            none.stageRemSec = stageRemSec;
            return none;
        }

        String pattern = activePace.optString("pattern", "standard");
        double in1 = Math.max(0.0, activePace.optDouble("inhaleSec", 4.0));
        double in2 = "cyclic_sigh".equals(pattern) ? Math.max(0.0, activePace.optDouble("inhale2Sec", 0.0)) : 0.0;
        double hIn = "cyclic_sigh".equals(pattern) ? 0.0 : Math.max(0.0, activePace.optDouble("holdInSec", 0.0));
        double out = Math.max(0.0, activePace.optDouble("exhaleSec", 6.0));
        double hOut = Math.max(0.0, activePace.optDouble("holdOutSec", 0.0));
        double cycleSec = in1 + in2 + hIn + out + hOut;
        if (cycleSec <= 0.1) cycleSec = 10.0;

        double local = Math.max(0.0, elapsed - originSec);
        int cycleIdx = (int) Math.floor(local / cycleSec);
        double pos = local % cycleSec;

        BreathState st = new BreathState();
        st.bpm = activePace.optDouble("bpm", 60.0 / cycleSec);
        st.breathNumber = breathOffset + cycleIdx + 1;
        st.rhythmText = (rhythmLabel != null && !rhythmLabel.isEmpty() && (segments == null || segments.length() == 0))
                ? rhythmLabel
                : formatPaceRhythm(activePace, isEn);
        st.stageTitle = stageTitle;
        st.stageTarget = stageTarget;
        st.stageDurSec = stageDurSec;
        st.stageRemSec = stageRemSec;

        if (pos < in1) {
            st.phase = "inhale";
            st.phaseDurSec = in1;
            st.phaseElapsedSec = pos;
            st.phaseRemSec = Math.max(0.0, in1 - pos);
            st.phaseProgress = in1 > 0.01 ? Math.max(0.0, Math.min(1.0, pos / in1)) : 1.0;
            st.orbScale = 0.5 - 0.5 * Math.cos(Math.PI * st.phaseProgress);
            return st;
        }
        pos -= in1;
        if (in2 > 0 && pos < in2) {
            st.phase = "inhale2";
            st.phaseDurSec = in2;
            st.phaseElapsedSec = pos;
            st.phaseRemSec = Math.max(0.0, in2 - pos);
            st.phaseProgress = Math.max(0.0, Math.min(1.0, pos / in2));
            st.orbScale = 0.78 + 0.22 * (0.5 - 0.5 * Math.cos(Math.PI * st.phaseProgress));
            return st;
        }
        pos -= in2;
        if (hIn > 0 && pos < hIn) {
            st.phase = "hold_in";
            st.phaseDurSec = hIn;
            st.phaseElapsedSec = pos;
            st.phaseRemSec = Math.max(0.0, hIn - pos);
            st.phaseProgress = Math.max(0.0, Math.min(1.0, pos / hIn));
            st.orbScale = 1.0;
            return st;
        }
        pos -= hIn;
        if (pos < out) {
            st.phase = "exhale";
            st.phaseDurSec = out;
            st.phaseElapsedSec = pos;
            st.phaseRemSec = Math.max(0.0, out - pos);
            st.phaseProgress = out > 0.01 ? Math.max(0.0, Math.min(1.0, pos / out)) : 1.0;
            st.orbScale = 0.5 + 0.5 * Math.cos(Math.PI * st.phaseProgress);
            return st;
        }
        pos -= out;
        st.phase = "hold_out";
        st.phaseDurSec = hOut;
        st.phaseElapsedSec = pos;
        st.phaseRemSec = Math.max(0.0, hOut - pos);
        st.phaseProgress = hOut > 0.01 ? Math.max(0.0, Math.min(1.0, pos / hOut)) : 1.0;
        st.orbScale = 0.0;
        return st;
    }

    private void onTick() {
        if (!running) return;
        long now = System.currentTimeMillis();
        double elapsed = offsetSec + (now - resumedAtMs) / 1000.0;

        if (elapsed >= totalSec && totalSec > 0) {
            running = false;
            if (handler != null) handler.removeCallbacks(tickRunnable);
            stopBreathingAudio();
            boolean inBg = MainActivity.isInBackground;
            onSessionCompleted();
            if (inBg && handler != null) {
                pendingCompletionShutdown = true;
                handler.removeCallbacks(completionShutdownRunnable);
                handler.postDelayed(completionShutdownRunnable, COMPLETION_SHUTDOWN_DELAY_MS);
            } else {
                stopForegroundAndSelf();
            }
            return;
        }

        int pulse = getFreshPulse();
        if (now - lastHrRecordMs >= 950L) {
            lastHrRecordMs = now;
            recordHrSample(elapsed, pulse);
        }

        if ("breathing".equals(mode)) {
            onBreathingTick(now, elapsed);
        } else if ("workout".equals(mode)) {
            onWorkoutTick(now, elapsed);
        } else {
            onCardioTick(now, elapsed, pulse);
        }
    }

    private void onCardioTick(long now, double elapsed, int pulse) {
        int segIdx = findSegmentIndex(elapsed);
        JSONObject seg = segments.optJSONObject(segIdx);
        if (seg != null) {
            double segStart = seg.optDouble("start", 0);
            double segDur = seg.optDouble("seconds", 0);
            double segRem = Math.max(0, segStart + segDur - elapsed);

            // Segment change in background!
            if (lastSegIdx != -1 && segIdx != lastSegIdx) {
                lastSegIdx = segIdx;
                resetZoneTracker(segIdx);
                onSegmentChanged(seg, segRem);
            } else {
                lastSegIdx = segIdx;
                int secLeft = (int) Math.ceil(segRem);
                if (secLeft >= 1 && secLeft <= 3 && MainActivity.isInBackground) {
                    String key = segIdx + "-" + secLeft;
                    if (!key.equals(lastBeepKey)) {
                        lastBeepKey = key;
                        playBeep(false);
                    }
                }
            }

            // Håll alltid zontrackern synkad så övergången till bakgrund inte tappar armerad status.
            String zoneCue = updateZoneCue(now, pulse, segIdx, seg);
            if (zoneCue != null && MainActivity.isInBackground && hrAlertsEnabled && !soundsMuted) {
                playZoneCueSound(zoneCue);
                if ("above".equals(zoneCue)) {
                    vibrateAlways(new long[]{0, 120, 80, 120});
                }
            }
        }

        pushStatusNotification(elapsed);
    }

    private void triggerBreathingPhaseCue(String curPhase, double phaseDurSec) {
        if (curPhase == null) return;
        if (!soundsMuted && masterVolume > 0.005) {
            if ("chime".equals(audioMode)) {
                playBreathingChime(curPhase);
            } else if ("bowl".equals(audioMode)) {
                playBreathingBowl(curPhase);
            } else if ("breath_tone".equals(audioMode)) {
                playBreathingPad(curPhase, 0);
            } else if ("human_breath".equals(audioMode)) {
                playHumanBreath(curPhase, phaseDurSec);
            } else if ("ocean".equals(audioMode)) {
                playOceanWave(curPhase, phaseDurSec);
            }
        }
        if (hapticsEnabled) {
            if ("inhale".equals(curPhase)) vibrateAlways(new long[]{0, 25});
            else if ("inhale2".equals(curPhase)) vibrateAlways(new long[]{0, 15});
            else if ("exhale".equals(curPhase)) vibrateAlways(new long[]{0, 18, 45, 18});
        }
    }

    private void onBreathingTick(long now, double elapsed) {
        boolean notifDirty = false;
        if (segments != null && segments.length() > 1) {
            int segIdx = findSegmentIndex(elapsed);
            if (lastSegIdx != -1 && segIdx != lastSegIdx) {
                lastSegIdx = segIdx;
                notifDirty = true;
                if (MainActivity.isInBackground && !soundsMuted && masterVolume > 0.005) {
                    playBreathingTransitionChime();
                }
            } else {
                lastSegIdx = segIdx;
            }
        }

        double remTotal = totalSec > 0 ? Math.max(0.0, totalSec - elapsed) : 999.0;
        BreathState bs = evaluateBreathing(elapsed);
        String curPhase = bs != null ? bs.phase : null;
        if (curPhase != null && !curPhase.equals(lastBreathPhase)) {
            lastBreathPhase = curPhase;
            notifDirty = true;
            if (MainActivity.isInBackground && remTotal >= 1.8) {
                triggerBreathingPhaseCue(curPhase, bs.phaseDurSec);
            }
        } else if (curPhase == null && lastBreathPhase != null) {
            lastBreathPhase = null;
            notifDirty = true;
            stopContinuousTone();
        }
        if (MainActivity.isInBackground && remTotal < 4.5) {
            float fade = (float) Math.max(0.04, 0.5 - 0.5 * Math.cos(Math.PI * remTotal / 4.5));
            MediaPlayer mp = activePadPlayer;
            if (mp != null) {
                float baseVol = masterVolume <= 1.0
                        ? (float) Math.max(0.02, masterVolume * 0.78)
                        : (float) Math.min(1.0, 0.78 + ((masterVolume - 1.0) / 4.0) * 0.22);
                float v = Math.max(0.005f, baseVol * fade);
                try { mp.setVolume(v, v); } catch (Exception ignored) {}
            }
            AudioTrack tr = activeGlideTrack;
            if (tr != null) {
                try { tr.setVolume(fade); } catch (Exception ignored) {}
            }
        }

        boolean interactive = isScreenInteractive();
        boolean inBgOrShade = MainActivity.isInBackground || !MainActivity.hasWindowFocus;
        long notifIntervalMs;
        if (!interactive) {
            notifIntervalMs = 3000L;
        } else if (inBgOrShade) {
            // ~3 fps (330 ms) — högsta stabila takten på Samsung utan att notisen hakar upp sig.
            notifIntervalMs = 330L;
        } else {
            // Inne i appen behöver notisen inte animeras; spara kvot och håll statusikonen lugn.
            notifIntervalMs = 5000L;
        }

        if (notifDirty || (now - lastNotifPushMs >= notifIntervalMs)) {
            pushStatusNotification(elapsed);
        }
    }

    private void onWorkoutTick(long now, double elapsed) {
        int segIdx = findSegmentIndex(elapsed);
        JSONObject seg = segments.optJSONObject(segIdx);
        boolean notifDirty = false;
        if (seg != null) {
            double segStart = seg.optDouble("start", 0);
            double segDur = seg.optDouble("seconds", 0);
            double segRem = Math.max(0, segStart + segDur - elapsed);
            double inSeg = Math.max(0, elapsed - segStart);

            if (lastSegIdx != -1 && segIdx != lastSegIdx) {
                lastSegIdx = segIdx;
                lastBrakeSegIdx = -1;
                notifDirty = true;
                if (MainActivity.isInBackground) {
                    String cue = seg.optString("cue", "");
                    if (!cue.isEmpty() && !soundsMuted) {
                        playWorkoutCue(cue);
                    }
                    String spk = seg.optString("speak", "");
                    if (!spk.isEmpty()) {
                        speak(spk);
                    }
                    if (seg.optBoolean("alert", false)) {
                        showWorkoutAlertBanner(seg, segRem);
                    }
                }
            } else {
                lastSegIdx = segIdx;
            }

            // Broms-cue ("tock" 350 Hz) vid angiven sekund in i arbetsfasen
            double brakeAt = seg.optDouble("brakeAt", -1.0);
            if (brakeAt >= 0 && inSeg >= brakeAt && lastBrakeSegIdx != segIdx) {
                lastBrakeSegIdx = segIdx;
                notifDirty = true;
                if (MainActivity.isInBackground && !soundsMuted && brakeVolume > 0.005) {
                    playWorkoutCue("brake");
                }
            }

            // 3-2-1 nedräkningspip i slutet av vila
            if (seg.optBoolean("countdown", false) && MainActivity.isInBackground && !soundsMuted) {
                int secLeft = (int) Math.ceil(segRem);
                if (secLeft >= 1 && secLeft <= 3) {
                    String key = segIdx + "-" + secLeft;
                    if (!key.equals(lastBeepKey)) {
                        lastBeepKey = key;
                        playWorkoutCue("countdown");
                    }
                }
            }
        }

        if (notifDirty || (now - lastNotifPushMs >= 1000L)) {
            pushStatusNotification(elapsed);
        }
    }

    private void showWorkoutAlertBanner(JSONObject seg, double remaining) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        boolean isEn = isEnglish();
        String phase = seg.optString("phase", "");
        String target = seg.optString("target", "");
        String body = (target.isEmpty() ? "" : target + " · ") + formatTime(Math.ceil(remaining)) + (isEn ? " left" : " kvar");
        Notification alert = buildBaseBuilder(alertChannelId())
                .setContentTitle(activityName + (phase.isEmpty() ? "" : " · " + phase))
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .build();
        try { nm.notify(NOTIF_ALERT_ID, alert); } catch (Exception ignored) {}
    }

    private void pushStatusNotification(double elapsed) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            lastNotifPushMs = System.currentTimeMillis();
            try { nm.notify(NOTIF_STATUS_ID, buildStatusNotification(elapsed)); } catch (Exception ignored) {}
        }
    }

    private void onSegmentChanged(JSONObject seg, double remaining) {
        boolean isEn = isEnglish();
        String phase = seg.optString("phase", isEn ? "New segment" : "Nytt segment");
        String target = seg.optString("target", "");
        int mins = (int) Math.round(seg.optDouble("seconds", 60) / 60.0);

        if (MainActivity.isInBackground) {
            playBeep(true);
            vibrate(new long[]{0, 220, 100, 220});
            String minUnit = isEn ? (mins == 1 ? " minute. " : " minutes. ") : (mins == 1 ? " minut. " : " minuter. ");
            speak(phase + ". " + mins + minUnit + target);
        }

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && MainActivity.isInBackground) {
            String body = (isEn ? "New segment · " : "Nytt segment · ") + formatTime(Math.ceil(remaining)) + (isEn ? " left\n" : " kvar\n") + target;
            Notification alert = buildBaseBuilder(alertChannelId())
                    .setContentTitle(activityName + " · " + phase)
                    .setContentText(body)
                    .setStyle(new Notification.BigTextStyle().bigText(body))
                    .setAutoCancel(true)
                    .build();
            try { nm.notify(NOTIF_ALERT_ID, alert); } catch (Exception ignored) {}
        }
    }

    private void onSessionCompleted() {
        boolean isEn = isEnglish();
        if ("breathing".equals(mode)) {
            stopContinuousTone();
            if (!MainActivity.isInBackground) {
                BreathingAudioFocus.setBackgroundSessionDuck(this, false);
            }
            if (MainActivity.isInBackground) {
                if (!soundsMuted && masterVolume > 0.005) {
                    playBreathingCompleteChord();
                }
                if (hapticsEnabled) {
                    vibrateAlways(new long[]{0, 40, 80, 40});
                }
            }
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && MainActivity.isInBackground) {
                String body = isEn
                        ? "Breathing session complete. Open the app to see your summary."
                        : "Andningspasset är klart! Öppna appen för att se din sammanfattning.";
                Notification done = buildBaseBuilder(alertChannelId())
                        .setContentTitle(activityName + (isEn ? " · Done!" : " · Klart!"))
                        .setContentText(body)
                        .setStyle(new Notification.BigTextStyle().bigText(body))
                        .setAutoCancel(true)
                        .build();
                try { nm.notify(NOTIF_ALERT_ID, done); } catch (Exception ignored) {}
            }
            return;
        }

        if ("workout".equals(mode)) {
            if (MainActivity.isInBackground) {
                if (!soundsMuted) {
                    playWorkoutCue(doneCue);
                }
                vibrate(new long[]{0, 200, 100, 250});
                speak(isEn ? "Workout complete. Great job!" : "Passet är klart. Bra jobbat!");
            }
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && MainActivity.isInBackground) {
                String body = isEn
                        ? "Workout complete! Great job – open the app to save."
                        : "Passet är klart! Bra jobbat – öppna appen för att spara.";
                Notification done = buildBaseBuilder(alertChannelId())
                        .setContentTitle(activityName + (isEn ? " · Done!" : " · Klart!"))
                        .setContentText(body)
                        .setStyle(new Notification.BigTextStyle().bigText(body))
                        .setAutoCancel(true)
                        .build();
                try { nm.notify(NOTIF_ALERT_ID, done); } catch (Exception ignored) {}
            }
            return;
        }

        // Default cardio completion
        if (MainActivity.isInBackground) {
            if (!soundsMuted) {
                playCardioDoneCue();
            }
            vibrate(new long[]{0, 250, 100, 250, 100, 400});
            speak(isEn ? "Workout complete. Great job!" : "Passet är klart. Bra jobbat!");
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && MainActivity.isInBackground) {
            String body = isEn
                    ? "Workout complete! Great job – open the app to save."
                    : "Passet är klart! Bra jobbat – öppna appen för att spara.";
            Notification done = buildBaseBuilder(alertChannelId())
                    .setContentTitle(activityName + (isEn ? " · Done!" : " · Klart!"))
                    .setContentText(body)
                    .setStyle(new Notification.BigTextStyle().bigText(body))
                    .setAutoCancel(true)
                    .build();
            try { nm.notify(NOTIF_ALERT_ID, done); } catch (Exception ignored) {}
        }
    }

    private void playCardioDoneCue() {
        if (soundsMuted || masterVolume <= 0.005) return;
        playSineNotes(new double[][]{
                {660.0, 600.0, 0.0, 2.5, 50.0},
                {880.0, 800.0, 250.0, 2.5, 50.0}
        }, masterVolume, "PotsCardioDone");
    }

    private void playBeep(boolean high) {
        if (soundsMuted || masterVolume <= 0.005) return;
        if (high) {
            playSineNotes(new double[][]{{880.0, 350.0, 0.0, 2.5, 30.0}}, masterVolume, "PotsCardioSeg");
        } else {
            playSineNotes(new double[][]{{660.0, 150.0, 0.0, 2.5, 12.0}}, masterVolume, "PotsCardioBeep");
        }
    }

    private static double softLimit(double x) {
        double abs = Math.abs(x);
        if (abs <= 0.72) return x;
        // Mjuk tanh-kompression ovanför 0.72 så höga volymlägen (upp till 500%) förblir varma utan klippning.
        double excess = (abs - 0.72) / 0.24;
        double limited = 0.72 + 0.24 * Math.tanh(excess);
        return x < 0 ? -limited : limited;
    }

    // Mjuk sinuston-syntes (spegel av Web Audio i ui-breathing.jsx & index.html).
    // notes: { freqHz, durMs, delayMs, peakGain, attackMs }
    private void playSineNotes(final double[][] notes, final double volScale, final String threadName) {
        playSineNotes(notes, volScale, threadName, false, false);
    }

    private void playSineNotes(final double[][] notes, final double volScale, final String threadName, final boolean isBreathCue) {
        playSineNotes(notes, volScale, threadName, isBreathCue, isBreathCue);
    }

    private void playSineNotes(final double[][] notes, final double volScale, final String threadName, final boolean isBreathCue, final boolean useGuidanceAttr) {
        if (notes == null || notes.length == 0 || volScale <= 0.005) return;
        final int cueGen;
        if (isBreathCue) {
            cueGen = ++activeBreathCueGen;
            AudioTrack prev = activeBreathCueTrack;
            activeBreathCueTrack = null;
            if (prev != null) {
                try { prev.stop(); } catch (Exception ignored) {}
                try { prev.release(); } catch (Exception ignored) {}
            }
        } else {
            cueGen = 0;
        }
        Thread t = new Thread(() -> {
            AudioTrack track = null;
            try {
                final int sampleRate = 44100;
                double totalMs = 0.0;
                for (double[] n : notes) {
                    totalMs = Math.max(totalMs, n[2] + n[1]);
                }
                int totalSamples = (int) Math.ceil((totalMs + 60.0) * sampleRate / 1000.0);
                double[] mix = new double[totalSamples];

                for (double[] n : notes) {
                    double freq = n[0];
                    int durSamples = (int) Math.round(n[1] * sampleRate / 1000.0);
                    int startSample = (int) Math.round(n[2] * sampleRate / 1000.0);
                    double peak = n[3] * volScale;
                    int attackSamples = Math.max(1, (int) Math.round(n[4] * sampleRate / 1000.0));

                    for (int i = 0; i < durSamples; i++) {
                        int idx = startSample + i;
                        if (idx >= totalSamples) break;
                        double s = Math.sin(2.0 * Math.PI * freq * i / sampleRate);
                        double env;
                        if (i < attackSamples) {
                            env = (double) i / attackSamples;
                        } else {
                            double progress = (double) (i - attackSamples) / Math.max(1, durSamples - attackSamples);
                            env = Math.pow(0.0008, progress);
                        }
                        mix[idx] += s * peak * env;
                    }
                }

                short[] pcm = new short[totalSamples];
                for (int i = 0; i < totalSamples; i++) {
                    double v = softLimit(mix[i]);
                    pcm[i] = (short) Math.round(Math.max(-0.98, Math.min(0.98, v)) * Short.MAX_VALUE);
                }

                if (isBreathCue && (cueGen != activeBreathCueGen || !MainActivity.isInBackground)) return;

                if (!isBreathCue) {
                    int byteLen = pcm.length * 2;
                    AudioAttributes attrs = useGuidanceAttr
                            ? BreathingAudioFocus.buildBreathingAttributes(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            : new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_MEDIA)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build();
                    track = new AudioTrack.Builder()
                            .setAudioAttributes(attrs)
                            .setAudioFormat(new AudioFormat.Builder()
                                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                    .setSampleRate(sampleRate)
                                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                                    .build())
                            .setBufferSizeInBytes(byteLen)
                            .setTransferMode(AudioTrack.MODE_STATIC)
                            .build();

                    if (track.getState() != AudioTrack.STATE_INITIALIZED) return;
                    track.write(pcm, 0, pcm.length);
                    track.play();
                    Thread.sleep((long) Math.ceil(totalMs) + 180L);
                } else {
                    int minBuf = AudioTrack.getMinBufferSize(
                            sampleRate,
                            AudioFormat.CHANNEL_OUT_MONO,
                            AudioFormat.ENCODING_PCM_16BIT
                    );
                    int bufBytes = Math.max(minBuf > 0 ? minBuf * 2 : 8192, 16384);
                    if (pcm.length * 2 < bufBytes) {
                        short[] padded = new short[bufBytes / 2];
                        System.arraycopy(pcm, 0, padded, 0, pcm.length);
                        pcm = padded;
                    }

                    track = new AudioTrack.Builder()
                            .setAudioAttributes(BreathingAudioFocus.buildBreathingAttributes(AudioAttributes.CONTENT_TYPE_SONIFICATION))
                            .setAudioFormat(new AudioFormat.Builder()
                                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                    .setSampleRate(sampleRate)
                                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                                    .build())
                            .setBufferSizeInBytes(bufBytes)
                            .setTransferMode(AudioTrack.MODE_STREAM)
                            .build();

                    if (track.getState() != AudioTrack.STATE_INITIALIZED) return;

                    if (cueGen != activeBreathCueGen || !MainActivity.isInBackground) return;
                    activeBreathCueTrack = track;

                    track.play();
                    int offset = 0;
                    final int chunk = 4096;
                    while (offset < pcm.length) {
                        if (cueGen != activeBreathCueGen || !MainActivity.isInBackground) {
                            break;
                        }
                        int count = Math.min(chunk, pcm.length - offset);
                        int written = track.write(pcm, offset, count);
                        if (written <= 0) break;
                        offset += written;
                    }
                    if (cueGen == activeBreathCueGen && MainActivity.isInBackground) {
                        // Vänta ut kvarvarande buffert i AudioFlinger så slutet på tonen aldrig klipps av.
                        int tailMs = Math.min(240, Math.max(80, (bufBytes * 1000) / (sampleRate * 2) + 40));
                        Thread.sleep(tailMs);
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (track != null) {
                    if (isBreathCue && activeBreathCueTrack == track) {
                        activeBreathCueTrack = null;
                    }
                    try { track.stop(); } catch (Exception ignored) {}
                    try { track.release(); } catch (Exception ignored) {}
                }
            }
        }, threadName);
        t.setDaemon(true);
        t.start();
    }

    private void playBreathingChime(String phase) {
        double v = Math.min(1.65, Math.max(0.05, masterVolume * 0.55));
        if ("inhale".equals(phase)) {
            playSineNotes(new double[][]{
                    {220.0, 580.0, 0.0, 0.88, 90.0},
                    {261.6, 780.0, 160.0, 0.72, 90.0}
            }, v, "PotsBreathChime", true);
        } else if ("inhale2".equals(phase)) {
            playSineNotes(new double[][]{
                    {293.7, 450.0, 0.0, 0.65, 90.0}
            }, v, "PotsBreathChime", true);
        } else if ("exhale".equals(phase)) {
            playSineNotes(new double[][]{
                    {261.6, 520.0, 0.0, 0.85, 90.0},
                    {196.0, 850.0, 170.0, 0.92, 90.0}
            }, v, "PotsBreathChime", true);
        }
    }

    private void playBreathingTransitionChime() {
        double v = Math.min(1.2, Math.max(0.04, masterVolume * 0.35));
        playSineNotes(new double[][]{
                {293.66, 1300.0, 0.0, 0.90, 80.0},
                {440.0, 1500.0, 80.0, 0.90, 80.0}
        }, v, "PotsBreathTrans", false, true);
    }

    // Lugnt, varmt avslutningsljud: kort andningspaus (350 ms) följt av djup C3-klangskål och mjuk uppåtgående harmoni.
    private void playBreathingCompleteChord() {
        double v = Math.min(1.5, Math.max(0.05, masterVolume * 0.44));
        playSineNotes(new double[][]{
                {130.81, 4100.0, 350.0, 0.62, 220.0},
                {131.45, 4100.0, 350.0, 0.42, 240.0},
                {196.00, 3600.0, 420.0, 0.56, 180.0},
                {261.63, 3500.0, 760.0, 0.64, 180.0},
                {329.63, 3400.0, 1120.0, 0.52, 200.0},
                {392.00, 3200.0, 1460.0, 0.36, 220.0},
                {523.25, 2600.0, 1460.0, 0.16, 240.0}
        }, v, "PotsBreathDone", false, true);
    }

    // Varm cello- & harpaklang (Klangmatta) i bakgrunden: ställer AudioAttributes FÖRE prepare() så MediaPlayer aldrig kastar IllegalStateException.
    private void playBreathingPad(final String phase, final int seekMs) {
        stopContinuousTone();
        if (soundsMuted || masterVolume <= 0.005) return;
        if ("hold_in".equals(phase) || "hold_out".equals(phase)) return;
        final int resId;
        if ("inhale".equals(phase) || "inhale2".equals(phase)) {
            resId = R.raw.pad_inhale;
        } else if ("exhale".equals(phase)) {
            resId = R.raw.pad_exhale;
        } else {
            return;
        }
        final float vol;
        if (masterVolume <= 1.0) {
            vol = (float) Math.max(0.02, masterVolume * 0.78);
        } else {
            vol = (float) Math.min(1.0, 0.78 + ((masterVolume - 1.0) / 4.0) * 0.22);
        }
        MediaPlayer mp = null;
        try {
            mp = new MediaPlayer();
            mp.setAudioAttributes(BreathingAudioFocus.buildBreathingAttributes(AudioAttributes.CONTENT_TYPE_MUSIC));
            try (AssetFileDescriptor afd = getResources().openRawResourceFd(resId)) {
                if (afd == null) {
                    mp.release();
                    return;
                }
                mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            }
            mp.prepare();
            mp.setVolume(vol, vol);
            if (masterVolume > 1.02) {
                try {
                    int gainMb = (int) Math.round(Math.min(750.0, ((masterVolume - 1.0) / 4.0) * 750.0));
                    LoudnessEnhancer le = new LoudnessEnhancer(mp.getAudioSessionId());
                    le.setTargetGain(gainMb);
                    le.setEnabled(true);
                    activePadEnhancer = le;
                } catch (Exception ignored) {}
            }
            if (seekMs > 120) {
                int dur = mp.getDuration();
                if (dur > 0 && seekMs < dur - 350) {
                    mp.seekTo(seekMs);
                }
            }
            mp.setOnCompletionListener(player -> {
                if (activePadPlayer == player) {
                    activePadPlayer = null;
                    LoudnessEnhancer le = activePadEnhancer;
                    activePadEnhancer = null;
                    if (le != null) {
                        try { le.release(); } catch (Exception ignored) {}
                    }
                }
                try { player.release(); } catch (Exception ignored) {}
            });
            mp.setOnErrorListener((player, what, extra) -> {
                if (activePadPlayer == player) {
                    activePadPlayer = null;
                    LoudnessEnhancer le = activePadEnhancer;
                    activePadEnhancer = null;
                    if (le != null) {
                        try { le.release(); } catch (Exception ignored) {}
                    }
                }
                try { player.release(); } catch (Exception ignored) {}
                return true;
            });
            activePadPlayer = mp;
            mp.start();
        } catch (Exception e) {
            if (mp != null) {
                try { mp.release(); } catch (Exception ignored) {}
            }
        }
    }

    private void playBreathingGlide(final String phase, final double durSec) {
        stopContinuousTone();
        if ("hold_out".equals(phase) || durSec <= 0.15) return;
        final int gen = ++activeGlideGen;
        final double clampedDur = Math.max(0.4, Math.min(12.0, durSec));
        final double peakAmp = Math.min(0.20, Math.max(0.025, masterVolume * 0.14));
        Thread t = new Thread(() -> {
            AudioTrack track = null;
            try {
                final int sampleRate = 22050;
                int totalSamples = (int) Math.round(clampedDur * sampleRate);
                short[] pcm = new short[totalSamples];
                double phaseRad = 0.0;
                int fadeSamples = Math.min(totalSamples / 4, (int) Math.round(0.18 * sampleRate));

                for (int i = 0; i < totalSamples; i++) {
                    double u = (double) i / Math.max(1, totalSamples - 1);
                    double ease = 0.5 - 0.5 * Math.cos(Math.PI * u);
                    double orb;
                    if ("inhale".equals(phase)) orb = ease;
                    else if ("inhale2".equals(phase)) orb = 0.78 + 0.22 * ease;
                    else if ("hold_in".equals(phase)) orb = 1.0;
                    else orb = 1.0 - ease; // exhale

                    double freq = 164.0 + orb * 102.0;
                    double amp = peakAmp * ("hold_in".equals(phase) ? 0.55 : (0.55 + 0.45 * orb));
                    if (i < fadeSamples) amp *= (double) i / fadeSamples;
                    else if (i > totalSamples - fadeSamples) amp *= (double) (totalSamples - i) / fadeSamples;

                    phaseRad += 2.0 * Math.PI * freq / sampleRate;
                    double sample = Math.sin(phaseRad) * amp;
                    pcm[i] = (short) Math.round(Math.max(-0.98, Math.min(0.98, sample)) * Short.MAX_VALUE);
                }

                if (gen != activeGlideGen || !MainActivity.isInBackground || !running) return;
                track = new AudioTrack.Builder()
                        .setAudioAttributes(BreathingAudioFocus.buildBreathingAttributes(AudioAttributes.CONTENT_TYPE_SONIFICATION))
                        .setAudioFormat(new AudioFormat.Builder()
                                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                .setSampleRate(sampleRate)
                                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                                .build())
                        .setBufferSizeInBytes(pcm.length * 2)
                        .setTransferMode(AudioTrack.MODE_STATIC)
                        .build();
                activeGlideTrack = track;
                track.write(pcm, 0, pcm.length);
                track.play();
                Thread.sleep((long) (clampedDur * 1000.0) + 60L);
            } catch (Exception ignored) {
            } finally {
                if (track != null) {
                    if (activeGlideTrack == track) activeGlideTrack = null;
                    try { track.stop(); } catch (Exception ignored) {}
                    try { track.release(); } catch (Exception ignored) {}
                }
            }
        }, "PotsBreathGlide");
        t.setDaemon(true);
        t.start();
    }

    // Varm klangskål stämd i ren kvint (G3 -> C3) med mjuka oktav-/kvintövertoner (helt utan tritonus).
    private void playBreathingBowl(String phase) {
        double v = Math.min(1.60, Math.max(0.05, masterVolume * 0.54));
        if ("inhale".equals(phase)) {
            playSineNotes(new double[][]{
                    {196.0, 3400.0, 0.0, 0.60, 140.0},
                    {196.9, 3400.0, 0.0, 0.42, 160.0},
                    {392.0, 2400.0, 10.0, 0.18, 100.0},
                    {587.3, 1500.0, 20.0, 0.06, 80.0}
            }, v, "PotsBreathBowl", true);
        } else if ("inhale2".equals(phase)) {
            playSineNotes(new double[][]{
                    {293.7, 1500.0, 0.0, 0.42, 80.0},
                    {294.6, 1500.0, 0.0, 0.28, 90.0}
            }, v, "PotsBreathBowl", true);
        } else if ("exhale".equals(phase)) {
            playSineNotes(new double[][]{
                    {130.8, 3900.0, 0.0, 0.66, 160.0},
                    {131.6, 3900.0, 0.0, 0.46, 180.0},
                    {261.6, 2600.0, 10.0, 0.18, 100.0},
                    {392.0, 1800.0, 20.0, 0.07, 90.0}
            }, v, "PotsBreathBowl", true);
        }
    }

    // Viskningsmjuk, varm mänsklig in- och utandning utan vasst white-noise-brus.
    private void playHumanBreath(final String phase, final double durSec) {
        stopContinuousTone();
        if ("hold_in".equals(phase) || "hold_out".equals(phase) || durSec <= 0.15) return;
        final int gen = ++activeGlideGen;
        final double clampedDur = Math.max(0.4, Math.min(12.0, durSec));
        final double baseGain = Math.min(0.48, Math.max(0.03, masterVolume * 0.24));
        Thread t = new Thread(() -> {
            AudioTrack track = null;
            try {
                final int sampleRate = 22050;
                int totalSamples = (int) Math.round(clampedDur * sampleRate);
                short[] pcm = new short[totalSamples];
                java.util.Random rng = new java.util.Random();
                double b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
                double lp1 = 0, bp1 = 0, lp2 = 0, bp2 = 0, outLp1 = 0, outLp2 = 0;

                for (int i = 0; i < totalSamples; i++) {
                    double u = (double) i / Math.max(1, totalSamples - 1);
                    double white = rng.nextDouble() * 2.0 - 1.0;
                    b0 = 0.99886 * b0 + white * 0.0555179;
                    b1 = 0.99332 * b1 + white * 0.0750759;
                    b2 = 0.96900 * b2 + white * 0.1538520;
                    b3 = 0.86650 * b3 + white * 0.3104856;
                    b4 = 0.55000 * b4 + white * 0.5329522;
                    b5 = -0.7616 * b5 - white * 0.0168980;
                    double pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
                    b6 = white * 0.115926;

                    double vel, f1, f2, g1, g2, lpCut;
                    if ("inhale".equals(phase)) {
                        vel = Math.pow(Math.sin(Math.PI * u), 1.45);
                        f1 = 270.0 + u * 85.0;
                        f2 = 700.0 + u * 210.0;
                        g1 = 0.70; g2 = 0.30;
                        lpCut = 1020.0;
                    } else if ("inhale2".equals(phase)) {
                        vel = Math.pow(Math.sin(Math.PI * u), 1.3) * 0.75;
                        f1 = 340.0 + u * 50.0;
                        f2 = 860.0 + u * 120.0;
                        g1 = 0.66; g2 = 0.28;
                        lpCut = 1050.0;
                    } else {
                        vel = Math.pow(Math.sin(Math.PI * u), 1.35) * (0.98 - 0.14 * u);
                        f1 = 260.0 - u * 75.0;
                        f2 = 620.0 - u * 190.0;
                        g1 = 0.80; g2 = 0.22;
                        lpCut = 740.0;
                    }

                    double fc1 = Math.min(0.85, 2.0 * Math.sin(Math.PI * f1 / sampleRate));
                    double q1 = 1.0 / 1.5;
                    double hp1 = pink - lp1 - q1 * bp1;
                    bp1 += fc1 * hp1;
                    lp1 += fc1 * bp1;

                    double fc2 = Math.min(0.85, 2.0 * Math.sin(Math.PI * f2 / sampleRate));
                    double q2 = 1.0 / 1.8;
                    double hp2 = pink - lp2 - q2 * bp2;
                    bp2 += fc2 * hp2;
                    lp2 += fc2 * bp2;

                    double mixed = bp1 * g1 + bp2 * g2;
                    double alpha = Math.min(0.85, 2.0 * Math.PI * lpCut / sampleRate);
                    outLp1 += alpha * (mixed - outLp1);
                    outLp2 += alpha * (outLp1 - outLp2);
                    double sample = outLp2 * vel * baseGain * 2.2;
                    pcm[i] = (short) Math.round(Math.max(-0.98, Math.min(0.98, sample)) * Short.MAX_VALUE);
                }

                if (gen != activeGlideGen || !MainActivity.isInBackground || !running) return;
                track = new AudioTrack.Builder()
                        .setAudioAttributes(BreathingAudioFocus.buildBreathingAttributes(AudioAttributes.CONTENT_TYPE_SONIFICATION))
                        .setAudioFormat(new AudioFormat.Builder()
                                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                .setSampleRate(sampleRate)
                                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                                .build())
                        .setBufferSizeInBytes(pcm.length * 2)
                        .setTransferMode(AudioTrack.MODE_STATIC)
                        .build();
                activeGlideTrack = track;
                track.write(pcm, 0, pcm.length);
                track.play();
                Thread.sleep((long) (clampedDur * 1000.0) + 60L);
            } catch (Exception ignored) {
            } finally {
                if (track != null) {
                    if (activeGlideTrack == track) activeGlideTrack = null;
                    try { track.stop(); } catch (Exception ignored) {}
                    try { track.release(); } catch (Exception ignored) {}
                }
            }
        }, "PotsHumanBreath");
        t.setDaemon(true);
        t.start();
    }

    // Förfinad 3-lagers havsvåg: djup underdyning + varm vågkropp + mjukt strandskum vid krönet.
    private void playOceanWave(final String phase, final double durSec) {
        stopContinuousTone();
        if (durSec <= 0.15) return;
        final int gen = ++activeGlideGen;
        final double clampedDur = Math.max(0.4, Math.min(12.0, durSec));
        final double baseGain = Math.min(0.62, Math.max(0.04, masterVolume * 0.34));
        Thread t = new Thread(() -> {
            AudioTrack track = null;
            try {
                final int sampleRate = 22050;
                int totalSamples = (int) Math.round(clampedDur * sampleRate);
                short[] pcm = new short[totalSamples];
                java.util.Random rng = new java.util.Random();
                double b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
                double deepLp = 0, surfLp = 0, surfBp = 0, foamLp = 0, foamBp = 0, warmLp = 0;
                int edgeFade = Math.min(totalSamples / 6, (int) Math.round(0.18 * sampleRate));
                double alphaDeep = Math.min(0.5, 2.0 * Math.PI * 135.0 / sampleRate);
                double alphaWarm = Math.min(0.85, 2.0 * Math.PI * 2100.0 / sampleRate);

                for (int i = 0; i < totalSamples; i++) {
                    double u = (double) i / Math.max(1, totalSamples - 1);
                    double ease = 0.5 - 0.5 * Math.cos(Math.PI * u);
                    double white = rng.nextDouble() * 2.0 - 1.0;
                    b0 = 0.99886 * b0 + white * 0.0555179;
                    b1 = 0.99332 * b1 + white * 0.0750759;
                    b2 = 0.96900 * b2 + white * 0.1538520;
                    b3 = 0.86650 * b3 + white * 0.3104856;
                    b4 = 0.55000 * b4 + white * 0.5329522;
                    b5 = -0.7616 * b5 - white * 0.0168980;
                    double pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
                    b6 = white * 0.115926;

                    double orb, deepAmt, bodyCut, bodyAmt, foamFreq, foamAmt, amp;
                    if ("inhale".equals(phase) || "inhale2".equals(phase)) {
                        orb = ease;
                        double swell = Math.pow(orb, 0.9);
                        deepAmt = 0.42 + swell * 0.34;
                        bodyCut = 165.0 + swell * 335.0;
                        bodyAmt = 0.32 + swell * 0.56;
                        foamFreq = 1050.0 + swell * 480.0;
                        foamAmt = 0.015 + Math.pow(orb, 2.6) * 0.13;
                        amp = 0.32 + 0.68 * Math.sin(Math.PI * (0.14 + 0.72 * u));
                    } else if ("hold_in".equals(phase)) {
                        orb = 1.0;
                        deepAmt = 0.62;
                        bodyCut = 420.0;
                        bodyAmt = 0.65;
                        foamFreq = 1420.0;
                        foamAmt = 0.11;
                        amp = 0.72;
                    } else if ("exhale".equals(phase)) {
                        orb = 1.0 - ease;
                        double crestWash = Math.sin(Math.PI * Math.min(1.0, u * 1.35)) * Math.pow(Math.max(0.0, 1.0 - u), 0.75);
                        deepAmt = 0.34 + orb * 0.32;
                        bodyCut = 150.0 + Math.pow(Math.max(0.0, orb), 0.85) * 330.0;
                        bodyAmt = 0.22 + Math.pow(Math.max(0.0, orb), 0.8) * 0.58;
                        foamFreq = 980.0 + orb * 520.0;
                        foamAmt = 0.012 + Math.max(0.0, crestWash) * 0.15;
                        amp = 0.26 + 0.64 * Math.pow(Math.max(0.0, orb), 0.7);
                    } else {
                        orb = 0.0;
                        deepAmt = 0.38;
                        bodyCut = 150.0;
                        bodyAmt = 0.22;
                        foamFreq = 980.0;
                        foamAmt = 0.010;
                        amp = 0.25;
                    }

                    deepLp += alphaDeep * (pink - deepLp);

                    double fSurf = Math.min(0.82, 2.0 * Math.sin(Math.PI * bodyCut / sampleRate));
                    double hpS = pink - surfLp - 1.35 * surfBp;
                    surfBp += fSurf * hpS;
                    surfLp += fSurf * surfBp;

                    double fFoam = Math.min(0.82, 2.0 * Math.sin(Math.PI * foamFreq / sampleRate));
                    double hpF = pink - foamLp - 1.15 * foamBp;
                    foamBp += fFoam * hpF;
                    foamLp += fFoam * foamBp;

                    double mixed = deepLp * deepAmt + surfLp * bodyAmt + foamBp * foamAmt;
                    warmLp += alphaWarm * (mixed - warmLp);

                    double edge = 1.0;
                    if (i < edgeFade) edge = (double) i / edgeFade;
                    else if (i > totalSamples - edgeFade) edge = (double) (totalSamples - i) / edgeFade;

                    double sample = warmLp * amp * baseGain * edge * 2.1;
                    pcm[i] = (short) Math.round(Math.max(-0.98, Math.min(0.98, sample)) * Short.MAX_VALUE);
                }

                if (gen != activeGlideGen || !MainActivity.isInBackground || !running) return;
                track = new AudioTrack.Builder()
                        .setAudioAttributes(BreathingAudioFocus.buildBreathingAttributes(AudioAttributes.CONTENT_TYPE_SONIFICATION))
                        .setAudioFormat(new AudioFormat.Builder()
                                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                .setSampleRate(sampleRate)
                                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                                .build())
                        .setBufferSizeInBytes(pcm.length * 2)
                        .setTransferMode(AudioTrack.MODE_STATIC)
                        .build();
                activeGlideTrack = track;
                track.write(pcm, 0, pcm.length);
                track.play();
                Thread.sleep((long) (clampedDur * 1000.0) + 60L);
            } catch (Exception ignored) {
            } finally {
                if (track != null) {
                    if (activeGlideTrack == track) activeGlideTrack = null;
                    try { track.stop(); } catch (Exception ignored) {}
                    try { track.release(); } catch (Exception ignored) {}
                }
            }
        }, "PotsOceanWave");
        t.setDaemon(true);
        t.start();
    }

    private void playWorkoutCue(String cue) {
        if ("brake".equals(cue)) {
            if (brakeVolume <= 0.005) return;
            playSineNotes(new double[][]{{350.0, 220.0, 0.0, 2.5, 80.0}}, brakeVolume, "PotsWorkoutBrake");
            return;
        }
        if (masterVolume <= 0.005) return;
        double v = masterVolume;
        if ("work".equals(cue)) {
            playSineNotes(new double[][]{{660.0, 400.0, 0.0, 2.5, 50.0}}, v, "PotsWorkoutCue");
        } else if ("rep_rest".equals(cue)) {
            playSineNotes(new double[][]{{440.0, 400.0, 0.0, 2.5, 50.0}}, v, "PotsWorkoutCue");
        } else if ("set_rest".equals(cue)) {
            playSineNotes(new double[][]{
                    {523.0, 200.0, 0.0, 2.5, 50.0},
                    {392.0, 400.0, 200.0, 2.5, 50.0}
            }, v, "PotsWorkoutCue");
        } else if ("ex_rest".equals(cue)) {
            playSineNotes(new double[][]{
                    {523.0, 200.0, 0.0, 2.5, 50.0},
                    {659.0, 200.0, 200.0, 2.5, 50.0},
                    {784.0, 400.0, 400.0, 2.5, 50.0}
            }, v, "PotsWorkoutCue");
        } else if ("countdown".equals(cue)) {
            playSineNotes(new double[][]{{880.0, 150.0, 0.0, 2.5, 12.0}}, v, "PotsWorkoutBeep");
        } else if ("cooldownStart".equals(cue)) {
            playSineNotes(new double[][]{{440.0, 1500.0, 0.0, 0.5, 100.0}}, v, "PotsWorkoutCue");
        } else if ("cooldownChange".equals(cue)) {
            playSineNotes(new double[][]{
                    {523.0, 1000.0, 0.0, 0.5, 100.0},
                    {440.0, 1500.0, 400.0, 0.5, 100.0}
            }, v, "PotsWorkoutCue");
        } else if ("cooldownDone".equals(cue)) {
            playSineNotes(new double[][]{
                    {523.0, 1000.0, 0.0, 0.5, 100.0},
                    {440.0, 1000.0, 400.0, 0.5, 100.0},
                    {349.0, 2500.0, 800.0, 0.5, 100.0}
            }, v, "PotsWorkoutCue");
        } else if ("done".equals(cue)) {
            playSineNotes(new double[][]{
                    {523.0, 200.0, 0.0, 2.5, 50.0},
                    {784.0, 200.0, 400.0, 2.5, 50.0},
                    {1046.0, 600.0, 600.0, 2.5, 50.0}
            }, v, "PotsWorkoutDone");
        }
    }

    // Spelar exakt samma triangelvågsljud för pulszonerna som webbappen (index.html).
    private void playZoneCueSound(final String cue) {
        if (soundsMuted) return;
        // { freqHz, durMs, delayMs, peakGain, attackMs }
        final double[][] notes;
        if ("entered".equals(cue)) {
            notes = new double[][]{
                    {262.0, 220.0, 0.0, 0.42, 30.0},
                    {330.0, 220.0, 115.0, 0.42, 30.0},
                    {392.0, 420.0, 230.0, 0.42, 30.0}
            };
        } else if ("above".equals(cue)) {
            notes = new double[][]{
                    {466.0, 130.0, 0.0, 0.65, 15.0},
                    {466.0, 130.0, 135.0, 0.65, 15.0},
                    {349.0, 280.0, 275.0, 0.42, 30.0}
            };
        } else if ("below".equals(cue)) {
            notes = new double[][]{
                    {262.0, 180.0, 0.0, 0.42, 30.0},
                    {220.0, 320.0, 165.0, 0.42, 30.0}
            };
        } else {
            return;
        }

        Thread t = new Thread(() -> {
            AudioTrack track = null;
            try {
                final int sampleRate = 44100;
                double totalMs = 0.0;
                for (double[] n : notes) {
                    totalMs = Math.max(totalMs, n[2] + n[1]);
                }
                int totalSamples = (int) Math.ceil((totalMs + 40.0) * sampleRate / 1000.0);
                double[] mix = new double[totalSamples];

                for (double[] n : notes) {
                    double freq = n[0];
                    int durSamples = (int) Math.round(n[1] * sampleRate / 1000.0);
                    int startSample = (int) Math.round(n[2] * sampleRate / 1000.0);
                    double peak = n[3];
                    int attackSamples = Math.max(1, (int) Math.round(n[4] * sampleRate / 1000.0));

                    for (int i = 0; i < durSamples; i++) {
                        int idx = startSample + i;
                        if (idx >= totalSamples) break;
                        double phase = (freq * i / sampleRate) % 1.0;
                        // Triangelvåg [-1, 1]
                        double tri = 4.0 * Math.abs(phase - 0.5) - 1.0;
                        double env;
                        if (i < attackSamples) {
                            env = (double) i / attackSamples;
                        } else {
                            double progress = (double) (i - attackSamples) / Math.max(1, durSamples - attackSamples);
                            env = Math.pow(0.001, progress);
                        }
                        mix[idx] += tri * peak * env;
                    }
                }

                short[] pcm = new short[totalSamples];
                for (int i = 0; i < totalSamples; i++) {
                    double v = Math.max(-0.98, Math.min(0.98, mix[i]));
                    pcm[i] = (short) Math.round(v * Short.MAX_VALUE);
                }

                int byteLen = pcm.length * 2;
                track = new AudioTrack.Builder()
                        .setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build())
                        .setAudioFormat(new AudioFormat.Builder()
                                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                .setSampleRate(sampleRate)
                                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                                .build())
                        .setBufferSizeInBytes(byteLen)
                        .setTransferMode(AudioTrack.MODE_STATIC)
                        .build();

                track.write(pcm, 0, pcm.length);
                track.play();
                Thread.sleep((long) totalMs + 120L);
            } catch (Exception ignored) {
            } finally {
                if (track != null) {
                    try { track.stop(); } catch (Exception ignored) {}
                    try { track.release(); } catch (Exception ignored) {}
                }
            }
        }, "PotsZoneCueAudio");
        t.setDaemon(true);
        t.start();
    }

    private void vibrate(long[] pattern) {
        if (soundsMuted || !vibrateAlerts) return;
        vibrateAlways(pattern);
    }

    private void vibrateAlways(long[] pattern) {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createWaveform(pattern, -1));
                } else {
                    v.vibrate(pattern, -1);
                }
            }
        } catch (Exception ignored) {}
    }

    private void speak(String text) {
        if (voiceMuted || !ttsReady || tts == null || text == null || text.isEmpty()) return;
        try {
            applyTtsLang(langTag);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pots_seg");
        } catch (Exception ignored) {}
    }

    private Notification.Builder buildBaseBuilder(String channelId) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
                this, 0, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, channelId)
                : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_pulse)
         .setContentIntent(pi)
         .setColor(0xFF2563EB)
         .setVisibility(Notification.VISIBILITY_PRIVATE);
        return b;
    }

    private String breathPhaseLabel(String phase) {
        boolean isEn = isEnglish();
        if ("inhale".equals(phase)) return isEn ? "Inhale" : "Andas in";
        if ("inhale2".equals(phase)) return isEn ? "Top-up inhale" : "Topp-in";
        if ("hold_in".equals(phase)) return isEn ? "Hold" : "Paus";
        if ("exhale".equals(phase)) return isEn ? "Exhale" : "Andas ut";
        if ("hold_out".equals(phase)) return isEn ? "Rest" : "Vila";
        return isEn ? "Breathing" : "Andning";
    }

    private String breathPhaseArrow(String phase) {
        if ("inhale".equals(phase) || "inhale2".equals(phase)) return "↑";
        if ("exhale".equals(phase)) return "↓";
        if ("hold_in".equals(phase)) return "•";
        if ("hold_out".equals(phase)) return "·";
        return "〰";
    }

    private String breathWaveDots(double orbScale) {
        double clamped = Math.max(0.0, Math.min(1.0, orbScale));
        int filled = Math.max(0, Math.min(5, (int) Math.round(clamped * 5.0)));
        StringBuilder sb = new StringBuilder(5);
        for (int i = 0; i < 5; i++) {
            sb.append(i < filled ? '●' : '○');
        }
        return sb.toString();
    }

    private static final int[] BREATH_SMALL_ICONS = new int[]{
            R.drawable.ic_stat_breath_0,
            R.drawable.ic_stat_breath_1,
            R.drawable.ic_stat_breath_2,
            R.drawable.ic_stat_breath_3,
            R.drawable.ic_stat_breath_4,
            R.drawable.ic_stat_breath_5,
            R.drawable.ic_stat_breath_6
    };

    private int breathSmallIconRes(BreathState bs) {
        boolean inBgOrShade = MainActivity.isInBackground || !MainActivity.hasWindowFocus;
        if (!inBgOrShade || bs == null || bs.phase == null) {
            return R.drawable.ic_stat_pulse;
        }
        double orb = Math.max(0.0, Math.min(1.0, bs.orbScale));
        int idx = Math.max(0, Math.min(BREATH_SMALL_ICONS.length - 1, (int) Math.round(orb * (BREATH_SMALL_ICONS.length - 1))));
        return BREATH_SMALL_ICONS[idx];
    }

    private Bitmap renderBreathOrbBitmap(BreathState bs) {
        final int size = 64;
        final float cx = size * 0.5f;
        final float cy = size * 0.5f;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);

        String phase = bs != null ? bs.phase : null;
        double orb = bs != null ? Math.max(0.0, Math.min(1.0, bs.orbScale)) : 0.5;

        int baseRgb;
        if ("inhale".equals(phase)) {
            baseRgb = 0x38BDF8; // himmelsblå
        } else if ("inhale2".equals(phase)) {
            baseRgb = 0x7DD3FC; // ljus cyan
        } else if ("hold_in".equals(phase)) {
            baseRgb = 0xA78BFA; // lugn violett
        } else if ("exhale".equals(phase)) {
            baseRgb = 0x34D399; // mjuk salvia/smaragd
        } else {
            baseRgb = 0x94A3B8; // neutral skiffer
        }

        // Yttre referensring (visar max-storlek vid full inandning)
        Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(2.0f);
        trackPaint.setColor(0x40000000 | baseRgb);
        canvas.drawCircle(cx, cy, 28f, trackPaint);

        // Mjuk glöd som följer andetaget
        float glowR = (float) (12.0 + 17.0 * orb);
        Paint glowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        glowPaint.setStyle(Paint.Style.FILL);
        glowPaint.setColor(0x36000000 | baseRgb);
        canvas.drawCircle(cx, cy, glowR, glowPaint);

        // Huvudcirkel som expanderar på inandning och drar ihop sig på utandning
        float coreR = (float) (10.0 + 15.5 * orb);
        Paint corePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        corePaint.setStyle(Paint.Style.FILL);
        corePaint.setColor(0xEB000000 | baseRgb);
        canvas.drawCircle(cx, cy, coreR, corePaint);

        // Tydlig sekundnedräkning (eller vågsymbol i baslinje/guide) centrerad i cirkeln
        String centerText = (phase != null)
                ? String.valueOf(Math.max(1, (int) Math.ceil(bs.phaseRemSec)))
                : "〰";
        Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        textPaint.setColor(0xFFFFFFFF);
        textPaint.setTextAlign(Paint.Align.CENTER);
        textPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        textPaint.setTextSize(phase != null ? 16f : 18f);
        Paint.FontMetrics fm = textPaint.getFontMetrics();
        float textY = cy - (fm.ascent + fm.descent) * 0.5f;
        canvas.drawText(centerText, cx, textY, textPaint);

        return bmp;
    }

    private Notification buildBreathingStatusNotification(double elapsed, boolean isEn, int pulse) {
        BreathState bs = evaluateBreathing(elapsed);
        double remSec = totalSec > 0 ? Math.max(0.0, totalSec - elapsed) : 0.0;
        String remFormatted = formatTime(Math.ceil(remSec));
        String elapsedFormatted = formatTime(elapsed);

        String phaseLabel;
        String paceBadge;
        int badgeColorRes;
        String detailText;
        String collapsedTitle;
        String collapsedText;

        if (bs != null && bs.phase != null) {
            String arrow = breathPhaseArrow(bs.phase);
            String rawPhase = breathPhaseLabel(bs.phase);
            int phaseSec = Math.max(1, (int) Math.ceil(bs.phaseRemSec));
            phaseLabel = arrow + " " + rawPhase + " · " + phaseSec + "s";

            String bpmStr = String.format(Locale.US, "%.1f /min", bs.bpm);
            paceBadge = bpmStr;
            if ("exhale".equals(bs.phase)) {
                badgeColorRes = R.color.notif_zone_in;
            } else if ("inhale".equals(bs.phase) || "inhale2".equals(bs.phase)) {
                badgeColorRes = R.color.notif_zone_below;
            } else {
                badgeColorRes = R.color.notif_zone_neutral;
            }

            StringBuilder det = new StringBuilder();
            if (bs.stageTitle != null && !bs.stageTitle.isEmpty()) {
                det.append(bs.stageTitle);
            } else if (bs.rhythmText != null && !bs.rhythmText.isEmpty()) {
                det.append(bs.rhythmText);
            }
            if (bs.breathNumber > 0) {
                if (det.length() > 0) det.append(" · ");
                det.append(isEn ? "Breath #" : "Andetag #").append(bs.breathNumber);
            }
            detailText = det.toString();

            collapsedTitle = arrow + " " + rawPhase + " (" + phaseSec + "s) · " + activityName;
            collapsedText = breathWaveDots(bs.orbScale)
                    + " · " + bpmStr
                    + (isEn ? " · Left " : " · Kvar ") + remFormatted
                    + (pulse > 0 ? (" · ♥ " + pulse) : "");
        } else {
            String stTitle = (bs != null && bs.stageTitle != null && !bs.stageTitle.isEmpty())
                    ? bs.stageTitle
                    : (isEn ? "Breathing" : "Andning");
            phaseLabel = stTitle;
            paceBadge = (bs != null && bs.stageTitle != null && !bs.stageTitle.isEmpty())
                    ? (isEn ? "GUIDE" : "GUIDE")
                    : (isEn ? "BREATHING" : "ANDNING");
            badgeColorRes = R.color.notif_zone_neutral;
            detailText = (bs != null && bs.stageTarget != null && !bs.stageTarget.isEmpty())
                    ? bs.stageTarget
                    : (isEn ? "Breathe naturally" : "Andas naturligt");

            collapsedTitle = activityName + " · " + stTitle;
            collapsedText = detailText
                    + (isEn ? " · Left " : " · Kvar ") + remFormatted
                    + (pulse > 0 ? (" · ♥ " + pulse) : "");
        }

        RemoteViews expanded = new RemoteViews(getPackageName(), R.layout.notification_breathing_expanded);
        expanded.setTextViewText(R.id.breath_title, activityName);
        expanded.setTextViewText(R.id.breath_pace_badge, paceBadge);
        expanded.setTextColor(R.id.breath_pace_badge, getColor(badgeColorRes));
        expanded.setImageViewBitmap(R.id.breath_orb, renderBreathOrbBitmap(bs));
        expanded.setTextViewText(R.id.breath_phase, phaseLabel);
        expanded.setTextViewText(R.id.breath_detail, detailText);

        if (pulse > 0) {
            expanded.setViewVisibility(R.id.breath_hr_row, View.VISIBLE);
            expanded.setTextViewText(R.id.breath_pulse, String.valueOf(pulse));
            expanded.setTextViewText(R.id.breath_pulse_unit, "bpm");
        } else {
            expanded.setViewVisibility(R.id.breath_hr_row, View.GONE);
        }
        expanded.setTextViewText(R.id.breath_remaining, remFormatted + (isEn ? " left" : " kvar"));

        String footerLeft = (isEn ? "Time " : "Tid ") + elapsedFormatted;
        if (bs != null && bs.phase != null && bs.rhythmText != null && !bs.rhythmText.isEmpty()
                && bs.stageTitle != null && !bs.stageTitle.isEmpty()) {
            footerLeft = footerLeft + " · " + bs.rhythmText;
        }
        expanded.setTextViewText(R.id.breath_footer_left, footerLeft);
        expanded.setTextViewText(R.id.breath_footer_right, totalSec > 0 ? ((isEn ? "Total " : "Totalt ") + formatTime(totalSec)) : "");

        return buildBaseBuilder(CHANNEL_STATUS)
                .setSmallIcon(breathSmallIconRes(bs))
                .setContentTitle(collapsedTitle)
                .setContentText(collapsedText)
                .setCustomBigContentView(expanded)
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
    }

    private Notification buildStatusNotification(double elapsed) {
        boolean isEn = isEnglish();
        int pulse = getFreshPulse();
        if ("breathing".equals(mode)) {
            return buildBreathingStatusNotification(elapsed, isEn, pulse);
        }

        String phase = isEn ? "In progress" : "Pågår";
        String targetText = "";
        double segStart = 0;
        double segDur = totalSec;
        double segRem = totalSec > 0 ? Math.max(0, totalSec - elapsed) : 0;
        String zoneBadge = isEn ? "FREE ZONE" : "FRI ZON";
        int badgeColorRes = R.color.notif_zone_neutral;
        String collapsedZoneSuffix = "";

        if ("workout".equals(mode)) {
            int segIdx = findSegmentIndex(elapsed);
            JSONObject seg = segments.optJSONObject(segIdx);
            if (seg != null) {
                phase = seg.optString("phase", isEn ? "In progress" : "Pågår");
                targetText = seg.optString("target", "");
                segStart = seg.optDouble("start", 0);
                segDur = seg.optDouble("seconds", 0);
                segRem = Math.max(0, segStart + segDur - elapsed);
                zoneBadge = seg.optString("badge", isEn ? "WORKOUT" : "TRÄNING");
                double brakeAt = seg.optDouble("brakeAt", -1.0);
                double inSeg = Math.max(0, elapsed - segStart);
                if (brakeAt >= 0) {
                    if (inSeg >= brakeAt) {
                        zoneBadge = isEn ? "LOWER" : "BROMSA";
                        badgeColorRes = R.color.notif_zone_above;
                        phase = phase + (isEn ? " · LOWER" : " · BROMSA");
                        segStart = segStart + brakeAt;
                        segDur = Math.max(0.1, segDur - brakeAt);
                        segRem = Math.max(0, segStart + segDur - elapsed);
                    } else {
                        String pushLabel = seg.optString("pushText", "");
                        zoneBadge = !pushLabel.isEmpty() ? pushLabel : (isEn ? "PUSH" : "PRESSA");
                        badgeColorRes = R.color.notif_zone_in;
                        segDur = Math.max(0.1, brakeAt);
                        segRem = Math.max(0, segStart + segDur - elapsed);
                    }
                } else if ("ARBETE".equals(zoneBadge) || "WORK".equals(zoneBadge)) {
                    badgeColorRes = R.color.notif_zone_in;
                } else {
                    badgeColorRes = R.color.notif_zone_neutral;
                }
            } else {
                zoneBadge = isEn ? "WORKOUT" : "TRÄNING";
            }
        } else {
            int segIdx = findSegmentIndex(elapsed);
            JSONObject seg = segments.optJSONObject(segIdx);
            phase = seg != null ? seg.optString("phase", isEn ? "In progress" : "Pågår") : (isEn ? "In progress" : "Pågår");
            targetText = seg != null ? seg.optString("target", "") : "";
            segStart = seg != null ? seg.optDouble("start", 0) : 0;
            segDur = seg != null ? seg.optDouble("seconds", 0) : 0;
            segRem = Math.max(0, segStart + segDur - elapsed);

            boolean hasLow = seg != null && !seg.isNull("low");
            boolean hasHigh = seg != null && !seg.isNull("high");
            if (hasLow || hasHigh) {
                int low = hasLow ? seg.optInt("low", 0) : Integer.MIN_VALUE;
                int high = hasHigh ? seg.optInt("high", 0) : Integer.MAX_VALUE;
                if (pulse > 0) {
                    if (hasHigh && pulse > high) {
                        zoneBadge = isEn ? "ABOVE ZONE" : "ÖVER ZON";
                        badgeColorRes = R.color.notif_zone_above;
                        collapsedZoneSuffix = isEn ? " · Above zone" : " · Över zon";
                    } else if (hasLow && pulse < low) {
                        zoneBadge = isEn ? "BELOW ZONE" : "UNDER ZON";
                        badgeColorRes = R.color.notif_zone_below;
                        collapsedZoneSuffix = isEn ? " · Below zone" : " · Under zon";
                    } else {
                        zoneBadge = isEn ? "IN ZONE" : "I ZON";
                        badgeColorRes = R.color.notif_zone_in;
                        collapsedZoneSuffix = isEn ? " · In zone" : " · I zon";
                    }
                } else {
                    zoneBadge = isEn ? "HR TARGET" : "PULSMÅL";
                }
            }
        }

        String collapsedTitle = activityName + " · " + phase;
        String collapsedText = (isEn ? "Time: " : "Tid: ") + formatTime(elapsed) + (isEn ? " · Left: " : " · Kvar: ") + formatTime(Math.ceil(segRem))
                + (pulse > 0 ? (" · ♥ " + pulse + collapsedZoneSuffix) : "");

        RemoteViews expanded = new RemoteViews(getPackageName(), R.layout.notification_cardio_expanded);
        expanded.setTextViewText(R.id.notif_title, collapsedTitle);
        expanded.setTextViewText(R.id.notif_zone_badge, zoneBadge);
        expanded.setTextColor(R.id.notif_zone_badge, getColor(badgeColorRes));
        expanded.setTextViewText(R.id.notif_pulse, pulse > 0 ? String.valueOf(pulse) : "–");
        expanded.setTextViewText(R.id.notif_pulse_unit, pulse > 0 ? "bpm" : (isEn ? "no HR" : "ingen puls"));
        expanded.setTextViewText(R.id.notif_remaining, formatTime(Math.ceil(segRem)) + (isEn ? " left" : " kvar"));
        expanded.setTextViewText(R.id.notif_target, targetText);
        expanded.setTextViewText(R.id.notif_elapsed, (isEn ? "Time " : "Tid ") + formatTime(elapsed));
        expanded.setTextViewText(R.id.notif_total, totalSec > 0 ? ((isEn ? "Total " : "Totalt ") + formatTime(totalSec)) : "");

        int progress = 0;
        if (segDur > 0) {
            double frac = Math.max(0.0, Math.min(1.0, (elapsed - segStart) / segDur));
            progress = (int) Math.round(frac * 1000.0);
        }
        expanded.setProgressBar(R.id.notif_progress, 1000, progress, false);

        return buildBaseBuilder(CHANNEL_STATUS)
                .setContentTitle(collapsedTitle)
                .setContentText(collapsedText)
                .setCustomBigContentView(expanded)
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
    }

    private String formatTime(double seconds) {
        int s = Math.max(0, (int) Math.floor(seconds));
        int m = s / 60;
        int r = s % 60;
        return m + ":" + (r < 10 ? "0" : "") + r;
    }

    private void stopForegroundAndSelf() {
        stopForegroundAndSelf(-1);
    }

    private void stopForegroundAndSelf(int startId) {
        running = false;
        pendingCompletionShutdown = false;
        stopBreathingAudio();
        BreathingAudioFocus.clearBackground(this);
        if (handler != null) {
            handler.removeCallbacks(tickRunnable);
            handler.removeCallbacks(completionShutdownRunnable);
        }
        releaseWakeLock();
        try {
            stopForeground(true);
        } catch (Exception ignored) {}
        if (startId > 0) {
            stopSelf(startId);
        } else {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        pendingCompletionShutdown = false;
        stopBreathingAudio();
        BreathingAudioFocus.clearBackground(this);
        if (activeInstance == this) {
            activeInstance = null;
        }
        if (handler != null) {
            handler.removeCallbacks(tickRunnable);
            handler.removeCallbacks(completionShutdownRunnable);
        }
        releaseWakeLock();
        try {
            if (tts != null) {
                tts.stop();
                tts.shutdown();
            }
        } catch (Exception ignored) {}
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
