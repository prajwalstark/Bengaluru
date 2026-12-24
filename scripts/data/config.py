"""Shared constants for the geodata pipeline."""
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".data-cache"
OUT = ROOT / "public" / "data"

# West Bengaluru corridor: Orion Mall (NE) to GT World Mall / Vijayanagar (S), WGS84
W, S, E, N = 77.5165, 12.9580, 77.5695, 13.0265
LON0, LAT0 = 77.5430, 12.99225

OVERTURE_RELEASE = "2026-12-16.0"
OPEN_BUILDINGS_TILES = ["tile_Mmp1JaF8vl8", "tile_hXqKtZuLh78"]
OPEN_BUILDINGS_EPOCH = "3bae4_2023_06_30"
SENTINEL_SCENE = "sentinel-s2-l2a-cogs/43/P/GQ/2026/11/S2C_43PGQ_20261123_0_L2A"

CHUNK = 400.0      # metres
CELL = 25.0        # terrain cell, metres; 16 cells per chunk

# WGS84 metres per degree at the origin latitude
_p = math.radians(LAT0)
MLAT = 111132.92 - 559.82 * math.cos(2 * _p) + 1.175 * math.cos(4 * _p)
MLON = 111412.84 * math.cos(_p) - 93.5 * math.cos(3 * _p)


def to_local(lon, lat):
    """lon/lat -> metres east (x) and metres SOUTH (z), matching three.js axes."""
    return (lon - LON0) * MLON, -(lat - LAT0) * MLAT


# Chunk-aligned world extent in local metres
_x0, _z0 = to_local(W, N)
_x1, _z1 = to_local(E, S)
CX0, CZ0 = math.floor(_x0 / CHUNK), math.floor(_z0 / CHUNK)
CX1, CZ1 = math.ceil(_x1 / CHUNK), math.ceil(_z1 / CHUNK)
X0, Z0, X1, Z1 = CX0 * CHUNK, CZ0 * CHUNK, CX1 * CHUNK, CZ1 * CHUNK
NCX, NCZ = CX1 - CX0, CZ1 - CZ0
