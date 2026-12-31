/* ocean.h - FFT wind-sea + swell heightfield (Tessendorf-style synthesis). */
#ifndef GG_OCEAN_H
#define GG_OCEAN_H
#ifdef __cplusplus
extern "C" {
#endif
enum { GG_OCEAN_N = 512, GG_OCEAN_CASCADES = 3 };
typedef struct {
    float size[GG_OCEAN_CASCADES];      /* tile edge, m */
    float (*tex[GG_OCEAN_CASCADES])[4]; /* height, d/dx, d/dy, crest sharpness */
    float hmax;
} gg_ocean;
/* wind and swell directions are the directions the waves travel towards (radians, math convention) */
int gg_ocean_create(gg_ocean* o, float wind_ms, float wind_dir, float fetch_m, float swell_amp, float swell_dir,
                    unsigned seed);
void gg_ocean_free(gg_ocean* o);
void gg_ocean_sample(const gg_ocean* o, float x, float y, float out[4]);
#ifdef __cplusplus
}
#endif
#endif
