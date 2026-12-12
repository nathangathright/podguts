"""Bake the Blender loop into two small character maps and a shared glyph atlas.

Usage: python3 ascii.py /tmp/pod-guts-folds [font.ttc]
"""
from pathlib import Path
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.spatial import cKDTree

root = Path(__file__).resolve().parents[2]
dest = root / "public/scene"
dest.mkdir(exist_ok=True, parents=True)
source = Path(sys.argv[1])
font_file = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].startswith("--") else "/System/Library/Fonts/Menlo.ttc"
font = ImageFont.truetype(font_file, 18, index=1)
w, h = 12, 20
alphabet = "".join(chr(i) for i in range(32, 127))
glyphs = []
for char in alphabet:
    tile = Image.new("L", (w,h))
    ImageDraw.Draw(tile).text((.5,-2), char, font=font, fill=255, stroke_width=0)
    glyphs.append(np.array(tile))
glyphs = np.stack(glyphs)

# Six local coverage measurements preserve the direction of creases and edge highlights.
y, x = np.mgrid[0:h,0:w]
samples = []
for v in (.16,.50,.84):
    for u in (.25,.75):
        kernel = np.exp(-.5*(((x+.5-u*w)/(.24*w))**2 + ((y+.5-v*h)/(.19*h))**2))
        samples.append(kernel/kernel.sum())
shapes = np.einsum("gij,kij->gk", glyphs/255., samples)
shapes /= shapes.max(axis=0)
levels = 6
coords = np.indices((levels,)*6).reshape(6,-1).T
_, lut = cKDTree(shapes).query(coords/(levels-1))
strides = levels**np.arange(5,-1,-1)

paper = np.array([8,9,12])
inks = np.array([[213,220,228],[142,166,199],[250,184,106]])
palette = np.vstack([paper + (ink-paper)*t for ink in inks for t in np.linspace(.14,1,12)])
tiles = np.rint(paper + (palette[:,None,None,None,:]-paper)*(glyphs[None,:,:,:,None]/255)).astype(np.uint8)
Image.fromarray(tiles.transpose(0,2,1,3,4).reshape(len(palette)*h,len(alphabet)*w,3)).save(dest/"glyphs.png",optimize=True)

def bake_titles():
    loop = json.loads((root / "src/lib/folds.json").read_text())
    count = loop["frames"]
    split = json.loads((source / "title-layout.json").read_text())["split"]

    # Both layouts use the same posed geometry. The portrait print places the
    # two words on separate lines using fixed bounds for the whole orbit.
    bounds = [[], []]
    for index in range(0, count, 15):
        with Image.open(source / f"letters-{index:03d}.png") as mask:
            for word, (left, right) in enumerate([(0, split), (split, mask.width)]):
                box = mask.getchannel("A").crop((left, 0, right, mask.height)).getbbox()
                bounds[word].append((box[0]+left, box[1], box[2]+left, box[3]))
    boxes = []
    for samples in bounds:
        x, y, right, bottom = np.array(samples).T
        boxes.append((x.min()-5, y.min()-5, right.max()+5, bottom.max()+5))
    wide_box = (boxes[0][0], min(box[1] for box in boxes), boxes[1][2], max(box[3] for box in boxes))
    sizes = [(int(r-l), int(b-t)) for l,t,r,b in boxes]
    gap = 14
    tall_size = (max(w for w,h in sizes), sum(h for w,h in sizes) + gap)

    # Each row of the atlas is a material and light level. Blank glyphs are
    # transparent, so the far folds can show through the counters in the type.
    t = np.linspace(0, 1, 16)[:,None]
    silver = [163,177,193] + t*np.array([92,70,36])
    bronze = [71,49,36] + t*np.array([148,116,78])
    rim = [174,150,116] + t*np.array([81,100,123])
    ink = np.vstack((silver, bronze, rim))
    base = np.vstack(([36,41,48] + t*np.array([40,39,27]),
                      [16,15,17] + t*np.array([19,15,9]),
                      [35,34,32] + t*np.array([32,27,20])))
    rgb = base[:,None,None,None,:] + (ink-base)[:,None,None,None,:] * (glyphs[None,:,:,:,None]/255)
    tiles = np.empty((*rgb.shape[:-1],4), dtype=np.uint8)
    tiles[:,:,:,:,:3] = np.rint(rgb)
    tiles[:,:,:,:,3] = 255
    tiles[:,0] = 0
    atlas = tiles.transpose(0,2,1,3,4).reshape(len(ink)*h,len(alphabet)*w,4)
    Image.fromarray(atlas).save(dest / "title-glyphs.png", optimize=True)

    face_chars, side_chars = (np.array([ord(c)-32 for c in chars]) for chars in ("X%G&8BM@#W", ":|/=xX%#"))
    configs = {}
    for layout, cols, size in [("wide",186,(wide_box[2]-wide_box[0],wide_box[3]-wide_box[1])), ("tall",98,tall_size)]:
        rows = round(cols*w/h*size[1]/size[0])
        across = 20
        instants = math.ceil(count / across)
        film = np.zeros((rows,instants,across,cols,3), dtype=np.uint8)
        y,x = np.mgrid[:rows,:cols]
        grain = ((x*47 + y*83 + x*y*7) % 29) / 29
        for frame in range(count):
            with Image.open(source / f"letters-{frame:03d}.png") as mask:
                if layout == "wide":
                    view = mask.crop(wide_box)
                else:
                    view = Image.new("RGBA", tall_size)
                    for word, box in enumerate(boxes):
                        view.paste(mask.crop(box), ((tall_size[0]-sizes[word][0])//2, 0 if word==0 else sizes[0][1]+gap))
                sample = np.asarray(view.resize((cols,rows), Image.Resampling.BOX), dtype=np.float32)/255
            red, green, blue, alpha = sample.transpose(2,0,1)
            face = red > np.maximum(green,blue)
            edge = ~face & (green > blue)
            phase = math.tau*frame/count
            band = .5 + .5*np.cos(math.tau*(1.14*x/cols + .28*y/rows) - phase)
            light = np.clip(.12 + .56*band + .27*band**6 + .05*grain, 0, 1)
            side = np.clip(.58*blue + .33*(1-band) + .09*grain, 0, 1)
            chars = face_chars[np.rint((len(face_chars)-1)*(.72*light + .28*grain)).astype(int)]
            flanks = side_chars[np.rint((len(side_chars)-1)*side).astype(int)]
            codes = np.where(face,chars,np.where(edge,ord("#")-32,flanks))
            codes = np.where(alpha >= .32, codes, 0)
            shade = np.rint(15*np.where(face | edge,light,side)).astype(int)
            inks = np.where(codes, shade + np.where(face,0,np.where(edge,32,16)), 0)
            column, instant = divmod(frame, instants)
            film[:,instant,column,:,0] = codes
            film[:,instant,column,:,1] = inks
            if frame == 0:
                poster = tiles[inks,codes].transpose(0,2,1,3,4).reshape(rows*h,cols*w,4)
                Image.fromarray(poster).save(dest / f"pod-guts-{layout}.webp", lossless=True, method=5)
        file = f"pod-guts-{layout}-{loop['fps']}.png"
        Image.fromarray(film.reshape(rows*instants,across*cols,3)).save(dest / file, compress_level=8)
        configs[layout] = dict(columns=cols, rows=rows, across=across, file=file)
        print(layout, rows, (dest / file).stat().st_size, flush=True)
    (root / "src/lib/title-film.json").write_text(json.dumps(configs,indent=2)+"\n")

bake_titles()
if "--title-only" in sys.argv:
    sys.exit()

formats = {
    "wide": {"columns": 192, "rows": 64, "across": 20},
    "tall": {"columns": 86, "rows": 94, "across": 24}
}
loop = json.loads((source / "loop.json").read_text())
frames = [source / f"fold-{i:03d}.png" for i in range(1,loop["frames"]+1)]

def crop_square(image, aspect):
    size = image.width
    width, height = (size, round(size/aspect)) if aspect>=1 else (round(size*aspect),size)
    x, y = (size-width)//2, (size-height)//2
    return image.crop((x,y,x+width,y+height))

def encode(view, columns, rows, phase):
    # BOX integrates a subregion rather than sampling a single pixel on a thin strand.
    small = np.asarray(view.resize((columns*2,rows*3),Image.Resampling.BOX),dtype=np.float32)/255
    rgb, alpha = small[:,:,:3], small[:,:,3]
    luminance = rgb @ np.array([.24,.68,.08],dtype=np.float32)
    warm = np.clip((rgb[:,:,0]-rgb[:,:,2]-.025)*7,0,1)
    blue = np.clip((rgb[:,:,2]-rgb[:,:,0]-.045)*13,0,1)
    yy,xx = np.mgrid[:rows*3,:columns*2]
    light = .94+.32*np.cos(2*xx/(columns*2)+2.1*yy/(rows*3)-phase)
    tone = alpha*np.clip(((luminance-.10)/.56)*light+.15*warm,0,1)
    def cells(a):
        return a.reshape(rows,3,columns,2).transpose(0,2,1,3).reshape(rows,columns,6)
    values = cells(tone)
    mean = values.mean(axis=2)
    quantized = np.rint(np.clip(mean[:,:,None]+1.8*(values-mean[:,:,None]),0,1)*(levels-1)).astype('i')
    codes = lut[quantized @ strides]
    # Keep the far fold in blue shadow while the narrow warm strands catch the sweep.
    amber = cells(warm*alpha).mean(axis=2) > .13
    cool = cells(blue*alpha).mean(axis=2) > .29
    ink = np.where(amber,2,np.where(cool,1,0))
    strength = np.clip((mean-.09)*1.60,0,1)
    shade = np.rint(11*np.clip(strength*np.where(cool & ~amber,.68,1)+.23*amber,0,1)).astype('i')
    return codes,ink*12+shade

for name, cfg in formats.items():
    cols, rows, across = cfg["columns"],cfg["rows"],cfg["across"]
    # Adjacent scanlines encode successive instants at the same scene row.
    # PNG's vertical filter can compress the tiny 1/120-second differences.
    per_column = math.ceil(len(frames)/across)
    film = np.zeros((rows,per_column,across,cols,3),dtype=np.uint8)
    for idx,frame in enumerate(frames):
        with Image.open(frame) as image:
            view = crop_square(image.convert("RGBA"), cols*w/(rows*h))
            codes,shades = encode(view,cols,rows,idx*math.tau/len(frames))
        column, instant = divmod(idx, per_column)
        film[:,instant,column,:,0] = codes
        film[:,instant,column,:,1] = shades
        if idx == 0:
            pixels = tiles[shades,codes].transpose(0,2,1,3,4).reshape(rows*h,cols*w,3)
            Image.fromarray(pixels).save(dest/f"{name}-still.webp",lossless=True,method=5)
    cfg["file"] = f"{name}-{loop['fps']}.png"
    path = dest / cfg["file"]
    Image.fromarray(film.reshape(rows*per_column,across*cols,3)).save(path,compress_level=7)
    print(name,path.stat().st_size,flush=True)
meta = {**loop,"cellWidth":w,"cellHeight":h,"glyphCount":len(alphabet),"colors":len(palette),"formats":formats}
(root/"src/lib/folds.json").write_text(json.dumps(meta,indent=2)+"\n")
