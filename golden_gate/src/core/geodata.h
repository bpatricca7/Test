/* geodata.h - loads the baked elevation grids and building footprints. */
#ifndef GG_GEODATA_H
#define GG_GEODATA_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct {
    int nx, ny;
    float x0, y0, step;
    float* z;
} gg_heightfield;
int gg_hf_load(gg_heightfield* h, const char* path); /* 0 on success */
void gg_hf_free(gg_heightfield* h);
int gg_hf_contains(const gg_heightfield* h, float x, float y, float margin);
float gg_hf_bilinear(const gg_heightfield* h, float x, float y);
float gg_hf_bspline(const gg_heightfield* h, float x, float y); /* C2-smooth, used close to the camera */

typedef struct {
    float z, height;
    int kind, nverts;
    float (*xy)[2];
} gg_building;
typedef struct {
    int count;
    gg_building* b;
    float (*pool)[2];
} gg_buildings;
int gg_buildings_load(gg_buildings* b, const char* path);
void gg_buildings_free(gg_buildings* b);
#ifdef __cplusplus
}
#endif
#endif
