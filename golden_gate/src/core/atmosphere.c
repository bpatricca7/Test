#include "atmosphere.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

enum { NW = 16, TH = 64, TM = 256, MH = 32, MM = 32, SA = 192, SE = 256, AA = 64, AE = 64, AD = 48 };
#define RG 6371000.0
#define RT 6471000.0
#define PI 3.14159265358979323846
#define AP_MAX 70000.0f

/* ozone absorption cross-section, 400..700 nm in 20 nm steps, m^2 */
static const double O3[NW] = {1.527e-27, 5.52e-27,  1.582e-26, 3.669e-26, 7.752e-26, 1.48e-25,  2.139e-25, 3.091e-25,
                              4.266e-25, 4.398e-25, 5.019e-25, 3.74e-25,  2.662e-25, 1.852e-25, 1.209e-25, 7.455e-26};

struct gg_atmosphere {
    gg_atmo_params p;
    double ray[NW], mie[NW], mie_ext[NW], o3[NW], solar[NW], torgb[NW][3];
    float (*trans)[NW];         /* [TH*TM]  optical transmittance to space */
    float (*ms)[NW];            /* [MH*MM]  isotropic multiple scattering  */
    float (*sky)[3];            /* [SA*SE]                                 */
    float (*apT)[3], (*apS)[3]; /* [AA*AE*AD]                              */
    float sun_az;
};

/* CIE 1931 fits, Wyman, Sloan & Shirley 2013 */
static double lobe(double x, double m, double s1, double s2) {
    double t = (x - m) / (x < m ? s1 : s2);
    return exp(-0.5 * t * t);
}
static void cie_xyz(double l, double c[3]) {
    c[0] = 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
    c[1] = 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
    c[2] = 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8);
}
static double planck(double nm, double T) {
    double l = nm * 1e-9;
    return 1.0 / (pow(l * 1e6, 5) * (exp(0.014387769 / (l * T)) - 1));
}

static void densities(const gg_atmosphere* a, double h, double* r, double* m, double* o) {
    if (h < 0) h = 0;
    *r = exp(-h / 8000.0);
    *m = exp(-h / a->p.haze_height);
    *o = fmax(0, 1 - fabs(h - 25000.0) / 15000.0);
}
static double hit_sphere(double r, double mu, double R) { /* distance to the far side, or -1 */
    double d = r * r * (mu * mu - 1) + R * R;
    return d < 0 ? -1 : -r * mu + sqrt(d);
}
static int hits_ground(double r, double mu) { return mu < 0 && r * r * (mu * mu - 1) + RG * RG >= 0; }
static double horizon_mu(double r) { return -sqrt(fmax(0, 1 - RG * RG / (r * r))); }

static void lut_trans(const gg_atmosphere* a, double h, double mu, double T[NW]) {
    /* mu axis runs from the local horizon to the zenith with resolution packed at the horizon */
    double mh = horizon_mu(RG + fmax(h, 0));
    if (mu < mh - 0.002) {
        for (int w = 0; w < NW; w++) T[w] = 0;
        return;
    }
    double y = sqrt(fmin(1, fmax(0, h) / (RT - RG))) * (TH - 1),
           x = sqrt(fmin(1, fmax(0, (mu - mh) / (1 - mh)))) * (TM - 1);
    int j = (int)fmin(y, TH - 2), i = (int)fmin(x, TM - 2);
    double v = y - j, u = x - i;
    const float *p = a->trans[j * TM + i], *q = a->trans[j * TM + i + 1], *r = a->trans[(j + 1) * TM + i],
                *s = a->trans[(j + 1) * TM + i + 1];
    for (int w = 0; w < NW; w++) T[w] = (p[w] * (1 - u) + q[w] * u) * (1 - v) + (r[w] * (1 - u) + s[w] * u) * v;
}
static void lut_ms(const gg_atmosphere* a, double h, double mus, double M[NW]) {
    double y = sqrt(fmin(1, fmax(0, h) / (RT - RG))) * (MH - 1), x = (0.5 + 0.5 * mus) * (MM - 1);
    int j = (int)fmin(y, MH - 2), i = (int)fmin(fmax(x, 0), MM - 2);
    double v = y - j, u = x - i;
    const float *p = a->ms[j * MM + i], *q = a->ms[j * MM + i + 1], *r = a->ms[(j + 1) * MM + i],
                *s = a->ms[(j + 1) * MM + i + 1];
    for (int w = 0; w < NW; w++) M[w] = (p[w] * (1 - u) + q[w] * u) * (1 - v) + (r[w] * (1 - u) + s[w] * u) * v;
}
static double phase_r(double c) { return 3 / (16 * PI) * (1 + c * c); }
static double hg(double c, double g) { return (1 - g * g) / (4 * PI * pow(1 + g * g - 2 * g * c, 1.5)); }
static double phase_m(double c) { return 0.93 * hg(c, 0.78) + 0.07 * hg(c, -0.25); }

/* one marching step: updates throughput T and radiance L */
static void step(const gg_atmosphere* a, double h, double mus, double ds, double pr, double pm, double T[NW],
                 double L[NW]) {
    double r, m, o, Ts[NW], M[NW];
    densities(a, h, &r, &m, &o);
    lut_trans(a, h, mus, Ts);
    lut_ms(a, h, mus, M);
    for (int w = 0; w < NW; w++) {
        double sr = a->ray[w] * r, sm = a->mie[w] * m, ext = sr + a->mie_ext[w] * m + a->o3[w] * o;
        double S = a->solar[w] * (Ts[w] * (sr * pr + sm * pm) + M[w] * (sr + sm)), t = exp(-ext * ds);
        L[w] += T[w] * (ext > 1e-12 ? S * (1 - t) / ext : S * ds);
        T[w] *= t;
    }
}
static void to_rgb(const gg_atmosphere* a, const double L[NW], float rgb[3]) {
    double c[3] = {0, 0, 0};
    for (int w = 0; w < NW; w++)
        for (int k = 0; k < 3; k++) c[k] += L[w] * a->torgb[w][k];
    for (int k = 0; k < 3; k++) rgb[k] = (float)fmax(c[k], 0);
}
/* radiance along a view ray starting at the observer; optionally records aerial-perspective slices */
static void march(const gg_atmosphere* a, const double d[3], int steps, double dmax, double T[NW], double L[NW],
                  int ap_slot) {
    const float* s = a->p.sun_dir;
    double r0 = RG + a->p.observer_alt, cosv = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
    double pr = phase_r(cosv), pm = phase_m(cosv), t0 = 0;
    for (int w = 0; w < NW; w++) T[w] = 1, L[w] = 0;
    for (int i = 0; i < steps; i++) {
        double u = (double)(i + 1) / steps, t1 = dmax * u * u, t = 0.5 * (t0 + t1), z = r0 + d[2] * t, x = d[0] * t,
               y = d[1] * t;
        double r = sqrt(x * x + y * y + z * z);
        step(a, r - RG, (x * s[0] + y * s[1] + z * s[2]) / r, t1 - t0, pr, pm, T, L);
        t0 = t1;
        if (ap_slot >= 0) {
            float tr[3], one[3];
            double W[NW], O[NW];
            for (int w = 0; w < NW; w++) W[w] = T[w] * a->solar[w], O[w] = a->solar[w];
            to_rgb(a, W, tr);
            to_rgb(a, O, one);
            int k = ap_slot * AD + i;
            for (int c = 0; c < 3; c++) a->apT[k][c] = tr[c] / one[c];
            to_rgb(a, L, a->apS[k]);
        }
    }
}

static double el_from_v(double v) { return v * v * PI / 2; } /* dense near the horizon */

gg_atmosphere* gg_atmo_create(const gg_atmo_params* p) {
    gg_atmosphere* a = calloc(1, sizeof *a);
    if (!a) return NULL;
    a->p = *p;
    a->sun_az = atan2f(p->sun_dir[1], p->sun_dir[0]);
    a->trans = malloc(sizeof(float[NW]) * TH * TM);
    a->ms = malloc(sizeof(float[NW]) * MH * MM);
    a->sky = malloc(sizeof(float[3]) * SA * SE);
    a->apT = malloc(sizeof(float[3]) * AA * AE * AD);
    a->apS = malloc(sizeof(float[3]) * AA * AE * AD);
    if (!a->trans || !a->ms || !a->sky || !a->apT || !a->apS) {
        gg_atmo_free(a);
        return NULL;
    }
    double sumY = 0;
    for (int w = 0; w < NW; w++) {
        double nm = 400 + 20 * w, um = nm / 1000, c[3];
        cie_xyz(nm, c);
        a->ray[w] = 1.24062e-6 * pow(um, -4);
        a->mie[w] = p->haze * pow(um / 0.55, -0.9);
        a->mie_ext[w] = a->mie[w] / 0.96;
        a->o3[w] = O3[w] * 300 * 2.687e20 / 15000;
        a->solar[w] = planck(nm, 5778) / planck(550, 5778);
        sumY += c[1];
        a->torgb[w][0] = 3.2406 * c[0] - 1.5372 * c[1] - 0.4986 * c[2];
        a->torgb[w][1] = -0.9689 * c[0] + 1.8758 * c[1] + 0.0415 * c[2];
        a->torgb[w][2] = 0.0557 * c[0] - 0.2040 * c[1] + 1.0570 * c[2];
    }
    for (int w = 0; w < NW; w++)
        for (int k = 0; k < 3; k++) a->torgb[w][k] /= sumY;

#pragma omp parallel for schedule(dynamic, 1)
    for (int j = 0; j < TH; j++)
        for (int i = 0; i < TM; i++) {
            double y = (double)j / (TH - 1), h = y * y * (RT - RG), r = RG + h, mh = horizon_mu(r),
                   x = (double)i / (TM - 1);
            double mu = mh + (1 - mh) * x * x, D = hit_sphere(r, mu, RT), od[3] = {0, 0, 0};
            const int N = 160;
            for (int k = 0; k < N; k++) {
                double u0 = (double)k / N, u1 = (double)(k + 1) / N, t0 = D * u0 * u0, t1 = D * u1 * u1,
                       t = 0.5 * (t0 + t1), dr, dm, dz;
                densities(a, sqrt(r * r + t * t + 2 * r * mu * t) - RG, &dr, &dm, &dz);
                od[0] += dr * (t1 - t0);
                od[1] += dm * (t1 - t0);
                od[2] += dz * (t1 - t0);
            }
            for (int w = 0; w < NW; w++)
                a->trans[j * TM + i][w] = (float)exp(-(a->ray[w] * od[0] + a->mie_ext[w] * od[1] + a->o3[w] * od[2]));
        }
    /* multiple scattering: second-order source + geometric series for the rest */
    memset(a->ms, 0, sizeof(float[NW]) * MH * MM);
#pragma omp parallel for schedule(dynamic, 1)
    for (int j = 0; j < MH; j++)
        for (int i = 0; i < MM; i++) {
            double y = (double)j / (MH - 1), h = fmax(1, y * y * (RT - RG)), r0 = RG + h, mus = 2.0 * i / (MM - 1) - 1,
                   ss = sqrt(1 - mus * mus);
            double L2[NW] = {0}, F[NW] = {0};
            const int NT = 12, NP = 8, N = 24;
            for (int q = 0; q < NT; q++)
                for (int f = 0; f < NP; f++) {
                    double mu = -1 + 2 * (q + 0.5) / NT, ph = 2 * PI * (f + 0.5) / NP, st = sqrt(1 - mu * mu),
                           dx = st * cos(ph);
                    int g = hits_ground(r0, mu);
                    double D = g ? -r0 * mu - sqrt(r0 * r0 * (mu * mu - 1) + RG * RG) : hit_sphere(r0, mu, RT), T[NW],
                           t0 = 0;
                    for (int w = 0; w < NW; w++) T[w] = 1;
                    for (int k = 0; k < N; k++) {
                        double u = (double)(k + 1) / N, t1 = D * u * u, t = 0.5 * (t0 + t1), z = r0 + mu * t,
                               x = dx * t, yy = st * sin(ph) * t, r = sqrt(x * x + yy * yy + z * z);
                        double dr, dm, dz, Ts[NW];
                        densities(a, r - RG, &dr, &dm, &dz);
                        lut_trans(a, r - RG, (x * ss + z * mus) / r, Ts);
                        for (int w = 0; w < NW; w++) {
                            double sc = a->ray[w] * dr + a->mie[w] * dm,
                                   ext = a->ray[w] * dr + a->mie_ext[w] * dm + a->o3[w] * dz,
                                   t_ = exp(-ext * (t1 - t0));
                            double in = ext > 1e-14 ? (1 - t_) / ext : t1 - t0;
                            L2[w] += T[w] * sc * Ts[w] * in / (4 * PI) / (NT * NP);
                            F[w] += T[w] * sc * in / (NT * NP);
                            T[w] *= t_;
                        }
                        t0 = t1;
                    }
                    if (g) {
                        double z = r0 + mu * D, x = dx * D, yy = st * sin(ph) * D, r = sqrt(x * x + yy * yy + z * z),
                               m = (x * ss + z * mus) / r, Ts[NW];
                        if (m > 0) {
                            lut_trans(a, 0, m, Ts);
                            for (int w = 0; w < NW; w++) L2[w] += T[w] * Ts[w] * m * 0.1 / PI / (NT * NP);
                        }
                    }
                }
            for (int w = 0; w < NW; w++) a->ms[j * MM + i][w] = (float)(L2[w] / (1 - fmin(F[w], 0.95)));
        }
#pragma omp parallel for schedule(dynamic, 1)
    for (int j = 0; j < SE; j++)
        for (int i = 0; i < SA; i++) {
            double el = el_from_v((double)j / (SE - 1)), az = PI * i / (SA - 1), T[NW], L[NW],
                   d[3] = {cos(el) * cos(az + a->sun_az), cos(el) * sin(az + a->sun_az), sin(el)};
            march(a, d, 96, hit_sphere(RG + p->observer_alt, d[2], RT), T, L, -1);
            to_rgb(a, L, a->sky[j * SA + i]);
        }
#pragma omp parallel for schedule(dynamic, 1)
    for (int j = 0; j < AE; j++)
        for (int i = 0; i < AA; i++) { /* elevation -90..90, dense at 0 */
            double v = 2.0 * j / (AE - 1) - 1, el = v * fabs(v) * PI / 2, az = PI * i / (AA - 1), T[NW], L[NW];
            double d[3] = {cos(el) * cos(az + a->sun_az), cos(el) * sin(az + a->sun_az), sin(el)};
            march(a, d, AD, AP_MAX, T, L, j * AA + i);
        }
    return a;
}
void gg_atmo_free(gg_atmosphere* a) {
    if (!a) return;
    free(a->trans);
    free(a->ms);
    free(a->sky);
    free(a->apT);
    free(a->apS);
    free(a);
}

void gg_atmo_sun_irradiance(const gg_atmosphere* a, float alt, float rgb[3]) {
    double T[NW];
    lut_trans(a, alt, a->p.sun_dir[2], T);
    for (int w = 0; w < NW; w++) T[w] *= a->solar[w];
    to_rgb(a, T, rgb);
}
static float rel_azimuth(const gg_atmosphere* a, const float d[3]) {
    float az = fabsf(atan2f(d[1], d[0]) - a->sun_az);
    return az > (float)PI ? 2 * (float)PI - az : az;
}
void gg_atmo_sky(const gg_atmosphere* a, const float d[3], float rgb[3]) {
    float el = asinf(fmaxf(0, fminf(1, d[2]))), y = sqrtf(el / (float)(PI / 2)) * (SE - 1),
          x = rel_azimuth(a, d) / (float)PI * (SA - 1);
    int j = (int)fminf(y, SE - 2), i = (int)fminf(x, SA - 2);
    float v = y - j, u = x - i;
    const float (*s)[3] = (const float (*)[3])a->sky + j * SA + i;
    for (int c = 0; c < 3; c++)
        rgb[c] = (s[0][c] * (1 - u) + s[1][c] * u) * (1 - v) + (s[SA][c] * (1 - u) + s[SA + 1][c] * u) * v;
}
void gg_atmo_aerial(const gg_atmosphere* a, const float d[3], float dist, float trans[3], float ins[3]) {
    float el = asinf(fmaxf(-1, fminf(1, d[2]))) / (float)(PI / 2),
          y = (0.5f + 0.5f * copysignf(sqrtf(fabsf(el)), el)) * (AE - 1);
    float x = rel_azimuth(a, d) / (float)PI * (AA - 1), z = sqrtf(fminf(1, dist / AP_MAX)) * AD - 1;
    float f = 1;
    if (z < 0) {
        f = dist / (AP_MAX / (AD * AD));
        z = 0;
    } /* linear ramp inside the first slice */
    int j = (int)fminf(y, AE - 2), i = (int)fminf(x, AA - 2), k = (int)fminf(z, AD - 2);
    float v = y - j, u = x - i, t = z - k;
    float T[3] = {0, 0, 0}, S[3] = {0, 0, 0};
    for (int q = 0; q < 8; q++) {
        float w = (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q & 4 ? t : 1 - t);
        int n = ((j + ((q >> 1) & 1)) * AA + i + (q & 1)) * AD + k + (q >> 2);
        for (int c = 0; c < 3; c++) T[c] += w * a->apT[n][c], S[c] += w * a->apS[n][c];
    }
    for (int c = 0; c < 3; c++) trans[c] = 1 + (T[c] - 1) * f, ins[c] = S[c] * f;
}
void gg_atmo_transmittance_up(const gg_atmosphere* a, float se, float top, float rgb[3]) {
    double r = RG + a->p.observer_alt, D = hit_sphere(r, fmaxf(se, 0), RG + top), W[NW], O[NW], od[3] = {0, 0, 0};
    const int N = 48;
    float w1[3];
    for (int i = 0; i < N; i++) {
        double t = D * (i + 0.5) / N, dr, dm, dz;
        densities(a, sqrt(r * r + t * t + 2 * r * fmaxf(se, 0) * t) - RG, &dr, &dm, &dz);
        od[0] += dr * D / N;
        od[1] += dm * D / N;
        od[2] += dz * D / N;
    }
    for (int w = 0; w < NW; w++)
        O[w] = a->solar[w], W[w] = O[w] * exp(-(a->ray[w] * od[0] + a->mie_ext[w] * od[1] + a->o3[w] * od[2]));
    to_rgb(a, W, rgb);
    to_rgb(a, O, w1);
    for (int c = 0; c < 3; c++) rgb[c] /= w1[c];
}
