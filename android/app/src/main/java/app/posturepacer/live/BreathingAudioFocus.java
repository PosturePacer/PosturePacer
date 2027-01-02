package app.posturepacer.live;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

/**
 * Shared Android AudioFocus manager for breathing sessions.
 * Uses steady session-level AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK with
 * USAGE_ASSISTANCE_NAVIGATION_GUIDANCE so other apps (e.g. YouTube, Spotify)
 * duck once for the entire breathing session without pausing or pumping
 * between individual breaths.
 */
final class BreathingAudioFocus {
    private static final Object LOCK = new Object();
    private static final Handler mainHandler = new Handler(Looper.getMainLooper());

    private static boolean fgSessionDuck = false;
    private static boolean bgSessionDuck = false;
    private static boolean focusHeld = false;
    private static AudioFocusRequest activeRequest = null;
    private static Context appContext = null;
    private static long lastReassertMs = 0L;

    private static final Runnable reassertRunnable = () -> {
        synchronized (LOCK) {
            if ((fgSessionDuck || bgSessionDuck) && !focusHeld) {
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
                if (fgSessionDuck || bgSessionDuck) {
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
        boolean shouldHold = fgSessionDuck || bgSessionDuck;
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

    public static void setForegroundSessionDuck(Context ctx, boolean active) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            if (fgSessionDuck == active) return;
            fgSessionDuck = active;
            if (!fgSessionDuck && !bgSessionDuck) {
                mainHandler.removeCallbacks(reassertRunnable);
            }
            syncFocusLocked();
        }
    }

    public static void setBackgroundSessionDuck(Context ctx, boolean active) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            if (bgSessionDuck == active) return;
            bgSessionDuck = active;
            if (!fgSessionDuck && !bgSessionDuck) {
                mainHandler.removeCallbacks(reassertRunnable);
            }
            syncFocusLocked();
        }
    }

    public static void clearForeground(Context ctx) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            fgSessionDuck = false;
            if (!bgSessionDuck) {
                mainHandler.removeCallbacks(reassertRunnable);
            }
            syncFocusLocked();
        }
    }

    public static void clearBackground(Context ctx) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            bgSessionDuck = false;
            if (!fgSessionDuck) {
                mainHandler.removeCallbacks(reassertRunnable);
            }
            syncFocusLocked();
        }
    }

    public static void releaseAll(Context ctx) {
        synchronized (LOCK) {
            saveContextLocked(ctx);
            fgSessionDuck = false;
            bgSessionDuck = false;
            mainHandler.removeCallbacks(reassertRunnable);
            syncFocusLocked();
        }
    }
}
