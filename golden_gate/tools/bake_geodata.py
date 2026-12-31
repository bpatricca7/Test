#!/usr/bin/env python3
"""One-off data preparation. NOT needed to build or run the renderer: the files it
writes are already committed under golden_gate/data/.

Resamples public elevation + building-footprint data into the renderer's
bridge-aligned frame (origin = centre of the north tower at sea level,
+x = east-ish across the deck, +y = north-ish along the deck, +z = up, metres).

Inputs, in the directory given as argv[1]:
  x54y418.tif x54y419.tif x55y418.tif x55y419.tif   USGS 3DEP 1 m, CA_SanFrancisco_B23
  marin50.img marin75.img                           USGS NED 1/9", ca_goldengate_2010 (w122x50, w122x75)
  N37W122.hgt N37W123.hgt                           SRTM 1 arc-second
  bld.parquet                                       Overture Maps buildings, clipped to SF
"""
import sys, struct, os, numpy as np, rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import Affine
from pyproj import Transformer

SRC, OUT = sys.argv[1], sys.argv[2]
N = np.array([545833.0, 4186593.0]); BRG = np.radians(5.56)
EX = np.array([np.cos(BRG), np.sin(BRG)]); EY = np.array([-np.sin(BRG), np.cos(BRG)])
CRS = "EPSG:26910"
def b2u(x, y): return N[0] + x*EX[0] + y*EY[0], N[1] + x*EX[1] + y*EY[1]
def u2b(e, n): e = e-N[0]; n = n-N[1]; return e*EX[0]+n*EX[1], e*EY[0]+n*EY[1]

def grid(files, x0, y0, nx, ny, step):
    """sample rasters on a bridge-aligned grid; later files only fill holes"""
    ox, oy = b2u(x0 - step/2, y0 - step/2)
    T = Affine(EX[0]*step, EY[0]*step, ox, EX[1]*step, EY[1]*step, oy)
    acc = np.full((ny, nx), np.nan, np.float32)
    for f in files:
        with rasterio.open(os.path.join(SRC, f)) as s:
            tmp = np.full((ny, nx), np.nan, np.float32)
            reproject(rasterio.band(s, 1), tmp, src_transform=s.transform, src_crs=s.crs, src_nodata=s.nodata,
                      dst_transform=T, dst_crs=CRS, dst_nodata=np.nan,
                      resampling=Resampling.average if step > 1.5 else Resampling.cubic)
            acc = np.where(np.isfinite(acc), acc, tmp)
    return acc

def save(name, a, x0, y0, step):
    """GGH1: magic, nx, ny, x0, y0, step, then uint16 centimetres-ish (z = v*0.02 - 50)"""
    a = np.where(np.isfinite(a), a, -8.0)
    q = np.clip(np.round((a + 50.0)/0.02), 0, 65535).astype('<u2')
    with open(os.path.join(OUT, name), 'wb') as f:
        f.write(b'GGH1' + struct.pack('<iifff', a.shape[1], a.shape[0], x0, y0, step)); f.write(q.tobytes())
    print(name, a.shape, float(np.min(a)), float(np.max(a)))

if __name__ == '__main__':
    sf = ['x54y418.tif', 'x54y419.tif', 'x55y418.tif', 'x55y419.tif']
    # headlands (foreground + north shore)
    h = grid(['marin50.img', 'marin75.img'], -1700, -400, 1200, 900, 2.0); save('headlands_2m.ggh', h, -1700, -400, 2.0)
    # Fort Point / Presidio bluffs
    p = grid(sf, -1600, -3400, 1000, 640, 3.0); save('presidio_3m.ggh', p, -1600, -3400, 3.0)
    # San Francisco
    c = grid(sf, -3200, -15600, 1280, 1200, 12.0); save('city_12m.ggh', c, -3200, -15600, 12.0)
    # far ranges: SRTM, with earth curvature + refraction dropped in
    st = 150.0; nx, ny, x0, y0 = 460, 360, -9000.0, -48000.0
    X, Y = np.meshgrid(x0+np.arange(nx)*st, y0+np.arange(ny)*st)
    lon, lat = Transformer.from_crs(CRS, 4326, always_xy=True).transform(*b2u(X, Y))
    far = np.zeros_like(X, np.float32)
    for tile, l0 in (('N37W123.hgt', -123), ('N37W122.hgt', -122)):
        g = np.fromfile(os.path.join(SRC, tile), '>i2').reshape(3601, 3601).astype(np.float32)
        r = (38-lat)*3600; q = (lon-l0)*3600; m = (r >= 0) & (r < 3599) & (q >= 0) & (q < 3599)
        ri, qi = r[m].astype(int), q[m].astype(int)
        far[m] = np.max([g[ri+a, qi+b] for a in (0, 1) for b in (0, 1)], axis=0)
    far -= (X**2+Y**2)/(2*6371000*1.16); save('far_150m.ggh', far, x0, y0, st)

    # buildings -------------------------------------------------------------
    import pyarrow.parquet as pq, shapely
    T = pq.read_table(os.path.join(SRC, 'bld.parquet'))
    geo = shapely.from_wkb(np.array(T['geometry'].to_pylist(), dtype=object))
    tr = Transformer.from_crs(4326, CRS, always_xy=True)
    geo = shapely.transform(geo, lambda P: np.column_stack(u2b(*tr.transform(P[:, 0], P[:, 1]))))
    hgt = T['height'].to_pylist(); fl = T['num_floors'].to_pylist(); nm = [n['primary'] if n else None for n in T['names'].to_pylist()]
    recs = []; nv = 0
    for g, hh, f, name in zip(geo, hgt, fl, nm):
        if g is None or g.is_empty: continue
        for poly in (g.geoms if g.geom_type == 'MultiPolygon' else [g]):
            x, y = poly.centroid.x, poly.centroid.y
            if poly.area < 25 or y > -1500 or x < -3000 or y < -15000: continue
            H = hh if hh else (f*3.4 if f else 8.0)
            d = np.hypot(x+500, y-300)
            if d > 9500 and H < 25: continue
            s = poly.simplify(0.8 if d < 5000 else 1.6)
            P = np.array(s.exterior.coords)[:-1]
            if not s.exterior.is_ccw: P = P[::-1]
            if len(P) < 3 or len(P) > 200: continue
            ix, iy = int((x+3200)/12), int((y+15600)/12)
            z = c[min(max(iy, 0), 1199), min(max(ix, 0), 1279)]
            if not np.isfinite(z): z = 1.0
            # 1 = tapering obelisk, 2 = pyramid, 3 = lattice mast (drawn separately)
            kind = {'Salesforce Tower': 1, 'Transamerica Pyramid': 2, 'Sutro Tower': 3}.get(name, 0)
            recs.append(struct.pack('<fffBB', z, H, 0.0, kind, len(P)) + np.round((P-[4000, -8000])*4).astype('<i2').tobytes()); nv += len(P)
    with open(os.path.join(OUT, 'buildings.ggb'), 'wb') as f:
        f.write(b'GGB1' + struct.pack('<i', len(recs))); f.write(b''.join(recs))
    print('buildings', len(recs), 'verts', nv)
