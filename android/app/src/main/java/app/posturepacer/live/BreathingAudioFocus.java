package app.posturepacer.live;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

/**
 * Shared Android AudioFocus manager for breathing cues and continuous breathing soundscapes.
 * Uses AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK with USAGE_ASSISTANCE_NAVIGATION_GUIDANCE so other
 * apps (e.g. YouTube, Spotify) duck smoothly without pausing while breathing audio plays.
 */
final class BreathingAudioFocus {
    private static final Object LOCK = new Object();
    private static final Handler mainHandler = new Handler(Looper.getMainLooper());

    private static boolean fgContinuous = false;
    private static boolean fgVoice = false;
    private static boolean bgContinuous = false;
    private static long cueUntilMs = 0L;
    private static boolean focusHeld = false;
    private static AudioFocusRequest activeRequest = null;
    private static Context appContext = null;
    private static long lastReassertMs = 0L;

    private static final Runnable cueReleaseRunnable = () -> {
        synchronized (LOCK) {
            syncFocusLocked();
        }
    };

    private static final Runnable reassertRunnable = () -> {
        synchronized (LOCK) {
            if ((fgContinuous || fgVoice || bgContinuous) && !focusHeld) {
                syncFocusLocked();
            }
        }
    };

    private static final AudioManager.OnAudioFocusChangeListener focusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            synchronized (LOCK) {
                focusHeld = false;
                activeRequest = null;
                if (fgContinuous || fgVoice || bgContinuous) {
                    long now = SystemClock.elapsedRealtime();
                    if (now - lastReassertMs >= 1500L) {
                        lastReassertMs = now;
                        mainHandler.removeCallbacks(reassertRunnable);
                        mainHandler.postDelayed(reassertRunnable, 350L);
                    }
                }
            }
        }
    };

    private BreathingAudioFocus() {}

    public static AudioAttributes buildBreathingAttributes(int contentType) {
        return new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                .setContentType(contentType)
                .build();
    }

    private static void saveContextLocked(Context ctx) {
        if (ctx != null) {
            Context app = ctx.getApplicationContext();
            appContext = app != null ? app : ctx;
        }
    }

    private static void syncFocusLocked() {
        long now = SystemClock.elapsedRealtime();
        boolean shouldHold = fgContinuous || fgVoice || bgContinuous || (now < cueUntilMs);
        if (appContext == null) return;
        try {
            AudioManager am = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (shouldHold && !focusHeld) {
                AudioFocusRequest req = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                        .setAudioAttributes(buildBreathingAttributes(AudioAttributes.CONTENT_TYPE_SONIFICATION))
                        .setAcceptsDelayedFocusGain(false)
                        .setWillPauseWhenDucked(false)
                        .setOnAudioFocusChangeListener(focusChangeListener, mainHandler)
                        .build();
                int res = am.requestAudioFocus(req);
                if (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                    focusHeld = true;
                    activeRequest = req;
                }
            } else if (!shouldHold && focusHeld) {
                AudioFocusRequest prev = activeRequest;
                activeRequest = null;
                focusHeld = false;
                if (prev != null) {
                    am.abandonAudioFocusRequest(prev);
                }
            }
        } catch (Exception ignored) {}
    }

    public static void requestCueDuck(Context ctx, long durationMs) {
        long clamped = Math.max(150L, Math.min(8000L, durationMs));
        synchronized (LOCK) {
            saveContextLocked(ctx);
            long now = SystemClock.elapsedRealtime();
            long nextUntil = now + clamped;
            if (nextUntil > cueUntilMs) {
                cueUntilMs = nextUntil;
            }
            mainHandler.removeCallbacks(cueReleaseRunnable);
            mainHandler.postDelayed(cueReleaseRunnable, Math.max(20L, cueUntilMs - now));
            syncFocusLocked();
        }
    }

    public static void setForegroundContinuous(Context ctx, boolean active) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            if (fgContinuous == active) return;
            fgContinuous = active;
            syncFocusLocked();
        }
    }

    public static void setForegroundVoice(Context ctx, boolean active) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            if (fgVoice == active) return;
            fgVoice = active;
            syncFocusLocked();
        }
    }

    public static void setBackgroundContinuous(Context ctx, boolean active) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            if (bgContinuous == active) return;
            bgContinuous = active;
            syncFocusLocked();
        }
    }

    public static void clearForeground(Context ctx) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            fgContinuous = false;
            fgVoice = false;
            syncFocusLocked();
        }
    }

    public static void clearBackground(Context ctx) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            bgContinuous = false;
            cueUntilMs = 0L;
            mainHandler.removeCallbacks(cueReleaseRunnable);
            mainHandler.removeCallbacks(reassertRunnable);
            syncFocusLocked();
        }
    }

    public static void releaseAll(Context ctx) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            fgContinuous = false;
            fgVoice = false;
            bgContinuous = false;
            cueUntilMs = 0L;
            mainHandler.removeCallbacks(cueReleaseRunnable);
            mainHandler.removeCallbacks(reassertRunnable);
            syncFocusLocked();
        }
    }
}
