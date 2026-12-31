#include "noise.h"
#include "rng.h"
#include <math.h>

static inline int ifloor(float x) {
    int i = (int)x;
    return i - (x < (float)i);
}
static inline float fade(float t) { return t * t * t * (t * (t * 6.0f - 15.0f) + 10.0f); }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }

static inline uint32_t lat3(int x, int y, int z) {
    uint32_t h = (uint32_t)x * 0x8da6b343U ^ (uint32_t)y * 0xd8163841U ^ (uint32_t)z * 0xcb1ab31fU;
    h ^= h >> 15;
    h *= 0x2c1b3c6dU;
    h ^= h >> 12;
    h *= 0x297a2d39U;
    h ^= h >> 15;
    return h;
}
static inline float grad3(uint32_t h, float x, float y, float z) {
    h &= 15;
    float u = h < 8 ? x : y, v = h < 4 ? y : (h == 12 || h == 14 ? x : z);
    return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
}
static inline float grad2(uint32_t h, float x, float y) {
    static const float gx[8] = {1, -1, 0, 0, .7071f, -.7071f, .7071f, -.7071f};
    static const float gy[8] = {0, 0, 1, -1, .7071f, .7071f, -.7071f, -.7071f};
    h &= 7;
    return gx[h] * x + gy[h] * y;
}

float gg_noise2(float x, float y) {
    int ix = ifloor(x), iy = ifloor(y);
    float fx = x - ix, fy = y - iy, u = fade(fx), v = fade(fy);
    float a = grad2(lat3(ix, iy, 0), fx, fy), b = grad2(lat3(ix + 1, iy, 0), fx - 1, fy);
    float c = grad2(lat3(ix, iy + 1, 0), fx, fy - 1), d = grad2(lat3(ix + 1, iy + 1, 0), fx - 1, fy - 1);
    return 1.5f * mixf(mixf(a, b, u), mixf(c, d, u), v);
}

static float noise3p(float x, float y, float z, int px, int py, int pz) {
    int ix = ifloor(x), iy = ifloor(y), iz = ifloor(z);
    float fx = x - ix, fy = y - iy, fz = z - iz, u = fade(fx), v = fade(fy), w = fade(fz);
    int jx = ix + 1, jy = iy + 1, jz = iz + 1;
    if (px) {
        ix = ((ix % px) + px) % px;
        jx = ((jx % px) + px) % px;
    }
    if (py) {
        iy = ((iy % py) + py) % py;
        jy = ((jy % py) + py) % py;
    }
    if (pz) {
        iz = ((iz % pz) + pz) % pz;
        jz = ((jz % pz) + pz) % pz;
    }
    float a = mixf(grad3(lat3(ix, iy, iz), fx, fy, fz), grad3(lat3(jx, iy, iz), fx - 1, fy, fz), u);
    float b = mixf(grad3(lat3(ix, jy, iz), fx, fy - 1, fz), grad3(lat3(jx, jy, iz), fx - 1, fy - 1, fz), u);
    float c = mixf(grad3(lat3(ix, iy, jz), fx, fy, fz - 1), grad3(lat3(jx, iy, jz), fx - 1, fy, fz - 1), u);
    float d = mixf(grad3(lat3(ix, jy, jz), fx, fy - 1, fz - 1), grad3(lat3(jx, jy, jz), fx - 1, fy - 1, fz - 1), u);
    return mixf(mixf(a, b, v), mixf(c, d, v), w);
}
float gg_noise3(float x, float y, float z) { return noise3p(x, y, z, 0, 0, 0); }

float gg_fbm2(float x, float y, int oct) {
    float s = 0, a = 0.5f;
    for (int i = 0; i < oct; i++) {
        s += a * gg_noise2(x, y);
        float nx = 1.6f * x + 1.2f * y + 17.3f, ny = -1.2f * x + 1.6f * y - 9.1f; /* rotate: hides the lattice */
        x = nx;
        y = ny;
        a *= 0.5f;
    }
    return s;
}
float gg_fbm3(float x, float y, float z, int oct) {
    float s = 0, a = 0.5f;
    for (int i = 0; i < oct; i++) {
        s += a * gg_noise3(x, y, z);
        x = x * 2.03f + 11.7f;
        y = y * 2.01f - 5.3f;
        z = z * 1.98f + 3.1f;
        a *= 0.5f;
    }
    return s;
}
float gg_ridged2(float x, float y, int oct) {
    float s = 0, a = 0.5f, w = 1;
    for (int i = 0; i < oct; i++) {
        float n = 1.0f - fabsf(gg_noise2(x, y));
        n *= n * w;
        w = n > 1 ? 1 : n;
        s += a * n;
        float nx = 1.6f * x + 1.2f * y + 17.3f, ny = -1.2f * x + 1.6f * y - 9.1f;
        x = nx;
        y = ny;
        a *= 0.5f;
    }
    return s;
}

static float worley3p(float x, float y, float z, int p) {
    int ix = ifloor(x), iy = ifloor(y), iz = ifloor(z);
    float best = 9.0f;
    for (int k = -1; k <= 1; k++)
        for (int j = -1; j <= 1; j++)
            for (int i = -1; i <= 1; i++) {
                int cx = ix + i, cy = iy + j, cz = iz + k, wx = cx, wy = cy, wz = cz;
                if (p) {
                    wx = ((cx % p) + p) % p;
                    wy = ((cy % p) + p) % p;
                    wz = ((cz % p) + p) % p;
                }
                uint32_t h = lat3(wx, wy, wz);
                float dx = cx + gg_u32_to_unit(h) - x, dy = cy + gg_u32_to_unit(gg_hash32(h)) - y;
                float dz = cz + gg_u32_to_unit(gg_hash32(h ^ 0x5bd1e995U)) - z;
                float d = dx * dx + dy * dy + dz * dz;
                if (d < best) best = d;
            }
    return sqrtf(best);
}
float gg_worley3(float x, float y, float z) { return worley3p(x, y, z, 0); }

void gg_bake_detail_volume(unsigned char* dst, int n) {
#pragma omp parallel for schedule(static)
    for (int k = 0; k < n; k++)
        for (int j = 0; j < n; j++)
            for (int i = 0; i < n; i++) {
                float x = (i + 0.5f) / n, y = (j + 0.5f) / n, z = (k + 0.5f) / n, v = 0, a = 0.5f, w = 0;
                for (int f = 4; f <= 32; f *= 2) {
                    float c = 1.0f - worley3p(x * f, y * f, z * f, f);
                    float g = 0.5f + 0.6f * noise3p(x * f, y * f, z * f, f, f, f);
                    v += a * (0.6f * c + 0.4f * g);
                    w += a;
                    a *= 0.55f;
                }
                v = v / w * 1.35f - 0.12f;
                dst[(k * n + j) * n + i] = (unsigned char)(255.0f * (v < 0 ? 0 : v > 1 ? 1 : v));
            }
}
