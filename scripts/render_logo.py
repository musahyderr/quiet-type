"""Quiet Type: render the mercury splatter "Q" mark as a PNG.

A liquid-mercury Q: a wobbly ring, a dripping tail that splashes out to the lower
right, and a few flung droplets; chrome shading with a rainbow caught in the metal.
Drawn with signed distance fields and a height-field normal map (numpy only).

    python scripts/render_logo.py OUT.png [SIZE]

Then make every app icon from it:  bunx tauri icon OUT.png   (run in src-tauri)
"""

import math
import sys

import numpy as np
from PIL import Image

PALETTE = np.array(
    [[78, 112, 226], [142, 104, 222], [214, 104, 168], [236, 128, 112], [236, 186, 104], [92, 196, 176]],
    dtype=np.float64,
) / 255.0


def palette(f):
    n = len(PALETTE)
    x = np.mod(f, n)
    i = np.floor(x).astype(int)
    k = (x - i)[..., None]
    return PALETTE[i] * (1 - k) + PALETTE[(i + 1) % n] * k


def smin(a, b, k):
    """Smooth union: shapes melt into each other like liquid."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def circle(x, y, cx, cy, r):
    return np.hypot(x - cx, y - cy) - r


def capsule(x, y, ax, ay, bx, by, ra, rb):
    """Tapered segment from (ax, ay) radius ra to (bx, by) radius rb."""
    vx, vy = bx - ax, by - ay
    t = np.clip(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1)
    return np.hypot(x - (ax + vx * t), y - (ay + vy * t)) - (ra + (rb - ra) * t)


def q_sdf(x, y, splatter=True):
    # Ring: almost round, a little heavier at the bottom like a settling liquid.
    cy = -0.06
    th = np.arctan2(y - cy, x)
    d = np.hypot(x, y - cy)
    R = 0.50 + 0.012 * np.sin(5 * th + 0.4) + 0.01 * np.sin(2 * th + 0.7)
    t = 0.205 + 0.015 * np.sin(3 * th + 1.0) + 0.04 * np.clip(np.sin(th), 0, 1)
    s = np.abs(d - R) - t / 2
    # Tail: a drip pulled out of the ring toward the lower right, ending in a splash.
    pts = [(0.30, 0.37, 0.105), (0.48, 0.53, 0.088), (0.64, 0.68, 0.072), (0.77, 0.81, 0.062)]
    for (ax, ay, ra), (bx, by, rb) in zip(pts, pts[1:]):
        s = smin(s, capsule(x, y, ax, ay, bx, by, ra, rb), 0.05)
    s = smin(s, circle(x, y, 0.80, 0.84, 0.10), 0.06)
    if not splatter:
        return s
    # Splatter: droplets flung off the splash and the ring.
    for cx_, cy_, r in [
        (0.98, 0.66, 0.05), (0.62, 1.0, 0.04), (1.0, 1.0, 0.032),
        (0.93, 0.44, 0.026), (-0.74, 0.52, 0.03), (0.50, -0.78, 0.024),
    ]:
        s = np.minimum(s, circle(x, y, cx_, cy_, r))
    return s


def render(size=1024, ss=2):
    n = size * ss
    lin = np.linspace(-1.08, 1.08, n)
    x, y = np.meshgrid(lin, lin)
    sdf = q_sdf(x + 0.07, y + 0.07)  # nudge so the mark sits centred
    px = 2.16 / n
    alpha = np.clip(0.5 - sdf / (px * 1.2), 0, 1)
    # Height field: a rounded dome inside the shape -> surface normals.
    depth = np.clip(-sdf / 0.1, 0, 1)
    h = np.sqrt(1 - (1 - depth) ** 2) * 0.1
    gy, gx = np.gradient(h, px)
    nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
    nx, ny = -gx * nz, -gy * nz
    # Chrome: the surface mirrors a bright sky above, a dark horizon and the
    # rainbow glow below; plus a sharp highlight from the upper left.
    rz = 2 * nz * nz - 1                       # reflected view ray (view along -z)
    ry = 2 * nz * ny
    rx = 2 * nz * nx
    up = -ry                                   # +1 = reflects the sky above
    sky = np.clip(0.55 + 0.45 * up, 0, 1)[..., None] * np.array([0.93, 0.95, 1.0])
    horizon = np.exp(-((up + 0.05) / 0.16) ** 2)[..., None]
    ground = palette(np.arctan2(ry, rx) / (2 * math.pi) * 6 + 1.5 + x * 1.2) * 0.95
    below = np.clip(-up * 1.6, 0, 1)[..., None]
    col = sky * (1 - below) + ground * below
    col = col * (1 - 0.72 * horizon)
    flat = np.clip(rz, 0, 1)[..., None] ** 2     # facing us: soft grey body
    col = col * (1 - 0.45 * flat) + np.array([0.72, 0.74, 0.79]) * 0.45 * flat
    L = np.array([-0.5, -0.62, 0.6]); L /= np.linalg.norm(L)
    H = L + np.array([0, 0, 1.0]); H /= np.linalg.norm(H)
    spec = np.clip(nx * H[0] + ny * H[1] + nz * H[2], 0, 1) ** 90
    col = np.clip(col + spec[..., None] * 1.2, 0, 1)
    rgba = np.dstack([col, alpha])
    img = Image.fromarray((rgba * 255).astype(np.uint8), "RGBA")
    return img.resize((size, size), Image.LANCZOS)


def tray_icons(folder):
    """Tray icons: a flat Q (no droplets, readable at 16 px) plus the same
    status badges the app already uses (amber = needs attention, red = recording,
    open ring = transcribing)."""
    from PIL import ImageDraw

    n = 256
    lin = np.linspace(-1.12, 1.12, n)
    x, y = np.meshgrid(lin, lin)
    sdf = q_sdf(x * 0.98 + 0.07, y * 0.98 + 0.07, splatter=False)
    mask = np.clip(0.5 - sdf / (2.24 / n * 1.2), 0, 1)
    colour = render(256)

    def make(fill, badge=None, ring=False, mode="RGBA", full=False):
        img = colour.copy() if full else Image.new("RGBA", (n, n), fill + (0,))
        if not full:
            img.putalpha(Image.fromarray((mask * 255).astype(np.uint8)))
        d = ImageDraw.Draw(img)
        if badge:
            d.ellipse([170, 170, 250, 250], fill=badge)
        if ring:
            d.arc([160, 160, 252, 252], 40, 330, fill=fill + (255,), width=18)
        img = img.resize((64, 64), Image.LANCZOS)
        return img.convert(mode) if mode != "RGBA" else img

    W, D = (255, 255, 255), (34, 34, 38)
    amber, red, grey = (245, 158, 11, 255), (239, 68, 68, 255), (120, 120, 126, 255)
    out = {
        "tray_idle": make(W), "tray_idle_dark": make(D, mode="LA"),
        "tray_idle_warning": make(W, amber), "tray_idle_warning_dark": make(D, amber),
        "tray_recording": make(W, red), "tray_recording_dark": make(D, grey, mode="LA"),
        "tray_transcribing": make(W, ring=True), "tray_transcribing_dark": make(D, ring=True, mode="LA"),
        "handy": make(W, full=True), "handy_warning": make(W, amber, full=True),
        "recording": make(W, red, full=True), "transcribing": make(W, ring=True, full=True),
    }
    for name, img in out.items():
        img.save(f"{folder}/{name}.png")
    print("wrote", len(out), "tray icons to", folder)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--tray":
        tray_icons(sys.argv[2])
        sys.exit(0)
    out = sys.argv[1] if len(sys.argv) > 1 else "quiet-type-q.png"
    size = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
    render(size).save(out)
    print("wrote", out)
