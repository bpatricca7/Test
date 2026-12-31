#include "fog.hpp"
#include "../core/noise.h"
#include <cstdio>

// Height of the fog top at a map position. The layer pours in from the Pacific (-x), is squeezed
// through the strait and thins out over the bay; `soft` controls how ragged the upper edge is.
void FogVolume::column(float x, float y, float& top, float& soft) const {
    float wx = x + 260 * gg_fbm2(x * 0.0011f, y * 0.0011f + 4, 3),
          wy = y + 200 * gg_fbm2(x * 0.0012f + 8, y * 0.0012f, 3);
    float axis = -1000 - 0.10f * x; // centreline of the stream
    float inflow = smoothstep(1700, -1500, wx),
          stream = std::exp(-sqr((wy - axis) / (560 + 0.25f * std::max(0.0f, -x + 200))));
    float ocean = smoothstep(-700, -2300, wx);
    float cover = std::max(ocean, inflow * stream) * prm.amount;
    float n = gg_fbm2(wx * 0.0016f + prm.seed * 13.7f, wy * 0.0042f, 5), k = cover + 0.62f * n - 0.18f;
    if (k <= 0) {
        top = 0;
        soft = 10;
        return;
    }
    // rolling swells ~300 m apart, with rounded puffs riding on them
    float px = x + 45 * gg_fbm2(x * 0.007f, y * 0.007f + 21, 3), py = y + 45 * gg_fbm2(x * 0.007f + 31, y * 0.007f, 3),
          swell = gg_fbm2(wx * 0.0034f + 5, wy * 0.0052f + prm.seed, 3);
    float puff = 1 - 1.15f * gg_worley3(px / 165, py / 120, prm.seed * 3.3f),
          small = 1 - 1.15f * gg_worley3(px / 68 + 7, py / 55, prm.seed * 5.1f), body = smoothstep(0.10f, 0.90f, k);
    top = 94 * body * (0.80f + 0.42f * ocean) + smoothstep(0.12f, 0.50f, k) * (46 * swell + 30 * puff + 11 * small) - 7;
    soft = mix(17, 9, sat(k * 1.3f));
}
float FogVolume::shape(float x, float y, float z) const {
    float top, soft;
    column(x, y, top, soft);
    if (z > top + 26) return 0;
    float n = gg_fbm3(x * 0.019f, y * 0.023f, z * 0.036f + prm.seed, 4);
    float d = (top - z + 26 * n) / soft;
    return sat(d) * mix(0.70f, 1.0f, sat(0.5f + 1.2f * n + z / 90));
}

void FogVolume::build(const FogParams& p, V3 sun, float quality) {
    prm = p;
    sigma = p.amount > 0 ? p.sigma : 0;
    if (sigma <= 0) return;
    cell = quality >= 1 ? 8 : 16;
    nx = int((X1 - X0) / cell) + 1;
    ny = int((Y1 - Y0) / cell) + 1;
    nz = int(ZT / cz) + 1;
    grid.assign(size_t(nx) * ny * nz, 0);
#pragma omp parallel for schedule(dynamic, 4)
    for (int j = 0; j < ny; j++)
        for (int i = 0; i < nx; i++) {
            float x = X0 + i * cell, y = Y0 + j * cell, top, soft;
            column(x, y, top, soft);
            if (top < 0.5f) continue;
            float edge = smoothstep(0, 500, x - X0) * smoothstep(0, 400, X1 - x) * smoothstep(0, 400, y - Y0) *
                         smoothstep(0, 60, Y1 - y);
            for (int k = 0; k + 1 < nz; k++)
                grid[(size_t(j) * nx + i) * nz + k] = uint8_t(255 * edge * shape(x, y, k * cz));
        }
    detail.resize(DN * DN * DN);
    gg_bake_detail_volume(detail.data(), DN);
    mx = (nx + MB - 2) / MB;
    my = (ny + MB - 2) / MB;
    mz = (nz + MZ - 2) / MZ;
    maj.assign(size_t(mx) * my * mz, 0);
#pragma omp parallel for
    for (int j = 0; j < my; j++)
        for (int i = 0; i < mx; i++)
            for (int k = 0; k < mz; k++) {
                uint8_t m = 0;
                for (int b = j * MB; b <= std::min(ny - 1, (j + 1) * MB); b++)
                    for (int a = i * MB; a <= std::min(nx - 1, (i + 1) * MB); a++)
                        for (int c = k * MZ; c <= std::min(nz - 1, (k + 1) * MZ); c++)
                            m = std::max(m, grid[(size_t(b) * nx + a) * nz + c]);
                maj[(size_t(j) * mx + i) * mz + k] = m;
            }
    // bake optical depth towards the sun
    tx = int((X1 - X0) / tc) + 1;
    ty = int((Y1 - Y0) / tc) + 1;
    tz = int(ZT / tcz) + 1;
    tau.assign(size_t(tx) * ty * tz, 0);
#pragma omp parallel for schedule(dynamic, 4)
    for (int j = 0; j < ty; j++)
        for (int i = 0; i < tx; i++)
            for (int k = 0; k < tz; k++) {
                V3 q{X0 + i * tc, Y0 + j * tc, k * tcz};
                float s = 0, ds = 9, t = 4.5f;
                while (true) {
                    V3 a = q + sun * t;
                    if (a.z > ZT || a.x < X0 || a.y < Y0 || a.x > X1 || a.y > Y1 || s * sigma > 30) break;
                    s += ds * base(a.x, a.y, a.z) * 0.80f;
                    ds = std::min(48.0f, ds * 1.07f);
                    t += ds;
                }
                tau[(size_t(j) * tx + i) * tz + k] = s * sigma;
            }
    std::printf("  fog: %dx%dx%d cells, %.0f MB\n", nx, ny, nz, (grid.size() + tau.size() * 4) / 1e6);
}
float FogVolume::base(float x, float y, float z) const {
    float u = (x - X0) / cell, v = (y - Y0) / cell, w = z / cz;
    if (!(u >= 0 && v >= 0 && w >= 0 && u < nx - 1 && v < ny - 1 && w < nz - 1)) return 0;
    int i = int(u), j = int(v), k = int(w);
    u -= i;
    v -= j;
    w -= k;
    const uint8_t* p = &grid[(size_t(j) * nx + i) * nz + k];
    size_t a = nz, b = size_t(nx) * nz;
    auto e = [&](const uint8_t* q) { return q[0] * (1 - w) + q[1] * w; };
    return ((e(p) * (1 - u) + e(p + a) * u) * (1 - v) + (e(p + b) * (1 - u) + e(p + b + a) * u) * v) * (1 / 255.0f);
}
float FogVolume::density(V3 p) const {
    float d = base(p.x, p.y, p.z);
    if (d <= 0.004f) return 0;
    if (d < 0.92f) { // nibble at the thin edges with tiling detail noise (about 1.5 m texels)
        float u = p.x * (DN / 97.0f), v = p.y * (DN / 97.0f), w = p.z * (DN / 97.0f), fu = std::floor(u),
              fv = std::floor(v), fw = std::floor(w);
        u -= fu;
        v -= fv;
        w -= fw;
        const int M = DN - 1;
        int i = int(fu) & M, j = int(fv) & M, k = int(fw) & M, i1 = (i + 1) & M, j1 = (j + 1) & M, k1 = (k + 1) & M;
        auto g = [&](int c, int b, int a) { return float(detail[size_t((c * DN + b) * DN + a)]); };
        float n = mix(mix(mix(g(k, j, i), g(k, j, i1), u), mix(g(k, j1, i), g(k, j1, i1), u), v),
                      mix(mix(g(k1, j, i), g(k1, j, i1), u), mix(g(k1, j1, i), g(k1, j1, i1), u), v), w) /
                  255.0f;
        d = sat((d - 0.62f * n * (1 - d)) / (1 - 0.30f * n * (1 - d)));
    }
    return d;
}
float FogVolume::sun_tau(V3 p) const {
    float u = (p.x - X0) / tc, v = (p.y - Y0) / tc, w = std::max(p.z, 0.0f) / tcz;
    if (!(u >= 0 && v >= 0 && u < tx - 1 && v < ty - 1 && w < tz - 1)) return 0;
    int i = int(u), j = int(v), k = int(w);
    u -= i;
    v -= j;
    w -= k;
    const float* q = &tau[(size_t(j) * tx + i) * tz + k];
    size_t a = tz, b = size_t(tx) * tz;
    auto e = [&](const float* r) { return r[0] * (1 - w) + r[1] * w; };
    return (e(q) * (1 - u) + e(q + a) * u) * (1 - v) + (e(q + b) * (1 - u) + e(q + b + a) * u) * v;
}
bool FogVolume::sample(V3 o, V3 d, float tmin, float tmax, float scale, gg_rng& r, float& tout) const {
    if (sigma <= 0) return false;
    const V3 lo{X0, Y0, 0}, hi{X0 + (nx - 1.001f) * cell, Y0 + (ny - 1.001f) * cell, (nz - 1.001f) * cz};
    float t0 = tmin, t1 = tmax;
    V3 inv;
    for (int a = 0; a < 3; a++) {
        inv[a] = 1 / (std::fabs(d[a]) < 1e-9f ? std::copysign(1e-9f, d[a]) : d[a]);
        float p = (lo[a] - o[a]) * inv[a], q = (hi[a] - o[a]) * inv[a];
        if (p > q) std::swap(p, q);
        t0 = std::max(t0, p);
        t1 = std::min(t1, q);
    }
    if (!(t0 < t1)) return false;
    const float cs[3] = {MB * cell, MB * cell, MZ * cz};
    const int dim[3] = {mx, my, mz};
    int c[3], st[3];
    float tn[3], dt[3];
    V3 p = o + d * (t0 + 1e-3f);
    for (int a = 0; a < 3; a++) {
        c[a] = std::min(dim[a] - 1, std::max(0, int((p[a] - lo[a]) / cs[a])));
        st[a] = inv[a] > 0 ? 1 : -1; /* sign of inv, not d: d may be -0.0 */
        dt[a] = cs[a] * std::fabs(inv[a]);
        tn[a] = (lo[a] + (c[a] + (inv[a] > 0)) * cs[a] - o[a]) * inv[a];
    }
    const float S = sigma * scale;
    float t = t0;
    for (;;) {
        int a = tn[0] < tn[1] ? (tn[0] < tn[2] ? 0 : 2) : (tn[1] < tn[2] ? 1 : 2);
        float te = std::min(tn[a], t1), m = maj[(size_t(c[1]) * mx + c[0]) * mz + c[2]] * (S / 255.0f);
        if (m > 0) {
            float s = t;
            for (;;) {
                s -= std::log(1 - gg_rng_f(&r)) / m;
                if (!(s < te)) break;
                if (gg_rng_f(&r) * m < density(o + d * s) * S) {
                    tout = s;
                    return true;
                }
            }
        }
        if (!(te < t1)) return false;
        t = te;
        c[a] += st[a];
        if (c[a] < 0 || c[a] >= dim[a]) return false;
        tn[a] += dt[a];
    }
}
