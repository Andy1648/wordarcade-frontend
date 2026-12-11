"""hero-heads.py - the SMALL copy of every hero painting, for the little heads on the leaderboard rows.

A row draws a hero's head about 40-100 px wide; the painting is 512 px and ~50 KB, and a full board wears ~25 different
heroes (measured dec10: 1 MB, 5 s of a Chromebook's classroom wifi, ahead of the gear art a tap asks for). Same picture,
same framing (faceBox.js still fits it), 160 px.

    python -I scripts/hero-heads.py        # writes the MISSING public/cast/sm/<hero file>.webp, never over a file
    node scripts/art-manifest.mjs          # then record them (art is cached for a year)
"""
from pathlib import Path
from PIL import Image

CAST = Path(__file__).resolve().parent.parent / "public" / "cast"
OUT = CAST / "sm"
OUT.mkdir(exist_ok=True)
for src in sorted(CAST.glob("*-hero*.webp")):
    dst = OUT / src.name
    if dst.exists() or src.stem.endswith("-base"):
        continue
    Image.open(src).convert("RGBA").resize((160, 160), Image.LANCZOS).save(dst, "WEBP", quality=82, method=6, alpha_quality=90)
    print(src.name, src.stat().st_size, "->", dst.stat().st_size)
