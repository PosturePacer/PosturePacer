#!/usr/bin/env python3
"""
Render smooth, 3x supersampled 2D exercise GIFs (630x270, 21:9)
for new CHOP / ADaPT / Standing strength exercises in PosturePacer's dark flat-shaded style.
"""
import math
import os
import sys
from PIL import Image, ImageDraw, ImageOps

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


# ============================================================
# Shared helpers for dumbbells, chairs, anchors, IK & pairs
# ============================================================
DB_BAR = (152, 166, 184)
DB_PLATE = (78, 178, 126)
DB_PLATE_DARK = (54, 134, 92)
CHAIR_FILL = (40, 52, 74)
CHAIR_LINE = (84, 104, 136)


def solve_ik_2bone(root_pt, target_pt, l1, l2, bend_dir=1):
    """2-bone IK returning middle joint position. bend_dir: +1 or -1."""
    dx = target_pt[0] - root_pt[0]
    dy = target_pt[1] - root_pt[1]
    dist = max(4.0, min(l1 + l2 - 0.5, math.hypot(dx, dy)))
    ang = math.atan2(dy, dx)
    cos_a = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2.0 * l1 * dist)))
    joint_ang = ang + bend_dir * math.acos(cos_a)
    return (
        root_pt[0] + math.cos(joint_ang) * l1,
        root_pt[1] + math.sin(joint_ang) * l1,
    )


def draw_dumbbell(draw, center, angle=0.0, scale=1.0, dark=False):
    """Draw a crisp flat-shaded dumbbell centered at `center`, rotated by `angle` radians."""
    cx, cy = center
    ca, sa = math.cos(angle), math.sin(angle)
    plate_col = DB_PLATE_DARK if dark else DB_PLATE

    def rot(lx, ly):
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca)

    # Handle bar
    p_l = rot(-9.0 * scale, 0)
    p_r = rot(9.0 * scale, 0)
    br.draw_capsule(draw, p_l, p_r, 2.2 * scale, 2.2 * scale, DB_BAR, width=1.4)

    # Two end plates
    for side in (-1, 1):
        a = rot(side * 8.5 * scale, -5.8 * scale)
        b = rot(side * 8.5 * scale, 5.8 * scale)
        br.draw_capsule(draw, a, b, 3.4 * scale, 3.4 * scale, plate_col, width=1.6)


def draw_chair_front(draw, x, floor_y=244):
    """Minimalist chair back on the side for standing balance support (front view)."""
    # Backrest frame + legs
    x1, x2 = x - 26, x + 26
    top_y = floor_y - 108
    seat_y = floor_y - 54
    w_leg = int(3.2 * S)
    # Legs
    draw.line([(x1 * S, top_y * S), (x1 * S, floor_y * S)], fill=CHAIR_LINE, width=w_leg)
    draw.line([(x2 * S, top_y * S), (x2 * S, floor_y * S)], fill=CHAIR_LINE, width=w_leg)
    # Top bar & backrest panel
    draw.rounded_rectangle(
        ((x1 - 2) * S, (top_y - 4) * S, (x2 + 2) * S, (top_y + 18) * S),
        radius=5 * S, fill=CHAIR_FILL, outline=CHAIR_LINE, width=int(2.0 * S),
    )
    # Seat bar
    draw.rounded_rectangle(
        ((x1 - 3) * S, (seat_y - 4) * S, (x2 + 3) * S, (seat_y + 5) * S),
        radius=3 * S, fill=CHAIR_FILL, outline=CHAIR_LINE, width=int(1.8 * S),
    )
    # Crossbar
    draw.line([(x1 * S, (floor_y - 18) * S), (x2 * S, (floor_y - 18) * S)], fill=CHAIR_LINE, width=int(2.0 * S))


def draw_anchor_post(draw, x, floor_y=244):
    """Minimalist vertical wall/doorframe anchor post for resistance band."""
    draw.rectangle(
        (x * S, 24 * S, (x + 11) * S, floor_y * S),
        fill=br.DOOR_FILL, outline=br.DOOR_LINE, width=int(2.0 * S),
    )


def save_pair_gif(frames_hi, path_primary, path_mirrored, durations):
    br.save_gif(frames_hi, path_primary, durations)
    mirrored = [ImageOps.mirror(f) for f in frames_hi]
    br.save_gif(mirrored, path_mirrored, durations)


# ============================================================
# 6. st_a_reversecrunch: Omvänd crunch (liggande, CHOP Styrka A)
#    Side view: supine on mat, arms flat at sides, knees bent 90 deg
#    over hips; pelvis gently curls up toward chest & lowers slowly.
# ============================================================
def render_st_a_reversecrunch():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.22)
        img, draw = br.new_frame()
        mat_y = 224
        br.draw_mat(draw, y=mat_y, x1=120, x2=510)

        # Head, neck & upper back stay calm on the mat
        head = (168, mat_y - 15)
        sh = (202, mat_y - 12)
        mid_back = (242, mat_y - 12 - 2.5 * t)

        # Pelvis curls gently upward & slightly toward shoulders (controlled posterior tilt)
        hip = (br.lerp(286, 274, t), mat_y - 13 - 18.0 * t)

        # Thighs start vertical (90 deg over hips), curl smoothly toward chest
        thigh_len = 66.0
        shin_len = 64.0
        thigh_ang = br.lerp(-math.pi * 0.50, -math.pi * 0.72, t)
        knee = (hip[0] + math.cos(thigh_ang) * thigh_len, hip[1] + math.sin(thigh_ang) * thigh_len)
        # Shins stay roughly 90 deg bent at the knee
        shin_ang = thigh_ang + math.pi * 0.50
        ankle = (knee[0] + math.cos(shin_ang) * shin_len, knee[1] + math.sin(shin_ang) * shin_len)

        # Far leg slightly offset behind near leg
        hip_f = (hip[0] + 4, hip[1] - 3)
        knee_f = (knee[0] + 5, knee[1] - 4)
        ankle_f = (ankle[0] + 6, ankle[1] - 3)
        toe_f = (ankle_f[0] + 5, ankle_f[1] - 11)
        br.draw_limb_chain(draw, [ankle_f, toe_f], [4.2, 3.0], SKIN_DARK)
        br.draw_limb_chain(draw, [hip_f, knee_f, ankle_f], [10.8, 7.8, 4.6], PANTS_DARK)

        # Subtle upward pelvic curl cue arrow
        if t < 0.80:
            draw_motion_arrow(draw, (316, mat_y - 24), (302, mat_y - 54), color=ACCENT, alpha_w=2.0)

        # Neck & head
        br.draw_capsule(draw, sh, (186, mat_y - 13), 5.0, 4.8, SKIN)
        br.draw_head(draw, head, lying_up=True)

        # Torso curving smoothly from shoulders through mid-back to lifted pelvis
        br.draw_limb_chain(draw, [sh, mid_back, hip], [13.6, 12.6, 12.2], SHIRT)

        # Near leg + foot
        heel_pt = (ankle[0] - 2, ankle[1] + 4)
        toe_pt = (ankle[0] + 5, ankle[1] - 12)
        br.draw_limb_chain(draw, [ankle, heel_pt, toe_pt], [4.4, 3.6, 3.0], SKIN)
        br.draw_limb_chain(draw, [hip, knee, ankle], [11.4, 8.2, 4.8], PANTS)

        # Near arm resting flat along mat for stability
        elbow = (238, mat_y - 5)
        hand = (282, mat_y - 5)
        br.draw_limb_chain(draw, [sh, elbow, hand], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, elbow, 0.45), 7.6, 6.4, SHIRT_DARK)
        br.draw_hand(draw, hand, r=4.2, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_a_reversecrunch.gif", [90] * N)


# ============================================================
# 7 & 12. st_sp_utfall & st_se_utfall: Splitböj (kroppsvikt / hantlar)
#    Side view facing right on mat: near (right) foot forward -> _h,
#    horizontally mirrored -> _v (left foot forward).
# ============================================================
def _render_split_squat(with_dumbbells, out_h, out_v):
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.28, hold_peak=0.20)
        img, draw = br.new_frame()
        mat_y = 238
        br.draw_mat(draw, y=mat_y, x1=155, x2=475)

        # Pelvis lowers straight down smoothly
        drop = 44.0 * t
        hip = (312, 134 + drop)
        sh = (316, 74 + drop)
        neck = (sh[0] + 1, sh[1] - 11)
        head = (neck[0] + 2, neck[1] - 15)

        # Fixed feet in split stance
        front_ankle = (358, mat_y - 6)
        back_ankle = (254, mat_y - 12 - 6 * t)  # heel elevated on ball of foot

        # IK for legs (thigh=58, shin=56)
        thigh_l, shin_l = 58.0, 56.0
        # Back leg (far leg, bends knee forward/down toward mat)
        back_knee = solve_ik_2bone(hip, back_ankle, thigh_l, shin_l, bend_dir=-1)
        # Front leg (near leg, bends knee forward over midfoot)
        front_knee = solve_ik_2bone(hip, front_ankle, thigh_l, shin_l, bend_dir=-1)

        # Far arm (holding dumbbell if weighted)
        if with_dumbbells:
            f_sh = (sh[0] + 5, sh[1] + 2)
            f_el = (f_sh[0] + 2, f_sh[1] + 29)
            f_hd = (f_sh[0] + 3, f_sh[1] + 56)
            br.draw_limb_chain(draw, [f_sh, f_el, f_hd], [5.8, 4.8, 4.0], SKIN_DARK)
            draw_dumbbell(draw, f_hd, angle=0.0, scale=0.88, dark=True)

        # Far (back) leg resting on ball of foot
        toe_b = (back_ankle[0] + 12, mat_y - 4)
        br.draw_limb_chain(draw, [back_ankle, toe_b], [4.2, 3.4], SKIN_DARK)
        br.draw_limb_chain(draw, [(hip[0] - 2, hip[1]), back_knee, back_ankle], [10.6, 7.6, 4.6], PANTS_DARK)

        # Subtle vertical drop arrow behind hip
        if t < 0.78:
            draw_motion_arrow(draw, (284, 118), (284, 152), color=ACCENT, alpha_w=2.0)

        # Torso, neck, head
        br.draw_capsule(draw, sh, neck, 5.4, 5.0, SKIN)
        br.draw_head(draw, head, facing=1)
        br.draw_capsule(draw, hip, sh, 12.0, 13.8, SHIRT)

        # Near (front) leg flat on mat
        br.draw_foot(draw, front_ankle, toe_dir=1, fill=SKIN)
        br.draw_limb_chain(draw, [hip, front_knee, front_ankle], [11.2, 8.0, 4.8], PANTS)

        # Near arm: hands on hip (bodyweight) or holding dumbbell at side
        if with_dumbbells:
            n_el = (sh[0] - 3, sh[1] + 29)
            n_hd = (sh[0] - 2, sh[1] + 56)
            br.draw_limb_chain(draw, [sh, n_el, n_hd], [6.2, 5.2, 4.2], SKIN)
            br.draw_capsule(draw, sh, br.pt_lerp(sh, n_el, 0.44), 7.6, 6.4, SHIRT_DARK)
            draw_dumbbell(draw, n_hd, angle=0.0, scale=0.92, dark=False)
            br.draw_hand(draw, n_hd, r=4.4, fill=SKIN)
        else:
            n_el = (sh[0] - 16, sh[1] + 28)
            n_hd = (hip[0] - 2, hip[1] - 4)
            br.draw_limb_chain(draw, [sh, n_el, n_hd], [6.2, 5.2, 4.2], SKIN)
            br.draw_capsule(draw, sh, br.pt_lerp(sh, n_el, 0.48), 7.6, 6.4, SHIRT_DARK)
            br.draw_hand(draw, n_hd, r=4.2, fill=SKIN)

        frames.append(img)

    save_pair_gif(frames, out_h, out_v, [90] * N)


def render_st_sp_utfall():
    _render_split_squat(False, "assets/exercises/st_sp_utfall_h.gif", "assets/exercises/st_sp_utfall_v.gif")


def render_st_se_utfall():
    _render_split_squat(True, "assets/exercises/st_se_utfall_h.gif", "assets/exercises/st_se_utfall_v.gif")


# ============================================================
# 8 & 14. st_sp_sidosteg & st_se_sidosteg: Stående sidolyft (höft)
#    Front view facing viewer with chair on left; viewer's right leg
#    (= character's LEFT leg -> _v) abducts cleanly out to side.
#    Mirrored -> _h (character's RIGHT leg lifts, chair on right).
# ============================================================
def _render_standing_abduction(with_band, out_v, out_h):
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.22)
        img, draw = br.new_frame()
        floor_y = 244
        br.draw_floor_line(draw, floor_y)

        cx = 326
        chair_x = 244
        draw_chair_front(draw, chair_x, floor_y=floor_y)

        hip_r = (cx - 11, 144)  # character's right hip (standing leg)
        hip_l = (cx + 11, 144)  # character's left hip (lifting leg)
        knee_r = (cx - 13, 192)
        ankle_r = (cx - 14, floor_y - 8)

        # Lifting leg (straight knee, abducts outward to viewer's right)
        leg_len = 92.0
        ang = br.lerp(math.pi * 0.50, math.pi * 0.50 - 0.56, t)  # ~32 deg abduction
        knee_l = (hip_l[0] + math.cos(ang) * (leg_len * 0.52), hip_l[1] + math.sin(ang) * (leg_len * 0.52))
        ankle_l = (hip_l[0] + math.cos(ang) * leg_len, hip_l[1] + math.sin(ang) * leg_len)

        # Standing foot & lifting foot (toes forward)
        draw_foot_front(draw, ankle_r, side=-1, fill=SKIN)
        draw_foot_front(draw, ankle_l, side=1, fill=SKIN)

        # Pelvis & legs
        br.draw_capsule(draw, hip_r, hip_l, 11.2, 11.2, PANTS)
        br.draw_limb_chain(draw, [hip_r, knee_r, ankle_r], [10.4, 7.6, 4.8], PANTS)
        br.draw_limb_chain(draw, [hip_l, knee_l, ankle_l], [10.4, 7.6, 4.8], PANTS)

        # Optional green loopband wrapped just above knees
        if with_band:
            b_r = br.pt_lerp(hip_r, knee_r, 0.78)
            b_l = br.pt_lerp(hip_l, knee_l, 0.78)
            p_r = (b_r[0] - 8, b_r[1])
            p_l = (b_l[0] + 8, b_l[1])
            br.draw_band(draw, p_r, p_l, slack=br.lerp(1.5, 0.0, t), thickness=5.4, tails=False)

        # Subtle outward lift arrow
        if t < 0.78:
            draw_motion_arrow(draw, (cx + 38, 214), (cx + 68, 204), color=ACCENT, alpha_w=2.0)

        # Upright torso (no side leaning!)
        sh_r, sh_l = (cx - 21, 84), (cx + 21, 84)
        torso_pts = [(cx - 14, 144), (cx + 14, 144), (sh_l[0] + 2, sh_l[1] - 4), (sh_r[0] - 2, sh_r[1] - 4)]
        draw.polygon([(x * S, y * S) for x, y in torso_pts], fill=SHIRT, outline=OUTLINE, width=int(2.0 * S))
        br.draw_capsule(draw, (sh_r[0] + 2, sh_r[1]), (sh_l[0] - 2, sh_l[1]), 9.0, 9.0, SHIRT)

        # Neck & head
        br.draw_capsule(draw, (cx, 78), (cx, 68), 5.6, 5.2, SKIN)
        draw_head_front(draw, (cx, 52), r=14.0)

        # Right arm resting lightly on top of chair backrest
        el_r = (cx - 42, 114)
        hd_r = (chair_x + 14, floor_y - 110)
        draw_arm_w_front(draw, sh_r, el_r, hd_r, -1)

        # Left hand resting on hip
        el_l = (cx + 36, 114)
        hd_l = (cx + 16, 138)
        draw_arm_w_front(draw, sh_l, el_l, hd_l, 1)

        frames.append(img)

    save_pair_gif(frames, out_v, out_h, [90] * N)


def render_st_sp_sidosteg():
    _render_standing_abduction(False, "assets/exercises/st_sp_sidosteg_v.gif", "assets/exercises/st_sp_sidosteg_h.gif")


def render_st_se_sidosteg():
    _render_standing_abduction(True, "assets/exercises/st_se_sidosteg_v.gif", "assets/exercises/st_se_sidosteg_h.gif")


# ============================================================
# 9. st_se_knaboj: Goblet-knäböj med hantel (Stående Redskap A)
#    Side view facing right: holding dumbbell vertically at chest,
#    hips sit back & down into squat with straight back, heels flat.
# ============================================================
def render_st_se_knaboj():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.28, hold_peak=0.22)
        img, draw = br.new_frame()
        mat_y = 238
        br.draw_mat(draw, y=mat_y, x1=155, x2=475)

        ankle = (322, mat_y - 6)
        hip = (br.lerp(318, 274, t), br.lerp(132, 184, t))
        knee = solve_ik_2bone(hip, ankle, 51.0, 51.0, bend_dir=-1)

        # Straight torso leaning gently forward at bottom of squat
        sh = (hip[0] + br.lerp(2, 24, t), hip[1] - br.lerp(60, 54, t))
        neck = (sh[0] + br.lerp(1, 5, t), sh[1] - 11)
        head = (neck[0] + br.lerp(2, 4, t), neck[1] - 14)

        # Far leg slightly offset
        ankle_f = (ankle[0] + 6, ankle[1] - 2)
        knee_f = (knee[0] + 5, knee[1] - 2)
        br.draw_foot(draw, ankle_f, toe_dir=1, fill=SKIN_DARK)
        br.draw_limb_chain(draw, [(hip[0] + 3, hip[1] - 2), knee_f, ankle_f], [10.4, 7.6, 4.6], PANTS_DARK)

        # Subtle squat direction cue
        if t < 0.78:
            draw_motion_arrow(draw, (282, 134), (264, 162), color=ACCENT, alpha_w=2.0)

        # Torso, neck, head
        br.draw_capsule(draw, sh, neck, 5.4, 5.0, SKIN)
        br.draw_head(draw, head, facing=1)
        br.draw_capsule(draw, hip, sh, 12.2, 13.8, SHIRT)

        # Near leg
        br.draw_foot(draw, ankle, toe_dir=1, fill=SKIN)
        br.draw_limb_chain(draw, [hip, knee, ankle], [11.2, 8.0, 4.8], PANTS)

        # Vertical goblet dumbbell held close in front of chest
        db_pos = (sh[0] + 22, sh[1] + 18)
        draw_dumbbell(draw, db_pos, angle=math.pi * 0.5, scale=0.95, dark=False)

        # Near arm bent holding goblet dumbbell (elbow tucked down)
        elbow = (sh[0] + 2, sh[1] + 32)
        hand = (db_pos[0] - 3, db_pos[1] - 2)
        br.draw_limb_chain(draw, [sh, elbow, hand], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, elbow, 0.45), 7.6, 6.4, SHIRT_DARK)
        br.draw_hand(draw, hand, r=4.4, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_se_knaboj.gif", [90] * N)


# ============================================================
# 10. st_se_brostpress: Stående bröstpress med band (Stående Redskap A)
#     Side view facing right, band anchored behind at chest height;
#     small split stance, presses hands straight forward & returns.
# ============================================================
def render_st_se_brostpress():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.22)
        img, draw = br.new_frame()
        floor_y = 244
        br.draw_floor_line(draw, floor_y)

        anchor_x = 186
        anchor_pt = (anchor_x + 11, 102)
        draw_anchor_post(draw, anchor_x, floor_y=floor_y)

        # Small stable split stance facing right
        hip = (312, 140)
        sh = (316, 82)
        neck = (sh[0] + 1, sh[1] - 11)
        head = (neck[0] + 2, neck[1] - 15)

        front_ankle = (336, floor_y - 6)
        back_ankle = (290, floor_y - 8)
        front_knee = solve_ik_2bone(hip, front_ankle, 51.0, 51.0, bend_dir=-1)
        back_knee = solve_ik_2bone(hip, back_ankle, 51.0, 51.0, bend_dir=-1)

        # Far leg
        br.draw_foot(draw, back_ankle, toe_dir=1, fill=SKIN_DARK)
        br.draw_limb_chain(draw, [(hip[0] - 2, hip[1]), back_knee, back_ankle], [10.4, 7.6, 4.6], PANTS_DARK)

        # Hand & elbow positions (press forward from chest height)
        hand = br.pt_lerp((sh[0] + 16, sh[1] + 18), (sh[0] + 62, sh[1] + 14), t)
        elbow = br.pt_lerp((sh[0] - 10, sh[1] + 26), (sh[0] + 32, sh[1] + 18), t)

        # Far arm slightly ahead/behind for depth
        f_hand = (hand[0] + 4, hand[1] - 4)
        f_elbow = (elbow[0] + 4, elbow[1] - 3)
        br.draw_limb_chain(draw, [(sh[0] + 4, sh[1]), f_elbow, f_hand], [5.8, 4.8, 4.0], SKIN_DARK)

        # Torso, neck, head
        br.draw_capsule(draw, sh, neck, 5.4, 5.0, SKIN)
        br.draw_head(draw, head, facing=1)
        br.draw_capsule(draw, hip, sh, 12.0, 13.6, SHIRT)

        # Near leg
        br.draw_foot(draw, front_ankle, toe_dir=1, fill=SKIN)
        br.draw_limb_chain(draw, [hip, front_knee, front_ankle], [11.2, 8.0, 4.8], PANTS)

        # Green resistance band from anchor behind to hand
        br.draw_band(draw, anchor_pt, hand, slack=br.lerp(4.0, 0.0, t), thickness=br.lerp(4.6, 3.6, t), tails=False)

        # Forward press cue arrow
        if t < 0.78:
            draw_motion_arrow(draw, (sh[0] + 44, sh[1] - 6), (sh[0] + 74, sh[1] - 6), color=ACCENT, alpha_w=2.0)

        # Near arm on top
        br.draw_limb_chain(draw, [sh, elbow, hand], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, elbow, 0.45), 7.6, 6.4, SHIRT_DARK)
        br.draw_hand(draw, hand, r=4.4, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_se_brostpress.gif", [90] * N)


# ============================================================
# 11. st_se_rdl: Rumänska marklyft med hantlar (Stående Redskap A)
#     Side view facing right: soft knees, hips hinge back with flat
#     straight back, dumbbells glide vertically close down along legs.
# ============================================================
def render_st_se_rdl():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.28, hold_peak=0.22)
        img, draw = br.new_frame()
        floor_y = 244
        br.draw_floor_line(draw, floor_y)

        ankle = (324, floor_y - 6)
        # Hips push cleanly backward during hip hinge (soft knees, near-vertical shins)
        hip = (br.lerp(320, 290, t), br.lerp(139, 145, t))
        knee = solve_ik_2bone(hip, ankle, 50.5, 50.5, bend_dir=-1)

        # Straight flat spine hinging forward ~52 deg
        torso_len = 60.0
        spine_ang = br.lerp(-math.pi * 0.49, -math.pi * 0.17, t)
        sh = (hip[0] + math.cos(spine_ang) * torso_len, hip[1] + math.sin(spine_ang) * torso_len)
        neck = (sh[0] + math.cos(spine_ang) * 11.0, sh[1] + math.sin(spine_ang) * 11.0)
        head = (neck[0] + math.cos(spine_ang) * 14.0, neck[1] + math.sin(spine_ang) * 14.0)

        # Far leg
        ankle_f = (ankle[0] + 6, ankle[1] - 2)
        knee_f = (knee[0] + 5, knee[1] - 2)
        br.draw_foot(draw, ankle_f, toe_dir=1, fill=SKIN_DARK)
        br.draw_limb_chain(draw, [(hip[0] + 3, hip[1] - 2), knee_f, ankle_f], [10.4, 7.6, 4.6], PANTS_DARK)

        # Far arm hanging vertically with dumbbell
        f_sh = (sh[0] + 4, sh[1] + 2)
        f_hd = (f_sh[0] - 2, f_sh[1] + 58)
        f_el = br.pt_lerp(f_sh, f_hd, 0.5)
        br.draw_limb_chain(draw, [f_sh, f_el, f_hd], [5.8, 4.8, 4.0], SKIN_DARK)
        draw_dumbbell(draw, f_hd, angle=0.0, scale=0.88, dark=True)

        # Backward hip-hinge cue arrow
        if t < 0.78:
            draw_motion_arrow(draw, (292, 134), (264, 134), color=ACCENT, alpha_w=2.0)

        # Torso, neck, head (neutral neck following torso)
        br.draw_capsule(draw, sh, neck, 5.4, 5.0, SKIN)
        br.draw_head(draw, head, facing=1)
        br.draw_capsule(draw, hip, sh, 12.0, 13.6, SHIRT)

        # Near leg
        br.draw_foot(draw, ankle, toe_dir=1, fill=SKIN)
        br.draw_limb_chain(draw, [hip, knee, ankle], [11.2, 8.0, 4.8], PANTS)

        # Near arm hanging vertically straight down close to leg with dumbbell
        n_hd = (sh[0] - 4, sh[1] + 58)
        n_el = br.pt_lerp(sh, n_hd, 0.5)
        br.draw_limb_chain(draw, [sh, n_el, n_hd], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, n_el, 0.85), 7.6, 6.4, SHIRT_DARK)
        draw_dumbbell(draw, n_hd, angle=0.0, scale=0.92, dark=False)
        br.draw_hand(draw, n_hd, r=4.4, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_se_rdl.gif", [90] * N)


# ============================================================
# 12. st_se_vadpress: Stående vadpress med hantlar (Stående Redskap A & B)
#     Side view facing right: standing tall holding dumbbells at sides,
#     rises high onto balls of feet and lowers slowly.
# ============================================================
def render_st_se_vadpress():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.24)
        img, draw = br.new_frame()
        floor_y = 244
        br.draw_floor_line(draw, floor_y)

        lift = 14.0 * t
        ball = (324, floor_y - 4)
        ankle = (314 + 3.0 * t, floor_y - 7 - lift)
        knee = (316 + 2.0 * t, 192 - lift)
        hip = (314 + 2.0 * t, 140 - lift)
        sh = (315 + 2.0 * t, 82 - lift)
        neck = (sh[0] + 1, sh[1] - 11)
        head = (neck[0] + 2, neck[1] - 15)

        # Far leg & foot
        ankle_f = (ankle[0] + 5, ankle[1] - 2)
        ball_f = (ball[0] + 5, ball[1] - 1)
        heel_f = (ankle_f[0] - 4, ankle_f[1] + 5)
        br.draw_limb_chain(draw, [ankle_f, heel_f, ball_f, (ball_f[0] + 6, ball_f[1])], [4.2, 3.6, 3.2, 2.8], SKIN_DARK)
        br.draw_limb_chain(draw, [(hip[0] + 3, hip[1] - 2), (knee[0] + 4, knee[1] - 2), ankle_f], [10.4, 7.6, 4.6], PANTS_DARK)

        # Far arm + dumbbell
        f_sh = (sh[0] + 5, sh[1] + 2)
        f_hd = (f_sh[0] + 2, f_sh[1] + 56)
        br.draw_limb_chain(draw, [f_sh, br.pt_lerp(f_sh, f_hd, 0.5), f_hd], [5.8, 4.8, 4.0], SKIN_DARK)
        draw_dumbbell(draw, f_hd, angle=0.0, scale=0.88, dark=True)

        # Upward calf-raise cue arrow behind ankle
        if t < 0.78:
            draw_motion_arrow(draw, (292, floor_y - 10), (292, floor_y - 36), color=ACCENT, alpha_w=2.0)

        # Torso, neck, head
        br.draw_capsule(draw, sh, neck, 5.4, 5.0, SKIN)
        br.draw_head(draw, head, facing=1)
        br.draw_capsule(draw, hip, sh, 12.0, 13.6, SHIRT)

        # Near leg & articulated foot (heel rises off floor onto ball of foot)
        heel = (ankle[0] - 4, ankle[1] + 5)
        toe = (ball[0] + 7, ball[1])
        br.draw_limb_chain(draw, [ankle, heel, ball, toe], [4.4, 3.8, 3.4, 3.0], SKIN)
        br.draw_limb_chain(draw, [hip, knee, ankle], [11.2, 8.0, 4.8], PANTS)

        # Near arm + dumbbell at side
        n_hd = (sh[0] - 2, sh[1] + 56)
        n_el = br.pt_lerp(sh, n_hd, 0.5)
        br.draw_limb_chain(draw, [sh, n_el, n_hd], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, n_el, 0.85), 7.6, 6.4, SHIRT_DARK)
        draw_dumbbell(draw, n_hd, angle=0.0, scale=0.92, dark=False)
        br.draw_hand(draw, n_hd, r=4.4, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_se_vadpress.gif", [90] * N)


# ============================================================
# 13. st_se_rodd: Stående rodd med band (Stående Redskap B)
#     Side view facing right toward band anchor at waist height;
#     pulls elbows straight back close to body, squeezing scapulae.
# ============================================================
def render_st_se_rodd():
    N = 28
    frames = []
    for i in range(N):
        t = br.cycle_progress(i, N, hold_start=0.14, go=0.26, hold_peak=0.24)
        img, draw = br.new_frame()
        floor_y = 244
        br.draw_floor_line(draw, floor_y)

        anchor_x = 434
        anchor_pt = (anchor_x, 120)
        draw_anchor_post(draw, anchor_x, floor_y=floor_y)

        # Upright athletic stance with soft knees facing anchor on right
        hip = (292, 140)
        sh = (296 - 3.0 * t, 82)  # subtle chest lift / scapular retraction
        neck = (sh[0] + 1, sh[1] - 11)
        head = (neck[0] + 2, neck[1] - 15)

        ankle = (298, floor_y - 6)
        knee = solve_ik_2bone(hip, ankle, 50.5, 50.5, bend_dir=-1)

        # Far leg
        ankle_f = (ankle[0] + 7, ankle[1] - 2)
        knee_f = (knee[0] + 6, knee[1] - 2)
        br.draw_foot(draw, ankle_f, toe_dir=1, fill=SKIN_DARK)
        br.draw_limb_chain(draw, [(hip[0] + 3, hip[1] - 2), knee_f, ankle_f], [10.4, 7.6, 4.6], PANTS_DARK)

        # Hands pull from extended forward back to ribs/waist
        hand = br.pt_lerp((sh[0] + 58, 122), (sh[0] + 12, 124), t)
        elbow = br.pt_lerp((sh[0] + 28, 112), (sh[0] - 24, 120), t)

        # Far arm slightly offset
        f_hand = (hand[0] + 5, hand[1] - 4)
        f_elbow = (elbow[0] + 4, elbow[1] - 4)
        br.draw_limb_chain(draw, [(sh[0] + 4, sh[1]), f_elbow, f_hand], [5.8, 4.8, 4.0], SKIN_DARK)

        # Torso, neck, head
        br.draw_capsule(draw, sh, neck, 5.4, 5.0, SKIN)
        br.draw_head(draw, head, facing=1)
        br.draw_capsule(draw, hip, sh, 12.0, 13.6, SHIRT)

        # Near leg
        br.draw_foot(draw, ankle, toe_dir=1, fill=SKIN)
        br.draw_limb_chain(draw, [hip, knee, ankle], [11.2, 8.0, 4.8], PANTS)

        # Green resistance band from anchor in front to hands
        br.draw_band(draw, hand, anchor_pt, slack=br.lerp(4.0, 0.0, t), thickness=br.lerp(4.6, 3.6, t), tails=False)

        # Backward pull cue arrow behind elbow
        if t < 0.78:
            draw_motion_arrow(draw, (sh[0] - 12, 102), (sh[0] - 42, 102), color=ACCENT, alpha_w=2.0)

        # Near arm on top
        br.draw_limb_chain(draw, [sh, elbow, hand], [6.2, 5.2, 4.2], SKIN)
        br.draw_capsule(draw, sh, br.pt_lerp(sh, elbow, 0.45), 7.6, 6.4, SHIRT_DARK)
        br.draw_hand(draw, hand, r=4.4, fill=SKIN)

        frames.append(img)

    br.save_gif(frames, "assets/exercises/st_se_rodd.gif", [90] * N)


RENDERERS = {
    "st_sp_skulderdrag": render_st_sp_skulderdrag,
    "st_p_halglidning": render_st_p_halglidning,
    "st_p_knastrack_ligg": render_st_p_knastrack_ligg,
    "st_p_ligg_skulderdrag": render_st_p_ligg_skulderdrag,
    "st_eq_band_pull": render_st_eq_band_pull,
    "st_a_reversecrunch": render_st_a_reversecrunch,
    "st_sp_utfall": render_st_sp_utfall,
    "st_sp_sidosteg": render_st_sp_sidosteg,
    "st_se_knaboj": render_st_se_knaboj,
    "st_se_brostpress": render_st_se_brostpress,
    "st_se_rdl": render_st_se_rdl,
    "st_se_vadpress": render_st_se_vadpress,
    "st_se_utfall": render_st_se_utfall,
    "st_se_rodd": render_st_se_rodd,
    "st_se_sidosteg": render_st_se_sidosteg,
}

NEW_MISSING_AB = [
    "st_a_reversecrunch",
    "st_sp_utfall",
    "st_sp_sidosteg",
    "st_se_knaboj",
    "st_se_brostpress",
    "st_se_rdl",
    "st_se_vadpress",
    "st_se_utfall",
    "st_se_rodd",
    "st_se_sidosteg",
]

if __name__ == "__main__":
    targets = sys.argv[1:] if len(sys.argv) > 1 else list(RENDERERS.keys())
    if targets == ["new"]:
        targets = NEW_MISSING_AB
    for name in targets:
        if name not in RENDERERS:
            raise SystemExit(f"Unknown renderer: {name}")
        RENDERERS[name]()

