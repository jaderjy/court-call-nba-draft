# Adds light glow and a soft lens to the arena renders, then writes the two files the site uses.
# Usage: python3 finish-dynasty-arena.py <full.png> <noboard.png> <public/night-court>
import sys
from PIL import Image, ImageChops, ImageFilter

def finish(path, board):
    im = Image.open(path).convert('RGB').crop((0, 70, 2400, 960))
    # Crowd sits slightly out of focus behind the sharp banners and scoreboard
    soft = im.filter(ImageFilter.GaussianBlur(1.5))
    mask = Image.new('L', im.size, 255)
    mask.paste(0, (0, 0, 2400, 170))
    if board:
        mask.paste(0, (940, 170, 1460, 430))
    mask = mask.filter(ImageFilter.GaussianBlur(12))
    im = Image.composite(soft, im, mask)
    bright = im.point(lambda v: max(0, v - 165) * 2)
    for radius, gain in ((6, .5), (28, .7)):
        im = ImageChops.screen(im, bright.filter(ImageFilter.GaussianBlur(radius)).point(lambda v, g=gain: int(v * g)))
    return im

full, phone, out = sys.argv[1:]
finish(full, True).save(f'{out}/dynasty-arena.webp', quality=74, method=6)
finish(phone, False).crop((500, 0, 1900, 890)).save(f'{out}/dynasty-arena-phone.webp', quality=72, method=6)
