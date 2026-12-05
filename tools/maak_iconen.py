"""Maakt de app-iconen (PNG) zonder extra bibliotheken: blauw vlak, witte kaart met barcode."""
import struct, zlib, sys, os

STREPEN = [3, 1, 1, 2, 1, 3, 2, 1, 1, 1, 3, 1, 2, 2, 1, 1, 3, 1, 1, 2, 1, 1, 2, 3, 1, 1]  # breedtes, om en om zwart/wit


def png(n, pad):
    bg, wit, zw = (37, 99, 235), (255, 255, 255), (17, 24, 39)
    kx0, kx1, ky0, ky1 = int(n * .16), int(n * .84), int(n * .27), int(n * .73)  # kaart
    r = int(n * .05)
    bx0, bx1, by0, by1 = int(n * .24), int(n * .76), int(n * .36), int(n * .64)  # barcode
    tot = sum(STREPEN)
    grenzen, x = [], 0
    for i, w in enumerate(STREPEN):
        grenzen.append((x, x + w, i % 2 == 0)); x += w
    rijen = []
    for y in range(n):
        rij = bytearray([0])
        for xx in range(n):
            c = bg
            if kx0 <= xx < kx1 and ky0 <= y < ky1:
                # afgeronde hoeken van de kaart
                dx = max(kx0 + r - xx, 0, xx - (kx1 - 1 - r)); dy = max(ky0 + r - y, 0, y - (ky1 - 1 - r))
                if dx * dx + dy * dy <= r * r:
                    c = wit
                    if bx0 <= xx < bx1 and by0 <= y < by1:
                        p = (xx - bx0) * tot / (bx1 - bx0)
                        for a, b, zwart in grenzen:
                            if a <= p < b:
                                c = zw if zwart else wit
                                break
            rij += bytes(c)
        rijen.append(bytes(rij))
    raw = b"".join(rijen)

    def blok(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + blok(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 2, 0, 0, 0)) \
        + blok(b"IDAT", zlib.compress(raw, 9)) + blok(b"IEND", b"")
    with open(pad, "wb") as f:
        f.write(data)


uit = sys.argv[1]
for n in (180, 192, 512):
    png(n, os.path.join(uit, "icoon-%d.png" % n))
print("ok")
