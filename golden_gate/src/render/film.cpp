#include "film.hpp"
#include "../core/imageio.h"
#include "../core/rng.h"
#include <cstdio>
#include <cstring>

bool Film::save(const std::string& path) const {
    std::string tmp = path + ".tmp";
    FILE* f = std::fopen(tmp.c_str(), "wb");
    if (!f) return false;
    int hd[4] = {0x46474731, w, h, int(sizeof(FilmPixel))};
    bool ok =
        std::fwrite(hd, sizeof hd, 1, f) == 1 && std::fwrite(px.data(), sizeof(FilmPixel), px.size(), f) == px.size();
    ok = std::fclose(f) == 0 && ok;
    return ok && std::rename(tmp.c_str(), path.c_str()) == 0;
}
bool Film::load(const std::string& path) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    int hd[4];
    bool ok = std::fread(hd, sizeof hd, 1, f) == 1 && hd[0] == 0x46474731 && hd[1] > 0 && hd[2] > 0 && hd[1] < 32768 &&
              hd[2] < 32768 && hd[3] == int(sizeof(FilmPixel));
    if (ok) {
        resize(hd[1], hd[2]);
        ok = std::fread(px.data(), sizeof(FilmPixel), px.size(), f) == px.size();
    }
    std::fclose(f);
    return ok;
}

using Img = std::vector<V3>;
static void box_blur(std::vector<float>& a, int w, int h, int r) {
    std::vector<float> t(a.size());
    const float k = 1.0f / (2 * r + 1);
#pragma omp parallel for
    for (int y = 0; y < h; y++) {
        float s = 0;
        const float* p = &a[size_t(y) * w];
        float* q = &t[size_t(y) * w];
        for (int x = -r; x <= r; x++) s += p[std::clamp(x, 0, w - 1)];
        for (int x = 0; x < w; x++) {
            q[x] = s * k;
            s += p[std::min(x + r + 1, w - 1)] - p[std::max(x - r, 0)];
        }
    }
#pragma omp parallel for
    for (int x0 = 0; x0 < w; x0 += 64) {
        int x1 = std::min(w, x0 + 64);
        float s[64] = {0};
        for (int y = -r; y <= r; y++)
            for (int x = x0; x < x1; x++) s[x - x0] += t[size_t(std::clamp(y, 0, h - 1)) * w + x];
        for (int y = 0; y < h; y++)
            for (int x = x0; x < x1; x++) {
                a[size_t(y) * w + x] = s[x - x0] * k;
                s[x - x0] += t[size_t(std::min(y + r + 1, h - 1)) * w + x] - t[size_t(std::max(y - r, 0)) * w + x];
            }
    }
}

// Feature-guided non-local means. Patch distances are normalised by the measured per-pixel
// variance, so converged pixels are left alone and only genuine noise is averaged away.
static void denoise(const Film& f, Img& c, float strength) {
    const int w = f.w, h = f.h, R = 7;
    const size_t n = c.size();
    std::vector<float> var(n);
    for (size_t i = 0; i < n; i++) {
        const FilmPixel& p = f.px[i];
        float k = std::max(p.n, 1.0f), m = luma(p.rgb) / k;
        var[i] = std::max(0.0f, p.lum2 / k - m * m) / std::max(k - 1, 1.0f);
    }
    box_blur(var, w, h, 1);
    const Img src = c;
    std::vector<float> L(n);
    for (size_t i = 0; i < n; i++) L[i] = luma(src[i]);
    Img acc(n), feat_a(n), feat_n(n);
    std::vector<float> ws(n, 0), wmax(n, 0), dep(n);
    for (size_t i = 0; i < n; i++) {
        const FilmPixel& p = f.px[i];
        float k = 1 / std::max(p.n, 1.0f);
        feat_a[i] = p.albedo * k;
        feat_n[i] = p.normal * k;
        dep[i] = std::log(1 + p.depth * k);
    }
    for (int dy = -R; dy <= R; dy++)
        for (int dx = -R; dx <= R; dx++) {
            if (!dx && !dy) continue;
            std::vector<float> d(n, 0);
#pragma omp parallel for
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++) {
                    int X = std::clamp(x + dx, 0, w - 1), Y = std::clamp(y + dy, 0, h - 1);
                    size_t i = size_t(y) * w + x, j = size_t(Y) * w + X;
                    float v = var[i] + std::min(var[j], var[i] * 4), e = L[i] - L[j];
                    d[i] = (e * e - v) / (1e-10f + 0.55f * strength * strength * v);
                }
            box_blur(d, w, h, 2);
#pragma omp parallel for
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++) {
                    int X = x + dx, Y = y + dy;
                    if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
                    size_t i = size_t(y) * w + x, j = size_t(Y) * w + X;
                    V3 da = feat_a[i] - feat_a[j], dn = feat_n[i] - feat_n[j];
                    float dz = dep[i] - dep[j];
                    float g = std::max(0.0f, d[i]) + dot(da, da) / 0.0016f + dot(dn, dn) / 0.03f + dz * dz / 0.004f;
                    if (g > 12) continue;
                    float k = std::exp(-g);
                    acc[i] += src[j] * k;
                    ws[i] += k;
                    wmax[i] = std::max(wmax[i], k);
                }
        }
#pragma omp parallel for
    for (size_t i = 0; i < n; i++) {
        float k = std::max(wmax[i], 1e-3f);
        c[i] = (acc[i] + src[i] * k) / (ws[i] + k);
    }
}

static void glare(Img& c, int w, int h, float amount) { // wide-tailed lens glare from a stack of blurs
    std::vector<float> ch[3], out[3];
    for (int k = 0; k < 3; k++) {
        ch[k].resize(c.size());
        out[k].assign(c.size(), 0);
        for (size_t i = 0; i < c.size(); i++) ch[k][i] = c[i][k];
    }
    const float rad[4] = {0.0016f, 0.006f, 0.022f, 0.07f}, wt[4] = {0.42f, 0.28f, 0.18f, 0.12f};
    for (int l = 0; l < 4; l++)
        for (int k = 0; k < 3; k++) {
            int r = std::max(1, int(rad[l] * w));
            for (int q = 0; q < 3; q++) box_blur(ch[k], w, h, r);
            for (size_t i = 0; i < c.size(); i++) out[k][i] += wt[l] * ch[k][i];
        }
    for (size_t i = 0; i < c.size(); i++) c[i] = c[i] * (1 - amount) + V3{out[0][i], out[1][i], out[2][i]} * amount;
}
// Filmic response: log exposure through a sigmoid, applied in a slightly desaturated working
// space so that bright saturated colours roll off towards white instead of clipping.
static V3 film_curve(V3 c, float contrast) {
    const float a = 0.05f;
    float m = (c.x + c.y + c.z) / 3;
    c = c * (1 - a) + V3{m, m, m} * a;
    auto f = [&](float x) {
        float e = std::log2(std::max(x, 1e-6f) / 0.18f);
        const float white = 5.2f, black = -8.5f;
        float t = sat((e - black) / (white - black)), p = -black / (white - black), g = 0.46f;
        float s = 3.0f * contrast;
        if (t < p) return g * std::pow(t / p, s);
        float u = (1 - t) / (1 - p), sl = s * g / p * (1 - p) / (1 - g);
        return 1 - (1 - g) * std::pow(u, std::max(1.0f, sl));
    };
    V3 o{f(c.x), f(c.y), f(c.z)};
    m = (o.x + o.y + o.z) / 3;
    const float b = 0.09f;
    o = o * (1 + b) - V3{m, m, m} * b;
    return {sat(o.x), sat(o.y), sat(o.z)}; // already display-encoded
}

bool develop(const Film& f, const DevelopParams& p, const std::string& png) {
    Img c(f.px.size());
    for (size_t i = 0; i < c.size(); i++) c[i] = f.px[i].rgb / std::max(f.px[i].n, 1.0f);
    if (p.denoise > 0) denoise(f, c, p.denoise);
    float ex = std::exp2(p.exposure);
    for (auto& v : c) { v = v * ex * p.white; }
    if (p.bloom > 0) glare(c, f.w, f.h, p.bloom);
    std::vector<unsigned char> out(c.size() * 3);
#pragma omp parallel for
    for (int y = 0; y < f.h; y++)
        for (int x = 0; x < f.w; x++) {
            size_t i = size_t(y) * f.w + x;
            V3 v = c[i];
            float u = (x + 0.5f) / f.w * 2 - 1, q = ((y + 0.5f) / f.h * 2 - 1) * f.h / f.w;
            v *= 1 / sqr(1 + p.vignette * (u * u + q * q));
            float m = luma(v);
            v = vmax(V3{m, m, m} + (v - V3{m, m, m}) * p.saturation, {0, 0, 0});
            v = film_curve(v, p.contrast);
            gg_rng r;
            gg_rng_seed(&r, i * 3 + 1);
            float g =
                p.grain * (gg_rng_f(&r) + gg_rng_f(&r) + gg_rng_f(&r) - 1.5f) * (0.4f + 2.4f * luma(v) * (1 - luma(v)));
            for (int k = 0; k < 3; k++)
                out[i * 3 + k] = (unsigned char)(clamp((v[k] + g) * 255 + gg_rng_f(&r), 0, 255));
        }
    return gg_write_png(png.c_str(), out.data(), f.w, f.h) == 0;
}
