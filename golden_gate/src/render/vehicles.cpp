// vehicles.cpp - evening traffic on the deck and a few boats on the bay.
#include "scene_parts.hpp"
using namespace geom;

struct Station {
    float x, w, zs, ws, zt, wt;
}; // half width at the waist, shoulder height/half width, top height/half width
static void wheel(Mesh& m, float x, float y, float r) {
    const int n = 14;
    float w = 0.11f;
    for (int s = -1; s <= 1; s += 2) {
        uint32_t c = m.vert({x, y + s * w, r});
        for (int k = 0; k < n; k++) {
            float a = 2 * kPi * k / n;
            m.vert({x + r * std::cos(a), y + s * w, r + r * std::sin(a)});
        }
        for (int k = 0; k < n; k++) m.tri(c, c + 1 + k, c + 1 + (k + 1) % n, M_RUBBER);
    }
    for (int k = 0; k < n; k++) {
        float a = 2 * kPi * k / n, b = 2 * kPi * (k + 1) / n;
        m.quad({x + r * std::cos(a), y - w, r + r * std::sin(a)}, {x + r * std::cos(b), y - w, r + r * std::sin(b)},
               {x + r * std::cos(b), y + w, r + r * std::sin(b)}, {x + r * std::cos(a), y + w, r + r * std::sin(a)},
               M_RUBBER);
    }
}
static Mesh car(const std::vector<Station>& st, float base, float wb0, float wb1, float wr) {
    Mesh m;
    const int N = 6;
    auto ring = [&](const Station& s, int k, int q) { // bottom, sill, waist, shoulder, top edge, top centre
        const float y[N] = {s.w * 0.9f, s.w, s.w, s.ws, s.wt, 0},
                    z[N] = {base, base + 0.12f, mix(base, s.zs, 0.62f), s.zs, s.zt, s.zt + 0.03f};
        return V3{s.x, q * y[k], z[k]};
    };
    for (size_t i = 0; i + 1 < st.size(); i++)
        for (int q = -1; q <= 1; q += 2)
            for (int k = 0; k + 1 < N; k++) {
                const Station &a = st[i], &b = st[i + 1];
                bool cab = (a.zt - a.zs > 0.2f) || (b.zt - b.zs > 0.2f), sloped = std::fabs(a.zt - b.zt) > 0.2f;
                uint16_t mt = cab && (k == 3 || (k == 4 && sloped)) ? M_CARGLASS : M_CARPAINT;
                m.quad(ring(a, k, q), ring(b, k, q), ring(b, k + 1, q), ring(a, k + 1, q), mt);
            }
    for (size_t e : {size_t(0), st.size() - 1})
        for (int q = -1; q <= 1; q += 2)
            for (int k = 0; k + 1 < N; k++) {
                V3 a = ring(st[e], k, q), b = ring(st[e], k + 1, q);
                m.quad(a, b, {a.x, 0, b.z}, {a.x, 0, a.z}, M_CARPAINT);
            }
    const Station &r = st.front(), &f = st.back();
    for (int q = -1; q <= 1; q += 2) {
        box(m, {f.x - 0.05f, q * f.w * 0.72f - 0.17f, f.zs - 0.20f},
            {f.x + 0.03f, q * f.w * 0.72f + 0.17f, f.zs - 0.06f}, M_HEADLIGHT);
        box(m, {r.x - 0.03f, q * r.w * 0.75f - 0.18f, r.zs - 0.24f},
            {r.x + 0.05f, q * r.w * 0.75f + 0.18f, r.zs - 0.08f}, M_TAILLIGHT);
        for (float x : {wb0, wb1}) wheel(m, x, q * (r.w * 0.93f), wr);
    }
    return m;
}
void place_traffic(Scene& s, uint32_t seed) {
    uint32_t p[5];
    p[0] = s.add_proto(car({{-2.3f, .78f, .92f, .74f, .95f, .70f},
                            {-1.75f, .88f, 1.0f, .84f, 1.05f, .78f},
                            {-1.05f, .90f, 1.0f, .86f, 1.40f, .62f},
                            {0.15f, .90f, .98f, .86f, 1.45f, .64f},
                            {0.95f, .90f, .94f, .85f, .99f, .76f},
                            {1.9f, .87f, .82f, .80f, .86f, .70f},
                            {2.3f, .76f, .70f, .70f, .72f, .6f}},
                           .22f, -1.4f, 1.4f, .33f)); // saloon
    p[1] = s.add_proto(car({{-2.25f, .84f, 1.05f, .80f, 1.10f, .76f},
                            {-2.05f, .92f, 1.08f, .89f, 1.62f, .70f},
                            {0.2f, .94f, 1.05f, .90f, 1.72f, .70f},
                            {1.0f, .93f, 1.03f, .88f, 1.08f, .78f},
                            {2.05f, .90f, .94f, .84f, .98f, .74f},
                            {2.35f, .82f, .80f, .76f, .82f, .66f}},
                           .28f, -1.4f, 1.45f, .37f)); // SUV
    p[2] = s.add_proto(car({{-2.05f, .80f, .95f, .76f, 1.0f, .72f},
                            {-1.75f, .86f, .98f, .83f, 1.40f, .62f},
                            {0.1f, .88f, .96f, .84f, 1.50f, .64f},
                            {0.95f, .87f, .95f, .83f, 1.0f, .74f},
                            {1.75f, .84f, .84f, .78f, .88f, .68f},
                            {2.0f, .76f, .72f, .7f, .74f, .6f}},
                           .22f, -1.25f, 1.25f, .32f)); // hatchback
    p[3] = s.add_proto(car({{-2.6f, .92f, 1.15f, .92f, 2.25f, .84f},
                            {1.2f, .95f, 1.15f, .92f, 2.3f, .84f},
                            {1.95f, .94f, 1.12f, .9f, 1.2f, .8f},
                            {2.65f, .88f, 1.0f, .84f, 1.05f, .74f}},
                           .30f, -1.6f, 1.7f, .36f)); // van
    p[4] = s.add_proto(car({{-6.0f, 1.24f, 1.5f, 1.24f, 3.05f, 1.2f},
                            {5.8f, 1.26f, 1.5f, 1.25f, 3.1f, 1.2f},
                            {6.0f, 1.22f, 1.4f, 1.22f, 2.95f, 1.1f}},
                           .35f, -3.6f, 3.9f, .5f)); // coach
    gg_rng r;
    gg_rng_seed(&r, seed);
    const float lanes[5] = {-7.95f, -4.95f, 0.55f, 3.75f,
                            7.35f}; // southbound carries two lanes this evening, northbound three
    for (int l = 0; l < 5; l++) {
        bool south = l < 2;
        float y = -2150 + 40 * gg_rng_f(&r);
        while (y < 640) {
            float u = gg_rng_f(&r);
            int k = u < 0.42f ? 0 : u < 0.72f ? 1 : u < 0.9f ? 2 : u < 0.975f ? 3 : 4;
            float x = lanes[l] + (l == 4 ? 0.5f : 0) + gg_rng_range(&r, -.2f, .2f),
                  g = (bridge::road_z(y + 1) - bridge::road_z(y - 1)) * 0.5f;
            s.place(p[k], {x, y, bridge::road_z(y) + 0.02f}, (south ? -0.5f : 0.5f) * kPi, {0, -g, 1}, 1,
                    gg_rng_u32(&r));
            y += (k == 4 ? 16 : 8) + 14 + 58 * std::pow(gg_rng_f(&r), 1.6f);
        }
    }
}

static Mesh sailboat() {
    Mesh m;
    const int N = 12;
    auto hull = [&](int i, int k, int q) {
        float t = float(i) / N,
              b = 1.65f * std::pow(std::sin(kPi * (0.12f + 0.88f * (1 - t)) * 0.5f + 0.0f), 0.8f) *
                  std::sqrt(1 - t * t * t * t * 0.999f),
              x = -5 + 10.6f * t;
        const float w[4] = {0.05f, 0.7f, 1, 0.98f}, z[4] = {-0.6f, -0.1f, 0.6f, 1.1f};
        return V3{x, q * b * w[k], z[k] + 0.35f * t * t};
    };
    for (int i = 0; i < N; i++)
        for (int q = -1; q <= 1; q += 2) {
            for (int k = 0; k < 3; k++)
                m.quad(hull(i, k, q), hull(i + 1, k, q), hull(i + 1, k + 1, q), hull(i, k + 1, q), M_WHITEPAINT);
            V3 a = hull(i, 3, q), b = hull(i + 1, 3, q);
            m.quad(a, b, {b.x, 0, b.z}, {a.x, 0, a.z}, M_WHITEPAINT);
        }
    m.quad(hull(0, 0, -1), hull(0, 0, 1), hull(0, 3, 1), hull(0, 3, -1), M_WHITEPAINT);
    box(m, {-1.8f, -0.8f, 1.1f}, {2.0f, 0.8f, 1.65f}, M_WHITEPAINT);
    tube(m, {{1.2f, 0, 1}, {1.2f, 0, 15.6f}}, 0.09f, 6, M_SUTRO);
    tube(m, {{1.2f, 0, 2.3f}, {-4.2f, 0.9f, 2.35f}}, 0.07f, 6, M_SUTRO);
    auto sail = [&](V3 tack, V3 clew, V3 head, float belly) {
        const int R = 12, C = 6;
        uint32_t b = uint32_t(m.verts.size());
        for (int i = 0; i <= R; i++)
            for (int j = 0; j <= C; j++) {
                float t = float(i) / R, u = float(j) / C;
                V3 p = mix(mix(tack, clew, u), head, t);
                p.y += belly * std::sin(kPi * u) * (1 - t) * 1.0f + 0.1f * u * t;
                p.x -= 0.9f * u * std::sin(kPi * t) * 0.6f;
                m.vert(p);
            }
        for (int i = 0; i < R; i++)
            for (int j = 0; j < C; j++) {
                uint32_t a = b + i * (C + 1) + j;
                m.tri(a, a + 1, a + C + 2, M_SAIL);
                m.tri(a, a + C + 2, a + C + 1, M_SAIL);
            }
    };
    sail({1.1f, 0, 2.5f}, {-4.1f, 0.95f, 2.5f}, {1.1f, 0.05f, 15.3f}, 0.9f);
    sail({5.4f, 0, 1.6f}, {0.6f, 1.2f, 2.1f}, {1.3f, 0, 13.8f}, 1.0f);
    return m;
}
static Mesh cargo_ship() { // 260 m container ship, bow towards +x
    Mesh m;
    const float L = 260, B = 18.5f, D = 13;
    const int N = 26;
    auto hull = [&](int i, int k, int q) {
        float t = float(i) / N, bow = smoothstep(0.80f, 1.0f, t), st = smoothstep(0.10f, 0.0f, t),
              w = B * (1 - bow * (k == 3 ? 0.80f : 0.99f)) * (1 - st * (k == 3 ? 0.08f : 0.45f));
        const float z[4] = {-6, 0.5f, 6, D};
        return V3{-L / 2 + L * t + (k == 3 ? 7 * bow : 0), q * w * (k == 0 ? 0.92f : 1), z[k] + (k == 3 ? 4 * bow : 0)};
    };
    for (int i = 0; i < N; i++)
        for (int q = -1; q <= 1; q += 2) {
            for (int k = 0; k < 3; k++)
                m.quad(hull(i, k, q), hull(i + 1, k, q), hull(i + 1, k + 1, q), hull(i, k + 1, q), M_HULL);
            V3 a = hull(i, 3, q), b = hull(i + 1, 3, q);
            m.quad(a, b, {b.x, 0, b.z}, {a.x, 0, a.z}, M_CONCRETE);
        }
    m.quad(hull(0, 0, -1), hull(0, 0, 1), hull(0, 3, 1), hull(0, 3, -1), M_HULL);
    gg_rng r;
    gg_rng_seed(&r, 5);
    uint32_t id = 1;
    for (int bay = 0; bay < 17; bay++) {
        float x = -L / 2 + 14 + bay * 13.4f;
        if (bay == 4 || bay == 5) {
            if (bay == 4) {
                box(m, {x - 3, -B * 0.96f, D}, {x + 11, B * 0.96f, D + 25}, M_WHITEPAINT);
                box(m, {x - 1, -B * 1.15f, D + 25}, {x + 8, B * 1.15f, D + 28.5f}, M_WHITEPAINT);
                box(m, {x + 8, -B * 1.1f, D + 26}, {x + 8.1f, B * 1.1f, D + 27.6f}, M_CARGLASS);
                box(m, {x - 12, -4, D}, {x - 5, 4, D + 27}, M_HULL);
                tube(m, {{x + 3, 0, D + 28}, {x + 3, 0, D + 40}}, 0.4f, 6, M_WHITEPAINT);
            }
            continue;
        }
        int nr = bay > 14 ? 9 : 14, tiers = 4 + int(gg_rng_u32(&r) % 4);
        for (int c = 0; c < nr; c++) {
            int h = std::max(2, tiers - int(gg_rng_u32(&r) % 5 == 0) - int(gg_rng_u32(&r) % 7 == 0));
            for (int k = 0; k < h; k++) {
                float y = (c - (nr - 1) * 0.5f) * 2.55f, z = D + 1.2f + k * 2.65f;
                box(m, {x - 6.05f, y - 1.21f, z}, {x + 6.05f, y + 1.21f, z + 2.59f}, M_CONTAINER, gg_hash32(id++ * 31));
            }
        }
    }
    return m;
}
void place_vessels(Scene& s, std::vector<Wake>& wakes) {
    uint32_t sail = s.add_proto(sailboat()), ship = s.add_proto(cargo_ship());
    struct B {
        float x, y, yaw, heel, sc;
    };
    const B b[] = {{330, -560, 2.6f, 0.22f, 1.1f},   {520, -930, 2.35f, 0.2f, 1.25f},  {760, -640, -0.7f, -0.2f, 1.0f},
                   {1180, -1080, 2.5f, 0.22f, 1.2f}, {980, -1500, -0.5f, -0.2f, 1.1f}, {1750, -1450, 2.4f, 0.2f, 1.2f},
                   {-520, -640, 0.3f, -0.18f, 1.1f}, {2300, -1250, -0.8f, -0.2f, 1.2f}};
    for (auto& k : b) {
        V3 d{std::cos(k.yaw), std::sin(k.yaw), 0}, side{-d.y, d.x, 0};
        s.place(sail, {k.x, k.y, 0.05f}, k.yaw, V3{0, 0, 1} + side * k.heel, k.sc, 1);
        wakes.push_back({k.x, k.y, d.x, d.y, 150, 1.6f});
    }
    float yaw = kPi - 0.12f;
    V3 d{std::cos(yaw), std::sin(yaw), 0};
    s.place(ship, {905, -735, 0}, yaw, {0, 0, 1}, 1, 7);
    wakes.push_back({905, -735, d.x, d.y, 1500, 17});
}
