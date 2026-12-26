"""Makes the web copies of the product photos. Run from the repo root: python scripts/prepare-photos.py

Originals live in photos/, which is kept out of git because the repo is public.
Pillow drops camera data when it saves, so the web copies carry none.
"""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

from PIL import Image

OUT = Path("public/img")
ADS = Path("videos/fc-ad-creatives/public/assets")

# Holder centre and length, and the close-up centre and half size, all measured
# on a 1568px wide view. Every desk photo is matched to the American Express one
# so the holder sits in the same place when a visitor switches client.
DESK = {
    "clearscore": ("DSC00204", (829, 1184, 756), (800, 1090, 165)),
    "amex": ("DSC00191", (819, 1135, 853), (745, 1010, 185)),
    "drivescore": ("DSC00178", (807, 1097, 686), (801, 1090, 175)),
}


def save(image, name, limit, quality=80):
    """Saves at the best quality that fits the size limit in bytes."""
    while True:
        data = BytesIO()
        image.save(data, "WEBP", quality=quality, method=6)
        if data.tell() < limit or quality < 40:
            break
        quality -= 4
    (OUT / name).write_bytes(data.getvalue())
    print(f"{name}: {image.size}, {data.tell()} bytes, quality {quality}")


def fit(image, width):
    return image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)


def desk(item):
    name, (source, (cx, cy, length), (x, y, half)) = item
    photo = Image.open(f"photos/{source}.jpg").convert("RGB")
    scale = photo.width / 1568
    ratio = length / 853
    box = [(cx - 819 * ratio), (cy - 1135 * ratio), (cx + 749 * ratio), (cy + 1217 * ratio)]
    box = [value * scale for value in box]
    box[2], box[3] = min(box[2], photo.width), min(box[3], photo.height)
    large = photo.resize((1700, 2550), Image.LANCZOS, box=box)
    save(large, f"desk-{name}-1700.webp", 590_000 if name == "amex" else 415_000, 68)
    save(fit(large, 1000), f"desk-{name}-1000.webp", 168_000 if name == "clearscore" else 208_000, 78)
    close = [(x - half) * scale, (y - half) * scale, (x + half) * scale, (y + half) * scale]
    save(photo.resize((900, 900), Image.LANCZOS, box=close), f"close-{name}.webp", 198_000, 78)


def others(_):
    lineup = Image.open(ADS / "product-lineup.png").convert("RGBA")
    lineup = lineup.crop(lineup.getbbox())
    save(fit(lineup, 2200), "lineup-2200.webp", 415_000)
    save(fit(lineup, 1100), "lineup-1100.webp", 148_000)
    order = Image.open(ADS / "clearscore-820-desk.jpg").convert("RGB")
    save(order.crop((130, 60, 900, 1010)), "order-820.webp", 255_000, 82)
    save(Image.open(OUT / "profile.jpg").convert("RGB"), "rhys.webp", 58_000)


with ThreadPoolExecutor(4) as pool:
    jobs = [pool.submit(desk, item) for item in DESK.items()] + [pool.submit(others, None)]
    for job in jobs:
        job.result()
