/* rng.h - small, fast hashing and random numbers shared by the C and C++ code. */
#ifndef GG_RNG_H
#define GG_RNG_H
#include <stdint.h>

static inline uint32_t gg_hash32(uint32_t x) {
    x ^= x >> 16;
    x *= 0x7feb352dU;
    x ^= x >> 15;
    x *= 0x846ca68bU;
    x ^= x >> 16;
    return x;
}
static inline uint32_t gg_hash_combine(uint32_t a, uint32_t b) {
    return gg_hash32(a ^ (b + 0x9e3779b9U + (a << 6) + (a >> 2)));
}
static inline float gg_u32_to_unit(uint32_t x) { return (float)(x >> 8) * 0x1p-24f; }

typedef struct {
    uint64_t state;
} gg_rng;

static inline void gg_rng_seed(gg_rng* r, uint64_t seed) {
    seed += 0x9e3779b97f4a7c15ULL;
    seed = (seed ^ (seed >> 30)) * 0xbf58476d1ce4e5b9ULL;
    seed = (seed ^ (seed >> 27)) * 0x94d049bb133111ebULL;
    r->state = seed ^ (seed >> 31);
}
/* PCG-XSH-RR */
static inline uint32_t gg_rng_u32(gg_rng* r) {
    uint64_t s = r->state;
    r->state = s * 6364136223846793005ULL + 1442695040888963407ULL;
    uint32_t x = (uint32_t)(((s >> 18) ^ s) >> 27), rot = (uint32_t)(s >> 59);
    return (x >> rot) | (x << ((32 - rot) & 31));
}
static inline float gg_rng_f(gg_rng* r) { return gg_u32_to_unit(gg_rng_u32(r)); }
static inline float gg_rng_range(gg_rng* r, float a, float b) { return a + (b - a) * gg_rng_f(r); }
#endif
