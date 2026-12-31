// plants.cpp - coastal scrub and grass on the headlands (instanced real geometry, no textures).
#include "scene_parts.hpp"
#include "../core/noise.h"
#include <cstdio>
using namespace geom;

// a coyote-brush-like shrub: domed, dense, twiggy; roughly 1 m radius
static Mesh shrub(gg_rng& r, int leaves, float leaf, float flat) {
    Mesh m;
    std::vector<V3> tips;
    int stems = 22;
    for (int i = 0; i < stems; i++) {
        float a = 2 * kPi * gg_rng_f(&r), e = std::acos(mix(0.12f, 1.0f, gg_rng_f(&r))),
              R = gg_rng_range(&r, 0.7f, 1.0f);
        V3 d{std::sin(e) * std::cos(a), std::sin(e) * std::sin(a), std::cos(e) * flat};
        V3 p1 = d * (R * 0.45f) + V3{0, 0, 0.08f}, p2 = d * R;
        tube(m, {{0, 0, -0.1f}, p1, p2}, 0.010f, 4, M_BARK);
        tips.push_back(p2);
        tips.push_back(p1 * 1.35f);
        for (int k = 0; k < 3; k++) {
            V3 q = p2 + V3{gg_rng_range(&r, -.35f, .35f), gg_rng_range(&r, -.35f, .35f), gg_rng_range(&r, -.2f, .25f)};
            if (q.z < 0.05f) q.z = 0.05f;
            tube(m, {p1, q}, 0.005f, 3, M_BARK);
            tips.push_back(q);
        }
    }
    for (int i = 0; i < leaves; i++) {
        V3 c = tips[gg_rng_u32(&r) % tips.size()],
           g{gg_rng_range(&r, -1, 1), gg_rng_range(&r, -1, 1), gg_rng_range(&r, -1, 1)};
        float l = length(g);
        if (l > 1) {
            i--;
            continue;
        }
        c += g * 0.21f;
        if (c.z < 0.01f) continue;
        V3 n = normalize(normalize(c + V3{0, 0, 0.3f}) +
                         V3{gg_rng_range(&r, -.9f, .9f), gg_rng_range(&r, -.9f, .9f), gg_rng_range(&r, -.5f, .9f)});
        Frame f(n);
        float a = 2 * kPi * gg_rng_f(&r), s = leaf * gg_rng_range(&r, 0.7f, 1.35f);
        V3 u = (f.t * std::cos(a) + f.b * std::sin(a)) * s, v = cross(n, u) * 0.42f;
        uint32_t b = m.vert(c - u);
        m.vert(c - v + n * (s * 0.12f));
        m.vert(c + u);
        m.vert(c + v + n * (s * 0.12f));
        m.tri(b, b + 1, b + 2, M_LEAF);
        m.tri(b, b + 2, b + 3, M_LEAF);
    }
    return m;
}
// matted short grass and dead thatch that covers the soil between the tufts
static Mesh turf(gg_rng& r) {
    Mesh m;
    for (int i = 0; i < 420; i++) {
        float a = 2 * kPi * gg_rng_f(&r), q = 0.5f * std::sqrt(gg_rng_f(&r)), b = 2 * kPi * gg_rng_f(&r),
              h = gg_rng_range(&r, 0.05f, 0.19f), w = gg_rng_range(&r, 0.0022f, 0.0045f),
              up = gg_rng_f(&r) < 0.45f ? 0.12f : gg_rng_range(&r, 0.45f, 1.0f);
        V3 o{q * std::cos(a), q * std::sin(a), up < 0.2f ? 0.012f : -0.01f}, d{std::cos(b), std::sin(b), 0},
            s{-d.y * w, d.x * w, 0}, p1 = o + d * (h * 0.35f) + V3{0, 0, h * up * 0.75f},
                                     p2 = o + d * (h * 0.95f) + V3{0, 0, h * up},
                                     n = normalize(V3{-d.x * 0.4f, -d.y * 0.4f, 1});
        uint32_t v = m.vert(o - s, n);
        m.vert(o + s, n);
        m.vert(p1 - s * 0.8f, n);
        m.vert(p1 + s * 0.8f, n);
        m.vert(p2, n);
        m.tri(v, v + 1, v + 3, M_GRASS);
        m.tri(v, v + 3, v + 2, M_GRASS);
        m.tri(v + 2, v + 3, v + 4, M_GRASS);
    }
    return m;
}
static Mesh tuft(gg_rng& r, int blades, float spread, bool seed_heads) {
    Mesh m;
    for (int i = 0; i < blades; i++) {
        float a = 2 * kPi * gg_rng_f(&r), q = spread * std::sqrt(gg_rng_f(&r)), h = gg_rng_range(&r, 0.45f, 1.0f),
              lean = gg_rng_range(&r, 0.05f, 0.75f), b = a + gg_rng_range(&r, -1.2f, 1.2f),
              wd = gg_rng_range(&r, 0.0035f, 0.0075f);
        V3 o{q * std::cos(a), q * std::sin(a), -0.03f}, d{std::cos(b), std::sin(b), 0}, s{-d.y, d.x, 0};
        uint32_t prev = 0;
        const int seg = 5;
        for (int k = 0; k <= seg; k++) {
            float t = float(k) / seg;
            V3 p = o + d * (lean * h * t * t * 0.8f) + V3{0, 0, h * (t - 0.32f * lean * t * t)},
               n = normalize(V3{-d.x, -d.y, 0.6f + lean});
            float w = wd * (1 - t * t * 0.9f);
            uint32_t v = m.vert(p - s * w, n);
            m.vert(p + s * w, n);
            if (k) {
                m.tri(prev, prev + 1, v + 1, M_GRASS);
                m.tri(prev, v + 1, v, M_GRASS);
            }
            prev = v;
            if (k == seg && seed_heads && i % 3 == 0)
                for (int e = 0; e < 5; e++) {
                    V3 c = p + V3{gg_rng_range(&r, -.012f, .012f), gg_rng_range(&r, -.012f, .012f), -0.014f * e};
                    Frame f(normalize({gg_rng_range(&r, -1, 1), gg_rng_range(&r, -1, 1), .3f}));
                    uint32_t x = m.vert(c - f.t * 0.006f);
                    m.vert(c + f.t * 0.006f);
                    m.vert(c + V3{0, 0, 0.03f});
                    m.tri(x, x + 1, x + 2, M_GRASS);
                }
        }
    }
    return m;
}

void scatter_headland_plants(Scene& s, const Terrain& t, const ViewWedge& w, float quality) {
    gg_rng r;
    gg_rng_seed(&r, 4242);
    uint32_t hi[5], lo[3], gr[6];
    for (auto& p : hi) p = s.add_proto(shrub(r, 9000, 0.020f, gg_rng_range(&r, 0.62f, 0.9f)));
    for (auto& p : lo) p = s.add_proto(shrub(r, 1500, 0.055f, 0.75f));
    for (int i = 0; i < 6; i++) gr[i] = s.add_proto(tuft(r, i < 4 ? 70 : 38, i < 4 ? 0.16f : 0.08f, i & 1));
    uint32_t tf[4];
    for (auto& p : tf) p = s.add_proto(turf(r));
    size_t ns = 0, ng = 0, nt = 0;
    auto scrub = [](float x, float y) {
        return gg_fbm2(x * 0.021f, y * 0.021f, 5) + 0.35f * gg_fbm2(x * 0.11f + 9, y * 0.11f, 3);
    };
    for (float y = -120; y < w.cam.y + 60; y += 1.25f)
        for (float x = -1690; x < 420; x += 1.25f) {
            float px = x + gg_rng_range(&r, -.6f, .6f), py = y + gg_rng_range(&r, -.6f, .6f), u = gg_rng_f(&r),
                  v = gg_rng_f(&r);
            uint32_t sd = gg_rng_u32(&r);
            if (!w.contains(px, py, 6)) continue;
            float d = std::hypot(px - w.cam.x, py - w.cam.y);
            if (d < 3.2f) continue;
            float p = smoothstep(-0.10f, 0.22f, scrub(px, py)) * 0.62f + 0.012f;
            if (d > 400) p *= 0.6f;
            if (u > p) continue;
            float z = t.height(px, py);
            if (z < 4) continue;
            V3 n = t.normal(px, py, 1.2f);
            if (n.z < 0.62f && v > 0.18f) continue;
            if (n.z < 0.45f) continue;
            float size = mix(0.45f, 1.5f, v * v) * (d < 14 ? 0.55f : 1) * (d > 400 ? 1.35f : 1);
            s.place(d < 120 * quality ? hi[sd % 5] : lo[sd % 3], {px, py, z - 0.06f}, v * 50, n + V3{0, 0, 1.2f}, size,
                    sd, 0.75f + 0.5f * u / std::max(p, 0.01f));
            ns++;
        }
    float R = 95 * std::min(1.0f, quality + 0.2f);
    for (float ring = 0; ring < R; ring += 0.5f) { // density falls off with distance
        float dens = ring < 14 ? 20.0f : ring < 35 ? 13.0f : ring < 60 ? 7.0f : 3.5f;
        int n = int(2 * w.half * 1.15f * ring * 0.5f * dens * std::min(1.0f, quality));
        for (int i = 0; i < n; i++) {
            float a = w.az + w.half * 1.15f * gg_rng_range(&r, -1, 1), q = ring + 0.5f * gg_rng_f(&r),
                  x = w.cam.x + q * std::cos(a), y = w.cam.y + q * std::sin(a), u = gg_rng_f(&r);
            uint32_t sd = gg_rng_u32(&r);
            if (q < 1.0f) continue;
            float k = scrub(x, y);
            if (u < smoothstep(0.0f, 0.3f, k) * 0.7f) continue;
            float z = t.height(x, y);
            V3 nn = t.normal(x, y, 0.8f);
            if (nn.z < 0.55f) continue;
            float bare = gg_fbm2(x * 0.5f, y * 0.5f, 3);
            if (bare < -0.27f) continue;
            float h = mix(0.22f, 0.62f, u * u) * (0.75f + 0.5f * sat(gg_noise2(x * 0.15f, y * 0.15f) + 0.5f)) *
                      (ring > 35 ? 1.25f : 1);
            s.place(gr[sd % 6], {x, y, z}, u * 90, nn + V3{0.25f, 0.05f, 1.6f}, h * 1.25f, sd);
            ng++;
        }
    }
    for (float ring = 1.2f; ring < 70 * std::min(1.0f, quality + 0.2f); ring += 0.4f) {
        float dens = ring < 20 ? 7.0f : ring < 40 ? 4.5f : 2.6f;
        int n = int(2 * w.half * 1.15f * ring * 0.4f * dens * std::min(1.0f, quality));
        for (int i = 0; i < n; i++) {
            float a = w.az + w.half * 1.15f * gg_rng_range(&r, -1, 1), q = ring + 0.4f * gg_rng_f(&r),
                  x = w.cam.x + q * std::cos(a), y = w.cam.y + q * std::sin(a), u = gg_rng_f(&r);
            uint32_t sd = gg_rng_u32(&r);
            V3 nn = t.normal(x, y, 0.6f);
            if (nn.z < 0.6f || gg_fbm2(x * 0.5f, y * 0.5f, 3) < -0.30f + 0.12f * u) continue;
            s.place(tf[sd % 4], {x, y, t.height(x, y)}, u * 70, nn, mix(0.8f, 1.35f, u), sd);
            nt++;
        }
    }
    std::printf("  headland: %zu shrubs, %zu grass tufts, %zu turf patches\n", ns, ng, nt);
}
