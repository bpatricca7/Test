/* noise.h - procedural noise. */
#ifndef GG_NOISE_H
#define GG_NOISE_H
#ifdef __cplusplus
extern "C" {
#endif
float gg_noise2(float x, float y); /* gradient noise, about [-1,1] */
float gg_noise3(float x, float y, float z);
float gg_fbm2(float x, float y, int octaves); /* lacunarity 2, gain 0.5       */
float gg_fbm3(float x, float y, float z, int octaves);
float gg_ridged2(float x, float y, int octaves); /* [0,1], sharp crests          */
float gg_worley3(float x, float y, float z);     /* distance to nearest feature  */
/* Bakes an n^3 tiling byte volume of billowy Perlin-Worley detail used to erode fog. */
void gg_bake_detail_volume(unsigned char* dst, int n);
#ifdef __cplusplus
}
#endif
#endif
