#include "geodata.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned char* slurp(const char* path, size_t* len) {
    FILE* f = fopen(path, "rb");
    if (!f) {
        fprintf(stderr, "cannot open %s\n", path);
        return NULL;
    }
    fseek(f, 0, SEEK_END);
    long n = ftell(f);
    fseek(f, 0, SEEK_SET);
    unsigned char* p = n > 0 ? malloc((size_t)n) : NULL;
    if (p && fread(p, 1, (size_t)n, f) != (size_t)n) {
        free(p);
        p = NULL;
    }
    fclose(f);
    *len = p ? (size_t)n : 0;
    return p;
}

int gg_hf_load(gg_heightfield* h, const char* path) {
    size_t len;
    unsigned char* p = slurp(path, &len);
    memset(h, 0, sizeof *h);
    if (!p) return -1;
    if (len < 24 || memcmp(p, "GGH1", 4)) {
        free(p);
        return -2;
    }
    memcpy(&h->nx, p + 4, 4);
    memcpy(&h->ny, p + 8, 4);
    memcpy(&h->x0, p + 12, 4);
    memcpy(&h->y0, p + 16, 4);
    memcpy(&h->step, p + 20, 4);
    if (h->nx < 2 || h->ny < 2 || h->nx > 20000 || h->ny > 20000 || len < 24 + 2 * (size_t)h->nx * (size_t)h->ny) {
        free(p);
        return -3;
    }
    size_t n = (size_t)h->nx * (size_t)h->ny;
    h->z = malloc(n * sizeof(float));
    if (!h->z) {
        free(p);
        return -4;
    }
    for (size_t i = 0; i < n; i++) h->z[i] = (float)(p[24 + 2 * i] | p[25 + 2 * i] << 8) * 0.02f - 50.0f;
    /* the far grid stores its curvature drop separately, see tools/bake_geodata.py */
    free(p);
    return 0;
}
void gg_hf_free(gg_heightfield* h) {
    free(h->z);
    h->z = NULL;
}

int gg_hf_contains(const gg_heightfield* h, float x, float y, float m) {
    return x >= h->x0 + m && y >= h->y0 + m && x <= h->x0 + (h->nx - 1) * h->step - m &&
           y <= h->y0 + (h->ny - 1) * h->step - m;
}
static inline float at(const gg_heightfield* h, int i, int j) {
    i = i < 0 ? 0 : i >= h->nx ? h->nx - 1 : i;
    j = j < 0 ? 0 : j >= h->ny ? h->ny - 1 : j;
    return h->z[(size_t)j * (size_t)h->nx + (size_t)i];
}
float gg_hf_bilinear(const gg_heightfield* h, float x, float y) {
    float u = (x - h->x0) / h->step, v = (y - h->y0) / h->step;
    int i = (int)floorf(u), j = (int)floorf(v);
    u -= i;
    v -= j;
    return (at(h, i, j) * (1 - u) + at(h, i + 1, j) * u) * (1 - v) +
           (at(h, i, j + 1) * (1 - u) + at(h, i + 1, j + 1) * u) * v;
}
float gg_hf_bspline(const gg_heightfield* h, float x, float y) {
    float u = (x - h->x0) / h->step, v = (y - h->y0) / h->step, s = 0;
    int i = (int)floorf(u), j = (int)floorf(v);
    u -= i;
    v -= j;
    float a[4] = {(1 - u) * (1 - u) * (1 - u) / 6, (3 * u * u * u - 6 * u * u + 4) / 6,
                  (-3 * u * u * u + 3 * u * u + 3 * u + 1) / 6, u * u * u / 6};
    float b[4] = {(1 - v) * (1 - v) * (1 - v) / 6, (3 * v * v * v - 6 * v * v + 4) / 6,
                  (-3 * v * v * v + 3 * v * v + 3 * v + 1) / 6, v * v * v / 6};
    for (int q = 0; q < 4; q++)
        for (int p = 0; p < 4; p++) s += a[p] * b[q] * at(h, i + p - 1, j + q - 1);
    return s;
}

int gg_buildings_load(gg_buildings* out, const char* path) {
    size_t len, off = 8;
    unsigned char* p = slurp(path, &len);
    memset(out, 0, sizeof *out);
    if (!p) return -1;
    if (len < 8 || memcmp(p, "GGB1", 4)) {
        free(p);
        return -2;
    }
    int n;
    memcpy(&n, p + 4, 4);
    if (n < 0 || (size_t)n > len / 14) {
        free(p);
        return -3;
    }
    out->b = calloc((size_t)n + 1, sizeof *out->b);
    out->pool = malloc((len / 4 + 1) * sizeof *out->pool);
    if (!out->b || !out->pool) {
        free(p);
        gg_buildings_free(out);
        return -4;
    }
    size_t used = 0;
    for (int i = 0; i < n; i++) {
        if (off + 14 > len) break;
        gg_building* b = &out->b[out->count];
        memcpy(&b->z, p + off, 4);
        memcpy(&b->height, p + off + 4, 4);
        b->kind = p[off + 12];
        b->nverts = p[off + 13];
        b->xy = out->pool + used;
        off += 14;
        if (off + 4u * (size_t)b->nverts > len) break;
        for (int k = 0; k < b->nverts; k++, off += 4) {
            int16_t q[2];
            memcpy(q, p + off, 4);
            out->pool[used][0] = q[0] * 0.25f + 4000.0f;
            out->pool[used][1] = q[1] * 0.25f - 8000.0f;
            used++;
        }
        out->count++;
    }
    free(p);
    return 0;
}
void gg_buildings_free(gg_buildings* b) {
    free(b->b);
    free(b->pool);
    memset(b, 0, sizeof *b);
}
