"""Convert the Blender frames to printable ASCII. Usage: python3 ascii.py /tmp/frames [font.ttc]

Glyph selection adapts the spatial sampling in https://alexharri.com/blog/ascii-rendering.
The print uses normal and reverse-video glyphs. The plain-text export uses
the same six measurements with the normal alphabet for unstyled text readers.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, maximum_filter, minimum_filter
from scipy.spatial import cKDTree


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("frames", type=Path)
parser.add_argument("font", type=Path, nargs="?", default=Path("/System/Library/Fonts/Menlo.ttc"))
args = parser.parse_args()
dest = Path(__file__).resolve().parents[2] / "public" / "terminal"
dest.mkdir(parents=True, exist_ok=True)

alphabet = "".join(chr(code) for code in range(32, 127))
cw, ch = 11, 18
font = ImageFont.truetype(str(args.font), 18, index=1)
atlas = []
for character in alphabet:
    tile = Image.new("L", (cw, ch))
    ImageDraw.Draw(tile).text((0, -3), character, fill=255, font=font)
    atlas.append(np.asarray(tile))
atlas = np.stack(atlas)

y, x = np.mgrid[0:ch, 0:cw]
weights = []
for cy in [.18, .50, .82]:
    for cx in [.25, .75]:
        w = np.exp(-.5 * (((x+.5-cx*cw)/(.25*cw))**2 + ((y+.5-cy*ch)/(.19*ch))**2))
        weights.append(w/w.sum())
weights = np.stack(weights).reshape(6,-1).T
signatures = atlas.reshape(len(atlas), -1) @ weights / 255
plain_tree = cKDTree(signatures / signatures.max(axis=0))
tree = cKDTree(np.concatenate([signatures, 1-signatures]))
print_atlas = np.concatenate([atlas, 255-atlas])
ink = np.array([26, 27, 24], dtype=np.uint8)
vermilion = np.array([221, 55, 19], dtype=np.uint8)

def print_frame(original, stem, cols):
    rows = round(original.height / original.width * cols * cw / ch)
    width, height = cols*cw, rows*ch
    rgba = np.asarray(original.resize((width, height), Image.Resampling.LANCZOS), dtype=float)/255
    rgb, alpha = rgba[:,:,:3], rgba[:,:,3]
    luminance = rgb @ np.array([.24,.66,.10])
    warm = (rgb[:,:,0] - rgb[:,:,1]) > .15
    # Warm components have their own ink. Keep their strokes visible inside the dark CRT.
    tone = np.where(warm, .91-.16*rgb[:,:,1], .055 + .94*(1-luminance)**1.25) * alpha
    silhouette = maximum_filter(alpha, size=7) - minimum_filter(alpha, size=7)
    detail = np.maximum(0, tone-gaussian_filter(tone, 4.0))
    tone = np.clip(tone + .32*silhouette + 1.5*detail, 0, 1)
    def cells(pixels):
        return pixels.reshape(rows,ch,cols,cw).transpose(0,2,1,3).reshape(rows*cols,ch*cw)
    sampled = cells(tone) @ weights
    # Contrast inside a cell makes diagonal edges favour similarly sloped glyphs.
    mean = sampled.mean(axis=1,keepdims=True)
    vectors = np.clip(mean+(sampled-mean)*1.45, 0, 1)
    _, chosen = tree.query(vectors)
    indices = chosen.reshape(rows,cols)
    glyphs = print_atlas[indices].transpose(0,2,1,3).reshape(height,width)
    warm_cells = cells(warm*alpha).mean(axis=1).reshape(rows,cols) > .22
    color = np.where(warm_cells[:,:,None], vermilion, ink).repeat(ch,axis=0).repeat(cw,axis=1)
    art = Image.fromarray(np.dstack([color,glyphs]))
    art.save(dest/f"{stem}.webp", lossless=True, method=6)
    _, plain = plain_tree.query(vectors)
    (dest/f"{stem}.txt").write_text("\n".join("".join(alphabet[i] for i in row).rstrip() for row in plain.reshape(rows,cols))+"\n")
    print(stem, f"{cols} columns × {rows} rows")

for frame in sorted(args.frames.glob("frame-*.png")):
    original = Image.open(frame).convert("RGBA")
    print_frame(original, frame.stem, 124)
    print_frame(original, frame.stem+"-compact", 78)
    original.thumbnail((880, 700), Image.Resampling.LANCZOS)
    original.save(dest/frame.name.replace("frame-", "solid-").replace(".png", ".webp"), quality=82, method=6)
