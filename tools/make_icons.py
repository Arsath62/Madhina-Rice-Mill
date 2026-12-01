#!/usr/bin/env python3
"""
Generate the app icons (192x192 and 512x512 PNG) with no third-party
dependencies -- only stdlib zlib/struct. Keeps the icon buildable on any
machine, which matters because the repo has no toolchain.

Design matches icons/icon.svg: rounded green tile, gold grain, white stem
and husk leaves.

Usage:  python3 tools/make_icons.py
"""
import math
import os
import struct
import zlib

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
SUPERSAMPLE = 4  # 4x4 samples per pixel => smooth edges


# ----------------------------------------------------------------- colour

def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


GREEN_TOP = (0x15, 0x73, 0x47)
GREEN_BOT = (0x0B, 0x44, 0x29)
GOLD_TOP = (0xE2, 0xB5, 0x44)
GOLD_BOT = (0xC9, 0x9A, 0x2E)
WHITE = (0xEA, 0xF7, 0xEF)


# ----------------------------------------------------------------- shapes
# All geometry is expressed in a 512x512 design space.

def in_rounded_rect(x, y, size=512.0, radius=112.0):
    r = radius
    if x < 0 or y < 0 or x > size or y > size:
        return False
    cx = min(max(x, r), size - r)
    cy = min(max(y, r), size - r)
    dx = x - cx
    dy = y - cy
    return dx * dx + dy * dy <= r * r or (r <= x <= size - r) or (r <= y <= size - r)


def in_rot_ellipse(x, y, cx, cy, rx, ry, deg):
    rad = math.radians(deg)
    cos_a, sin_a = math.cos(rad), math.sin(rad)
    dx, dy = x - cx, y - cy
    # rotate the sample point into the ellipse's own frame
    u = dx * cos_a + dy * sin_a
    v = -dx * sin_a + dy * cos_a
    return (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1.0


def dist_to_segment(px, py, x1, y1, x2, y2):
    vx, vy = x2 - x1, y2 - y1
    wx, wy = px - x1, py - y1
    seg_len_sq = vx * vx + vy * vy
    t = 0.0 if seg_len_sq == 0 else max(0.0, min(1.0, (wx * vx + wy * vy) / seg_len_sq))
    dx, dy = px - (x1 + t * vx), py - (y1 + t * vy)
    return math.hypot(dx, dy)


def in_segment(x, y, x1, y1, x2, y2, width):
    return dist_to_segment(x, y, x1, y1, x2, y2) <= width / 2.0


# The grain motif: (cx, cy, rx, ry, angle)
GRAINS = [
    (256, 150, 17, 34, 0),
    (211, 182, 16, 32, -24),
    (301, 182, 16, 32, 24),
    (186, 232, 14, 29, -38),
    (326, 232, 14, 29, 38),
]

STEM = (256, 176, 256, 336, 13)

LEAVES = [
    (212, 322, 44, 26, -22),
    (300, 322, 44, 26, 22),
]


def sample(x, y):
    """Return (r, g, b, a) for a design-space point."""
    if not in_rounded_rect(x, y):
        return (0, 0, 0, 0)

    # base tile: vertical gradient, top-left slightly lighter
    base = lerp(GREEN_TOP, GREEN_BOT, min(1.0, y / 512.0))
    tilt = 1.0 + 0.10 * (1.0 - min(1.0, (x + y) / 1024.0))
    colour = tuple(min(255, int(c * tilt)) for c in base)
    alpha = 255

    # white stem behind the grain
    if in_segment(x, y, *STEM):
        colour = WHITE

    # husk leaves
    for (cx, cy, rx, ry, deg) in LEAVES:
        if in_rot_ellipse(x, y, cx, cy, rx, ry, deg):
            colour = WHITE

    # gold grain on top
    for (cx, cy, rx, ry, deg) in GRAINS:
        if in_rot_ellipse(x, y, cx, cy, rx, ry, deg):
            colour = lerp(GOLD_TOP, GOLD_BOT, min(1.0, y / 512.0))

    return (colour[0], colour[1], colour[2], alpha)


# ----------------------------------------------------------------- render

def render(size):
    rows = []
    step = 1.0 / SUPERSAMPLE
    scale = 512.0 / size

    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = a = 0
            for sy in range(SUPERSAMPLE):
                for sx in range(SUPERSAMPLE):
                    x = (px + (sx + 0.5) * step) * scale
                    y = (py + (sy + 0.5) * step) * scale
                    sr, sg, sb, sa = sample(x, y)
                    # premultiply so transparent corners don't halo
                    r += sr * sa
                    g += sg * sa
                    b += sb * sa
                    a += sa
            n = SUPERSAMPLE * SUPERSAMPLE
            if a == 0:
                row += bytes((0, 0, 0, 0))
            else:
                row += bytes((int(r // a), int(g // a), int(b // a), int(a // n)))
        rows.append(bytes(row))
    return rows


def write_png(path, size, rows):
    raw = b"".join(b"\x00" + row for row in rows)

    def chunk(tag, data):
        payload = tag + data
        return (struct.pack(">I", len(data)) + payload +
                struct.pack(">I", zlib.crc32(payload) & 0xFFFFFFFF))

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # 8-bit RGBA
    png = (b"\x89PNG\r\n\x1a\n" +
           chunk(b"IHDR", header) +
           chunk(b"IDAT", zlib.compress(raw, 9)) +
           chunk(b"IEND", b""))

    with open(path, "wb") as fh:
        fh.write(png)
    return len(png)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for size in (192, 512):
        rows = render(size)
        path = os.path.join(OUT_DIR, "icon-%d.png" % size)
        n = write_png(path, size, rows)
        print("wrote %s (%d bytes)" % (path, n))


if __name__ == "__main__":
    main()
