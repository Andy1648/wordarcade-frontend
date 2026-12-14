"""cut-bomb.py - BOMB, the default hero, from the mascot PNGs (nothing painted): public/mascot-{idle,celebrate,panic}.png
-> public/cast/bomb-{hero,win,ko}.webp (512 px, the crew's 16 px margin and feet line) + bomb-title.webp (384 px).
Fixes on the way: the idle's see-through nicks in the eyes / teeth are filled with their own white, the floor shadows go,
and a thin edge keeps the black body readable on dark screens.
Run: python3 -I scripts/cut-bomb.py"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd


def load(n):
    return np.asarray(Image.open(f'public/mascot-{n}.png').convert('RGBA')).astype(np.float32).copy()


def fill_nicks(a):
    """Small enclosed clear spots on the face (not the arm / leg gaps) go over the eye / tooth white."""
    clear = a[..., 3] < 250
    lab, n = nd.label(clear)
    outside = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    for k in range(1, n + 1):
        m = lab == k
        ys, _ = np.nonzero(m)
        if k in outside or m.sum() > 400 or ys.mean() > 300:
            continue
        m = nd.binary_dilation(m, iterations=2)
        al = a[m, 3:] / 255
        a[m, :3] = a[m, :3] * al + 247 * (1 - al)  # over the eye white: the black line keeps its soft edge
        a[m, 3] = 255
    return a


def drop_grey_floor(a, top):
    """The idle's light grey ellipse: light, colourless pixels below `top`, plus the soft edge it leaves on the boots."""
    r, g, b, al = (a[..., i] for i in range(4))
    y = np.arange(a.shape[0])[:, None]
    lum = a[..., :3].mean(2)
    grey = (np.abs(r - b) < 22) & (np.abs(r - g) < 22) & (y >= top)
    sole = grey & (lum > 150)
    lab, n = nd.label(sole)
    keep = max(range(1, n + 1), key=lambda k: (lab == k).sum())
    floor = nd.binary_dilation(lab == keep, iterations=1) | ((lab > 0) & (nd.sum(sole, lab, range(1, n + 1))[np.maximum(lab, 1) - 1] > 60))
    edge = nd.binary_dilation(floor, iterations=3) & grey
    al[floor & (lum > 150)] = 0
    e = edge & (al > 0)
    cov = np.clip((200 - lum) / 170, 0, 1)  # black boot over the grey: how much of the pixel is boot
    a[e, 3] = np.minimum(al[e], 255 * cov[e])
    a[e, :3] = np.minimum(a[e, :3], 24)
    return a


def drop_slab(a, top, feet):
    """The panic's black floor slab: below `top` only the boots' own columns stay."""
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    keep = np.zeros(y.shape, np.float32)
    for cx, rx, bottom in feet:
        ry = bottom - top
        d = np.sqrt(((x - cx) / rx) ** 2 + ((y - top) / ry) ** 2)
        keep = np.maximum(keep, np.clip((1 - d) * ry + 0.5, 0, 1))  # a soft, one-pixel sole edge
    low = y >= top
    a[low, 3] = np.minimum(a[low, 3], 255 * keep[low])
    return a


RIM = (143, 124, 200)  # cast.js BOMB.color: a black body needs an edge on the game's near-black screens


def rim(im, px):
    """A thin flat sticker edge around the body (not round each flying sweat drop)."""
    al = np.asarray(im.getchannel('A')).astype(np.float32)
    lab, n = nd.label(al > 24)
    body = lab == max(range(1, n + 1), key=lambda k: (lab == k).sum())
    d = nd.distance_transform_edt(~(body & (al > 128)))
    edge = np.zeros((*al.shape, 4), 'uint8')
    edge[..., :3] = RIM
    edge[..., 3] = (np.clip(px - d + 0.5, 0, 1) * 255).astype('uint8')
    out = Image.fromarray(edge, 'RGBA')
    out.alpha_composite(im)
    return out


def place(a, name, ink=480, size=512):
    im = Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
    r = 8 * size / 512
    k = (ink - 2 * r) / max(im.size)
    # premultiplied resize: no halo from the colours of clear pixels
    p = np.asarray(im).astype(np.float32)
    p[..., :3] *= p[..., 3:] / 255
    w, h = round(im.width * k), round(im.height * k)
    q = np.stack([np.asarray(Image.fromarray(p[..., i]).resize((w, h), Image.LANCZOS)) for i in range(4)], 2)
    al = q[..., 3:].clip(0, 255)
    q[..., :3] = np.where(al > 0, q[..., :3] * 255 / np.maximum(al, 1), 0)
    q[..., 3:] = al
    out = Image.new('RGBA', (size, size))
    m = (size - 480 * size // 512) // 2
    out.paste(Image.fromarray(q.clip(0, 255).round().astype('uint8'), 'RGBA'), ((size - w) // 2, size - m - h - round(r)))
    out = rim(out, r)
    out.save(f'public/cast/bomb-{name}.webp', quality=90, method=6)
    print(name, out.getchannel('A').getbbox())


hero = drop_grey_floor(fill_nicks(load('idle')), 430)
place(hero, 'hero')
place(hero, 'title', ink=360, size=384)
place(load('celebrate'), 'win')
place(drop_slab(load('panic'), 442, [(163, 17, 452), (266, 27, 453)]), 'ko')
