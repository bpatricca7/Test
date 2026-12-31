#include "materials.hpp"
#include "../core/noise.h"

static float h01(uint32_t s, uint32_t k) { return gg_u32_to_unit(gg_hash_combine(s, k)); }

static V3 bump(V3 p, V3 n, float amp, float freq, int oct) { // perturb a normal with the gradient of fbm
    const float e = 0.35f / freq;
    float c = gg_fbm3(p.x * freq, p.y * freq, p.z * freq, oct);
    V3 g{gg_fbm3((p.x + e) * freq, p.y * freq, p.z * freq, oct) - c,
         gg_fbm3(p.x * freq, (p.y + e) * freq, p.z * freq, oct) - c,
         gg_fbm3(p.x * freq, p.y * freq, (p.z + e) * freq, oct) - c};
    g = g * (amp / e);
    return normalize(n - (g - n * dot(g, n)));
}

// International Orange, weathered: sun-bleached in patches, streaked by salt and rain
static void steel(Surface& s) {
    V3 base{0.480f, 0.046f, 0.017f};
    const V3 p = s.p;
    float vert = 1 - std::fabs(s.ng.z), side = std::fabs(s.ng.x) > std::fabs(s.ng.y) ? p.y : p.x;
    float fade = gg_fbm3(p.x * 0.09f, p.y * 0.09f, p.z * 0.05f, 3),
          streak = gg_fbm2(side * 1.7f + 31, p.z * 0.045f, 3) * vert;
    V3 c = mix(base, {0.50f, 0.078f, 0.036f}, sat(0.30f + 1.1f * fade));
    c *= 1 + 0.55f * streak;
    uint32_t panel = gg_hash_combine(
        gg_hash_combine(uint32_t(int(std::floor(side / 2.134f)) + 9000), uint32_t(int(std::floor(p.z / 6.7f)) + 900)),
        uint32_t(s.ng.x > 0.5f) + 2 * uint32_t(s.ng.y > 0.5f)); // touched-up paint, plate by plate
    if (vert > 0.7f) {
        float t = h01(panel, 1);
        c *= 0.86f + 0.24f * t;
        if (t < 0.12f) c = mix(c, {0.40f, 0.030f, 0.012f}, 0.5f);
    }
    float zf = std::fabs(p.z / 3.35f - std::round(p.z / 3.35f)) * 3.35f,
          sf = std::fabs(side / 1.067f - std::round(side / 1.067f)) * 1.067f; // plate joints
    if (vert > 0.7f && p.z > 14 && (zf < 0.045f || sf < 0.030f)) c *= 0.62f;
    float rust = smoothstep(0.30f, 0.48f, gg_fbm3(p.x * 0.6f, p.y * 0.6f, p.z * 0.22f, 4));
    c = mix(c, {0.20f, 0.055f, 0.025f}, 0.35f * rust);
    if (s.ng.z < -0.5f) c *= 0.8f;
    s.albedo = c;
    s.alpha = 0.24f + 0.10f * fade;
    s.f0 = 0.045f;
    s.ns = bump(p, s.ns, 0.012f, 0.9f, 2);
}
static void concrete(Surface& s) {
    const V3 p = s.p;
    float n = gg_fbm3(p.x * 0.35f, p.y * 0.35f, p.z * 0.35f, 5), st = gg_fbm2((p.x + p.y) * 0.9f, p.z * 0.06f, 3);
    V3 c = V3{0.36f, 0.335f, 0.29f} * (1 + 0.45f * n + 0.4f * st);
    float wet = smoothstep(5.0f, 1.0f, p.z + 2 * n); // tide line
    c = mix(c, {0.055f, 0.055f, 0.040f}, wet * 0.85f);
    s.albedo = vmax(c, {0.02f, 0.02f, 0.02f});
    s.alpha = mix(0.6f, 0.2f, wet);
    s.f0 = 0.035f;
    s.ns = bump(p, s.ns, 0.03f, 1.6f, 3);
}
static void road(Surface& s) {
    const V3 p = s.p;
    float n = gg_fbm2(p.x * 1.3f, p.y * 0.05f, 4), g = gg_fbm2(p.x * 9, p.y * 9, 2);
    V3 c = V3{0.085f, 0.083f, 0.080f} * (1 + 0.5f * n + 0.35f * g);
    static const float lines[] = {-9.1f, -6.45f, -3.45f, 2.15f, 5.35f, 9.1f};
    if (s.ng.z > 0.5f)
        for (float L : lines) {
            bool edge = std::fabs(L) > 9;
            if (std::fabs(p.x - L) < 0.075f && (edge || std::fmod(p.y + 5000, 14.6f) < 4.2f) &&
                gg_noise2(p.x * 14, p.y * 14) > -0.45f)
                c = {0.62f, 0.60f, 0.54f};
        }
    s.albedo = c;
    s.alpha = 0.45f;
    s.f0 = 0.04f;
}
static void headland(Surface& s, float fp) {
    const V3 p = s.p;
    float slope = s.ns.z, n1 = gg_fbm2(p.x * 0.021f, p.y * 0.021f, 5), n2 = gg_fbm2(p.x * 0.5f, p.y * 0.5f, 3),
          n3 = fp < 0.3f ? gg_fbm2(p.x * 5, p.y * 5, 3) : 0;
    V3 dry = mix(V3{0.235f, 0.175f, 0.085f}, V3{0.33f, 0.25f, 0.125f}, sat(0.5f + n2)),
       green = mix(V3{0.075f, 0.085f, 0.030f}, V3{0.12f, 0.115f, 0.042f}, sat(0.5f + n2));
    V3 grass = mix(dry, green, smoothstep(-0.10f, 0.22f, n1 + 0.35f * gg_fbm2(p.x * 0.11f + 9, p.y * 0.11f, 3)));
    grass = mix(grass, V3{0.17f, 0.125f, 0.08f},
                0.55f * smoothstep(0.18f, 0.32f, -gg_fbm2(p.x * 0.5f, p.y * 0.5f, 3) + 0.2f * n3));
    // folded chert and greenstone cliffs, layered
    float layer = gg_fbm2((p.z * 0.9f + 0.35f * p.x + 0.2f * p.y) * 0.6f, n1 * 3 + p.x * 0.02f, 4),
          rn = gg_fbm3(p.x * 0.3f, p.y * 0.3f, p.z * 0.3f, 4);
    V3 rock = mix(V3{0.165f, 0.098f, 0.066f}, V3{0.25f, 0.195f, 0.145f}, sat(0.45f + 1.1f * layer));
    rock = mix(rock, V3{0.105f, 0.108f, 0.085f}, smoothstep(0.0f, 0.3f, rn));
    rock *= 1 + 0.6f * rn;
    float k = smoothstep(0.80f, 0.62f, slope + 0.22f * n2 + 0.15f * n1);
    V3 c = mix(grass, rock, k);
    float beach = smoothstep(4.5f, 2.0f, p.z + 1.5f * n2) * smoothstep(0.80f, 0.93f, slope);
    c = mix(c, {0.20f, 0.165f, 0.125f}, beach);
    float wet = smoothstep(3.2f, 0.8f, p.z + 1.5f * n2);
    c *= 1 - 0.62f * wet;
    s.albedo = c * (1 + 0.35f * n3);
    s.alpha = mix(0.8f, 0.25f, wet);
    s.f0 = 0.03f;
    if (fp < 1.2f) s.ns = bump(p, s.ns, mix(0.25f, 0.75f, k), fp < 0.15f ? 1.8f : 0.7f, 4);
}
static void city_ground(Surface& s, float fp) {
    const V3 p = s.p;
    float n = gg_fbm2(p.x * 0.01f, p.y * 0.01f, 5), m = gg_fbm2(p.x * 0.09f, p.y * 0.09f, 3);
    bool bluff = p.x < 900 && p.y > -4300;
    V3 park = mix(V3{0.055f, 0.070f, 0.028f}, V3{0.17f, 0.15f, 0.075f}, smoothstep(-0.15f, 0.25f, n + 0.3f * m)),
       street = V3{0.105f, 0.10f, 0.095f} * (1 + 0.5f * m);
    V3 c = bluff ? park : mix(street, park, smoothstep(0.02f, 0.22f, n));
    if (bluff) {
        float k = smoothstep(0.84f, 0.66f, s.ns.z + 0.2f * m);
        c = mix(c, V3{0.21f, 0.165f, 0.115f} * (1 + 0.8f * gg_fbm3(p.x * 0.1f, p.y * 0.1f, p.z * 0.35f, 4)), k);
    }
    c = mix(c, {0.33f, 0.28f, 0.21f}, smoothstep(3.2f, 1.6f, p.z) * smoothstep(0.85f, 0.97f, s.ns.z));
    c *= 1 - 0.55f * smoothstep(1.3f, 0.4f, p.z);
    s.albedo = c;
    s.alpha = 0.7f;
    s.f0 = 0.03f;
    if (fp < 3) s.ns = bump(p, s.ns, 0.35f, 0.22f, 4);
}

static void facade(Surface& s, const ObjInfo& o, bool curtain) {
    const V3 p = s.p;
    V3 n = normalize({s.ng.x, s.ng.y, 0});
    float u = -n.y * p.x + n.x * p.y, z = p.z - o.base;
    uint32_t sd = o.seed;
    static const V3 stucco[12] = {{.74f, .72f, .68f}, {.70f, .66f, .58f}, {.66f, .62f, .55f}, {.78f, .77f, .74f},
                                  {.62f, .53f, .40f}, {.55f, .50f, .44f}, {.68f, .58f, .50f}, {.46f, .50f, .52f},
                                  {.60f, .60f, .50f}, {.72f, .60f, .42f}, {.42f, .38f, .33f}, {.58f, .42f, .33f}};
    static const V3 tower[6] = {{.52f, .47f, .40f}, {.62f, .59f, .53f}, {.40f, .36f, .31f},
                                {.30f, .23f, .18f}, {.68f, .66f, .62f}, {.45f, .43f, .41f}};
    V3 c = o.style == 0 ? stucco[sd % 12] : tower[sd % 6];
    c *= 0.85f + 0.3f * h01(sd, 5);
    float fl = o.style == 0 ? 3.1f : 3.8f, bay = o.style == 0 ? 2.2f + 1.6f * h01(sd, 6) : 1.5f + 2.2f * h01(sd, 7);
    float a = u / bay, b = z / fl, fa = a - std::floor(a), fb = b - std::floor(b);
    uint32_t win =
        gg_hash_combine(gg_hash_combine(uint32_t(int(std::floor(a)) + 5000), uint32_t(int(std::floor(b)))), sd);
    float ww = curtain ? 0.94f : 0.34f + 0.35f * h01(sd, 8),
          wh = curtain ? (h01(sd, 9) < 0.5f ? 0.72f : 0.9f) : 0.42f + 0.2f * h01(sd, 10);
    bool ribbon = !curtain && o.style == 1 && h01(sd, 11) < 0.35f;
    bool glass = (std::fabs(fa - 0.5f) < ww * 0.5f || ribbon) && std::fabs(fb - 0.52f) < wh * 0.5f &&
                 z > (o.style ? 5.0f : 0.8f) && z < o.height - 1.2f;
    if (glass) {
        V3 tint = curtain ? mix(V3{0.030f, 0.045f, 0.055f}, V3{0.060f, 0.075f, 0.080f}, h01(sd, 12))
                          : V3{0.035f, 0.036f, 0.038f};
        float blind = h01(win, 3);
        s.albedo = blind < 0.22f ? V3{0.26f, 0.24f, 0.20f} : tint;
        s.f0 = curtain ? 0.09f + 0.10f * h01(sd, 13) : 0.05f;
        s.alpha = 0.035f;
        Frame f(s.ns);
        s.ns = normalize(f.to_world({0.018f * (h01(win, 1) - 0.5f), 0.018f * (h01(win, 2) - 0.5f), 1}));
    } else {
        s.albedo = curtain ? V3{0.17f, 0.18f, 0.185f} * (0.6f + h01(sd, 14))
                           : c * (0.93f + 0.2f * gg_noise2(u * 0.3f, z * 0.3f));
        s.alpha = curtain ? 0.3f : 0.65f;
        s.f0 = 0.04f;
    }
}
static void wetpaint(Surface& s, V3 c, float a) {
    s.albedo = c;
    s.alpha = a;
    s.f0 = 0.045f;
}

void Shader::operator()(const Ray& r, const Hit& h, float fp, Surface& s) const {
    const bool inst = h.inst != ~0u;
    const Mesh& m = inst ? *scene->protos[scene->instances[h.inst].mesh] : scene->world;
    const Tri& t = m.tris[h.prim];
    const Vertex &a = m.verts[t.v[0]], &b = m.verts[t.v[1]], &c = m.verts[t.v[2]];
    V3 ng = cross(b.p - a.p, c.p - a.p), ns = a.n * (1 - h.u - h.v) + b.n * h.u + c.n * h.v;
    V3 local = a.p * (1 - h.u - h.v) + b.p * h.u + c.p * h.v;
    uint32_t seed = 0;
    if (dot(ns, ns) < 1e-6f) ns = ng;
    if (inst) {
        const Instance& I = scene->instances[h.inst];
        seed = I.seed;
        auto up = [&](V3 n) {
            return V3{I.m[0][0] * n.x + I.m[1][0] * n.y + I.m[2][0] * n.z,
                      I.m[0][1] * n.x + I.m[1][1] * n.y + I.m[2][1] * n.z,
                      I.m[0][2] * n.x + I.m[1][2] * n.y + I.m[2][2] * n.z};
        };
        ng = up(ng);
        ns = up(ns);
        s.p = r.o + r.d * h.t;
    } else
        s.p = local;
    s.ng = normalize(ng);
    s.ns = normalize(ns);
    if (dot(s.ng, r.d) > 0) s.ng = -s.ng;
    if (dot(s.ns, s.ng) < 0) s.ns = -s.ns;
    const uint32_t mat = t.mat;
    const V3 p = s.p;
    switch (mat) {
    case M_STEEL:
        steel(s);
        break;
    case M_CABLE:
        steel(s);
        s.albedo *= 0.92f;
        s.alpha = 0.35f;
        break;
    case M_CONCRETE:
        concrete(s);
        break;
    case M_ROAD:
        road(s);
        break;
    case M_SIDEWALK:
        s.albedo = V3{0.24f, 0.225f, 0.20f} * (1 + 0.3f * gg_fbm2(p.x, p.y, 3));
        s.alpha = 0.6f;
        break;
    case M_LAMP:
        s.albedo = {0.55f, 0.42f, 0.22f};
        s.alpha = 0.15f;
        s.emit = V3{1.0f, 0.62f, 0.25f} * 0.05f;
        break;
    case M_BEACON:
        s.albedo = {0.3f, 0.02f, 0.02f};
        s.alpha = 0.1f;
        s.emit = V3{1.0f, 0.06f, 0.03f} * 0.22f;
        break;
    case M_HEADLAND:
        headland(s, fp);
        break;
    case M_CITYGROUND:
        city_ground(s, fp);
        break;
    case M_FAR: {
        float n = gg_fbm2(p.x * 0.0012f, p.y * 0.0012f, 5);
        s.albedo = mix(V3{0.075f, 0.080f, 0.045f}, V3{0.20f, 0.165f, 0.09f}, sat(0.5f + 1.3f * n));
        s.f0 = 0;
        break;
    }
    case M_WALL:
    case M_GLASSWALL:
        facade(s, (*objs)[t.obj], mat == M_GLASSWALL);
        break;
    case M_ROOF: {
        uint32_t sd = (*objs)[t.obj].seed;
        float k = h01(sd, 21);
        s.albedo = V3{0.30f, 0.285f, 0.265f} * (0.35f + 1.5f * k * k);
        s.alpha = 0.7f;
        break;
    }
    case M_LEAF: {
        float v = h01(seed, 1), w = h01(uint32_t(h.prim) >> 1, 2), q = h01(seed, 3);
        V3 g = mix(V3{0.050f, 0.074f, 0.024f}, V3{0.105f, 0.118f, 0.042f}, v);
        if (q > 0.80f) g = mix(g, {0.23f, 0.155f, 0.075f}, 0.75f);
        if (q < 0.10f) g = {0.115f, 0.125f, 0.085f};
        g *= 0.65f + 0.8f * w;
        if (w > 0.93f) g = {0.24f, 0.18f, 0.09f};
        s.albedo = g;
        s.trans = g * V3{0.75f, 0.85f, 0.45f};
        s.alpha = 0.38f;
        s.f0 = 0.035f;
        break;
    }
    case M_TREELEAF: {
        float v = h01(seed, 1), w = h01(uint32_t(h.prim) >> 1, 2);
        V3 g = mix(V3{0.024f, 0.036f, 0.015f}, V3{0.058f, 0.068f, 0.030f}, v) * (0.6f + 0.8f * w);
        s.albedo = g;
        s.trans = g * 0.5f;
        s.alpha = 0.45f;
        s.f0 = 0.03f;
        break;
    }
    case M_BARK:
        s.albedo = V3{0.13f, 0.10f, 0.075f};
        s.alpha = 0.8f;
        break;
    case M_GRASS: {
        float v = h01(seed, 1), w = h01(uint32_t(h.prim) / 10, 2), tip = sat(local.z);
        float gr = smoothstep(-0.05f, 0.30f, gg_fbm2(p.x * 0.06f, p.y * 0.06f, 3) + 0.25f * (v - 0.5f));
        V3 g = mix(mix(V3{0.42f, 0.305f, 0.135f}, V3{0.52f, 0.405f, 0.205f}, w),
                   mix(V3{0.105f, 0.135f, 0.035f}, V3{0.19f, 0.205f, 0.065f}, w), gr * 0.85f);
        g *= mix(0.62f, 1.05f, sat(tip * 2.2f)) * (0.75f + 0.5f * v);
        s.albedo = g * 0.8f;
        s.trans = g * 0.55f;
        s.alpha = 0.32f;
        s.f0 = 0.035f;
        break;
    }
    case M_CARPAINT: {
        static const V3 pal[10] = {{.62f, .62f, .60f}, {.70f, .70f, .69f},  {.03f, .03f, .035f}, {.18f, .185f, .19f},
                                   {.38f, .39f, .40f}, {.32f, .025f, .02f}, {.035f, .06f, .15f}, {.10f, .105f, .11f},
                                   {.45f, .41f, .33f}, {.05f, .10f, .08f}};
        wetpaint(s, pal[seed % 10], 0.09f);
        break;
    }
    case M_CARGLASS:
        wetpaint(s, {0.012f, 0.014f, 0.016f}, 0.03f);
        s.f0 = 0.06f;
        break;
    case M_RUBBER:
        wetpaint(s, {0.02f, 0.02f, 0.02f}, 0.6f);
        break;
    case M_HEADLIGHT:
        wetpaint(s, {0.6f, 0.6f, 0.6f}, 0.05f);
        if (h01(seed, 4) < 0.7f) s.emit = V3{1.0f, 0.93f, 0.80f} * 2.2f;
        break;
    case M_TAILLIGHT:
        wetpaint(s, {0.30f, 0.012f, 0.010f}, 0.08f);
        s.emit = V3{1.0f, 0.03f, 0.015f} * (h01(seed, 4) < 0.35f ? 0.5f : 0.12f);
        break;
    case M_SAIL:
        s.albedo = {0.62f, 0.61f, 0.58f};
        s.trans = {0.26f, 0.25f, 0.22f};
        s.alpha = 0.5f;
        break;
    case M_HULL: {
        V3 navy{0.018f, 0.035f, 0.075f}, red{0.22f, 0.030f, 0.020f};
        wetpaint(s, (p.z < 1.6f ? red : navy) * (1 + 0.4f * gg_fbm3(p.x * 0.1f, p.y * 0.1f, p.z * 0.4f, 4)), 0.25f);
        break;
    }
    case M_WHITEPAINT:
        wetpaint(s, V3{0.70f, 0.69f, 0.66f} * (1 + 0.1f * gg_fbm3(p.x * 0.3f, p.y * 0.3f, p.z * 0.3f, 3)), 0.25f);
        break;
    case M_CONTAINER: {
        static const V3 pal[9] = {{.30f, .06f, .035f}, {.035f, .09f, .20f}, {.40f, .17f, .035f},
                                  {.10f, .20f, .13f},  {.42f, .41f, .38f},  {.16f, .16f, .17f},
                                  {.24f, .035f, .04f}, {.045f, .16f, .24f}, {.38f, .30f, .10f}};
        float u = std::fabs(s.ng.z) > 0.5f ? p.x : p.x + p.y;
        wetpaint(s,
                 pal[t.obj % 9] * (0.8f + 0.3f * h01(t.obj, 2)) *
                     (std::fmod(u * 3.4f + 9000, 1.0f) < 0.5f ? 1.0f : 0.78f),
                 0.4f);
        break;
    }
    case M_SUTRO: {
        bool band = std::fmod(p.z, 64.0f) < 32;
        wetpaint(s, band ? V3{0.42f, 0.10f, 0.05f} : V3{0.62f, 0.60f, 0.57f}, 0.4f);
        break;
    }
    default:
        break;
    }
    s.albedo = vmin(vmax(s.albedo, {0.004f, 0.004f, 0.004f}), {0.9f, 0.9f, 0.9f});
}
