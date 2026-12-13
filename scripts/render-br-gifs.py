#!/usr/bin/env python3
"""
Render smooth, 3x supersampled 2D physiotherapy GIFs (630x270, 21:9)
for Pass BR: Bröstrygg (Närhälsan Rehab) in POTS Pro's dark flat-shaded style.
"""
import math
import os
from PIL import Image, ImageDraw

W, H = 630, 270
S = 3  # 3x supersampling -> 1890x810 -> LANCZOS downscale to 630x270
SW, SH = W * S, H * S

# Palette matching existing assets/exercises/*.gif
BG = (19, 29, 49)
BG_FLOOR = (29, 42, 68)
MAT_TOP = (79, 90, 108)
MAT_EDGE = (52, 61, 77)
DOOR_FILL = (34, 46, 68)
DOOR_LINE = (92, 114, 146)

OUTLINE = (18, 24, 36)
SKIN = (222, 171, 137)
SKIN_DARK = (194, 142, 109)
HAIR = (34, 39, 48)
HAIR_HI = (62, 72, 88)
SHIRT = (109, 124, 142)
SHIRT_DARK = (86, 100, 118)
PANTS = (59, 65, 76)
PANTS_DARK = (43, 48, 57)

BAND = (134, 214, 150)
BAND_DARK = (92, 174, 110)
BAND_HI = (176, 238, 188)


def ease_in_out(t):
    return 0.5 - 0.5 * math.cos(math.pi * max(0.0, min(1.0, t)))


def cycle_progress(frame_idx, total_frames, hold_start=0.14, go=0.28, hold_peak=0.22):
    """Smooth concentric -> hold -> slower eccentric return."""
    u = frame_idx / total_frames
    if u < hold_start:
        return 0.0
    u -= hold_start
    if u < go:
        return ease_in_out(u / go)
    u -= go
    if u < hold_peak:
        return 1.0
    u -= hold_peak
    ret = max(0.01, 1.0 - hold_start - go - hold_peak)
    return 1.0 - ease_in_out(u / ret)


def lerp(a, b, t):
    return a + (b - a) * t


def pt_lerp(p1, p2, t):
    return (lerp(p1[0], p2[0], t), lerp(p1[1], p2[1], t))


def _seg_poly(p1, p2, r1, r2, extra=0.0):
    x1, y1 = p1[0] * S, p1[1] * S
    x2, y2 = p2[0] * S, p2[1] * S
    r1s, r2s = (r1 + extra) * S, (r2 + extra) * S
    dx, dy = x2 - x1, y2 - y1
    dist = math.hypot(dx, dy)
    if dist < 1e-3:
        return None
    nx, ny = -dy / dist, dx / dist
    return [
        (x1 + nx * r1s, y1 + ny * r1s),
        (x2 + nx * r2s, y2 + ny * r2s),
        (x2 - nx * r2s, y2 - ny * r2s),
        (x1 - nx * r1s, y1 - ny * r1s),
    ]


def _draw_chain_pass(draw, pts, radii, color, extra=0.0):
    for i in range(len(pts) - 1):
        poly = _seg_poly(pts[i], pts[i + 1], radii[i], radii[i + 1], extra)
        if poly:
            draw.polygon(poly, fill=color)
    for p, r in zip(pts, radii):
        cx, cy = p[0] * S, p[1] * S
        rs = (r + extra) * S
        draw.ellipse((cx - rs, cy - rs, cx + rs, cy + rs), fill=color)


def draw_limb_chain(draw, pts, radii, fill, outline=OUTLINE, width=2.0):
    """Draw a seamless multi-segment limb with one unified outer outline (no puppet seams)."""
    _draw_chain_pass(draw, pts, radii, outline, extra=width)
    _draw_chain_pass(draw, pts, radii, fill, extra=0.0)


def draw_capsule(draw, p1, p2, r1, r2, fill, outline=OUTLINE, width=2.0):
    draw_limb_chain(draw, [p1, p2], [r1, r2], fill, outline=outline, width=width)


def draw_foot(draw, ankle, toe_dir=1, fill=SKIN, width=2.0):
    ax, ay = ankle
    heel = (ax - toe_dir * 3.5, ay + 4.5)
    toe = (ax + toe_dir * 13.5, ay + 4.5)
    draw_limb_chain(draw, [ankle, heel, toe], [4.4, 3.8, 3.0], fill, width=width)


def draw_hand(draw, pos, r=4.6, fill=SKIN, width=1.8):
    cx, cy = pos[0] * S, pos[1] * S
    rs, ow = r * S, width * S
    draw.ellipse((cx - rs - ow, cy - rs - ow, cx + rs + ow, cy + rs + ow), fill=OUTLINE)
    draw.ellipse((cx - rs, cy - rs, cx + rs, cy + rs), fill=fill)


def draw_head(draw, center, facing=1, ponytail_side=None, lying_up=False):
    """Draw head with dark hair and flowing ponytail."""
    cx, cy = center[0] * S, center[1] * S
    r = 14.5 * S
    ow = 2.0 * S

    if lying_up:
        # Ponytail resting back on the mat
        draw_limb_chain(draw, [(center[0] - 10, center[1] + 5), (center[0] - 22, center[1] + 10), (center[0] - 32, center[1] + 12)], [5.0, 4.2, 2.2], HAIR, width=1.8)
        draw.ellipse((cx - r - ow, cy - r - ow, cx + r + ow, cy + r + ow), fill=OUTLINE)
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=SKIN)
        draw.pieslice((cx - r - ow * 0.3, cy - r - ow * 0.3, cx + r + ow * 0.3, cy + r + ow * 0.3), 75, 255, fill=HAIR)
        draw.arc((cx - r * 0.72, cy - r * 0.72, cx + r * 0.72, cy + r * 0.72), 130, 220, fill=HAIR_HI, width=int(1.6 * S))
        # Eye & subtle brow
        draw.ellipse((cx + 3.0 * S, cy - 8.5 * S, cx + 5.6 * S, cy - 5.9 * S), fill=OUTLINE)
        return

    if ponytail_side is None:
        ponytail_side = -facing

    # Flowing ponytail behind head
    p0 = (center[0] + ponytail_side * 12, center[1] - 2)
    p1 = (center[0] + ponytail_side * 19, center[1] + 6)
    p2 = (center[0] + ponytail_side * 17, center[1] + 19)
    draw_limb_chain(draw, [p0, p1, p2], [5.2, 4.6, 2.2], HAIR, width=1.8)

    # Head circle
    draw.ellipse((cx - r - ow, cy - r - ow, cx + r + ow, cy + r + ow), fill=OUTLINE)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=SKIN)

    # Hair cap (clean side profile)
    if facing >= 0:
        draw.pieslice((cx - r - ow * 0.3, cy - r - ow * 0.3, cx + r + ow * 0.3, cy + r + ow * 0.3), 125, 318, fill=HAIR)
        draw.ellipse((cx + 6.5 * S, cy - 2.6 * S, cx + 9.0 * S, cy - 0.1 * S), fill=OUTLINE)
    else:
        draw.pieslice((cx - r - ow * 0.3, cy - r - ow * 0.3, cx + r + ow * 0.3, cy + r + ow * 0.3), 222, 55, fill=HAIR)
        draw.ellipse((cx - 9.0 * S, cy - 2.6 * S, cx - 6.5 * S, cy - 0.1 * S), fill=OUTLINE)
    draw.arc((cx - r * 0.72, cy - r * 0.76, cx + r * 0.72, cy + r * 0.55), 210, 310, fill=HAIR_HI, width=int(1.6 * S))


def draw_band(draw, p1, p2, slack=0.0, thickness=4.8, tails=True):
    """Draw green resistance band between p1 and p2 with optional sag & hanging tails."""
    pts = []
    steps = 16
    mx = (p1[0] + p2[0]) * 0.5
    my = (p1[1] + p2[1]) * 0.5 + slack
    for i in range(steps + 1):
        t = i / steps
        x = (1 - t) ** 2 * p1[0] + 2 * (1 - t) * t * mx + t ** 2 * p2[0]
        y = (1 - t) ** 2 * p1[1] + 2 * (1 - t) * t * my + t ** 2 * p2[1]
        pts.append((x * S, y * S))

    if tails:
        for p in (p1, p2):
            tail_end = (p[0], p[1] + 20)
            draw_capsule(draw, p, tail_end, thickness * 0.62, thickness * 0.52, BAND_DARK, width=1.4)

    w_out = int((thickness + 3.2) * S)
    w_in = int(thickness * S)
    w_hi = max(2, int(thickness * 0.32 * S))
    draw.line(pts, fill=OUTLINE, width=w_out, joint="curve")
    draw.line(pts, fill=BAND, width=w_in, joint="curve")
    hi_pts = [(x, y - 0.8 * S) for x, y in pts]
    draw.line(hi_pts, fill=BAND_HI, width=w_hi, joint="curve")


def draw_mat(draw, y=236, x1=155, x2=475):
    draw.rounded_rectangle((x1 * S, y * S, x2 * S, (y + 10) * S), radius=5 * S, fill=MAT_EDGE, outline=OUTLINE, width=int(1.6 * S))
    draw.rounded_rectangle((x1 * S, y * S, x2 * S, (y + 6) * S), radius=4 * S, fill=MAT_TOP)


def draw_floor_line(draw, y=244):
    draw.line((130 * S, y * S, 500 * S, y * S), fill=BG_FLOOR, width=int(2.2 * S))


def new_frame():
    img = Image.new("RGB", (SW, SH), BG)
    return img, ImageDraw.Draw(img)


def save_gif(frames_hi, out_path, durations):
    frames = [f.resize((W, H), Image.Resampling.LANCZOS) for f in frames_hi]
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    frames[0].save(
        out_path,
        save_all=True,
        append_images=frames[1:],
        duration=durations,
        loop=0,
        optimize=True,
    )
    kb = os.path.getsize(out_path) / 1024
    print(f"Saved {out_path} ({len(frames)} frames, {W}x{H}, {kb:.1f} KB)")


# ============================================================
# 1. br_brost_stretch: Stretch bröstmuskel (dörrkarm, stående)
# ============================================================
def render_br_brost_stretch():
    N = 26
    frames = []
    for i in range(N):
        t = cycle_progress(i, N, hold_start=0.14, go=0.28, hold_peak=0.26)
        img, draw = new_frame()
        draw_floor_line(draw, 244)

        # Minimalist doorframe
        dx = 336
        draw.rectangle((dx * S, 20 * S, (dx + 12) * S, 244 * S), fill=DOOR_FILL, outline=DOOR_LINE, width=int(2 * S))
        draw.line(((dx - 6) * S, 20 * S, (dx + 92) * S, 20 * S), fill=DOOR_LINE, width=int(3 * S))
        draw.line(((dx + 80) * S, 20 * S, (dx + 80) * S, 244 * S), fill=(52, 66, 92), width=int(2 * S))

        # Standing close to doorway so elbow is bent 90 deg on the frame; leans chest forward through doorway
        lean = 18 * t
        hip = (296 + lean * 0.78, 150)
        sh = (302 + lean * 1.15, 92)
        neck = (sh[0] + 2, sh[1] - 11)
        head = (neck[0] + 3, neck[1] - 15)

        back_knee = (284 + lean * 0.25, 196)
        back_ankle = (274, 238)
        front_knee = (322 + lean * 0.55, 196)
        front_ankle = (324, 238)

        # Far arm anchored at 90 deg against the doorframe
        elbow_wall = (dx - 2, 98)
        hand_wall = (dx - 2, 56)

        # Near arm relaxed at side
        near_elbow = (sh[0] - 8, sh[1] + 30)
        near_hand = (sh[0] - 5, sh[1] + 58)

        # Far arm (seamless)
        draw_limb_chain(draw, [sh, elbow_wall, hand_wall], [6.2, 5.2, 4.4], SKIN_DARK)

        # Back leg (seamless)
        draw_foot(draw, back_ankle, toe_dir=1, fill=SKIN_DARK)
        draw_limb_chain(draw, [hip, back_knee, back_ankle], [10.4, 7.4, 4.8], PANTS_DARK)

        # Front leg (seamless)
        draw_foot(draw, front_ankle, toe_dir=1, fill=SKIN)
        draw_limb_chain(draw, [(hip[0] + 3, hip[1]), front_knee, front_ankle], [10.8, 7.6, 4.8], PANTS)

        # Torso & head
        draw_capsule(draw, (hip[0], hip[1] - 4), sh, 13.0, 14.8, SHIRT)
        draw_capsule(draw, sh, neck, 5.2, 4.6, SKIN)
        draw_head(draw, head, facing=1)

        # Near arm (seamless) + sleeve
        draw_limb_chain(draw, [(sh[0] - 2, sh[1] + 4), near_elbow, near_hand], [6.2, 5.0, 4.0], SKIN)
        draw_capsule(draw, (sh[0] - 2, sh[1] + 2), pt_lerp(sh, near_elbow, 0.36), 7.6, 6.6, SHIRT_DARK)

        frames.append(img)

    save_gif(frames, "assets/exercises/br_brost_stretch.gif", [90] * N)


# ============================================================
# 2. br_excentrisk_utat: Excentrisk utåtföring (liggande på rygg)
# ============================================================
def render_br_excentrisk_utat():
    N = 28
    frames = []
    for i in range(N):
        t = cycle_progress(i, N, hold_start=0.10, go=0.22, hold_peak=0.18)
        img, draw = new_frame()
        draw_mat(draw, y=220, x1=115, x2=515)

        head = (196, 198)
        neck = (212, 204)
        sh_far = (232, 196)
        sh_near = (238, 207)
        hip = (322, 207)
        knee_far = (382, 146)
        ankle_far = (420, 214)
        knee_near = (390, 152)
        ankle_near = (430, 216)

        hand_far = pt_lerp((234, 114), (204, 166), t)
        elbow_far = pt_lerp((233, 154), (218, 180), t)
        hand_near = pt_lerp((258, 116), (298, 174), t)
        elbow_near = pt_lerp((248, 160), (269, 192), t)

        # Far leg (seamless)
        draw_foot(draw, ankle_far, toe_dir=1, fill=SKIN_DARK)
        draw_limb_chain(draw, [(hip[0], hip[1] - 4), knee_far, ankle_far], [11.0, 8.2, 4.8], PANTS_DARK)

        # Far arm (seamless)
        draw_limb_chain(draw, [sh_far, elbow_far, hand_far], [6.0, 5.0, 4.2], SKIN_DARK)

        # Resistance band between hands
        draw_band(draw, hand_far, hand_near, slack=lerp(3.0, 0.0, t), thickness=lerp(5.2, 3.8, t), tails=True)

        # Head & neck
        draw_capsule(draw, sh_near, neck, 5.2, 4.8, SKIN)
        draw_head(draw, head, lying_up=True)

        # Torso & near leg (seamless)
        draw_foot(draw, ankle_near, toe_dir=1, fill=SKIN)
        draw_limb_chain(draw, [hip, knee_near, ankle_near], [11.5, 8.4, 4.8], PANTS)
        draw_capsule(draw, sh_near, hip, 14.5, 13.5, SHIRT)

        # Near arm (seamless) + sleeve + hand
        draw_limb_chain(draw, [sh_near, elbow_near, hand_near], [6.2, 5.2, 4.2], SKIN)
        draw_capsule(draw, sh_near, pt_lerp(sh_near, elbow_near, 0.36), 7.6, 6.8, SHIRT_DARK)
        draw_hand(draw, hand_near, r=4.4, fill=SKIN)

        frames.append(img)

    save_gif(frames, "assets/exercises/br_excentrisk_utat.gif", [90] * N)


# ============================================================
# 3. br_drag: Raka drag gummiband (stående 3/4 sidvy: raka armar snett upp → snett ner mot bröstet)
# ============================================================
def render_br_drag():
    N = 26
    frames = []
    for i in range(N):
        t = cycle_progress(i, N, hold_start=0.14, go=0.28, hold_peak=0.24)
        img, draw = new_frame()
        draw_mat(draw, y=236, x1=180, x2=450)

        # 3/4 side view facing right so diagonal straight-arm pull is crystal clear
        hip = (288, 148)
        sh_far = (296, 86)
        sh_near = (284, 88)
        neck = (290, 74)
        head = (292, 57)

        # Legs (seamless)
        draw_foot(draw, (282, 234), toe_dir=1, fill=SKIN_DARK)
        draw_limb_chain(draw, [(hip[0] - 4, hip[1]), (284, 192), (282, 234)], [9.8, 7.2, 4.6], PANTS_DARK)
        draw_foot(draw, (298, 234), toe_dir=1, fill=SKIN)
        draw_limb_chain(draw, [(hip[0] + 4, hip[1]), (296, 192), (298, 234)], [10.2, 7.4, 4.6], PANTS)

        # Straight arms: start angled ~35 deg upward in front, pull diagonally down & wide toward chest
        hand_far = pt_lerp((364, 52), (356, 126), t)
        hand_near = pt_lerp((346, 56), (306, 134), t)

        # Far arm behind torso
        draw_limb_chain(draw, [sh_far, hand_far], [6.0, 4.4], SKIN_DARK)

        # Torso & head
        draw_capsule(draw, hip, (290, 88), 13.8, lerp(14.8, 15.6, t), SHIRT)
        draw_capsule(draw, (290, 86), neck, 5.2, 4.8, SKIN)
        draw_head(draw, head, facing=1)

        # Band stretched diagonally down & apart toward chest
        draw_band(draw, hand_far, hand_near, slack=lerp(3.0, 0.0, t), thickness=lerp(5.0, 3.6, t), tails=True)

        # Near straight arm in foreground
        draw_limb_chain(draw, [sh_near, hand_near], [6.2, 4.6], SKIN)
        draw_capsule(draw, sh_near, pt_lerp(sh_near, hand_near, 0.30), 7.6, 6.6, SHIRT_DARK)
        draw_hand(draw, hand_near, r=4.4, fill=SKIN)

        frames.append(img)

    save_gif(frames, "assets/exercises/br_drag.gif", [90] * N)


# ============================================================
# 4. br_pilbage: Pilbåge med gummiband (stående, dra bak som en pilbåge)
# ============================================================
def render_br_pilbage():
    N = 26
    frames = []
    for i in range(N):
        t = cycle_progress(i, N, hold_start=0.14, go=0.28, hold_peak=0.24)
        img, draw = new_frame()
        draw_mat(draw, y=236, x1=180, x2=450)

        hip = (296, 148)
        sh_front = (304, 86)
        sh_back = (292, 87)
        neck = (298, 74)
        head = (300, 57)

        # Seamless legs
        draw_foot(draw, (288, 234), toe_dir=1, fill=SKIN_DARK)
        draw_limb_chain(draw, [(hip[0] - 4, hip[1]), (290, 192), (288, 234)], [9.8, 7.2, 4.6], PANTS_DARK)
        draw_foot(draw, (308, 234), toe_dir=1, fill=SKIN)
        draw_limb_chain(draw, [(hip[0] + 4, hip[1]), (306, 192), (308, 234)], [10.2, 7.4, 4.6], PANTS)

        # Front straight arm
        hand_front = (376, 86)
        draw_limb_chain(draw, [sh_front, hand_front], [6.0, 4.6], SKIN_DARK)

        # Torso & head
        draw_capsule(draw, hip, (298, 88), 14.0, lerp(14.5, 16.0, t), SHIRT)
        draw_capsule(draw, (298, 86), neck, 5.2, 4.8, SKIN)
        draw_head(draw, head, facing=1)

        # Drawing arm (bent elbow drawing back like bowstring)
        elbow_draw = pt_lerp((332, 92), (242, 88), t)
        hand_draw = pt_lerp((362, 90), (272, 90), t)

        draw_band(draw, hand_front, hand_draw, slack=lerp(4.5, 0.0, t), thickness=lerp(5.0, 3.8, t), tails=True)

        # Seamless drawing arm + sleeve + hand
        draw_limb_chain(draw, [sh_back, elbow_draw, hand_draw], [6.4, 5.4, 4.4], SKIN)
        draw_capsule(draw, sh_back, pt_lerp(sh_back, elbow_draw, 0.36), 7.6, 6.8, SHIRT_DARK)
        draw_hand(draw, hand_draw, r=4.4, fill=SKIN)

        frames.append(img)

    save_gif(frames, "assets/exercises/br_pilbage.gif", [90] * N)


# ============================================================
# 5. br_rodd: Stående rodd (framåtlutad, dra band mot magen/nedre bröstet)
# ============================================================
def render_br_rodd():
    N = 26
    frames = []
    for i in range(N):
        t = cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.22)
        img, draw = new_frame()
        draw_mat(draw, y=236, x1=175, x2=455)

        hip = (278, 144)
        sh = (336, 98)
        neck = (348, 89)
        head = (362, 78)

        knee_far = (298, 192)
        ankle_far = (292, 234)
        knee_near = (306, 192)
        ankle_near = (302, 234)

        band_anchor = (314, 238)
        elbow = pt_lerp((334, 144), (294, 96), t)
        hand = pt_lerp((326, 186), (318, 134), t)
        elbow_f = (elbow[0] + 6, elbow[1] - 4)
        hand_f = (hand[0] + 6, hand[1] - 4)

        # Far leg (seamless)
        draw_foot(draw, ankle_far, toe_dir=1, fill=SKIN_DARK)
        draw_limb_chain(draw, [(hip[0] - 3, hip[1]), knee_far, ankle_far], [10.5, 7.6, 4.6], PANTS_DARK)

        # Far band strand & far arm (seamless)
        draw_band(draw, band_anchor, hand_f, slack=0.0, thickness=lerp(4.6, 3.6, t), tails=False)
        draw_limb_chain(draw, [(sh[0] + 4, sh[1] - 2), elbow_f, hand_f], [5.8, 5.0, 4.0], SKIN_DARK)

        # Near leg (seamless)
        draw_foot(draw, ankle_near, toe_dir=1, fill=SKIN)
        draw_limb_chain(draw, [hip, knee_near, ankle_near], [11.2, 8.0, 4.8], PANTS)

        # Torso & head
        draw_capsule(draw, hip, sh, 14.0, 15.2, SHIRT)
        draw_capsule(draw, sh, neck, 5.2, 4.8, SKIN)
        draw_head(draw, head, facing=1)

        # Near band strand
        draw_band(draw, (band_anchor[0] + 2, band_anchor[1]), hand, slack=0.0, thickness=lerp(4.8, 3.6, t), tails=False)

        # Near arm (seamless) + sleeve + hand
        draw_limb_chain(draw, [sh, elbow, hand], [6.4, 5.4, 4.4], SKIN)
        draw_capsule(draw, sh, pt_lerp(sh, elbow, 0.36), 7.8, 6.8, SHIRT_DARK)
        draw_hand(draw, hand, r=4.4, fill=SKIN)

        frames.append(img)

    save_gif(frames, "assets/exercises/br_rodd.gif", [90] * N)


if __name__ == "__main__":
    render_br_brost_stretch()
    render_br_excentrisk_utat()
    render_br_drag()
    render_br_pilbage()
    render_br_rodd()
