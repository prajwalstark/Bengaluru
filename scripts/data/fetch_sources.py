"""Download every open dataset the twin is built from into .data-cache/.

Overture Maps republishes OpenStreetMap features (with their OSM ids) as GeoParquet
on S3, so this reads only the rows inside the corridor and puts no load on Overpass.
"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as pafs, pyarrow.parquet as pq
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from config import *

CACHE.mkdir(exist_ok=True)
PAD = 0.004
LAYERS = ["transportation/segment", "transportation/connector", "base/infrastructure", "base/land_use",
          "base/water", "base/land", "buildings/building", "buildings/building_part", "places/place", "divisions/division"]


def overture(layer):
    theme, kind = layer.split("/")
    dst = CACHE / f"{kind}.parquet"
    if dst.exists():
        return
    kw = {"anonymous": True, "region": "us-west-2"}
    if os.environ.get("HTTPS_PROXY"):
        kw["proxy_options"] = os.environ["HTTPS_PROXY"]
    if os.environ.get("AWS_CA_BUNDLE"):
        kw["tls_ca_file_path"] = os.environ["AWS_CA_BUNDLE"]
    d = ds.dataset(f"overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme={theme}/type={kind}/",
                   filesystem=pafs.S3FileSystem(**kw), format="parquet")
    b = lambda k: pc.field("bbox", k)
    t = d.to_table(filter=(b("xmin") < E + PAD) & (b("xmax") > W - PAD) & (b("ymin") < N + PAD) & (b("ymax") > S - PAD))
    pq.write_table(t, dst)
    print(layer, t.num_rows, flush=True)


# Rasters are resampled onto local metric grids by describing the local frame as a
# lon/lat affine: the frame is a plain scaling of WGS84 degrees.
def grid(url, res, bands, resampling, pad=0.0):
    w, h = int((X1 - X0 + 2 * pad) / res), int((Z1 - Z0 + 2 * pad) / res)
    tf = from_origin(LON0 + (X0 - pad) / MLON, LAT0 - (Z0 - pad) / MLAT, res / MLON, res / MLAT)
    with rasterio.open(url) as src, WarpedVRT(src, crs="EPSG:4326", transform=tf, width=w, height=h,
                                              resampling=resampling, nodata=src.nodata if src.nodata is not None else 0) as v:
        return v.read(bands)


def heights():
    dst = CACHE / "ob_heights.npz"
    if dst.exists():
        return
    base = f"/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/{OPEN_BUILDINGS_EPOCH}/"
    with ThreadPoolExecutor(2) as ex:
        a, b = ex.map(lambda t: grid(base + t + ".tif", 2.0, [2, 3], Resampling.average), OPEN_BUILDINGS_TILES)
    m = np.maximum(np.nan_to_num(a), np.nan_to_num(b))
    np.savez_compressed(dst, height=m[0].astype("f2"), presence=m[1].astype("f2"))
    print("open buildings heights", m.shape, float(m[0].max()), flush=True)


def dem():
    dst = CACHE / "dem.npy"
    if dst.exists():
        return
    n = "Copernicus_DSM_COG_10_N{:02d}_00_E077_00_DEM"
    lo, hi = (grid(f"/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{n.format(k)}/{n.format(k)}.tif", CELL, [1],
                   Resampling.cubic, pad=2000)[0] for k in (12, 13))
    # the two source tiles meet at 13 N, take whichever has data
    np.save(dst, np.where(hi > 100, np.where(lo > 100, np.maximum(lo, hi), hi), lo).astype("f4"))
    print("dem ok", flush=True)


def sentinel():
    dst = CACHE / "sentinel.npz"
    if dst.exists():
        return
    base = f"/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/{SENTINEL_SCENE}/"
    out = {b: grid(base + f"{b}.tif", 5.0, idx, Resampling.cubic, pad=2000)
           for b, idx in (("TCI", [1, 2, 3]), ("B04", [1]), ("B08", [1]))}
    np.savez_compressed(dst, **out)
    print("sentinel ok", flush=True)


if __name__ == "__main__":
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="3", GDAL_CACHEMAX="1024",
                      GDAL_NUM_THREADS="4", VSI_CACHE="TRUE")
    with ThreadPoolExecutor(4) as ex:
        jobs = [ex.submit(f) for f in (heights, dem, sentinel)] + [ex.submit(overture, l) for l in LAYERS]
        for j in jobs:
            j.result()
