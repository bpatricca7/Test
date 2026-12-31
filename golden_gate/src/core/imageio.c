#include "imageio.h"
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ---- DEFLATE: LZ77 with hash chains + dynamic Huffman blocks -------------------- */
typedef struct {
    uint8_t* p;
    size_t n, cap;
    uint64_t bits;
    int nb;
} bitw;
static void bw_byte(bitw* b, uint8_t v) {
    if (b->n == b->cap) {
        b->cap = b->cap * 2 + 4096;
        b->p = realloc(b->p, b->cap);
        if (!b->p) abort();
    }
    b->p[b->n++] = v;
}
static void bw_put(bitw* b, uint32_t v, int n) {
    b->bits |= (uint64_t)v << b->nb;
    b->nb += n;
    while (b->nb >= 8) {
        bw_byte(b, (uint8_t)b->bits);
        b->bits >>= 8;
        b->nb -= 8;
    }
}
static const uint16_t LBASE[29] = {3,  4,  5,  6,  7,  8,  9,  10, 11,  13,  15,  17,  19,  23, 27,
                                   31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258};
static const uint8_t LEXT[29] = {0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0};
static const uint16_t DBASE[30] = {1,    2,    3,    4,    5,    7,    9,    13,    17,    25,
                                   33,   49,   65,   97,   129,  193,  257,  385,   513,   769,
                                   1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577};
static const uint8_t DEXT[30] = {0, 0, 0, 0, 1, 1, 2, 2,  3,  3,  4,  4,  5,  5,  6,
                                 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13};

/* code lengths limited to `maxlen` by flattening the histogram until the tree is shallow enough */
static void huff_lengths(const uint32_t* freq, int n, int maxlen, uint8_t* len) {
    uint32_t f[320];
    int parent[640], heap[320];
    for (int i = 0; i < n; i++) f[i] = freq[i];
    for (;;) {
        uint64_t w[640];
        int hn = 0, next = n;
        for (int i = 0; i < n; i++)
            if (f[i]) {
                w[i] = f[i];
                heap[hn++] = i;
            }
        memset(len, 0, (size_t)n);
        if (hn == 0) return;
        if (hn == 1) {
            len[heap[0]] = 1;
            return;
        }
        while (hn > 1) {
            int m[2];
            for (int k = 0; k < 2; k++) {
                int b = 0;
                for (int i = 1; i < hn; i++)
                    if (w[heap[i]] < w[heap[b]]) b = i;
                m[k] = heap[b];
                heap[b] = heap[--hn];
            }
            w[next] = w[m[0]] + w[m[1]];
            parent[m[0]] = parent[m[1]] = next;
            heap[hn++] = next++;
        }
        int root = next - 1, deepest = 0;
        for (int i = 0; i < n; i++)
            if (f[i]) {
                int d = 0;
                for (int k = i; k != root; k = parent[k]) d++;
                if (d > deepest) deepest = d;
                len[i] = (uint8_t)(d > 255 ? 255 : d);
            }
        if (deepest <= maxlen) return;
        for (int i = 0; i < n; i++)
            if (f[i]) f[i] = f[i] / 2 + 1;
    }
}
static void huff_codes(const uint8_t* len, int n, uint16_t* code) {
    int cnt[16] = {0}, nxt[16], c = 0;
    for (int i = 0; i < n; i++) cnt[len[i]]++;
    cnt[0] = 0;
    for (int b = 1; b < 16; b++) {
        c = (c + cnt[b - 1]) << 1;
        nxt[b] = c;
    }
    for (int i = 0; i < n; i++)
        if (len[i]) {
            int v = nxt[len[i]]++, r = 0;
            for (int b = 0; b < len[i]; b++) r |= ((v >> b) & 1) << (len[i] - 1 - b);
            code[i] = (uint16_t)r;
        }
}
typedef struct {
    uint16_t lit, dist;
} token; /* dist==0: literal */
static int len_sym(int l) {
    int s = 28;
    while (LBASE[s] > l) s--;
    return s;
}
static int dist_sym(int d) {
    int s = 29;
    while (DBASE[s] > d) s--;
    return s;
}

static void emit_block(bitw* b, const token* t, size_t n, int final) {
    uint32_t lf[286] = {0}, df[30] = {0}, cf[19] = {0};
    for (size_t i = 0; i < n; i++)
        if (t[i].dist) {
            lf[257 + len_sym(t[i].lit)]++;
            df[dist_sym(t[i].dist)]++;
        } else
            lf[t[i].lit]++;
    lf[256] = 1;
    if (!df[0]) df[0] = 1;
    if (!df[1]) df[1] = 1;
    uint8_t ll[286], dl[30], cl[19], all[316];
    uint16_t lc[286], dc[30], cc[19];
    huff_lengths(lf, 286, 15, ll);
    huff_lengths(df, 30, 15, dl);
    huff_codes(ll, 286, lc);
    huff_codes(dl, 30, dc);
    memcpy(all, ll, 286);
    memcpy(all + 286, dl, 30);
    for (int i = 0; i < 316; i++) cf[all[i]]++;
    huff_lengths(cf, 19, 7, cl);
    huff_codes(cl, 19, cc);
    static const uint8_t order[19] = {16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15};
    bw_put(b, (uint32_t) final, 1);
    bw_put(b, 2, 2);
    bw_put(b, 286 - 257, 5);
    bw_put(b, 29, 5);
    bw_put(b, 15, 4);
    for (int i = 0; i < 19; i++) bw_put(b, cl[order[i]], 3);
    for (int i = 0; i < 316; i++) bw_put(b, cc[all[i]], cl[all[i]]);
    for (size_t i = 0; i < n; i++) {
        if (!t[i].dist) {
            bw_put(b, lc[t[i].lit], ll[t[i].lit]);
            continue;
        }
        int s = len_sym(t[i].lit), d = dist_sym(t[i].dist);
        bw_put(b, lc[257 + s], ll[257 + s]);
        bw_put(b, (uint32_t)(t[i].lit - LBASE[s]), LEXT[s]);
        bw_put(b, dc[d], dl[d]);
        bw_put(b, (uint32_t)(t[i].dist - DBASE[d]), DEXT[d]);
    }
    bw_put(b, lc[256], ll[256]);
}
static void deflate_all(bitw* b, const uint8_t* s, size_t n) {
    enum { HB = 15, BLOCK = 1 << 16 };
    int32_t *head = malloc(sizeof(int32_t) << HB), *prev = malloc(sizeof(int32_t) * 32768);
    token* tk = malloc(sizeof(token) * (BLOCK + 1));
    size_t nt = 0, i = 0;
    if (!head || !prev || !tk) abort();
    memset(head, 0xff, sizeof(int32_t) << HB);
#define H3(q) ((((uint32_t)s[q] << 16 | (uint32_t)s[(q) + 1] << 8 | s[(q) + 2]) * 2654435761U) >> (32 - HB))
    while (i < n) {
        int best = 0, bd = 0;
        if (i + 3 <= n) {
            int32_t c = head[H3(i)];
            int lim = n - i < 258 ? (int)(n - i) : 258;
            for (int k = 0; k < 48 && c >= 0 && i - (size_t)c <= 32768; k++) {
                if (best < lim && s[(size_t)c + (size_t)best] == s[i + (size_t)best]) {
                    int l = 0;
                    while (l < lim && s[(size_t)c + (size_t)l] == s[i + (size_t)l]) l++;
                    if (l > best) {
                        best = l;
                        bd = (int)(i - (size_t)c);
                        if (l == lim) break;
                    }
                }
                int32_t pc = prev[c & 32767];
                if (pc >= c) break;
                c = pc;
            }
        }
        int step = best >= 4 ? best : 1;
        tk[nt].lit = (uint16_t)(step > 1 ? best : s[i]);
        tk[nt++].dist = (uint16_t)(step > 1 ? bd : 0);
        for (int k = 0; k < step; k++, i++)
            if (i + 3 <= n) {
                uint32_t h = H3(i);
                prev[i & 32767] = head[h];
                head[h] = (int32_t)i;
            }
        if (nt == BLOCK) {
            emit_block(b, tk, nt, i >= n);
            nt = 0;
            if (i >= n) goto done;
        }
    }
    emit_block(b, tk, nt, 1);
done:
    if (b->nb) bw_put(b, 0, 8 - b->nb);
    free(head);
    free(prev);
    free(tk);
}

/* ---- PNG container ----------------------------------------------------------------- */
static uint32_t crc_tab[256];
static uint32_t crc(uint32_t c, const uint8_t* p, size_t n) {
    while (n--) c = crc_tab[(c ^ *p++) & 255] ^ (c >> 8);
    return c;
}
static void be32(uint8_t* p, uint32_t v) {
    p[0] = (uint8_t)(v >> 24);
    p[1] = (uint8_t)(v >> 16);
    p[2] = (uint8_t)(v >> 8);
    p[3] = (uint8_t)v;
}
static void chunk(FILE* f, const char* id, const uint8_t* d, size_t n) {
    uint8_t h[8];
    be32(h, (uint32_t)n);
    memcpy(h + 4, id, 4);
    fwrite(h, 1, 8, f);
    if (n) fwrite(d, 1, n, f);
    uint32_t c = crc(0xffffffffU, h + 4, 4);
    c = crc(c, d, n);
    be32(h, ~c);
    fwrite(h, 1, 4, f);
}
static int paeth(int a, int b, int c) {
    int p = a + b - c, x = abs(p - a), y = abs(p - b), z = abs(p - c);
    return x <= y && x <= z ? a : y <= z ? b : c;
}

int gg_write_png(const char* path, const unsigned char* rgb, int w, int h) {
    for (uint32_t i = 0; i < 256; i++) {
        uint32_t c = i;
        for (int k = 0; k < 8; k++) c = c & 1 ? 0xedb88320U ^ (c >> 1) : c >> 1;
        crc_tab[i] = c;
    }
    size_t row = (size_t)w * 3, n = (row + 1) * (size_t)h;
    uint8_t *raw = malloc(n), *tmp = malloc(row * 5), *zero = calloc(row, 1);
    if (!raw || !tmp || !zero) {
        free(raw);
        free(tmp);
        free(zero);
        return -1;
    }
    for (int y = 0; y < h; y++) {
        const uint8_t *c = rgb + (size_t)y * row, *u = y ? c - row : zero;
        uint8_t* o = raw + (size_t)y * (row + 1);
        long bs = -1;
        int bf = 0;
        for (int f = 0; f < 5; f++) { /* pick the filter with the smallest residual */
            uint8_t* t = tmp + (size_t)f * row;
            long s = 0;
            for (size_t x = 0; x < row; x++) {
                int a = x >= 3 ? c[x - 3] : 0, b = u[x], d = x >= 3 ? u[x - 3] : 0;
                int p = f == 0 ? 0 : f == 1 ? a : f == 2 ? b : f == 3 ? (a + b) / 2 : paeth(a, b, d);
                t[x] = (uint8_t)(c[x] - p);
                s += abs((int8_t)t[x]);
            }
            if (bs < 0 || s < bs) {
                bs = s;
                bf = f;
            }
        }
        o[0] = (uint8_t)bf;
        memcpy(o + 1, tmp + (size_t)bf * row, row);
    }
    bitw b = {0};
    bw_byte(&b, 0x78);
    bw_byte(&b, 0x9c);
    deflate_all(&b, raw, n);
    uint32_t a1 = 1, a2 = 0;
    for (size_t i = 0; i < n; i++) {
        a1 = (a1 + raw[i]) % 65521;
        a2 = (a2 + a1) % 65521;
    }
    uint8_t ad[4];
    be32(ad, a2 << 16 | a1);
    for (int i = 0; i < 4; i++) bw_byte(&b, ad[i]);
    FILE* f = fopen(path, "wb");
    int rc = -1;
    if (f) {
        uint8_t ih[13];
        be32(ih, (uint32_t)w);
        be32(ih + 4, (uint32_t)h);
        ih[8] = 8;
        ih[9] = 2;
        ih[10] = ih[11] = ih[12] = 0;
        fwrite("\x89PNG\r\n\x1a\n", 1, 8, f);
        chunk(f, "IHDR", ih, 13);
        uint8_t srgb = 0;
        chunk(f, "sRGB", &srgb, 1);
        chunk(f, "IDAT", b.p, b.n);
        chunk(f, "IEND", NULL, 0);
        rc = ferror(f) ? -1 : 0;
        if (fclose(f)) rc = -1;
    }
    free(raw);
    free(tmp);
    free(zero);
    free(b.p);
    return rc;
}

int gg_write_pfm(const char* path, const float* rgb, int w, int h) {
    FILE* f = fopen(path, "wb");
    if (!f) return -1;
    fprintf(f, "PF\n%d %d\n-1.0\n", w, h);
    for (int y = h - 1; y >= 0; y--) fwrite(rgb + (size_t)y * (size_t)w * 3, 12, (size_t)w, f);
    int rc = ferror(f) ? -1 : 0;
    if (fclose(f)) rc = -1;
    return rc;
}
int gg_read_pfm(const char* path, float** rgb, int* w, int* h) {
    FILE* f = fopen(path, "rb");
    if (!f) return -1;
    float s;
    int rc = -1;
    *rgb = NULL;
    if (fscanf(f, "PF %d %d %f", w, h, &s) == 3 && *w > 0 && *h > 0 && *w < 65536 && *h < 65536 && fgetc(f) == '\n' &&
        (*rgb = malloc((size_t)*w * (size_t)*h * 12))) {
        rc = 0;
        for (int y = *h - 1; y >= 0; y--)
            if (fread(*rgb + (size_t)y * (size_t)*w * 3, 12, (size_t)*w, f) != (size_t)*w) {
                rc = -1;
                break;
            }
    }
    if (rc) {
        free(*rgb);
        *rgb = NULL;
    }
    fclose(f);
    return rc;
}
