/* imageio.h - dependency-free PNG and PFM output. */
#ifndef GG_IMAGEIO_H
#define GG_IMAGEIO_H
#ifdef __cplusplus
extern "C" {
#endif
int gg_write_png(const char* path, const unsigned char* rgb, int w, int h);
int gg_write_pfm(const char* path, const float* rgb, int w, int h);
int gg_read_pfm(const char* path, float** rgb, int* w, int* h);
#ifdef __cplusplus
}
#endif
#endif
