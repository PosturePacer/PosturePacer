#!/usr/bin/env python3
"""
Stitch keyframe images into optimized 21:9 looping GIFs for PosturePacer.

Usage:
  python3 scripts/build-gifs.py <output.gif> <frame1> <frame2> [...] \
      [--durations 900,1400] [--crop-bias 0.72] [--width 630] [--height 270] [--mirror]
"""
import argparse
import os
from PIL import Image, ImageOps


def crop_to_aspect(img, target_w, target_h, crop_bias):
    w, h = img.size
    target_ratio = target_w / target_h
    src_ratio = w / h

    if src_ratio < target_ratio:
        crop_h = int(round(w / target_ratio))
        top = int(round((h - crop_h) * crop_bias))
        top = max(0, min(h - crop_h, top))
        img = img.crop((0, top, w, top + crop_h))
    elif src_ratio > target_ratio:
        crop_w = int(round(h * target_ratio))
        left = int(round((w - crop_w) * 0.5))
        left = max(0, min(w - crop_w, left))
        img = img.crop((left, 0, left + crop_w, h))

    return img.resize((target_w, target_h), Image.Resampling.LANCZOS)


def pad_to_aspect(img, target_w, target_h):
    w, h = img.size
    target_ratio = target_w / target_h
    src_ratio = w / h

    if src_ratio < target_ratio:
        new_w = int(round(h * target_ratio))
        pad_l = (new_w - w) // 2
        pad_r = new_w - w - pad_l
        canvas = Image.new("RGB", (new_w, h))
        if pad_l > 0:
            left_strip = img.crop((0, 0, 1, h)).resize((pad_l, h), Image.Resampling.NEAREST)
            canvas.paste(left_strip, (0, 0))
        canvas.paste(img, (pad_l, 0))
        if pad_r > 0:
            right_strip = img.crop((w - 1, 0, w, h)).resize((pad_r, h), Image.Resampling.NEAREST)
            canvas.paste(right_strip, (pad_l + w, 0))
    else:
        new_h = int(round(w / target_ratio))
        pad_t = (new_h - h) // 2
        pad_b = new_h - h - pad_t
        canvas = Image.new("RGB", (w, new_h))
        if pad_t > 0:
            top_strip = img.crop((0, 0, w, 1)).resize((w, pad_t), Image.Resampling.NEAREST)
            canvas.paste(top_strip, (0, 0))
        canvas.paste(img, (0, pad_t))
        if pad_b > 0:
            bot_strip = img.crop((0, h - 1, w, h)).resize((w, pad_b), Image.Resampling.NEAREST)
            canvas.paste(bot_strip, (0, pad_t + h))

    return canvas.resize((target_w, target_h), Image.Resampling.LANCZOS)


def neutralize_blush(img, strength=0.92, target_h=26.5):
    img = img.convert("RGB")
    data = list(img.getdata())
    out = []
    for r, g, b in data:
        if r > 155 and g > 95 and b > 70 and r > g + 15 and g > b + 4:
            diff = r - b
            sat = diff / r
            if 0.14 < sat < 0.55:
                h_deg = 60.0 * (g - b) / diff
                if h_deg < target_h:
                    pinkness = min(1.0, (target_h - h_deg) / 9.0)
                    not_lips = max(0.0, min(1.0, (72.0 - (r - g)) / 18.0))
                    w = pinkness * not_lips * strength
                    if w > 0.0:
                        g_target = b + (target_h / 60.0) * diff
                        dg = g_target - g
                        # Shift hue from pink to warm peach + gently lift the darker blush oval
                        lift = 7.0 * w
                        r = int(max(0, min(255, round(r - w * dg * 0.35 + lift))))
                        g = int(max(0, min(255, round(g + w * dg + lift * 1.05))))
                        b = int(max(0, min(255, round(b + w * dg * 0.20 + lift * 0.9))))
        out.append((r, g, b))
    res = Image.new("RGB", img.size)
    res.putdata(out)
    return res


def main():
    parser = argparse.ArgumentParser(description="Build looping 21:9 exercise GIF from keyframes.")
    parser.add_argument("output", help="Output GIF path (e.g. assets/exercises/st_a_bro.gif)")
    parser.add_argument("frames", nargs="+", help="Input keyframe image paths in playback order")
    parser.add_argument("--durations", default=None, help="Comma-separated frame durations in ms (e.g. 900,1400)")
    parser.add_argument("--crop-bias", type=float, default=0.72, help="Vertical crop bias (0=top, 0.5=center, 1=bottom)")
    parser.add_argument("--fit", choices=["crop", "pad"], default="crop", help="Fit mode: crop (default) or pad with background")
    parser.add_argument("--width", type=int, default=630, help="Output width in px (default: 630)")
    parser.add_argument("--height", type=int, default=270, help="Output height in px (default: 270)")
    parser.add_argument("--mirror", action="store_true", help="Horizontally mirror all frames (for left/right pairs)")
    parser.add_argument("--neutralize-blush", action="store_true", help="Neutralize rosy pink cheek blush tones")
    args = parser.parse_args()

    processed = []
    for path in args.frames:
        img = Image.open(path).convert("RGB")
        if args.mirror:
            img = ImageOps.mirror(img)
        if args.fit == "pad":
            frame = pad_to_aspect(img, args.width, args.height)
        else:
            frame = crop_to_aspect(img, args.width, args.height, args.crop_bias)
        if args.neutralize_blush:
            frame = neutralize_blush(frame)
        processed.append(frame)

    if args.durations:
        durations = [int(x.strip()) for x in args.durations.split(",")]
        if len(durations) == 1:
            durations = durations * len(processed)
        elif len(durations) != len(processed):
            raise SystemExit(f"Expected {len(processed)} durations, got {len(durations)}")
    else:
        durations = [1000] * len(processed)

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    processed[0].save(
        args.output,
        save_all=True,
        append_images=processed[1:],
        duration=durations,
        loop=0,
        optimize=True,
    )
    size_kb = os.path.getsize(args.output) / 1024
    print(f"Saved {args.output} ({len(processed)} frames, {args.width}x{args.height}, {size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
