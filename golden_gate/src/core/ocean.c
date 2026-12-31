#include "ocean.h"
#include "rng.h"
#include <complex.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#define N GG_OCEAN_N
#define PIf 3.14159265358979f
typedef float complex cf;

static void fft1(cf* a, int stride, cf* tmp) { /* inverse radix-2, in place through tmp */
    for (int i = 0; i < N; i++) {
        int r = 0;
        for (int b = 1, k = N >> 1; b < N; b <<= 1, k >>= 1)
            if (i & b) r |= k;
        tmp[r] = a[i * stride];
    }
    for (int len = 2; len <= N; len <<= 1) {
        cf wl = cexpf(I * 2 * PIf / len);
        for (int i = 0; i < N; i += len) {
            cf w = 1;
            for (int j = 0; j < len / 2; j++) {
                cf u = tmp[i + j], v = tmp[i + j + len / 2] * w;
                tmp[i + j] = u + v;
                tmp[i + j + len / 2] = u - v;
                w *= wl;
            }
        }
    }
    for (int i = 0; i < N; i++) a[i * stride] = tmp[i];
}
static void ifft2(cf* a) {
#pragma omp parallel for
    for (int y = 0; y < N; y++) {
        cf t[N];
        fft1(a + y * N, 1, t);
    }
#pragma omp parallel for
    for (int x = 0; x < N; x++) {
        cf t[N];
        fft1(a + x, N, t);
    }
}
static void gauss(gg_rng* r, float* a, float* b) {
    float u = sqrtf(-2 * logf(1 - gg_rng_f(r))), v = 2 * PIf * gg_rng_f(r);
    *a = u * cosf(v);
    *b = u * sinf(v);
}

int gg_ocean_create(gg_ocean* o, float U, float wdir, float fetch, float samp, float sdir, unsigned seed) {
    static const float size[GG_OCEAN_CASCADES] = {1130.0f, 173.0f, 23.0f};
    memset(o, 0, sizeof *o);
    const float g = 9.81f, wp = 22.0f * powf(g * g / (U * fetch), 1.0f / 3.0f),
                al = 0.076f * powf(U * U / (fetch * g), 0.22f); /* JONSWAP */
    float kmin = 0;
    for (int c = 0; c < GG_OCEAN_CASCADES; c++) {
        float L = size[c], dk = 2 * PIf / L, kmax = c + 1 < GG_OCEAN_CASCADES ? 2 * PIf / size[c + 1] * 5 : 1e9f;
        cf *h = calloc(N * N, sizeof(cf)), *sx = calloc(N * N, sizeof(cf)), *jx = calloc(N * N, sizeof(cf));
        o->size[c] = L;
        o->tex[c] = malloc(sizeof(float[4]) * N * N);
        if (!h || !sx || !jx || !o->tex[c]) {
            free(h);
            free(sx);
            free(jx);
            gg_ocean_free(o);
            return -1;
        }
        gg_rng r;
        gg_rng_seed(&r, seed * 7919u + (unsigned)c);
        for (int j = 0; j < N; j++)
            for (int i = 0; i < N; i++) {
                float ga, gb;
                gauss(&r, &ga, &gb);
                float kx = (i < N / 2 ? i : i - N) * dk, ky = (j < N / 2 ? j : j - N) * dk, k = hypotf(kx, ky);
                if (k < 1e-6f || k <= kmin || k > kmax || i == N / 2 || j == N / 2) continue;
                float w = sqrtf(g * k), s = w <= wp ? 0.07f : 0.09f,
                      rr = expf(-(w - wp) * (w - wp) / (2 * s * s * wp * wp));
                float S =
                    al * g * g / powf(w, 5) * expf(-1.25f * powf(wp / w, 4)) * powf(3.3f, rr) * expf(-k * k * 0.0001f);
                float th = atan2f(ky, kx), dw = cosf(0.5f * (th - wdir)),
                      sp = fmaxf(1.5f, 9.77f * powf(w / wp, w > wp ? -2.0f : 4.0f));
                float nrm = tgammaf(sp + 1) / (2 * sqrtf(PIf) * tgammaf(sp + 0.5f));
                float P =
                    S * nrm * powf(fabsf(dw), 2 * sp) * (0.5f * sqrtf(g / k)) / k; /* S(w)D dw/dk / k -> 2-D spectrum */
                float ks = 2 * PIf / 125.0f, ds = cosf(th - sdir);                 /* narrow-band ocean swell */
                if (ds > 0)
                    P += samp * samp * expf(-(k - ks) * (k - ks) / (2 * 0.009f * 0.009f)) * powf(ds, 40) /
                         (ks * 0.009f * 2.5f * 0.4f) * 0.5f;
                cf A = (ga + I * gb) * sqrtf(0.5f * P) * dk;
                int n = j * N + i;
                h[n] = A;
                sx[n] = I * kx * A + I * (I * ky * A);
                jx[n] = -A * k;
            }
        /* real parts of h, d/dx and d/dy: slopes are packed as Re(sx)=.., handled with two real transforms */
        cf* sy = calloc(N * N, sizeof(cf));
        if (!sy) {
            free(h);
            free(sx);
            free(jx);
            gg_ocean_free(o);
            return -1;
        }
        for (int j = 0; j < N; j++)
            for (int i = 0; i < N; i++) {
                float kx = (i < N / 2 ? i : i - N) * dk, ky = (j < N / 2 ? j : j - N) * dk;
                cf A = h[j * N + i];
                sx[j * N + i] = I * kx * A;
                sy[j * N + i] = I * ky * A;
            }
        ifft2(h);
        ifft2(sx);
        ifft2(sy);
        ifft2(jx);
        float m = 0;
        for (int n = 0; n < N * N; n++) {
            float* t = o->tex[c][n];
            t[0] = crealf(h[n]);
            t[1] = crealf(sx[n]);
            t[2] = crealf(sy[n]);
            t[3] = -crealf(jx[n]);
            m = fmaxf(m, fabsf(t[0]));
        }
        o->hmax += m;
        free(h);
        free(sx);
        free(sy);
        free(jx);
        kmin = kmax;
    }
    return 0;
}
void gg_ocean_free(gg_ocean* o) {
    for (int c = 0; c < GG_OCEAN_CASCADES; c++) {
        free(o->tex[c]);
        o->tex[c] = NULL;
    }
}

void gg_ocean_sample(const gg_ocean* o, float x, float y, float out[4]) {
    out[0] = out[1] = out[2] = out[3] = 0;
    for (int c = 0; c < GG_OCEAN_CASCADES; c++) {
        /* rotate each cascade so tiling never lines up */
        static const float cs[3] = {1.0f, 0.8480f, 0.5299f}, sn[3] = {0.0f, 0.5299f, -0.8480f};
        float px = cs[c] * x + sn[c] * y, py = -sn[c] * x + cs[c] * y;
        float u = px / o->size[c] * N, v = py / o->size[c] * N, fu = floorf(u), fv = floorf(v);
        u -= fu;
        v -= fv;
        int i = (int)fu & (N - 1), j = (int)fv & (N - 1), i1 = (i + 1) & (N - 1), j1 = (j + 1) & (N - 1);
        const float *a = o->tex[c][j * N + i], *b = o->tex[c][j * N + i1], *d = o->tex[c][j1 * N + i],
                    *e = o->tex[c][j1 * N + i1];
        float t[4];
        for (int k = 0; k < 4; k++) t[k] = (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + e[k] * u) * v;
        out[0] += t[0];
        out[1] += cs[c] * t[1] - sn[c] * t[2];
        out[2] += sn[c] * t[1] + cs[c] * t[2];
        out[3] += t[3];
    }
}
