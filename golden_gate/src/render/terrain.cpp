// terrain.cpp - lidar-derived ground, refined near the camera and roughened on cliffs.
#include "scene_parts.hpp"
#include "../core/noise.h"
#include <cstdio>

bool Terrain::load(const std::string& d) {
    return !gg_hf_load(&headlands, (d + "/headlands_2m.ggh").c_str()) &&
           !gg_hf_load(&presidio, (d + "/presidio_3m.ggh").c_str()) &&
           !gg_hf_load(&city, (d + "/city_12m.ggh").c_str()) && !gg_hf_load(&far_, (d + "/far_150m.ggh").c_str());
}
// sub-grid relief: gentle hummocks on slopes, fractured rock where it is steep
static float relief(float x, float y, float slope, float z) {
    float dry = smoothstep(0.2f, 3.0f, z), rock = smoothstep(0.75f, 1.35f, slope);
    float r = 0.22f * gg_fbm2(x * 0.35f, y * 0.35f, 4) * smoothstep(0.08f, 0.35f, slope);
    if (rock > 0)
        r +=
            rock * (2.6f * (gg_ridged2(x * 0.085f + 3, y * 0.085f, 5) - 0.55f) + 0.7f * gg_fbm2(x * 0.6f, y * 0.6f, 3));
    return r * dry;
}
float Terrain::height(float x, float y) const {
    if (gg_hf_contains(&headlands, x, y, 6)) {
        float z = gg_hf_bspline(&headlands, x, y) - kSeaLevel;
        if (z < 0.1f) return z;
        float gx = gg_hf_bilinear(&headlands, x + 3, y) - gg_hf_bilinear(&headlands, x - 3, y),
              gy = gg_hf_bilinear(&headlands, x, y + 3) - gg_hf_bilinear(&headlands, x, y - 3);
        return z + relief(x, y, std::sqrt(gx * gx + gy * gy) / 6, z);
    }
    if (gg_hf_contains(&presidio, x, y, 6)) {
        float z = gg_hf_bspline(&presidio, x, y);
        if (z > -5) {
            z -= kSeaLevel;
            float gx = gg_hf_bilinear(&presidio, x + 4, y) - gg_hf_bilinear(&presidio, x - 4, y),
                  gy = gg_hf_bilinear(&presidio, x, y + 4) - gg_hf_bilinear(&presidio, x, y - 4);
            return z + relief(x, y, std::sqrt(gx * gx + gy * gy) / 8, z);
        }
    }
    if (gg_hf_contains(&city, x, y, 24)) {
        float z = gg_hf_bspline(&city, x, y);
        if (z > -2) return z - kSeaLevel;
    }
    if (gg_hf_contains(&far_, x, y, 300)) return gg_hf_bspline(&far_, x, y) - kSeaLevel;
    return -50;
}
V3 Terrain::normal(float x, float y, float e) const {
    return normalize({height(x - e, y) - height(x + e, y), height(x, y - e) - height(x, y + e), 2 * e});
}

template <class Skip>
static void grid_mesh(Mesh& m, const Terrain& t, float x0, float y0, float step, int nx, int ny, uint16_t mat,
                      Skip&& skip) {
    std::vector<float> z(size_t(nx) * ny);
    std::vector<int> id(size_t(nx) * ny, -1);
#pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < ny; j++)
        for (int i = 0; i < nx; i++) z[size_t(j) * nx + i] = t.height(x0 + i * step, y0 + j * step);
    std::vector<uint32_t> cells;
    for (int j = 0; j + 1 < ny; j++)
        for (int i = 0; i + 1 < nx; i++) {
            size_t a = size_t(j) * nx + i;
            float hi = std::max(std::max(z[a], z[a + 1]), std::max(z[a + nx], z[a + nx + 1]));
            if (hi < -0.4f || skip(x0 + i * step, y0 + j * step, step)) continue;
            cells.push_back(uint32_t(a));
            for (size_t k : {a, a + 1, a + nx, a + nx + 1}) id[k] = 1;
        }
    uint32_t base = uint32_t(m.verts.size()), n = 0;
    for (auto& k : id)
        if (k > 0) k = int(n++);
    m.verts.resize(base + n);
#pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < ny; j++)
        for (int i = 0; i < nx; i++) {
            size_t a = size_t(j) * nx + i;
            if (id[a] < 0) continue;
            float x = x0 + i * step, y = y0 + j * step;
            m.verts[base + id[a]] = {{x, y, std::max(z[a], -3.0f)}, t.normal(x, y, step * 0.75f)};
        }
    for (uint32_t a : cells) {
        uint32_t p = base + id[a], q = base + id[a + 1], r = base + id[a + nx], s = base + id[a + nx + 1];
        if (std::fabs(z[a] - z[a + nx + 1]) < std::fabs(z[a + 1] - z[a + nx])) {
            m.tri(p, q, s, mat);
            m.tri(p, s, r, mat);
        } else {
            m.tri(p, q, r, mat);
            m.tri(q, s, r, mat);
        }
    }
}

void Terrain::build(Mesh& m, V3 cam, float quality) const {
    float ns = quality >= 1 ? 0.5f : 1.0f, R = 150;
    int nn = int(2 * R / ns) + 1;
    float nx0 = std::floor(cam.x - R), ny0 = std::floor(cam.y - R);
    grid_mesh(m, *this, nx0, ny0, ns, nn, nn, M_HEADLAND, [](float, float, float) { return false; });
    auto inside = [](const gg_heightfield& h, float x, float y, float s, float mg) {
        return x > h.x0 + mg && y > h.y0 + mg && x + s < h.x0 + (h.nx - 1) * h.step - mg &&
               y + s < h.y0 + (h.ny - 1) * h.step - mg;
    };
    grid_mesh(m, *this, headlands.x0 + 8, headlands.y0 + 8, 2, headlands.nx - 8, headlands.ny - 8, M_HEADLAND,
              [&](float x, float y, float s) {
                  return x > nx0 + 1 && y > ny0 + 1 && x + s < nx0 + 2 * R - 1 && y + s < ny0 + 2 * R - 1;
              });
    grid_mesh(m, *this, presidio.x0 + 9, presidio.y0 + 9, 3, presidio.nx - 6, presidio.ny - 6, M_CITYGROUND,
              [&](float x, float y, float s) { return inside(headlands, x, y, s, 12); });
    grid_mesh(m, *this, city.x0 + 24, city.y0 + 24, 12, city.nx - 4, city.ny - 4, M_CITYGROUND,
              [&](float x, float y, float s) {
                  return inside(presidio, x, y, s, 20) || inside(headlands, x, y, s, 20) ||
                         gg_hf_bilinear(&city, x + 6, y + 6) < -2;
              });
    grid_mesh(m, *this, far_.x0 + 450, far_.y0 + 450, 150, far_.nx - 6, far_.ny - 6, M_FAR,
              [&](float x, float y, float s) {
                  return y > -500 || (inside(city, x, y, s, 100) && gg_hf_bilinear(&city, x + 75, y + 75) > -2);
              });
}

void Terrain::build_shore() {
    shore.assign(size_t(SW) * SH, 1e6f);
    auto at = [&](int i, int j) -> float& { return shore[size_t(j) * SW + i]; };
    for (int j = 0; j < SH; j++)
        for (int i = 0; i < SW; i++) {
            float x = SX + i * SS, y = SY + j * SS, z = -8;
            if (gg_hf_contains(&headlands, x, y, 4))
                z = gg_hf_bilinear(&headlands, x, y);
            else if (gg_hf_contains(&presidio, x, y, 4))
                z = gg_hf_bilinear(&presidio, x, y);
            else if (gg_hf_contains(&city, x, y, 13))
                z = gg_hf_bilinear(&city, x, y);
            if (z - kSeaLevel > 0.15f) at(i, j) = 0;
            if (std::fabs(x) < 47 && std::fabs(y + bridge::kSpan) < 24) at(i, j) = 0; // south pier fender
        }
    for (int j = 1; j < SH; j++)
        for (int i = 1; i + 1 < SW; i++)
            at(i, j) = std::min(at(i, j), std::min(std::min(at(i - 1, j), at(i, j - 1)) + SS,
                                                   std::min(at(i - 1, j - 1), at(i + 1, j - 1)) + SS * 1.414f));
    for (int j = SH - 2; j >= 0; j--)
        for (int i = SW - 2; i > 0; i--)
            at(i, j) = std::min(at(i, j), std::min(std::min(at(i + 1, j), at(i, j + 1)) + SS,
                                                   std::min(at(i + 1, j + 1), at(i - 1, j + 1)) + SS * 1.414f));
}
float Terrain::shore_distance(float x, float y) const {
    float u = (x - SX) / SS, v = (y - SY) / SS;
    if (!(u >= 0 && v >= 0 && u < SW - 1 && v < SH - 1)) return 1e6f;
    int i = int(u), j = int(v);
    u -= i;
    v -= j;
    const float* p = &shore[size_t(j) * SW + i];
    return mix(mix(p[0], p[1], u), mix(p[SW], p[SW + 1], u), v);
}
