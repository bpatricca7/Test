// city.cpp - San Francisco from real building footprints, plus the trees between them.
#include "scene_parts.hpp"
#include "../core/noise.h"
#include <cstdio>
using namespace geom;

bool ViewWedge::contains(float x, float y, float mg) const {
    float dx = x - cam.x, dy = y - cam.y, f = dx * std::cos(az) + dy * std::sin(az),
          s = std::fabs(-dx * std::sin(az) + dy * std::cos(az));
    return s <= (f + mg) * std::tan(half) + mg && f > -mg;
}
static float area2(const float a[2], const float b[2], const float c[2]) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
static void roof(Mesh& m, const gg_building& b, float z, uint16_t mat, uint32_t obj) { // ear clipping
    std::vector<int> v(b.nverts);
    for (int i = 0; i < b.nverts; i++) v[i] = i;
    uint32_t base = uint32_t(m.verts.size());
    for (int i = 0; i < b.nverts; i++) m.vert({b.xy[i][0], b.xy[i][1], z});
    int guard = b.nverts * b.nverts + 8;
    for (size_t i = 0; v.size() > 3 && guard-- > 0;) {
        size_t n = v.size();
        int p = v[(i + n - 1) % n], c = v[i % n], q = v[(i + 1) % n];
        bool ear = area2(b.xy[p], b.xy[c], b.xy[q]) > 0;
        for (int k : v) {
            if (!ear) break;
            if (k == p || k == c || k == q) continue;
            if (area2(b.xy[p], b.xy[c], b.xy[k]) >= 0 && area2(b.xy[c], b.xy[q], b.xy[k]) >= 0 &&
                area2(b.xy[q], b.xy[p], b.xy[k]) >= 0)
                ear = false;
        }
        if (ear) {
            m.tri(base + p, base + c, base + q, mat, obj);
            v.erase(v.begin() + long(i % n));
            i = 0;
        } else if (++i >= n)
            break;
    }
    for (size_t i = 1; i + 1 < v.size(); i++) m.tri(base + v[0], base + v[i], base + v[i + 1], mat, obj);
}
static void loft(Mesh& m, V3 c, float half, float rot, float z0, float H, int rings, float pw, float (*prof)(float),
                 uint16_t mat, uint32_t obj) {
    const int ns = 32;
    uint32_t base = uint32_t(m.verts.size());
    for (int r = 0; r <= rings; r++)
        for (int k = 0; k < ns; k++) {
            float t = float(r) / rings, a = 2 * kPi * k / ns, ca = std::cos(a), sa = std::sin(a),
                  s = half * prof(t) / std::pow(std::pow(std::fabs(ca), pw) + std::pow(std::fabs(sa), pw), 1 / pw),
                  g = a + rot;
            m.vert({c.x + s * std::cos(g), c.y + s * std::sin(g), z0 + H * t},
                   normalize({std::cos(g), std::sin(g), 0.05f}));
        }
    for (int r = 0; r < rings; r++)
        for (int k = 0; k < ns; k++) {
            uint32_t a = base + r * ns + k, b = base + r * ns + (k + 1) % ns;
            m.tri(a, b, b + ns, mat, obj);
            m.tri(a, b + ns, a + ns, mat, obj);
        }
}
static void sutro(Mesh& m, V3 c, float H) { // three-legged broadcast mast
    auto leg = [&](int k, float z) {
        float r = z < 180 ? mix(27, 11, z / 180) : mix(11, 17, sat((z - 180) / 50)), a = 2 * kPi * k / 3 + 0.4f;
        return V3{c.x + r * std::cos(a), c.y + r * std::sin(a), c.z + z};
    };
    for (int k = 0; k < 3; k++) {
        for (float z = 0; z < 230; z += 11.5f) beam(m, leg(k, z), leg(k, z + 11.5f), 3.4f, 3.4f, M_SUTRO, {0, 1, 0});
        V3 t = leg(k, 230);
        beam(m, t, {t.x, t.y, c.z + H}, 1.3f, 1.3f, M_SUTRO, {0, 1, 0});
        for (float z : {55.f, 100.f, 145.f, 180.f, 205.f, 230.f}) {
            beam(m, leg(k, z), leg((k + 1) % 3, z), 2.6f, 3.6f, M_SUTRO);
        }
        for (float z : {0.f, 55.f, 100.f}) beam(m, leg(k, z), leg((k + 1) % 3, z + 50), 0.5f, 0.5f, M_SUTRO);
    }
}

void build_city(Mesh& m, std::vector<ObjInfo>& objs, const Terrain& t, const std::string& dir, const ViewWedge& w) {
    gg_buildings B;
    if (gg_buildings_load(&B, (dir + "/buildings.ggb").c_str())) return;
    if (objs.empty()) objs.push_back({});
    size_t kept = 0;
    for (int i = 0; i < B.count; i++) {
        const gg_building& b = B.b[i];
        float cx = 0, cy = 0;
        for (int k = 0; k < b.nverts; k++) cx += b.xy[k][0], cy += b.xy[k][1];
        cx /= b.nverts;
        cy /= b.nverts;
        if (!w.contains(cx, cy, 150)) continue;
        kept++;
        float lo = 1e9f, hi = -1e9f, z = 1e9f;
        for (int k = 0; k < b.nverts; k++) {
            float g = t.height(b.xy[k][0], b.xy[k][1]);
            z = std::min(z, g);
            lo = std::min(lo, b.xy[k][0]);
            hi = std::max(hi, b.xy[k][0]);
        }
        z = std::max(z, 0.0f) - 1.0f;
        uint32_t seed = gg_hash32(uint32_t(i) * 7 + 3), id = uint32_t(objs.size());
        float H = b.height + 1.0f;
        // style: 0 low-rise stucco, 1 masonry/concrete tower, 2 curtain-wall tower
        uint32_t style = b.height < 24 ? 0 : (gg_u32_to_unit(gg_hash32(seed)) < (b.height > 90 ? 0.55f : 0.3f) ? 2 : 1);
        if (b.kind == 1) {
            objs.push_back({z, H, seed, 3});
            loft(
                m, {cx, cy, 0}, 27, 0.79f, z, H, 48, 5.0f,
                [](float s) { return s < 0.5f ? 1.0f : 1.0f - 0.42f * std::pow((s - 0.5f) / 0.5f, 2.2f); }, M_GLASSWALL,
                id);
            continue;
        }
        if (b.kind == 2) {
            objs.push_back({z, H, seed, 1});
            const float h = 24;
            V3 a{cx, cy, z + H};
            float r = 0.17f;
            for (int k = 0; k < 4; k++) {
                float g = r + k * kPi / 2, e = g + kPi / 2;
                V3 p{cx + h * 1.414f * std::cos(g), cy + h * 1.414f * std::sin(g), z},
                    q{cx + h * 1.414f * std::cos(e), cy + h * 1.414f * std::sin(e), z};
                uint32_t v = m.vert(p);
                m.vert(q);
                m.vert(a);
                m.tri(v, v + 1, v + 2, M_WALL, id);
            }
            continue;
        }
        if (b.kind == 3) {
            sutro(m, {cx, cy, t.height(cx, cy)}, b.height);
            continue;
        }
        objs.push_back({z, H, seed, style});
        uint16_t wm = style == 2 ? M_GLASSWALL : M_WALL;
        for (int k = 0; k < b.nverts; k++) {
            const float *p = b.xy[k], *q = b.xy[(k + 1) % b.nverts];
            m.quad({p[0], p[1], z}, {q[0], q[1], z}, {q[0], q[1], z + H}, {p[0], p[1], z + H}, wm, id);
        }
        roof(m, b, z + H, M_ROOF, id);
        if (b.height > 45 && hi - lo > 14) {
            float s = std::min(8.0f, (hi - lo) * 0.22f), h = 4 + 5 * gg_u32_to_unit(gg_hash32(seed + 9));
            box(m, {cx - s, cy - s, z + H}, {cx + s, cy + s, z + H + h}, M_ROOF, id);
        } // plant room
    }
    std::printf("  city: %zu of %d buildings in view\n", kept, B.count);
    gg_buildings_free(&B);
}

static void leaf_quad(Mesh& m, V3 c, V3 n, float s, float asp, gg_rng& r, uint16_t mat) {
    Frame f(n);
    float a = 2 * kPi * gg_rng_f(&r);
    V3 u = f.t * std::cos(a) + f.b * std::sin(a), v = cross(n, u);
    u *= s;
    v *= s * asp;
    uint32_t i = m.vert(c - u);
    m.vert(c - v * 0.8f);
    m.vert(c + u);
    m.vert(c + v * 0.8f);
    m.tri(i, i + 1, i + 2, mat);
    m.tri(i, i + 2, i + 3, mat);
}
void scatter_trees(Scene& s, const Terrain& t, const std::string& dir, const ViewWedge& w, float quality) {
    gg_rng r;
    gg_rng_seed(&r, 77);
    uint32_t proto[4];
    for (int v = 0; v < 4; v++) { // unit-height crowns: two cypress-like, two rounder eucalyptus/pine
        Mesh m;
        tube(m, {{0, 0, -0.1f}, {0.01f, 0, 0.35f}, {0.0f, 0.01f, 0.7f}}, 0.022f, 6, M_BARK);
        int clumps = v < 2 ? 26 : 34;
        for (int c = 0; c < clumps; c++) {
            float h = v < 2 ? 0.28f + 0.66f * std::pow(gg_rng_f(&r), 0.8f) : 0.42f + 0.5f * gg_rng_f(&r),
                  a = 2 * kPi * gg_rng_f(&r);
            float R = v < 2 ? 0.34f * std::sqrt(sat(1.15f - h)) : 0.33f * std::sqrt(sat(1 - sqr((h - 0.66f) / 0.36f))),
                  q = R * std::sqrt(gg_rng_f(&r));
            V3 cc{q * std::cos(a), q * std::sin(a), h};
            float cr = gg_rng_range(&r, 0.07f, 0.13f);
            for (int k = 0; k < 90; k++) {
                V3 d = normalize({gg_rng_range(&r, -1, 1), gg_rng_range(&r, -1, 1), gg_rng_range(&r, -0.7f, 1)});
                V3 n = normalize(
                    d + V3{gg_rng_range(&r, -.6f, .6f), gg_rng_range(&r, -.6f, .6f), gg_rng_range(&r, -.2f, .8f)});
                leaf_quad(m, cc + V3{d.x * cr, d.y * cr, d.z * cr * 0.65f} * std::cbrt(gg_rng_f(&r)), n,
                          gg_rng_range(&r, 0.014f, 0.03f), 0.6f, r, M_TREELEAF);
            }
        }
        proto[v] = s.add_proto(std::move(m));
    }
    gg_buildings B;
    if (gg_buildings_load(&B, (dir + "/buildings.ggb").c_str())) return;
    const float cell = 24, x0 = -3300, y0 = -15600;
    const int nx = 640, ny = 600;
    std::vector<uint8_t> occ(size_t(nx) * ny, 0), near_(size_t(nx) * ny, 0);
    for (int i = 0; i < B.count; i++)
        for (int k = 0; k < B.b[i].nverts; k++) {
            int a = int((B.b[i].xy[k][0] - x0) / cell), b = int((B.b[i].xy[k][1] - y0) / cell);
            if (a >= 0 && b >= 0 && a < nx && b < ny) occ[size_t(b) * nx + a] = 1;
        }
    gg_buildings_free(&B);
    for (int j = 2; j < ny - 2; j++)
        for (int i = 2; i < nx - 2; i++) {
            int c = 0;
            for (int q = -2; q <= 2; q++)
                for (int p = -2; p <= 2; p++) c += occ[size_t(j + q) * nx + i + p];
            near_[size_t(j) * nx + i] = uint8_t(c);
        }
    size_t n = 0;
    const float sp = quality >= 1 ? 8.5f : 12.0f;
    for (float y = y0 + 60; y < -1500; y += sp)
        for (float x = x0 + 60; x < 12000; x += sp) {
            float px = x + sp * gg_rng_range(&r, -.45f, .45f), py = y + sp * gg_rng_range(&r, -.45f, .45f),
                  u = gg_rng_f(&r), v = gg_rng_f(&r);
            uint32_t sd = gg_rng_u32(&r);
            if (!w.contains(px, py, 60)) continue;
            int i = int((px - x0) / cell), j = int((py - y0) / cell);
            if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
            int c = near_[size_t(j) * nx + i], o = occ[size_t(j) * nx + i];
            float forest = gg_fbm2(px * 0.0035f + 5, py * 0.0035f, 4),
                  p = c == 0 ? smoothstep(-0.10f, 0.10f, forest) * 0.95f
                             : (c < 6 ? 0.35f * smoothstep(-0.2f, 0.2f, forest) : (o ? 0.025f : 0.10f));
            if (u > p) continue;
            float z = t.height(px, py);
            if (z < (c == 0 ? 9.0f : 3.0f) || t.normal(px, py, 6).z < 0.80f) continue;
            float h = c == 0 ? mix(13, 27, v) * (0.8f + 0.5f * sat(forest + 0.5f)) : mix(5, 11, v);
            s.place(proto[sd % 4], {px, py, z - 0.3f}, v * 40, {0, 0, 1}, h, sd, 0.95f + 0.3f * u);
            n++;
        }
    std::printf("  trees: %zu\n", n);
}
