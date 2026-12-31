// bridge.cpp - the Golden Gate Bridge as structure, from published dimensions.
//   main span 1280.2 m, side spans 342.9 m, tower tops 227 m above the water,
//   cable sag 143 m, stiffening truss 7.6 m deep in 7.62 m panels, suspenders every 15.24 m.
// North tower at y = 0, south tower at y = -kSpan; cables lie in the planes x = +-kHalf.
#include "scene_parts.hpp"
using namespace geom;
namespace bridge {

float road_z(float y) {
    if (y > kSide) return mix(71.5f, 75.0f, smoothstep(kSide, 760, y));
    if (y > 0) return 75.0f - 3.5f * y / kSide;
    float s = (y + kSpan * 0.5f) / (kSpan * 0.5f);
    if (y >= -kSpan) return 80.0f - 5.0f * s * s;
    return std::max(62.0f, 75.0f - 0.0148f * (-kSpan - y));
}
float cable_z(float y) {
    if (y > 0 || y < -kSpan) {
        float s = std::min(1.0f, (y > 0 ? y : -kSpan - y) / kSide), e = road_z(y > 0 ? kSide : -kSpan - kSide) + 1.5f;
        return mix(kCableTop, e, s) - 4 * 10.3f * s * (1 - s);
    }
    float s = -y / kSpan;
    return kCableTop - 4 * 143.0f * s * (1 - s);
}

// ---- towers --------------------------------------------------------------------------------------
struct Tier {
    float z0, z1;
    float T[3], L[3];
}; // nested cruciform plan: half-widths across / along the deck
static const Tier kTiers[] = {
    {13.4f, 66.5f, {5.00f, 4.00f, 2.60f}, {5.40f, 7.10f, 8.20f}},
    {66.5f, 120.5f, {4.27f, 3.35f, 2.13f}, {4.60f, 6.30f, 7.40f}},
    {120.5f, 157.5f, {3.80f, 2.85f, 1.75f}, {4.00f, 5.55f, 6.60f}},
    {157.5f, 190.0f, {3.30f, 2.40f, 1.42f}, {3.45f, 4.85f, 5.80f}},
    {190.0f, 223.2f, {2.80f, 2.00f, 1.10f}, {2.90f, 4.15f, 5.00f}},
};
static const float kStruts[4][3] = {{108.5f, 120.5f, 3.3f},
                                    {147.0f, 157.5f, 2.9f},
                                    {180.5f, 190.0f, 2.5f},
                                    {211.0f, 221.0f, 2.2f}}; // z0, z1, half depth

static float inner_face(float z) {
    for (auto& t : kTiers)
        if (z < t.z1) return kHalf - t.T[0];
    return kHalf - 2.8f;
}

static void portal_strut(Mesh& m, float y0, float z0, float z1, float hd) {
    float xi = inner_face((z0 + z1) * 0.5f - 1) + 0.3f, xo = inner_face(z0 - 2);
    box(m, {-xi, y0 - hd, z0}, {xi, y0 + hd, z1}, M_STEEL);
    for (int s = -1; s <= 1; s += 2) {
        float yf = y0 + s * hd, h = z1 - z0;
        auto slab = [&](float x0, float x1, float a, float b, float d) {
            box(m, {x0, std::min(yf, yf + s * d), a}, {x1, std::max(yf, yf + s * d), b}, M_STEEL);
        };
        // stepped cornices top and bottom
        slab(-xi, xi, z1 - 0.7f, z1 + 0.25f, 0.62f);
        slab(-xi, xi, z1 - 1.5f, z1 - 0.7f, 0.34f);
        slab(-xi, xi, z0 - 0.2f, z0 + 0.6f, 0.62f);
        slab(-xi, xi, z0 + 0.6f, z0 + 1.3f, 0.34f);
        // vertical art-deco fluting: two depths, so the low sun rakes across it
        int n = int(2 * xi / 1.22f);
        float p = 2 * xi / n;
        for (int i = 0; i < n; i++) {
            float c = -xi + (i + 0.5f) * p;
            slab(c - p * 0.30f, c + p * 0.30f, z0 + 1.3f, z1 - 1.5f, 0.26f);
            slab(c - p * 0.13f, c + p * 0.13f, z0 + 1.3f, z1 - 1.5f, 0.50f);
        }
        // pilasters where the strut meets the legs
        for (int q = -1; q <= 1; q += 2) {
            float a = q * xi, b = q * (xi - 1.5f);
            slab(std::min(a, b), std::max(a, b), z0 - 0.2f, z1 + 0.25f, 0.72f);
        }
        (void)h;
    }
    // stepped haunches in the corners of the opening underneath, smaller steps above
    static const float st[8][2] = {{5.0f, 0.6f},  {4.1f, 1.2f},   {3.3f, 1.95f}, {2.6f, 2.8f},
                                   {1.95f, 3.8f}, {1.35f, 4.95f}, {0.8f, 6.3f},  {0.35f, 8.0f}};
    for (int q = -1; q <= 1; q += 2) {
        for (auto& k : st) {
            float a = q * (xo + 0.2f), b = q * (xo - k[0]);
            box(m, {std::min(a, b), y0 - hd * 0.92f, z0 - k[1]}, {std::max(a, b), y0 + hd * 0.92f, z0 + 0.1f}, M_STEEL);
        }
        for (int k = 0; k < 2; k++) {
            float a = q * xi, b = q * (xi - 1.5f + 0.7f * k);
            box(m, {std::min(a, b), y0 - hd * 0.9f, z1}, {std::max(a, b), y0 + hd * 0.9f, z1 + 0.8f + 0.9f * k},
                M_STEEL);
        }
    }
}

static void tower(Mesh& m, float y0) {
    for (int q = -1; q <= 1; q += 2) {
        float cx = q * kHalf;
        for (size_t i = 0; i < std::size(kTiers); i++) {
            const Tier& t = kTiers[i];
            for (int k = 0; k < 3; k++) {
                float zt = t.z1 + (i + 1 < std::size(kTiers) ? (2 - k) * 0.55f : 0);
                box(m, {cx - t.T[k], y0 - t.L[k], t.z0 - 0.5f}, {cx + t.T[k], y0 + t.L[k], zt}, M_STEEL);
                // sloped-looking setback lip and base plinth
                box(m, {cx - t.T[k] - 0.09f, y0 - t.L[k] - 0.09f, zt - 0.35f},
                    {cx + t.T[k] + 0.09f, y0 + t.L[k] + 0.09f, zt - 0.05f}, M_STEEL);
            }
        }
        box(m, {cx - 5.5f, y0 - 8.9f, 13.0f}, {cx + 5.5f, y0 + 8.9f, 14.6f}, M_STEEL);
        // saddle housing, access platform, beacon
        box(m, {cx - 2.5f, y0 - 4.6f, 223.0f}, {cx + 2.5f, y0 + 4.6f, 224.6f}, M_STEEL);
        box(m, {cx - 1.6f, y0 - 3.4f, 224.6f}, {cx + 1.6f, y0 + 3.4f, 227.0f}, M_STEEL);
        box(m, {cx - 1.1f, y0 - 2.3f, 227.0f}, {cx + 1.1f, y0 + 2.3f, 228.4f}, M_STEEL);
        beam(m, {cx, y0, 228.4f}, {cx, y0, 230.6f}, 0.16f, 0.16f, M_STEEL, {0, 1, 0});
        box(m, {cx - 0.35f, y0 - 0.35f, 230.6f}, {cx + 0.35f, y0 + 0.35f, 231.4f}, M_BEACON);
        for (int a = 0; a < 2; a++)
            for (int s = -1; s <= 1; s += 2) { // platform rail
                float z = 225.2f + a * 0.55f;
                beam(m, {cx - 2.5f, y0 + s * 4.6f, z}, {cx + 2.5f, y0 + s * 4.6f, z}, 0.06f, 0.06f, M_STEEL);
                beam(m, {cx + s * 2.5f, y0 - 4.6f, z}, {cx + s * 2.5f, y0 + 4.6f, z}, 0.06f, 0.06f, M_STEEL);
            }
        // walkway passing outside the leg at deck level
        float zr = road_z(y0);
        box(m, {std::min(cx + q * 4.2f, cx + q * 7.0f), y0 - 11.5f, zr - 0.5f},
            {std::max(cx + q * 4.2f, cx + q * 7.0f), y0 + 11.5f, zr + 0.25f}, M_SIDEWALK);
        for (int s = -1; s <= 1; s += 2)
            box(m, {std::min(cx - q * 1.0f, cx + q * 7.0f), y0 + s * 10.1f - 1.4f, zr - 0.5f},
                {std::max(cx - q * 1.0f, cx + q * 7.0f), y0 + s * 10.1f + 1.4f, zr + 0.25f}, M_SIDEWALK);
        for (float z : {0.45f, 0.85f, 1.25f})
            beam(m, {cx + q * 7.0f, y0 - 11.5f, zr + 0.25f + z}, {cx + q * 7.0f, y0 + 11.5f, zr + 0.25f + z}, 0.08f,
                 0.08f, M_STEEL);
    }
    for (auto& s : kStruts) portal_strut(m, y0, s[0], s[1], s[2]);
    // below the roadway: two X-braced bays between horizontal struts, in two planes tied by battens
    float xi = kHalf - 5.0f + 0.4f;
    box(m, {-xi - 0.8f, y0 - 4.6f, 61.0f}, {xi + 0.8f, y0 + 4.6f, 66.8f}, M_STEEL);
    box(m, {-xi, y0 - 4.2f, 38.6f}, {xi, y0 + 4.2f, 42.6f}, M_STEEL);
    for (int s = -1; s <= 1; s += 2) {
        float y = y0 + s * 3.6f;
        for (auto [a, b] : {std::pair{15.5f, 38.8f}, std::pair{42.4f, 61.2f}}) {
            beam(m, {-xi, y, a}, {xi, y, b}, 1.5f, 2.1f, M_STEEL);
            beam(m, {xi, y, a}, {-xi, y, b}, 1.5f, 2.1f, M_STEEL);
            float c = (a + b) * 0.5f;
            obox(m, {0, y, c}, {2.6f, 0, 0}, {0, 0.85f, 0}, {0, 0, 2.6f}, M_STEEL);
            for (int q = -1; q <= 1; q += 2)
                for (float e : {a, b})
                    box(m, {q > 0 ? xi - 2.4f : -xi, y - 0.85f, e - 1.2f},
                        {q > 0 ? xi : -xi + 2.4f, y + 0.85f, e + 1.2f}, M_STEEL);
        }
        for (int i = 0; i < 9; i++) {
            float x = -xi + (i + 0.5f) * 2 * xi / 9;
            box(m, {x - 0.28f, y0 + s * 4.6f - 0.25f, 61.6f}, {x + 0.28f, y0 + s * 4.6f + 0.25f, 66.2f}, M_STEEL);
        }
    }
}

static void prism(Mesh& m, const std::vector<V3>& ring, float z0, float z1, uint16_t mat,
                  bool cap = true) { // convex footprint, CCW
    size_t n = ring.size();
    for (size_t i = 0; i < n; i++) {
        V3 a = ring[i], b = ring[(i + 1) % n];
        m.quad({a.x, a.y, z0}, {b.x, b.y, z0}, {b.x, b.y, z1}, {a.x, a.y, z1}, mat);
    }
    if (cap)
        for (size_t i = 1; i + 1 < n; i++) {
            uint32_t a = m.vert({ring[0].x, ring[0].y, z1});
            m.vert({ring[i].x, ring[i].y, z1});
            m.vert({ring[i + 1].x, ring[i + 1].y, z1});
            m.tri(a, a + 1, a + 2, mat);
        }
}
static std::vector<V3> stadium(float cx, float cy, float hx, float hy, int n = 40) { // long axis along x, rounded ends
    std::vector<V3> r;
    for (int i = 0; i < n; i++) {
        float a = 2 * kPi * i / n, c = std::cos(a), s = std::sin(a);
        r.push_back({cx + hx * std::copysign(std::pow(std::fabs(c), 0.75f), c),
                     cy + hy * std::copysign(std::pow(std::fabs(s), 0.75f), s), 0});
    }
    return r;
}

static void piers(Mesh& m) {
    for (float y0 : {0.0f, -kSpan}) {
        prism(m, stadium(0, y0, 25.5f, 13.5f, 48), -12, 9.8f, M_CONCRETE);
        prism(m, stadium(0, y0, 23.8f, 12.0f, 48), 9.8f, 13.1f, M_CONCRETE);
    }
    // the south pier stands inside an oval concrete fender
    auto o = stadium(0, -kSpan, 46, 23.6f, 72), in = stadium(0, -kSpan, 38, 16.5f, 72);
    size_t n = o.size();
    prism(m, o, -12, 4.6f, M_CONCRETE, false);
    for (size_t i = 0; i < n; i++) {
        V3 a = o[i], b = o[(i + 1) % n], c = in[(i + 1) % n], d = in[i];
        m.quad({a.x, a.y, 4.6f}, {b.x, b.y, 4.6f}, {c.x, c.y, 4.6f}, {d.x, d.y, 4.6f}, M_CONCRETE);
        m.quad({c.x, c.y, -5}, {d.x, d.y, -5}, {d.x, d.y, 4.6f}, {c.x, c.y, 4.6f}, M_CONCRETE);
    }
}

// ---- deck, truss, railings ----------------------------------------------------------------------
static void deck(Mesh& m) {
    const float y0 = -kSpan - kSide, y1 = kSide;
    const int np = int(std::lround((y1 - y0) / kPanel));
    for (int i = 0; i < np; i++) {
        float a = y0 + (y1 - y0) * i / np, b = y0 + (y1 - y0) * (i + 1) / np, za = road_z(a), zb = road_z(b),
              c = (a + b) * 0.5f, zc = (za + zb) * 0.5f;
        V3 along{0, (b - a) * 0.5f, (zb - za) * 0.5f};
        auto strip = [&](float xl, float xr, float top, float th, uint16_t mat) {
            obox(m, {(xl + xr) * 0.5f, c, zc + top - th * 0.5f}, {(xr - xl) * 0.5f, 0, 0}, along, {0, 0, th * 0.5f},
                 mat);
        };
        strip(-9.45f, 9.45f, 0, 0.28f, M_ROAD);
        for (int q = -1; q <= 1; q += 2) {
            strip(std::min(q * 9.45f, q * 9.95f), std::max(q * 9.45f, q * 9.95f), 0.32f, 0.6f, M_CONCRETE);
            strip(std::min(q * 9.95f, q * 13.25f), std::max(q * 9.95f, q * 13.25f), 0.24f, 0.3f, M_SIDEWALK);
            strip(std::min(q * 13.25f, q * 13.5f), std::max(q * 13.25f, q * 13.5f), 0.34f, 1.05f, M_STEEL); // fascia
            for (float x : {2.4f, 5.6f, 8.8f, 12.0f})
                strip(q * x - 0.14f, q * x + 0.14f, -0.28f, 0.75f, M_STEEL); // stringers
            float X = q * kHalf, ta = za - 0.75f, tb = zb - 0.75f, ba = ta - 7.62f, bb = tb - 7.62f;
            beam(m, {X, a, ta}, {X, b, tb}, 0.62f, 0.92f, M_STEEL);
            beam(m, {X, a, ba}, {X, b, bb}, 0.62f, 0.92f, M_STEEL);
            beam(m, {X, a, ta}, {X, a, ba}, 0.42f, 0.50f, M_STEEL, {0, 1, 0});
            if (i & 1)
                beam(m, {X, a, ta}, {X, b, bb}, 0.45f, 0.60f, M_STEEL);
            else
                beam(m, {X, a, ba}, {X, b, tb}, 0.45f, 0.60f, M_STEEL);
            for (float z : {ta, ba})
                obox(m, {X, a, z}, {0.34f, 0, 0}, {0, 0.85f, 0}, {0, 0, 0.75f}, M_STEEL); // gussets
            // outer railing with pickets, inner traffic rail
            float xr = q * 13.32f;
            for (float h : {0.42f, 1.46f}) beam(m, {xr, a, za + h}, {xr, b, zb + h}, 0.09f, 0.09f, M_STEEL);
            for (int k = 0; k < 2; k++) {
                float y = mix(a, b, k * 0.5f), z = mix(za, zb, k * 0.5f);
                box(m, {xr - 0.08f, y - 0.08f, z + 0.2f}, {xr + 0.08f, y + 0.08f, z + 1.56f}, M_STEEL);
            }
            for (int k = 1; k < 48; k++) {
                float y = mix(a, b, k / 48.0f), z = mix(za, zb, k / 48.0f);
                m.quad({xr, y - 0.02f, z + 0.42f}, {xr, y + 0.02f, z + 0.42f}, {xr, y + 0.02f, z + 1.46f},
                       {xr, y - 0.02f, z + 1.46f}, M_STEEL);
            }
            float xt = q * 9.7f;
            for (float h : {0.62f, 1.02f}) beam(m, {xt, a, za + h}, {xt, b, zb + h}, 0.10f, 0.14f, M_STEEL);
            for (int k = 0; k < 3; k++) {
                float y = mix(a, b, k / 3.0f), z = mix(za, zb, k / 3.0f);
                box(m, {xt - 0.06f, y - 0.06f, z + 0.3f}, {xt + 0.06f, y + 0.06f, z + 1.08f}, M_STEEL);
            }
        }
        // floor beam (trussed) and lower lateral bracing
        float zt = za - 0.95f, zl = za - 8.35f;
        beam(m, {-kHalf, a, zt}, {kHalf, a, zt}, 0.42f, 0.5f, M_STEEL);
        beam(m, {-kHalf, a, zt - 2.3f}, {kHalf, a, zt - 2.3f}, 0.42f, 0.42f, M_STEEL);
        beam(m, {-kHalf, a, zl}, {kHalf, a, zl}, 0.42f, 0.5f, M_STEEL);
        for (int k = 0; k < 8; k++) {
            float xa = -kHalf + 2 * kHalf * k / 8, xb = -kHalf + 2 * kHalf * (k + 1) / 8;
            beam(m, {xa, a, k & 1 ? zt : zt - 2.3f}, {xb, a, k & 1 ? zt - 2.3f : zt}, 0.2f, 0.25f, M_STEEL);
        }
        if (i & 1) {
            beam(m, {-kHalf, a, zl}, {0, b, zb - 8.35f}, 0.36f, 0.4f, M_STEEL);
            beam(m, {kHalf, a, zl}, {0, b, zb - 8.35f}, 0.36f, 0.4f, M_STEEL);
        } else {
            beam(m, {0, a, zl}, {-kHalf, b, zb - 8.35f}, 0.36f, 0.4f, M_STEEL);
            beam(m, {0, a, zl}, {kHalf, b, zb - 8.35f}, 0.36f, 0.4f, M_STEEL);
        }
        strip(-1.75f, -1.40f, 0.82f, 0.82f, M_CONCRETE); // movable median barrier
    }
    // light standards, staggered on both sides
    int k = 0;
    for (float y = y0 + 12; y < y1; y += 22.86f, k++) {
        int q = k & 1 ? 1 : -1;
        float x = q * 10.15f, z = road_z(y) + 0.24f;
        if (std::fabs(y) < 12 || std::fabs(y + kSpan) < 12) continue;
        box(m, {x - 0.26f, y - 0.26f, z}, {x + 0.26f, y + 0.26f, z + 1.1f}, M_STEEL);
        beam(m, {x, y, z + 1}, {x, y, z + 8.6f}, 0.24f, 0.24f, M_STEEL, {0, 1, 0});
        beam(m, {x, y, z + 8.5f}, {x - q * 1.9f, y, z + 9.1f}, 0.16f, 0.2f, M_STEEL);
        beam(m, {x, y, z + 7.4f}, {x - q * 1.2f, y, z + 8.8f}, 0.1f, 0.1f, M_STEEL);
        box(m, {x - q * 2.1f - 0.38f, y - 0.24f, z + 8.55f}, {x - q * 2.1f + 0.38f, y + 0.24f, z + 9.25f}, M_LAMP);
        box(m, {x - q * 2.1f - 0.46f, y - 0.32f, z + 9.25f}, {x - q * 2.1f + 0.46f, y + 0.32f, z + 9.4f}, M_STEEL);
    }
}

// ---- cables ---------------------------------------------------------------------------------------
static void cables(Mesh& m) {
    for (int q = -1; q <= 1; q += 2) {
        float X = q * kHalf;
        std::vector<V3> p;
        auto rope = [&](float y0, float y1, int n, float dx, float dz, float r, int sides) {
            p.clear();
            for (int i = 0; i <= n; i++) {
                float y = mix(y0, y1, float(i) / n);
                p.push_back({X + dx, y, cable_z(y) + dz});
            }
            tube(m, p, r, sides, M_CABLE);
        };
        rope(kSide, 0, 48, 0, 0, 0.46f, 20);
        rope(0, -kSpan, 168, 0, 0, 0.46f, 20);
        rope(-kSpan, -kSpan - kSide, 48, 0, 0, 0.46f, 20);
        for (int s = -1; s <= 1; s += 2) {
            rope(kSide, 5, 44, s * 0.55f, 1.35f, 0.016f, 4);
            rope(-5, -kSpan + 5, 168, s * 0.55f, 1.35f, 0.016f, 4);
            rope(-kSpan - 5, -kSpan - kSide, 44, s * 0.55f, 1.35f, 0.016f, 4);
        }
        for (int i = -23; i < 84 + 23; i++) {
            float y = -i * 15.24f - 0.02f;
            if (i == 0 || i == 84) continue;
            if (y > kSide - 10 || y < -kSpan - kSide + 10) continue;
            float zc = cable_z(y), zt = road_z(y) - 0.4f, sl = cable_z(y + 0.7f) - cable_z(y - 0.7f);
            if (zc - zt < 1.0f) continue;
            tube(m, {{X, y - 0.65f, zc - sl * 0.46f}, {X, y + 0.65f, zc + sl * 0.46f}}, 0.56f, 16,
                 M_STEEL); // cable band
            for (int s = -1; s <= 1; s += 2) {
                beam(m, {X + s * 0.45f, y, zc}, {X + s * 0.55f, y, zc + 1.38f}, 0.05f, 0.05f, M_STEEL, {0, 1, 0});
                for (int e = -1; e <= 1; e += 2)
                    tube(m, {{X + s * 0.42f, y + e * 0.20f, zt}, {X + s * 0.50f, y + e * 0.20f, zc}}, 0.036f, 6,
                         M_CABLE);
            } // four 68 mm ropes
            obox(m, {X, y, zt + 0.2f}, {0.62f, 0, 0}, {0, 0.42f, 0}, {0, 0, 0.45f}, M_STEEL);
            if (zc - zt > 45)
                for (float f : {0.5f})
                    obox(m, {X, y, mix(zt, zc, f)}, {0.52f, 0, 0}, {0, 0.26f, 0}, {0, 0, 0.10f},
                         M_STEEL); // rope separators
        }
    }
}

// ---- approaches: pylons, Fort Point arch, viaducts -------------------------------------------------
static void pylon(Mesh& m, float y0, float zb, float hy) {
    float zr = road_z(y0);
    for (int q = -1; q <= 1; q += 2) {
        float cx = q * (kHalf + 0.6f);
        box(m, {cx - 5.0f, y0 - hy, zb}, {cx + 5.0f, y0 + hy, zr - 9}, M_CONCRETE);
        box(m, {cx - 4.2f, y0 - hy + 0.9f, zr - 9}, {cx + 4.2f, y0 + hy - 0.9f, zr + 7}, M_CONCRETE);
        box(m, {cx - 3.5f, y0 - hy + 1.8f, zr + 7}, {cx + 3.5f, y0 + hy - 1.8f, zr + 9.6f}, M_CONCRETE);
        box(m, {cx - 2.6f, y0 - hy + 2.9f, zr + 9.6f}, {cx + 2.6f, y0 + hy - 2.9f, zr + 11.2f}, M_CONCRETE);
        for (int k = -2; k <= 2; k++)
            for (int s = -1; s <= 1; s += 2)
                box(m, {std::min(cx + s * 4.2f, cx + s * 4.6f), y0 + k * hy * 0.3f - 0.45f, zr - 7},
                    {std::max(cx + s * 4.2f, cx + s * 4.6f), y0 + k * hy * 0.3f + 0.45f, zr + 6}, M_CONCRETE);
    }
    box(m, {-9.5f, y0 - hy + 1.5f, zb}, {9.5f, y0 + hy - 1.5f, zr - 10.5f}, M_CONCRETE);
}
static void approaches(Mesh& m) {
    pylon(m, kSide + 8, 15, 7);
    pylon(m, kSide + 66, 15, 6);
    const float ys = -kSpan - kSide;
    pylon(m, ys - 9, -3, 8);
    pylon(m, ys - 124, 2, 8);
    // viaduct decks
    auto viaduct = [&](float a, float b, float zg) {
        int n = std::max(1, int(std::fabs(b - a) / 7.6f));
        for (int i = 0; i < n; i++) {
            float u = mix(a, b, float(i) / n), v = mix(a, b, float(i + 1) / n), zu = road_z(u), zv = road_z(v);
            V3 al{0, (v - u) * 0.5f, (zv - zu) * 0.5f};
            V3 c{0, (u + v) * 0.5f, (zu + zv) * 0.5f};
            obox(m, c + V3{0, 0, -0.14f}, {9.45f, 0, 0}, al, {0, 0, 0.14f}, M_ROAD);
            for (int q = -1; q <= 1; q += 2) {
                obox(m, c + V3{q * 11.6f, 0, 0.05f}, {2.1f, 0, 0}, al, {0, 0, 0.18f}, M_SIDEWALK);
                for (float h : {0.6f, 1.0f, 1.4f})
                    beam(m, {q * 13.4f, u, zu + h}, {q * 13.4f, v, zv + h}, 0.08f, 0.08f, M_STEEL);
                float X = q * 11.8f, ta = zu - 0.8f, tb = zv - 0.8f, d = 5.6f;
                beam(m, {X, u, ta}, {X, v, tb}, 0.5f, 0.7f, M_STEEL);
                beam(m, {X, u, ta - d}, {X, v, tb - d}, 0.5f, 0.7f, M_STEEL);
                beam(m, {X, u, ta}, {X, u, ta - d}, 0.35f, 0.4f, M_STEEL, {0, 1, 0});
                if (i & 1)
                    beam(m, {X, u, ta}, {X, v, tb - d}, 0.35f, 0.45f, M_STEEL);
                else
                    beam(m, {X, u, ta - d}, {X, v, tb}, 0.35f, 0.45f, M_STEEL);
            }
            beam(m, {-11.8f, u, zu - 1.2f}, {11.8f, u, zu - 1.2f}, 0.4f, 0.9f, M_STEEL);
            if (i % 5 == 4)
                for (int q = -1; q <= 1; q += 2) { // steel bents
                    beam(m, {q * 11.8f, u, zg}, {q * 11.8f, u, zu - 6}, 1.0f, 1.0f, M_STEEL, {0, 1, 0});
                    beam(m, {q * 11.8f, u, zg}, {-q * 11.8f, u, zu - 8}, 0.5f, 0.5f, M_STEEL);
                }
        }
    };
    viaduct(kSide, kSide + 330, 14);
    viaduct(ys, ys - 380, 8);
    // the arch that carries the approach over the old brick fort
    const float ya = ys - 17, yb = ys - 116, rise = 27;
    const int n = 14;
    for (int q = -1; q <= 1; q += 2) {
        float X = q * 11.8f;
        auto arch = [&](float t, float d) { return V3{X, mix(ya, yb, t), 24 + d + 4 * rise * t * (1 - t)}; };
        for (int i = 0; i < n; i++) {
            float t = float(i) / n, u = float(i + 1) / n;
            beam(m, arch(t, 0), arch(u, 0), 1.0f, 1.1f, M_STEEL);
            beam(m, arch(t, 5.5f), arch(u, 5.5f), 1.0f, 1.1f, M_STEEL);
            beam(m, arch(t, i & 1 ? 0 : 5.5f), arch(u, i & 1 ? 5.5f : 0), 0.5f, 0.6f, M_STEEL);
            beam(m, arch(t, 0), arch(t, 5.5f), 0.5f, 0.5f, M_STEEL, {0, 1, 0});
            V3 p = arch(t, 5.5f);
            beam(m, p, {X, p.y, road_z(p.y) - 6}, 0.7f, 0.7f, M_STEEL, {0, 1, 0});
            if (q > 0) {
                V3 a = arch(t, 0), b = arch(t, 5.5f);
                beam(m, a, {-X, a.y, a.z}, 0.5f, 0.5f, M_STEEL);
                beam(m, b, {-X, b.y, b.z}, 0.5f, 0.5f, M_STEEL);
            }
        }
    }
    // Fort Point itself: a hollow brick block
    float fy = ys - 62;
    box(m, {-22, fy - 38, 0}, {22, fy - 30, 14}, M_CONCRETE);
    box(m, {-22, fy + 30, 0}, {22, fy + 38, 14}, M_CONCRETE);
    box(m, {-26, fy - 38, 0}, {-18, fy + 38, 14}, M_CONCRETE);
    box(m, {18, fy - 38, 0}, {26, fy + 38, 14}, M_CONCRETE);
}

void build(Mesh& m) {
    tower(m, 0);
    tower(m, -kSpan);
    piers(m);
    deck(m);
    cables(m);
    approaches(m);
}
} // namespace bridge
