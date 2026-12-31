/* atmosphere.h - spectral clear-sky model.
 *
 * Rayleigh + marine aerosol + ozone on a spherical Earth, 16 wavelengths, single
 * scattering ray-marched and higher orders folded in with an isotropic
 * multiple-scattering table. Results are converted to linear Rec.709.          */
#ifndef GG_ATMOSPHERE_H
#define GG_ATMOSPHERE_H
#ifdef __cplusplus
extern "C" {
#endif
typedef struct {
    float sun_dir[3];   /* unit vector towards the sun, z up            */
    float haze;         /* aerosol scattering at 550 nm, 1/m, sea level */
    float haze_height;  /* aerosol scale height, m                      */
    float observer_alt; /* m                                            */
} gg_atmo_params;
typedef struct gg_atmosphere gg_atmosphere;

gg_atmosphere* gg_atmo_create(const gg_atmo_params* p);
void gg_atmo_free(gg_atmosphere* a);
/* sun irradiance on a plane facing the sun, at altitude `alt` */
void gg_atmo_sun_irradiance(const gg_atmosphere* a, float alt, float rgb[3]);
/* sky radiance (no sun disc); below the horizon it returns the horizon value */
void gg_atmo_sky(const gg_atmosphere* a, const float dir[3], float rgb[3]);
/* transmittance and in-scattered light over the first `dist` metres of a view ray */
void gg_atmo_aerial(const gg_atmosphere* a, const float dir[3], float dist, float trans[3], float inscatter[3]);
/* transmittance from the observer up to altitude `top` */
void gg_atmo_transmittance_up(const gg_atmosphere* a, float sin_el, float top, float rgb[3]);
#ifdef __cplusplus
}
#endif
#endif
