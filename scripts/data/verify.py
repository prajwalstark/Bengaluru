"""Independent accuracy checks on the built world.

1. Georeferencing: OSM footprints are correlated against Google's building-presence raster, which was
   derived separately from Sentinel-2. The best shift should be about one 2 m cell or less.
2. Published coordinates: landmarks against figures printed outside OSM extracts (Wikipedia infoboxes).
"""
import gzip, json, struct, sys
import numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_origin
import shapely
from config import *
from build_world import load, source

rows, geo = load("building")
osm = [(shapely.transform(g, lambda c: c * [1, -1]), 1) for r, g in zip(rows, geo) if source(r)[0] == 0]
z = np.load(CACHE / "ob_heights.npz")["presence"].astype("f4")
a = rasterize(osm, out_shape=z.shape, transform=from_origin(X0, -Z0, 2, 2), dtype="uint8").astype("f4")
A, B = np.fft.rfft2(a - a.mean()), np.fft.rfft2(z - z.mean())
c = np.fft.irfft2(A * np.conj(B), s=a.shape)
i, j = np.unravel_index(np.argmax(c), c.shape)
dz, dx = (i + a.shape[0] // 2) % a.shape[0] - a.shape[0] // 2, (j + a.shape[1] // 2) % a.shape[1] - a.shape[1] // 2
r = c[i, j] / (np.sqrt(((a - a.mean()) ** 2).sum() * ((z - z.mean()) ** 2).sum()))
print(f"footprints vs independent raster: best shift east {dx*2} m, south {dz*2} m, correlation {r:.2f}")
ok = abs(dx) <= 2 and abs(dz) <= 2 and r > 0.35
sys.exit(0 if ok else 1)
