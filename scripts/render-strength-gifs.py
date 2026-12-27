#!/usr/bin/env python3
"""
Render smooth, 3x supersampled 2D exercise GIFs (630x270, 21:9)
for new CHOP / ADaPT / Standing strength exercises in PosturePacer's dark flat-shaded style.
"""
import math
import os
import sys
from PIL import Image, ImageDraw

# Reuse exact palette and drawing primitives from render-br-gifs.py
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util

_spec = importlib.util.spec_from_file_location(
    "render_br_gifs",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "render-br-gifs.py"),
)
br = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(br)

S = br.S
W, H = br.W, br.H
BG = br.BG
BG_FLOOR = br.BG_FLOOR
MAT_TOP = br.MAT_TOP
MAT_EDGE = br.MAT_EDGE
OUTLINE = br.OUTLINE
SKIN = br.SKIN
SKIN_DARK = br.SKIN_DARK
HAIR = br.HAIR
HAIR_HI = br.HAIR_HI
SHIRT = br.SHIRT
SHIRT_DARK = br.SHIRT_DARK
PANTS = br.PANTS
PANTS_DARK = br.PANTS_DARK
BAND = br.BAND
BAND_DARK = br.BAND_DARK
BAND_HI = br.BAND_HI

PILLOW = (104, 134, 174)
PILLOW_DARK = (74, 98, 132)
TOWEL = (182, 198, 216)
TOWEL_DARK = (132, 150, 172)
ACCENT = (130, 195, 255)


def draw_motion_arrow(draw, p1, p2, color=ACCENT, alpha_w=2.4):
    """Draw a subtle flat directional cue arrow."""
    x1, y1 = p1[0] * S, p1[1] * S
    x2, y2 = p2[0] * S, p2[1] * S
    dx, dy = x2 - x1, y2 - y1
    dist = math.hypot(dx, dy)
    if dist < 2:
        return
    ux, uy = dx / dist, dy / dist
    nx, ny = -uy, ux
    draw.line([(x1, y1), (x2, y2)], fill=color, width=max(2, int(alpha_w * S)))
    head = 7.5 * S
    draw.polygon([
        (x2, y2),
        (x2 - ux * head + nx * head * 0.52, y2 - uy * head + ny * head * 0.52),
        (x2 - ux * head - nx * head * 0.52, y2 - uy * head - ny * head * 0.52),
    ], fill=color)


def draw_head_front(draw, center, r=14.5):
    cx, cy = center[0] * S, center[1] * S
    rs, ow = r * S, 2.0 * S
    # Hair back
    draw.ellipse((cx - rs * 1.05 - ow, cy - rs * 1.05 - ow, cx + rs * 1.05 + ow, cy + rs * 0.55 + ow), fill=OUTLINE)
    draw.ellipse((cx - rs * 1.05, cy - rs * 1.05, cx + rs * 1.05, cy + rs * 0.55), fill=HAIR)
    # Face
    draw.ellipse((cx - rs - ow, cy - rs - ow, cx + rs + ow, cy + rs + ow), fill=OUTLINE)
    draw.ellipse((cx - rs, cy - rs, cx + rs, cy + rs), fill=SKIN)
    # Hair cap
    draw.pieslice((cx - rs - ow * 0.2, cy - rs - ow * 0.2, cx + rs + ow * 0.2, cy + rs + ow * 0.2), 185, 355, fill=HAIR)
    draw.arc((cx - rs * 0.72, cy - rs * 0.76, cx + rs * 0.72, cy + rs * 0.35), 210, 325, fill=HAIR_HI, width=int(1.6 * S))
    # Subtle eyes
    draw.ellipse((cx - 5.2 * S, cy - 1.2 * S, cx - 2.8 * S, cy + 1.2 * S), fill=OUTLINE)
    draw.ellipse((cx + 2.8 * S, cy - 1.2 * S, cx + 5.2 * S, cy + 1.2 * S), fill=OUTLINE)


def draw_foot_front(draw, ankle, side=1, fill=SKIN):
    ax, ay = ankle
    p1 = (ax - side * 2, ay + 4)
    p2 = (ax + side * 8, ay + 5)
    br.draw_limb_chain(draw, [ankle, p1, p2], [4.5, 4.0, 3.2], fill, width=1.8)


def draw_mat_pillow(draw, center, rx=16, ry=10):
    cx, cy = center[0] * S, center[1] * S
    rxs, rys = rx * S, ry * S
    ow = 2.0 * S
    draw.ellipse((cx - rxs - ow, cy - rys - ow, cx + rxs + ow, cy + rys + ow), fill=OUTLINE)
    draw.ellipse((cx - rxs, cy - rys, cx + rxs, cy + rys), fill=PILLOW_DARK)
    draw.ellipse((cx - rxs * 0.9, cy - rys * 0.85, cx + rxs * 0.9, cy + rys * 0.65), fill=PILLOW)


def draw_towel(draw, x, y, w=28, h=6):
    draw.rounded_rectangle(
        ((x - w / 2) * S, (y - h) * S, (x + w / 2) * S, y * S),
        radius=3 * S, fill=TOWEL, outline=OUTLINE, width=int(1.6 * S)
    )
    draw.line(
        [((x - w / 2 + 4) * S, (y - h * 0.5) * S), ((x + w / 2 - 4) * S, (y - h * 0.5) * S)],
        fill=TOWEL_DARK, width=max(1, int(1.4 * S))
    )


def draw_torso_supine(draw, hip, sh, r_hip=12.5, r_sh=14.0):
    br.draw_capsule(draw, hip, sh, r_hip, r_sh, SHIRT)


def draw_arm_w_front(draw, sh, elbow, hand, side):
    br.draw_limb_chain(draw, [sh, elbow, hand], [6.2, 5.2, 4.2], SKIN)
    br.draw_capsule(draw, sh, br.pt_lerp(sh, elbow, 0.42), 7.6, 6.4, SHIRT_DARK)
    br.draw_hand(draw, hand, r=4.4, fill=SKIN)


# ============================================================
# 1. st_sp_skulderdrag: Stående W-drag (övre rygg, kroppsvikt)
#    Front view: arms start slightly forward/up near shoulders,
#    pull wide & down into a crisp W-shape squeezing scapulae.
# ============================================================
def render_st_sp_skulderdrag():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.26)
        img, draw = br.new_frame()
        br.draw_floor_line(draw, 244)

        cx = 315
        hip_l, hip_r = (cx - 12, 146), (cx + 12, 146)
        knee_l, knee_r = (cx - 15, 194), (cx + 15, 194)
        ankle_l, ankle_r = (cx - 17, 236), (cx + 17, 236)

        sh_l, sh_r = (cx - 22, 86), (cx + 22, 86)
        neck = (cx, 72)
        head = (cx, 54)

        # Legs (hip-width, soft knees)
        draw_foot_front(draw, ankle_l, side=-1, fill=SKIN)
        draw_foot_front(draw, ankle_r, side=1, fill=SKIN)
        br.draw_capsule(draw, hip_l, hip_r, 11.2, 11.2, PANTS)
        br.draw_limb_chain(draw, [hip_l, knee_l, ankle_l], [10.4, 7.6, 4.8], PANTS)
        br.draw_limb_chain(draw, [hip_r, knee_r, ankle_r], [10.4, 7.6, 4.8], PANTS)

        # Torso (front view, slight chest lift at peak) overlapping hip seamlessly
        lift = 2.0 * t
        sh_l = (sh_l[0], sh_l[1] - lift)
        sh_r = (sh_r[0], sh_r[1] - lift)
        torso_pts = [(cx - 15, 146), (cx + 15, 146), (sh_r[0] + 2, sh_r[1] - 4), (sh_l[0] - 2, sh_l[1] - 4)]
        draw.polygon([(x * S, y * S) for x, y in torso_pts], fill=SHIRT, outline=OUTLINE, width=int(2.0 * S))
        br.draw_capsule(draw, (sh_l[0] + 2, sh_l[1]), (sh_r[0] - 2, sh_r[1]), 9.0, 9.0, SHIRT)

        # Neck & head
        br.draw_capsule(draw, (cx, 80 - lift), (neck[0], neck[1] - lift), 5.6, 5.2, SKIN)
        draw_head_front(draw, (head[0], head[1] - lift), r=14.0)

        # Arms: start angled slightly forward/inward at shoulder height -> pull out & down to W shape
        elbow_l = br.pt_lerp((cx - 38, 92), (cx - 50, 122), t)
        hand_l = br.pt_lerp((cx - 30, 74), (cx - 72, 82), t)
        elbow_r = br.pt_lerp((cx + 38, 92), (cx + 50, 122), t)
        hand_r = br.pt_lerp((cx + 30, 74), (cx + 72, 82), t)

        # Guide arrows showing downward-outward pull
        if t < 0.7:
            draw_motion_arrow(draw, (cx - 46, 98), (cx - 56, 114), color=(110, 168, 224), alpha_w=1.8)
            draw_motion_arrow(draw, (cx + 46, 98), (cx + 56, 114), color=(110, 168, 224), alpha_w=1.8)

        draw_arm_w_front(draw, sh_l, elbow_l, hand_l, -1)
        draw_arm_w_front(draw, sh_r, elbow_r, hand_r, 1)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_sp_skulderdrag.gif", [90] * N)


# ============================================================
# 2. st_p_halglidning: Liggande hälglidning (baksida lår)
#    Side view: supine on mat, hips lifted slightly in low bridge,
#    towel under heels; heels slide forward & pull back steadily.
# ============================================================
def render_st_p_halglidning():
    N = 30
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.30, hold_peak=0.18)
        img, draw = br.new_frame()
        mat_y = 224
        br.draw_mat(draw, y=mat_y, x1=120, x2=510)

        # Fixed shoulder & head resting on mat (left side)
        sh = (196, mat_y - 12)
        head = (164, mat_y - 15)
        # Pelvis stays gently lifted in low bridge
        hip = (272, mat_y - 32 + 4 * t)

        # Heel slides from bent knees (x=344) out to nearly straight legs (x=444)
        heel_x = br.lerp(342, 442, t)
        ankle = (heel_x, mat_y - 9)
        # Two-bone IK for knee above mat
        thigh_len = 68.0
        shin_len = 66.0
        dx = ankle[0] - hip[0]
        dy = ankle[1] - hip[1]
        dist = max(10.0, min(thigh_len + shin_len - 2.0, math.hypot(dx, dy)))
        ang = math.atan2(dy, dx)
        cos_a = max(-1.0, min(1.0, (thigh_len ** 2 + dist ** 2 - shin_len ** 2) / (2 * thigh_len * dist)))
        knee_ang = ang - math.acos(cos_a)  # bend upward
        knee = (hip[0] + math.cos(knee_ang) * thigh_len, hip[1] + math.sin(knee_ang) * thigh_len)

        # Towel under sliding heels
        draw_towel(draw, heel_x + 2, mat_y, w=34, h=6)

        # Far leg slightly offset
        ankle_f = (ankle[0] + 6, ankle[1] - 1)
        knee_f = (knee[0] + 5, knee[1] - 4)
        hip_f = (hip[0] + 3, hip[1] - 2)
        br.draw_foot(draw, ankle_f, toe_dir=0.75, fill=SKIN_DARK)
        br.draw_limb_chain(draw, [hip_f, knee_f, ankle_f], [10.6, 7.6, 4.6], PANTS_DARK)

        # Subtle slide arrow under/next to heel
        if t < 0.85:
            draw_motion_arrow(draw, (376, mat_y - 26), (424, mat_y - 26), color=ACCENT, alpha_w=2.0)

        # Near arm resting flat on mat for stability
        elbow = (232, mat_y - 5)
        hand = (278, mat_y - 5)

        # Torso & head
        br.draw_capsule(draw, sh, (181, mat_y - 13), 5.0, 4.8, SKIN)
        br.draw_head(draw, head, lying_up=True)
        draw_torso_supine(draw, hip, sh, r_hip=12.4, r_sh=13.6)

        # Near leg
        heel_pos = (ankle[0] - 2, ankle[1] + 5)
        toe_pos = (ankle[0] + 10, ankle[1] - 9)
        br.draw_limb_chain(draw, [ankle, heel_pos, toe_pos], [4.4, 3.8, 3.0], SKIN)
        br.draw_limb_chain(draw, [hip, knee, ankle], [11.2, 8.0, 4.8], PANTS)

        # Near arm
        br.draw_limb_chain(draw, [sh, elbow, hand], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, elbow, 0.45), 7.6, 6.4, SHIRT_DARK)
        br.draw_hand(draw, hand, r=4.2, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_p_halglidning.gif", [90] * N)


# ============================================================
# 3. st_p_knastrack_ligg: Liggande knästräck över kudde
#    Side view: supine on mat, rolled pillow under knees;
#    far leg rests over pillow while near lower leg extends straight.
# ============================================================
def render_st_p_knastrack_ligg():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.26)
        img, draw = br.new_frame()
        mat_y = 224
        br.draw_mat(draw, y=mat_y, x1=120, x2=510)

        sh = (196, mat_y - 12)
        head = (164, mat_y - 15)
        hip = (274, mat_y - 12)
        knee = (336, mat_y - 34)

        # Rolled pillow supporting under both knees
        draw_mat_pillow(draw, (336, mat_y - 14), rx=22, ry=13)

        # Far leg stays relaxed bent over pillow
        ankle_f = (394, mat_y - 8)
        knee_f = (knee[0] + 4, knee[1] - 4)
        br.draw_foot(draw, ankle_f, toe_dir=0.85, fill=SKIN_DARK)
        br.draw_limb_chain(draw, [(hip[0] + 2, hip[1] - 2), knee_f, ankle_f], [10.4, 7.6, 4.6], PANTS_DARK)

        # Near leg extends from mat straight up into line with thigh
        thigh_dx = knee[0] - hip[0]
        thigh_dy = knee[1] - hip[1]
        thigh_ang = math.atan2(thigh_dy, thigh_dx)
        shin_len = 66.0
        ankle_down = (392, mat_y - 8)
        ankle_up = (knee[0] + math.cos(thigh_ang) * shin_len, knee[1] + math.sin(thigh_ang) * shin_len)
        # Rotate cleanly around knee joint
        a_down = math.atan2(ankle_down[1] - knee[1], ankle_down[0] - knee[0])
        a_up = math.atan2(ankle_up[1] - knee[1], ankle_up[0] - knee[0])
        cur_a = br.lerp(a_down, a_up, t)
        ankle = (knee[0] + math.cos(cur_a) * shin_len, knee[1] + math.sin(cur_a) * shin_len)

        # Subtle lift arc cue
        if t < 0.8:
            draw_motion_arrow(draw, (404, mat_y - 24), (406, mat_y - 52), color=ACCENT, alpha_w=2.0)

        # Torso & head
        br.draw_capsule(draw, sh, (181, mat_y - 13), 5.0, 4.8, SKIN)
        br.draw_head(draw, head, lying_up=True)
        draw_torso_supine(draw, hip, sh, r_hip=12.4, r_sh=13.6)

        # Near leg + flexed foot
        foot_dir = (math.cos(cur_a - 1.15), math.sin(cur_a - 1.15))
        toe_pt = (ankle[0] + foot_dir[0] * 14, ankle[1] + foot_dir[1] * 14)
        heel_pt = (ankle[0] - foot_dir[0] * 4, ankle[1] - foot_dir[1] * 4)
        br.draw_limb_chain(draw, [ankle, heel_pt, toe_pt], [4.4, 3.8, 3.0], SKIN)
        br.draw_limb_chain(draw, [hip, knee, ankle], [11.2, 8.0, 4.8], PANTS)

        # Near arm resting comfortably on mat
        elbow = (232, mat_y - 5)
        hand = (274, mat_y - 5)
        br.draw_limb_chain(draw, [sh, elbow, hand], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, elbow, 0.45), 7.6, 6.4, SHIRT_DARK)
        br.draw_hand(draw, hand, r=4.2, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_p_knastrack_ligg.gif", [90] * N)


# ============================================================
# 4. st_p_ligg_skulderdrag: Liggande W-drag (övre rygg, mage)
#    Top-down / overhead view on mat so the W-arm shape and
#    scapular retraction are unmistakably clear!
# ============================================================
def render_st_p_ligg_skulderdrag():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.26)
        img, draw = br.new_frame()
        # Mat shown top-down (wide rectangle centered so arms fit nicely)
        draw.rounded_rectangle((205 * S, 18 * S, 425 * S, 252 * S), radius=12 * S, fill=MAT_EDGE, outline=OUTLINE, width=int(2.0 * S))
        draw.rounded_rectangle((209 * S, 22 * S, 421 * S, 248 * S), radius=10 * S, fill=MAT_TOP)

        cx = 315
        # Small folded towel under forehead
        draw_towel(draw, cx, 64, w=36, h=14)

        # Legs lying straight down the mat (prone, toes pointing slightly out)
        hip_l, hip_r = (cx - 14, 152), (cx + 14, 152)
        knee_l, knee_r = (cx - 15, 198), (cx + 15, 198)
        ankle_l, ankle_r = (cx - 16, 236), (cx + 16, 236)
        br.draw_limb_chain(draw, [ankle_l, (cx - 21, 244)], [4.4, 3.2], SKIN)
        br.draw_limb_chain(draw, [ankle_r, (cx + 21, 244)], [4.4, 3.2], SKIN)
        br.draw_capsule(draw, hip_l, hip_r, 11.4, 11.4, PANTS)
        br.draw_limb_chain(draw, [hip_l, knee_l, ankle_l], [10.6, 7.6, 4.8], PANTS)
        br.draw_limb_chain(draw, [hip_r, knee_r, ankle_r], [10.6, 7.6, 4.8], PANTS)

        # Arms in clear W-shape: pull slightly down (toward hips) & squeeze shoulder blades inward
        sh_l, sh_r = (cx - 24, 94), (cx + 24, 94)
        # Drop shadow under arms increases when lifted off mat
        lift_px = 5.0 * t
        elbow_l = br.pt_lerp((cx - 58, 98), (cx - 54, 120), t)
        hand_l = br.pt_lerp((cx - 56, 62), (cx - 72, 82), t)
        elbow_r = br.pt_lerp((cx + 58, 98), (cx + 54, 120), t)
        hand_r = br.pt_lerp((cx + 56, 62), (cx + 72, 82), t)

        # Soft shadow beneath lifted forearms
        if t > 0.08:
            sh_off = (0, 5.5 * t)
            for p_a, p_b in ((sh_l, elbow_l), (elbow_l, hand_l), (sh_r, elbow_r), (elbow_r, hand_r)):
                draw.line(
                    [((p_a[0] + sh_off[0]) * S, (p_a[1] + sh_off[1]) * S), ((p_b[0] + sh_off[0]) * S, (p_b[1] + sh_off[1]) * S)],
                    fill=(42, 50, 64), width=int(10 * S)
                )

        # Torso (back view, dark hair cap facing camera) overlapping pelvis seamlessly
        torso_pts = [(cx - 17, 152), (cx + 17, 152), (cx + 26, 90), (cx - 26, 90)]
        draw.polygon([(x * S, y * S) for x, y in torso_pts], fill=SHIRT, outline=OUTLINE, width=int(2.0 * S))
        br.draw_capsule(draw, sh_l, sh_r, 9.5, 9.5, SHIRT)

        # Scapula squeeze cues right on upper back
        if t > 0.35:
            draw_motion_arrow(draw, (cx - 19, 108), (cx - 4, 108), color=ACCENT, alpha_w=2.2)
            draw_motion_arrow(draw, (cx + 19, 108), (cx + 4, 108), color=ACCENT, alpha_w=2.2)

        # Pull direction cue beside elbows
        if t < 0.75:
            draw_motion_arrow(draw, (cx - 72, 100), (cx - 72, 122), color=(110, 168, 224), alpha_w=2.0)
            draw_motion_arrow(draw, (cx + 72, 100), (cx + 72, 122), color=(110, 168, 224), alpha_w=2.0)

        # Back of head resting on towel
        hx, hy = cx * S, 64 * S
        r = 14.0 * S
        ow = 2.0 * S
        br.draw_capsule(draw, (cx, 88), (cx, 75), 5.6, 5.2, SKIN)
        draw.ellipse((hx - r - ow, hy - r - ow, hx + r + ow, hy + r + ow), fill=OUTLINE)
        draw.ellipse((hx - r, hy - r, hx + r, hy + r), fill=HAIR)
        draw.arc((hx - r * 0.65, hy - r * 0.68, hx + r * 0.65, hy + r * 0.3), 205, 335, fill=HAIR_HI, width=int(1.8 * S))

        # Arms drawn on top with slight upward shift for lift illusion
        el_l = (elbow_l[0], elbow_l[1] - lift_px * 0.6)
        hd_l = (hand_l[0], hand_l[1] - lift_px * 0.6)
        el_r = (elbow_r[0], elbow_r[1] - lift_px * 0.6)
        hd_r = (hand_r[0], hand_r[1] - lift_px * 0.6)
        draw_arm_w_front(draw, sh_l, el_l, hd_l, -1)
        draw_arm_w_front(draw, sh_r, el_r, hd_r, 1)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_p_ligg_skulderdrag.gif", [90] * N)


# ============================================================
# 5. st_eq_band_pull: Liggande banddrag (övre rygg, ryggläge)
#    Top-down view lying face-up on mat with bent knees & green
#    resistance band pulled wide apart across chest!
# ============================================================
def render_st_eq_band_pull():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.28, hold_peak=0.24)
        img, draw = br.new_frame()
        # Mat top-down (wide enough for supine band pull framing)
        draw.rounded_rectangle((205 * S, 18 * S, 425 * S, 252 * S), radius=12 * S, fill=MAT_EDGE, outline=OUTLINE, width=int(2.0 * S))
        draw.rounded_rectangle((209 * S, 22 * S, 421 * S, 248 * S), radius=10 * S, fill=MAT_TOP)

        cx = 315
        # Bent knees (seen from above: thighs go down, knees slightly wider, feet on mat)
        hip_l, hip_r = (cx - 14, 152), (cx + 14, 152)
        knee_l, knee_r = (cx - 18, 200), (cx + 18, 200)
        ankle_l, ankle_r = (cx - 17, 222), (cx + 17, 222)
        br.draw_limb_chain(draw, [ankle_l, (cx - 19, 236)], [4.4, 3.2], SKIN_DARK)
        br.draw_limb_chain(draw, [ankle_r, (cx + 19, 236)], [4.4, 3.2], SKIN_DARK)
        br.draw_capsule(draw, hip_l, hip_r, 11.4, 11.4, PANTS)
        br.draw_limb_chain(draw, [hip_l, knee_l], [10.8, 8.6], PANTS)
        br.draw_limb_chain(draw, [hip_r, knee_r], [10.8, 8.6], PANTS)
        # Small knee-cap highlights to show bent knees from above
        for kx, ky in (knee_l, knee_r):
            draw.ellipse(((kx - 5) * S, (ky - 4) * S, (kx + 5) * S, (ky + 4) * S), fill=(76, 84, 98))

        # Torso (front side up) overlapping pelvis seamlessly
        sh_l, sh_r = (cx - 24, 96), (cx + 24, 96)
        torso_pts = [(cx - 16, 152), (cx + 16, 152), (cx + 26, 92), (cx - 26, 92)]
        draw.polygon([(x * S, y * S) for x, y in torso_pts], fill=SHIRT, outline=OUTLINE, width=int(2.0 * S))
        br.draw_capsule(draw, sh_l, sh_r, 9.5, 9.5, SHIRT)

        # Neck & face looking up toward ceiling
        br.draw_capsule(draw, (cx, 88), (cx, 74), 5.6, 5.2, SKIN)
        draw_head_front(draw, (cx, 62), r=14.0)

        # Arms start above chest holding band close together -> pull straight wide apart!
        hand_l = br.pt_lerp((cx - 22, 108), (cx - 98, 102), t)
        elbow_l = br.pt_lerp((cx - 26, 104), (cx - 64, 100), t)
        hand_r = br.pt_lerp((cx + 22, 108), (cx + 98, 102), t)
        elbow_r = br.pt_lerp((cx + 26, 104), (cx + 64, 100), t)

        # Subtle outward pull arrows
        if t < 0.78:
            draw_motion_arrow(draw, (cx - 64, 82), (cx - 94, 82), color=ACCENT, alpha_w=2.0)
            draw_motion_arrow(draw, (cx + 64, 82), (cx + 94, 82), color=ACCENT, alpha_w=2.0)

        # Arms drawn underneath the band hands
        br.draw_limb_chain(draw, [sh_l, elbow_l, hand_l], [6.4, 5.4, 4.4], SKIN)
        br.draw_capsule(draw, sh_l, br.pt_lerp(sh_l, elbow_l, 0.45), 7.8, 6.6, SHIRT_DARK)
        br.draw_limb_chain(draw, [sh_r, elbow_r, hand_r], [6.4, 5.4, 4.4], SKIN)
        br.draw_capsule(draw, sh_r, br.pt_lerp(sh_r, elbow_r, 0.45), 7.8, 6.6, SHIRT_DARK)

        # Green resistance band stretched across chest between hands
        slack = br.lerp(4.0, 0.0, t)
        band_w = br.lerp(5.2, 3.6, t)
        br.draw_band(draw, hand_l, hand_r, slack=slack, thickness=band_w, tails=False)

        # Hands gripping the band on top
        br.draw_hand(draw, hand_l, r=4.6, fill=SKIN)
        br.draw_hand(draw, hand_r, r=4.6, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_eq_band_pull.gif", [90] * N)


if __name__ == "__main__":
    render_st_sp_skulderdrag()
    render_st_p_halglidning()
    render_st_p_knastrack_ligg()
    render_st_p_ligg_skulderdrag()
    render_st_eq_band_pull()
