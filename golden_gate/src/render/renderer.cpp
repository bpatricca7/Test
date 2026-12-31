#include "renderer.hpp"
#include "../core/noise.h"
#include <omp.h>

// ---- sky ----------------------------------------------------------------------------------------
void SkyDome::build(const gg_atmosphere* a, V3 sun, float amount) {
    map.resize(size_t(W) * H);
    float Eh[3];
    gg_atmo_sun_irradiance(a, 9000, Eh);
    const V3 Ecl{Eh[0], Eh[1], Eh[2]};
#pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < H; j++)
        for (int i = 0; i < W; i++) {
            float v = (j + 0.5f) / H, el = v * v * kPi / 2, az = 2 * kPi * (i + 0.5f) / W;
            V3 d{std::cos(el) * std::cos(az), std::cos(el) * std::sin(az), std::sin(el)}, L;
            gg_atmo_sky(a, &d.x, &L.x);
            if (amount > 0 && d.z > 0.004f) {
                // cirrus sheet at ~9 km on a curved Earth, combed out along the jet
                const float Re = 6371, hc = 8.8f, b = Re * d.z, dist = -b + std::sqrt(b * b + 2 * Re * hc + hc * hc);
                float x = d.x * dist, y = d.y * dist;
                const float ca = std::cos(0.42f), sa = std::sin(0.42f);
                float s = ca * x + sa * y, t = -sa * x + ca * y;
                float wx = gg_fbm2(s * 0.020f + 3, t * 0.045f, 4), wy = gg_fbm2(s * 0.020f - 7, t * 0.045f + 5, 4);
                float sheet = gg_fbm2(s * 0.0085f + 11.3f, t * 0.020f + 2.7f, 4);
                float fib = gg_fbm2(s * 0.035f + 2.2f * wx, t * 0.26f + 3.4f * wy, 6),
                      fine = gg_fbm2(s * 0.16f + 4 * wx, t * 1.10f + 5 * wy, 4),
                      cells = gg_fbm2(s * 0.22f + 2 * wy, t * 0.30f + 2 * wx, 5);
                float c = smoothstep(-0.06f, 0.42f, sheet + 0.10f);
                float tau = amount * c * std::max(0.0f, 0.22f + 1.25f * fib + 0.55f * fine + 0.45f * cells);
                tau *= 1.0f / std::max(0.16f, std::sqrt(d.z)) * 0.42f;
                tau *= smoothstep(0.004f, 0.045f, d.z);
                if (tau > 0) {
                    V3 T;
                    gg_atmo_transmittance_up(a, d.z, 8800, &T.x);
                    float mu = dot(d, sun), g = 0.72f,
                          hg = (1 - g * g) / (4 * kPi * std::pow(1 + g * g - 2 * g * mu, 1.5f));
                    float ph = 0.55f * hg + 0.45f / (4 * kPi);
                    float op = 1 - std::exp(-tau);
                    V3 up;
                    float z[3] = {0, 0, 1};
                    gg_atmo_sky(a, z, &up.x);
                    V3 cloud = Ecl * (ph * 1.35f + 0.022f) + up * 1.2f;
                    L = L * (1 - 0.35f * op) + T * cloud * op;
                }
            }
            map[size_t(j) * W + i] = L;
        }
}
V3 SkyDome::radiance(V3 d) const {
    float el = std::asin(clamp(d.z, 0, 1)), y = std::sqrt(el / (kPi / 2)) * H - 0.5f,
          x = std::atan2(d.y, d.x) / (2 * kPi);
    x = (x - std::floor(x)) * W - 0.5f;
    if (x < 0) x += W;
    int i = int(x) % W, j = std::clamp(int(y), 0, H - 2), i1 = (i + 1) % W;
    float u = x - std::floor(x), v = sat(y - j);
    const V3 *p = &map[size_t(j) * W], *q = p + W;
    return mix(mix(p[i], p[i1], u), mix(q[i], q[i1], u), v);
}

// ---- microfacet helpers -------------------------------------------------------------------------
static float fresnel(float f0, float c) { return f0 + (1 - f0) * std::pow(1 - sat(c), 5.0f); }
static float fresnel_water(float c) { // exact, n = 1.34
    const float n = 1.34f;
    c = sat(c);
    float g = std::sqrt(n * n - 1 + c * c), a = (g - c) / (g + c), b = (c * (g + c) - 1) / (c * (g - c) + 1);
    return 0.5f * a * a * (1 + b * b);
}
static float ggx_d(float nh, float a) {
    float a2 = a * a, d = nh * nh * (a2 - 1) + 1;
    return a2 / (kPi * d * d);
}
static float ggx_l(float c, float a) {
    return 0.5f * (std::sqrt(1 + a * a * (1 - c * c) / std::max(c * c, 1e-8f)) - 1);
}
static V3 ggx_vndf(V3 v, float a, float u1, float u2) { // Heitz 2018
    V3 h = normalize({a * v.x, a * v.y, v.z});
    float l = h.x * h.x + h.y * h.y;
    V3 t = l > 0 ? V3{-h.y, h.x, 0} / std::sqrt(l) : V3{1, 0, 0}, b = cross(h, t);
    float r = std::sqrt(u1), p = 2 * kPi * u2, x = r * std::cos(p), y = r * std::sin(p), s = 0.5f * (1 + h.z);
    y = (1 - s) * std::sqrt(std::max(0.0f, 1 - x * x)) + s * y;
    V3 n = t * x + b * y + h * std::sqrt(std::max(0.0f, 1 - x * x - y * y));
    return normalize({a * n.x, a * n.y, std::max(1e-6f, n.z)});
}
static V3 cos_dir(V3 n, float u1, float u2) {
    float r = std::sqrt(u1), p = 2 * kPi * u2;
    return Frame(n).to_world({r * std::cos(p), r * std::sin(p), std::sqrt(std::max(0.0f, 1 - u1))});
}
static V3 hg_dir(V3 d, float g, float u1, float u2) {
    float s = (1 - g * g) / (1 - g + 2 * g * u1), c = clamp((1 + g * g - s * s) / (2 * g), -1, 1),
          r = std::sqrt(1 - c * c), p = 2 * kPi * u2;
    return Frame(d).to_world({r * std::cos(p), r * std::sin(p), c});
}
static float hg_eval(float c, float g) { return (1 - g * g) / (4 * kPi * std::pow(1 + g * g - 2 * g * c, 1.5f)); }

// ---- water --------------------------------------------------------------------------------------
bool Renderer::water_intersect(const Ray& r, bool detailed, float& t, float s[4]) const {
    if (r.d.z >= -1e-5f || r.o.z <= 0) return false;
    float tp = -r.o.z / r.d.z;
    const float H = ocean.hmax * 0.9f;
    s[0] = s[1] = s[2] = s[3] = 0;
    float t0 = std::max(r.tmin, tp - H / -r.d.z), t1 = tp + H / -r.d.z;
    if (t0 > r.tmax) return false;
    if (!detailed || tp > 9000) {
        if (tp >= r.tmax) return false;
        t = tp;
        V3 p = r.o + r.d * tp;
        gg_ocean_sample(&ocean, p.x, p.y, s);
        return true;
    }
    const int N = 40;
    float dt = (t1 - t0) / N, a = t0, fa = 1e9f;
    for (int i = 0; i <= N; i++) {
        float b = t0 + dt * i;
        V3 p = r.o + r.d * b;
        gg_ocean_sample(&ocean, p.x, p.y, s);
        float f = p.z - s[0];
        if (f <= 0) {
            if (i)
                for (int k = 0; k < 4; k++) {
                    float m = a + (b - a) * sat(fa / (fa - f));
                    p = r.o + r.d * m;
                    gg_ocean_sample(&ocean, p.x, p.y, s);
                    float g = p.z - s[0];
                    if (g > 0)
                        a = m, fa = g;
                    else
                        b = m, f = g;
                }
            t = b;
            return t < r.tmax;
        }
        a = b;
        fa = f;
    }
    t = t1;
    return t < r.tmax;
}
Renderer::WaterHit Renderer::water_surface(V3 p, V3 d, float t, const float s[4], gg_rng& rng) const {
    WaterHit w;
    float sx = s[1], sy = s[2], foam = 0;
    // tidal streaks: bands of calmer, slicked water drawn out along the current
    float slick = gg_fbm2(p.x * 0.0016f + 0.4f * gg_fbm2(p.x * 0.002f, p.y * 0.004f, 2), p.y * 0.0085f, 4),
          calm = smoothstep(0.02f, 0.30f, slick), gust = 0.92f + 0.35f * gg_fbm2(p.x * 0.004f, p.y * 0.006f + 9, 3);
    float k = gust * mix(1.0f, 0.52f, calm);
    sx *= k;
    sy *= k;
    w.alpha = mix(0.105f, 0.060f, calm);
    float crest = s[3] * k;
    foam = smoothstep(0.62f, 1.05f, crest + 0.35f * gg_noise2(p.x * 0.6f, p.y * 0.6f)) * 0.8f *
           smoothstep(0.1f, -0.1f, slick);
    float sh = terrain.shore_distance(p.x, p.y);
    if (sh < 60) { // swell breaking on the rocks
        float n = gg_fbm2(p.x * 0.09f, p.y * 0.09f, 4),
              wv = std::sin(sh * 0.30f + 4 * n + 3 * gg_noise2(p.x * 0.012f, p.y * 0.012f));
        float reach = 9 + 26 * sat(0.35f + 1.3f * gg_fbm2(p.x * 0.012f + 5, p.y * 0.012f, 2));
        float f = smoothstep(reach, 0, sh) * (0.55f + 0.6f * wv) + 0.5f * smoothstep(5, 0, sh);
        float lace = 0.5f + 0.9f * gg_fbm2(p.x * 0.45f, p.y * 0.45f, 4) + 0.5f * gg_noise2(p.x * 2.1f, p.y * 2.1f);
        foam = std::max(foam, sat(smoothstep(0.35f, 0.75f, f * 0.8f + 0.35f * lace) * (0.25f + lace)));
    }
    for (const Wake& q : wakes) {
        float dx = p.x - q.x, dy = p.y - q.y, al = -(dx * q.dx + dy * q.dy) + q.width * 4, la = -dx * q.dy + dy * q.dx;
        if (al < 0 || al > q.len * 1.6f) continue;
        float hw = q.width * (0.8f + 0.006f * al), fade = std::exp(-al / q.len);
        float arm = std::fabs(std::fabs(la) - (0.34f * al + q.width * 0.4f)), n = gg_fbm2(p.x * 0.35f, p.y * 0.35f, 4);
        foam = std::max(foam, sat(smoothstep(hw, hw * 0.3f, std::fabs(la)) * fade * (0.75f + 1.4f * n)) * 0.75f);
        foam = std::max(foam, 0.6f * sat(smoothstep(q.width * 0.35f, 0, arm) * std::exp(-al / (q.len * 0.18f)) *
                                         (0.7f + 1.5f * n)));
        if (std::fabs(la) < 0.36f * al + q.width) {
            float ph = (al * 0.8f + std::fabs(la) * 1.4f) * 5.5f / q.width + 2.5f * n,
                  am = 0.045f * fade * sat(0.6f + 1.5f * n);
            sx += am * std::cos(ph) * -q.dx;
            sy += am * std::cos(ph) * -q.dy;
        }
        if (std::fabs(la) < hw * 1.3f) {
            float c = 1 - 0.55f * fade;
            sx *= c;
            sy *= c;
        }
    }
    w.foam = sat(foam);
    V3 n = normalize({-sx, -sy, 1});
    if (dot(n, d) > -0.02f) {
        V3 v = -d;
        n = normalize(n + v * (0.03f - dot(n, v)));
    }
    (void)t;
    (void)rng;
    w.n = n;
    return w;
}

// ---- integrator ---------------------------------------------------------------------------------
bool Renderer::sun_visible(V3 p, V3 n) const {
    float e = 0.003f + 2e-6f * length(p - cam.pos);
    return !scene.occluded({p + n * e, e, sun_dir, 40000.0f});
}

V3 Renderer::trace(Ray r, float ang, gg_rng& rng, const float u4[4], const RenderParams& P, Aux& aux) const {
    V3 L, beta{1, 1, 1};
    int surf = 0, scat = 0;
    bool first = true, crisp = true;

    aux = {{0, 0, 0}, {0, 0, 0}, 30000};
    auto add = [&](V3 c) {
        c = c * beta;
        if (!first) {
            float m = maxc(c);
            if (m > P.clamp) c *= P.clamp / m;
        }
        L += c;
    }; // only indirect light is clamped
    for (;;) {
        Hit h;
        bool hit = scene.intersect(r, h);
        float tw, ws[4];
        bool water = water_intersect(r, first, tw, ws);
        if (water) {
            hit = false;
            r.tmax = tw;
        }
        float tend = hit ? h.t : water ? tw : r.tmax;
        // fog in front of whatever we hit; beyond a few bounces use the similarity relation: isotropic, thinner
        const bool thick = scat >= 3;
        const float scale = thick ? 1 - FogVolume::kG : 1;
        float ts;
        if (fog.sample(r.o, r.d, r.tmin, tend, scale, rng, ts)) {
            if (crisp) {
                V3 T, S;
                aerial(r.d, ts, T, S);
                add(S);
                beta *= T;
            }
            V3 p = r.o + r.d * ts;
            if (first) {
                aux = {{0.16f, 0.17f, 0.18f}, {0, 0, 1}, ts}; /* close to water, so fog edges stay denoisable */
            }
            first = false;
            crisp = false;
            float tau = fog.sun_tau(p) * scale;
            if (tau < 14) {
                float c = dot(r.d, sun_dir),
                      ph = thick ? 1 / (4 * kPi) : 0.93f * hg_eval(c, FogVolume::kG) + 0.07f * hg_eval(c, -0.3f);
                V3 c0 = sun_E * (ph * std::exp(-tau));
                if (scene.occluded({p, 0.01f, sun_dir, 40000.0f})) c0 = {};
                add(c0);
            }
            if (++scat > P.max_scatter) break;
            beta *= 0.9985f;
            if (scat > 24) {
                if (gg_rng_f(&rng) > 0.96f) break;
                beta *= 1 / 0.96f;
            }
            float u1 = gg_rng_f(&rng), u2 = gg_rng_f(&rng);
            V3 d;
            if (thick) {
                float z = 1 - 2 * u1, s = std::sqrt(std::max(0.0f, 1 - z * z));
                d = {s * std::cos(2 * kPi * u2), s * std::sin(2 * kPi * u2), z};
            } else
                d = gg_rng_f(&rng) < 0.93f ? hg_dir(r.d, FogVolume::kG, u1, u2) : hg_dir(r.d, -0.3f, u1, u2);
            r = {p, 0, normalize(d), 60000.0f};
            continue;
        }
        if (crisp || tend > 400) {
            V3 T, S;
            if (hit || water) {
                aerial(r.d, tend, T, S);
                add(S);
                beta *= T;
            }
        }
        if (!hit && !water) {
            V3 c = sky.radiance(r.d);
            add(c);
            if (first) aux.albedo = {0, 0, 0};
            break;
        }

        const float rr1 = first ? u4[2] : gg_rng_f(&rng), rr2 = first ? u4[3] : gg_rng_f(&rng);
        if (water) {
            V3 p = r.o + r.d * tw;
            WaterHit w = water_surface(p, r.d, tw, ws, rng);
            V3 v = -r.d;
            const float A = w.alpha;
            Frame f(w.n);
            V3 vl = f.to_local(v);
            vl.z = std::max(vl.z, 0.02f);
            vl = normalize(vl);
            if (first) aux = {{0.03f + 0.7f * w.foam, 0.05f + 0.7f * w.foam, 0.06f + 0.7f * w.foam}, w.n, tw};
            // light scattered back out of the turbid bay water, plus foam
            float murk = 0.5f + 0.9f * gg_fbm2(p.x * 0.0011f, p.y * 0.004f + 3, 3);
            V3 body = mix(V3{0.010f, 0.030f, 0.030f}, V3{0.026f, 0.040f, 0.030f}, sat(murk)),
               alb = mix(body, V3{0.72f, 0.74f, 0.74f}, w.foam);
            float Fv = fresnel_water(vl.z) * (1 - 0.9f * w.foam);
            float cs = sun_dir.z, sv = 0;
            V3 q = p + V3{0, 0, 0.05f};
            if (!scene.occluded({q, 0.05f, sun_dir, 40000.0f})) sv = std::exp(-fog.sun_tau(q));
            if (sv > 1e-4f) {
                add(alb * sun_E * ((1 - Fv) * (0.35f + 0.65f * w.foam) * cs * sv / kPi * (1 + w.foam * 0.8f)));
                V3 l = f.to_local(sun_dir);
                if (l.z > 0) {
                    V3 hh = normalize(l + vl);
                    float D = ggx_d(hh.z, A), G = 1 / (1 + ggx_l(l.z, A) + ggx_l(vl.z, A)),
                          F = fresnel_water(dot(hh, vl));
                    add(sun_E * (sv * D * G * F * (1 - w.foam) / (4 * vl.z)));
                }
            }
            if (++surf > P.max_surface) break;
            float pr = clamp(Fv, 0.15f, 0.92f);
            if (w.foam > 0.5f) pr = 0.1f;
            if (gg_rng_f(&rng) < pr) {
                V3 hh = ggx_vndf(vl, A, rr1, rr2), d = hh * (2 * dot(vl, hh)) - vl;
                if (d.z <= 0) d.z = -d.z;
                float F = fresnel_water(dot(hh, vl)) * (1 - 0.9f * w.foam);
                V3 dw = normalize(f.to_world(d));
                if (dw.z < 0.004f) dw.z = 0.004f + std::fabs(dw.z) * 0.5f; // facet-to-facet bounce heads back up
                beta *= F / pr / (1 + ggx_l(std::max(d.z, 0.05f), A));
                r = {p + V3{0, 0, 0.05f}, 0.05f, normalize(dw), 60000.0f};
                first = false;
                crisp = true;
                continue;
            }
            beta = beta * alb * ((1 - Fv) / (1 - pr));
            r = {p + V3{0, 0, 0.05f}, 0.05f, cos_dir({0, 0, 1}, rr1, rr2), 60000.0f};
            first = false;
            crisp = false;
            continue;
        }
        Surface s;
        shader(r, h, std::max(tend, 1.0f) * ang * (first ? 1 : 8), s);
        V3 v = -r.d;
        if (dot(s.ns, v) < 0.02f) s.ns = normalize(s.ns + v * (0.02f - dot(s.ns, v)));
        if (first) aux = {s.albedo, s.ns, tend};
        if (maxc(s.emit) > 0) add(s.emit);
        Frame f(s.ns);
        V3 vl = f.to_local(v);
        vl.z = std::max(vl.z, 1e-3f);
        const float A = std::max(s.alpha, 0.02f), a_eff = first ? A : std::max(A, 0.18f);
        const float Fv = s.f0 > 0 ? fresnel(s.f0, vl.z) * (1 - 0.5f * sat(A)) : 0;
        const bool leafy = maxc(s.trans) > 0;
        float nl = dot(s.ns, sun_dir), gl = dot(s.ng, sun_dir);
        if ((nl > 0 && gl > 0) || leafy) {
            float tau = fog.sun_tau(s.p);
            bool front = gl > 0;
            if (tau < 12 && sun_visible(s.p, front ? s.ng : -s.ng)) {
                V3 E = sun_E * std::exp(-tau), c{};
                if (front && nl > 0) {
                    c = s.albedo * ((1 - Fv) * nl / kPi);
                    if (s.f0 > 0) {
                        V3 l = f.to_local(sun_dir), hh = normalize(l + vl);
                        float D = ggx_d(hh.z, a_eff), G = 1 / (1 + ggx_l(l.z, a_eff) + ggx_l(vl.z, a_eff)),
                              F = fresnel(s.f0, dot(hh, vl));
                        float sp = D * G * F / (4 * vl.z);
                        c += V3{sp, sp, sp};
                    }
                } else if (!front)
                    c = s.trans * (std::fabs(nl) / kPi);
                add(E * c);
            }
        }
        if (++surf > P.max_surface) break;
        float wd = luma(s.albedo) * (1 - Fv), wt = luma(s.trans), ws_ = s.f0 > 0 ? Fv : 0, sum = wd + wt + ws_;
        float ps = clamp(ws_ / sum, s.f0 > 0 ? 0.08f : 0, 0.92f), pt = (1 - ps) * wt / std::max(wd + wt, 1e-6f),
              pick = gg_rng_f(&rng);
        V3 d;
        if (pick < ps) {
            V3 hh = ggx_vndf(vl, a_eff, rr1, rr2), l = hh * (2 * dot(vl, hh)) - vl;
            if (l.z <= 0) break;
            float F = fresnel(s.f0, dot(vl, hh));
            beta *= F * (1 + ggx_l(vl.z, a_eff)) / (1 + ggx_l(vl.z, a_eff) + ggx_l(l.z, a_eff)) / ps;
            d = f.to_world(l);
            if (dot(d, s.ng) <= 0) break;
            crisp = A < 0.1f;
        } else if (pick < ps + pt) {
            d = cos_dir(-s.ns, rr1, rr2);
            beta = beta * s.trans / pt;
            if (dot(d, s.ng) >= 0) break;
            crisp = false;
        } else {
            d = cos_dir(s.ns, rr1, rr2);
            beta = beta * s.albedo * ((1 - Fv) / (1 - ps - pt));
            if (dot(d, s.ng) <= 0) break;
            crisp = false;
        }
        if (surf >= 2) {
            float q = std::min(0.95f, maxc(beta) * 1.5f + 0.05f);
            if (gg_rng_f(&rng) > q) break;
            beta *= 1 / q;
        }
        float e = 0.002f + 2e-6f * length(s.p - cam.pos);
        r = {s.p + s.ng * (dot(d, s.ng) > 0 ? e : -e), e, normalize(d), 60000.0f};
        first = false;
    }
    if (!(L.x >= 0 && L.y >= 0 && L.z >= 0 && std::isfinite(L.x + L.y + L.z))) return {};
    return L;
}

// Owen-scrambled Sobol points (Laine-Karras hashing) for the pixel position and first bounce
static uint32_t rev32(uint32_t x) {
    x = __builtin_bswap32(x);
    x = ((x & 0x0f0f0f0fu) << 4) | ((x >> 4) & 0x0f0f0f0fu);
    x = ((x & 0x33333333u) << 2) | ((x >> 2) & 0x33333333u);
    return ((x & 0x55555555u) << 1) | ((x >> 1) & 0x55555555u);
}
static uint32_t lk(uint32_t x, uint32_t s) {
    x += s;
    x ^= x * 0x6c50b47cu;
    x ^= x * 0xb82f1e52u;
    x ^= x * 0xc7afe638u;
    x ^= x * 0x8d22f6e6u;
    return x;
}
static void sobol2(uint32_t i, uint32_t seed, float& a, float& b) {
    i = rev32(lk(rev32(i), seed));
    uint32_t x = rev32(i), y = 0;
    for (uint32_t v = 0x80000000u, k = i; k; k >>= 1, v ^= v >> 1)
        if (k & 1) y ^= v;
    a = gg_u32_to_unit(rev32(lk(rev32(x), gg_hash32(seed + 1))));
    b = gg_u32_to_unit(rev32(lk(rev32(y), gg_hash32(seed + 2))));
}

void Renderer::render(const RenderParams& P, Film& film, int s0, int ns) const {
    const int T = 16;
    const float tw = std::tan(cam.hfov * 0.5f), ang = 2 * tw / film.w;
    V3 fwd{std::cos(cam.azimuth), std::sin(cam.azimuth), 0}, right{fwd.y, -fwd.x, 0}, up{0, 0, 1};
    int X0 = int(P.x0 * film.w), X1 = int(P.x1 * film.w), Y0 = int(P.y0 * film.h), Y1 = int(P.y1 * film.h),
        nx = (X1 - X0 + T - 1) / T, ny = (Y1 - Y0 + T - 1) / T;
#pragma omp parallel for schedule(dynamic, 1)
    for (int k = 0; k < nx * ny; k++)
        for (int y = Y0 + (k / nx) * T; y < std::min(Y1, Y0 + (k / nx + 1) * T); y++)
            for (int x = X0 + (k % nx) * T; x < std::min(X1, X0 + (k % nx + 1) * T); x++) {
                FilmPixel& q = film.px[size_t(y) * film.w + x];
                uint32_t ps = gg_hash32(uint32_t(y) * 65536u + uint32_t(x));
                for (int i = s0; i < s0 + ns; i++) {
                    gg_rng rng;
                    gg_rng_seed(&rng, (uint64_t(ps) << 32) | uint32_t(i));
                    float u[4];
                    sobol2(uint32_t(i), ps, u[0], u[1]);
                    sobol2(uint32_t(i), gg_hash32(ps + 77), u[2], u[3]);
                    float g = 0.46f * std::sqrt(-2 * std::log(1 - u[0] * 0.995f)), a = 2 * kPi * u[1],
                          sx = x + 0.5f + g * std::cos(a),
                          sy = y + 0.5f + g * std::sin(a); // Gaussian pixel filter by importance sampling
                    V3 d = normalize(fwd + right * ((2 * sx / film.w - 1) * tw) +
                                     up * ((1 - 2 * sy / film.h) * tw * film.h / film.w + cam.shift_y));
                    Aux ax;
                    V3 L = trace({cam.pos, 0.05f, d, 60000.0f}, ang, rng, u, P, ax);
                    float l = luma(L);
                    q.rgb += L;
                    q.lum2 += l * l;
                    q.albedo += ax.albedo;
                    q.normal += ax.normal;
                    q.depth += ax.depth;
                    q.n += 1;
                }
            }
}
