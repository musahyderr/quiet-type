"""Quiet Type: render the logo, the app icon and the tray icons.

The mark is the recording pill's mercury drop (``drawBead`` in
``src/overlay/OrbitOrb.tsx``) melted into a filled "Q": a soft, slightly sagging
drop with a rainbow trapped in the metal, and a drip that runs along the
baseline into the "u" of the wordmark. The word takes the rainbow from the drip
and settles into ink at the "p".

    python scripts/render_brand.py OUT_DIR     # brand files (logos, icon)
    python scripts/render_brand.py --tray DIR  # tray icons (src-tauri/resources)

Then make every app icon from the icon:  bunx tauri icon OUT_DIR/quiet-type-icon.png
(run in src-tauri). ``brand/quiet-type-logo-live.html`` is the animated version
and draws the same shapes in the browser.
"""

import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2"

# The pill's rainbow: blue, violet, rose, coral, amber, teal.
PALETTE = np.array(
    [[78, 112, 226], [142, 104, 222], [214, 104, 168], [236, 128, 112], [236, 186, 104], [92, 196, 176]],
    dtype=np.float64,
)
SEED = 0.4  # which moment of the swirl the still logo shows
WOBBLE = 0.3
INK_LIGHT = (22, 24, 30)
INK_DARK = (241, 242, 245)


def palette(f):
    n = len(PALETTE)
    x = np.mod(f, n)
    i = np.floor(x).astype(int)
    k = (x - i)[..., None]
    return PALETTE[i] * (1 - k) + PALETTE[(i + 1) % n] * k


def font(size):
    f = ImageFont.truetype(str(FONT), size)
    f.set_variation_by_axes([700])
    return f


class Layout:
    """Where everything sits, in units of the wordmark's font size."""

    def __init__(self, size, word=True):
        self.size = size
        self.base = size * 1.21  # baseline
        self.r = size * 0.385  # drop radius
        self.cx = size * 1.0
        self.cy = self.base - size * 0.36
        self.ux = size * 1.53 if word else None  # where "uiet type" starts
        self.word = word


def mask(L, scale):
    """The mark's shape, melted, as an L-mode image (255 = mercury)."""
    s, r, cx, cy, base = L.size, L.r, L.cx, L.cy, L.base
    w = int((L.ux + s * 4.6 if L.word else cx + r * 2.2) * scale)
    h = int((base + s * 0.5) * scale)
    img = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(img)
    S = lambda *p: [v * scale for v in p]  # noqa: E731
    pts = []
    for i in range(240):
        a = i / 240 * 2 * math.pi
        dd = r * WOBBLE * (
            0.09 * math.sin(a * 2 + SEED) + 0.06 * math.sin(a * 3 - SEED * 1.7) + 0.035 * math.sin(a * 5 + SEED * 0.6)
        )
        below = 0.94 if math.sin(a) > 0 else 1.0
        pts.append(tuple(S(cx + math.cos(a) * (r + dd) * 1.01, cy + math.sin(a) * (r + dd) * below)))
    d.polygon(pts, fill=255)

    def stroke(points, width):
        rad = width / 2
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            d.line(S(ax, ay, bx, by), fill=255, width=int(width * scale))
        for x, y in points:
            d.ellipse(S(x - rad, y - rad, x + rad, y + rad), fill=255)

    # The drip: a quadratic curve out of the lower right, then a thinner run
    # along the baseline ending in a bead at the foot of the "u".
    p0 = (cx + r * 0.5, cy + r * 0.55)
    p1 = (cx + r * 0.95, base - s * 0.0)
    p1e = (p1[0] + r * 0.15, p1[1] + s * 0.02)
    curve = [
        ((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p1e[0],
         (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p1e[1])
        for t in np.linspace(0, 1, 24)
    ]
    stroke(curve, s * 0.12)
    p2 = (L.ux + s * 0.07, base - s * 0.035) if L.word else (cx + r * 1.45, base - s * 0.0)
    stroke([(p1[0] + r * 0.1, p1[1] + s * 0.01), p2], s * 0.075)
    br = s * 0.055
    d.ellipse(S(p2[0] - br, p2[1] - br, p2[0] + br, p2[1] + br), fill=255)
    # Melt: blur, then a steep threshold, so every join rounds off like liquid.
    img = img.filter(ImageFilter.GaussianBlur(9 * s / 330 * scale))
    a = np.asarray(img, dtype=np.float64)
    a = np.clip((a - 120) * 24, 0, 255)
    return Image.fromarray(a.astype(np.uint8)), p2


def radial(x, y, cx, cy, rad):
    return np.clip(np.hypot(x - cx, y - cy) / rad, 0, 1)


def ramp(t, stops):
    """Colour ramp: stops are (offset, (r, g, b, a))."""
    offs = np.array([o for o, _ in stops])
    cols = np.array([c for _, c in stops], dtype=np.float64)
    out = np.empty(t.shape + (4,))
    for ch in range(4):
        out[..., ch] = np.interp(t, offs, cols[:, ch])
    return out


def over(dst, src):
    a = src[..., 3:4]
    return dst * (1 - a) + src[..., :3] * a


def mercury(L, scale, t=SEED):
    """RGB paint of the mercury for the whole canvas (only shown inside the mask)."""
    m, p2 = mask(L, scale)
    w, h = m.size
    y, x = np.mgrid[0:h, 0:w].astype(np.float64) / scale
    s, r, cx, cy = L.size, L.r, L.cx, L.cy
    hexc = lambda v: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) + (1.0,)  # noqa: E731
    base = ramp(radial(x, y, cx - r * 0.25, cy - r * 0.3, r * 1.3),
                [(0, hexc("#ffffff")), (0.3, hexc("#e6e7ec")), (0.62, hexc("#a4a7b2")),
                 (0.88, hexc("#5d606b")), (1, hexc("#33353c"))])
    col = base[..., :3]
    ang = np.arctan2(y - cy, x - cx)
    # The swirl fades out right at the centre, where its colours would pinch.
    calm = np.clip(np.hypot(x - cx, y - cy) / (r * 0.35), 0, 1)[..., None] ** 1.5
    for direction, alpha in [(1, 0.75), (-0.6, 0.5)]:
        f = np.mod(ang - t * 0.9 * direction, 2 * math.pi) / (2 * math.pi) * len(PALETTE)
        a = alpha * (0.35 + 0.65 * calm)
        col = col * (1 - a) + palette(f) * a
    if L.word:
        span = (L.ux + s * 0.1) - (cx + r * 0.1)
        u = np.clip((x - (cx + r * 0.1)) / span, 0, 1)
        drip = palette(t + 1.5 + u * 3.3)
        a = np.interp(u, [0, 0.35, 1], [0, 0.6, 0.6])[..., None]
        col = col * (1 - a) + drip * a
    core = ramp(radial(x, y, cx, cy, r), [(0, (255, 255, 255, 0.3)), (0.55, (255, 255, 255, 0)), (1, (20, 22, 28, 0.3))])
    col = over(col, core)
    for qx, qy, qr, al in [(cx - r * 0.42, cy - r * 0.48, r * 0.42, 0.95),
                           (p2[0] - s * 0.015, p2[1] - s * 0.025, s * 0.035, 0.9),
                           (cx + r * 0.3, cy - r * 0.62, r * 0.12, 0.6)]:
        a = ((1 - radial(x, y, qx, qy, qr)) * al)[..., None]
        col = col * (1 - a) + 255 * a
    rgba = np.dstack([np.clip(col, 0, 255), np.asarray(m, dtype=np.float64)])
    return Image.fromarray(rgba.astype(np.uint8), "RGBA")


def word(L, scale, w, h, dark=False, mono=None):
    """The wordmark "uiet type" on a transparent layer of size (w, h)."""
    f = font(int(L.size * scale))
    text = Image.new("L", (w, h), 0)
    ImageDraw.Draw(text).text((L.ux * scale, L.base * scale), "uiet type", font=f, anchor="ls", fill=255)
    if mono is not None:
        fill = np.zeros((h, w, 3)) + mono
    else:
        ink = np.array(INK_DARK if dark else INK_LIGHT, dtype=np.float64)
        end = L.ux * scale + f.getlength("uiet ty")
        u = np.clip((np.arange(w) - L.ux * scale) / (end - L.ux * scale), 0, 1)
        offs = [0, 0.2, 0.4, 0.6, 0.8, 1]
        cols = [palette(np.array(SEED + 3.2 + i * 0.9)) for i in range(5)] + [ink]
        row = np.stack([np.interp(u, offs, [c[ch] for c in cols]) for ch in range(3)], -1)
        fill = np.broadcast_to(row, (h, w, 3))
    return Image.fromarray(np.dstack([fill, np.asarray(text)]).astype(np.uint8), "RGBA")


def crop(img, pad):
    box = img.getbbox()
    return img.crop((box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad))


def logo(height=600, dark=False, mono=None):
    """The full logo, about `height` px tall, on a transparent background."""
    ss = 2
    scale = height / 330 * ss * 0.55
    L = Layout(330)
    if mono is None:
        q = mercury(L, scale)
    else:
        m, _ = mask(L, scale)
        q = Image.new("RGBA", m.size, tuple(mono) + (0,))
        q.putalpha(m)
    canvas = word(L, scale, *q.size, dark=dark, mono=mono)
    canvas.alpha_composite(q)
    out = crop(canvas, int(20 * scale))
    return out.resize((out.width // ss, out.height // ss), Image.LANCZOS)


def icon(size=1024, mono=None):
    """The Q alone on a transparent square: app icon, favicon, avatar."""
    ss = 2
    L = Layout(330, word=False)
    scale = size * ss / (L.r * 2 * 1.75)
    q = mercury(L, scale) if mono is None else None
    if mono is not None:
        m, _ = mask(L, scale)
        q = Image.new("RGBA", m.size, tuple(mono) + (0,))
        q.putalpha(m)
    q = q.crop(q.getbbox())
    n = size * ss
    sq = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    k = min(n * 0.9 / q.width, n * 0.9 / q.height)
    q = q.resize((int(q.width * k), int(q.height * k)), Image.LANCZOS)
    sq.alpha_composite(q, ((n - q.width) // 2, (n - q.height) // 2))
    return sq.resize((size, size), Image.LANCZOS)


def tray_icons(folder):
    """Tray icons: the Q's silhouette (readable at 16 px) plus the status badges
    the app already uses (amber = needs attention, red = recording, open ring =
    transcribing). The `handy*`, `recording` and `transcribing` files are the
    full-colour Q for places that show colour."""
    n = 256
    colour = icon(n)
    shape = icon(n, mono=(255, 255, 255)).getchannel("A")

    def make(fill, badge=None, ring=False, mode="RGBA", full=False):
        if full:
            img = colour.copy()
        else:
            img = Image.new("RGBA", (n, n), fill + (0,))
            img.putalpha(shape)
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
        img.save(Path(folder) / f"{name}.png")
    print("wrote", len(out), "tray icons to", folder)


def brand(folder):
    out = Path(folder)
    out.mkdir(parents=True, exist_ok=True)
    files = {
        "quiet-type-logo.png": logo(600),
        "quiet-type-logo-on-dark.png": logo(600, dark=True),
        "quiet-type-logo-black.png": logo(600, mono=(22, 24, 30)),
        "quiet-type-logo-white.png": logo(600, mono=(255, 255, 255)),
        "quiet-type-icon.png": icon(1024),
        "quiet-type-icon-black.png": icon(1024, mono=(22, 24, 30)),
        "quiet-type-icon-white.png": icon(1024, mono=(255, 255, 255)),
    }
    for name, img in files.items():
        img.save(out / name)
        print("wrote", out / name, img.size)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--tray":
        tray_icons(sys.argv[2])
    else:
        brand(sys.argv[1] if len(sys.argv) > 1 else "brand")
