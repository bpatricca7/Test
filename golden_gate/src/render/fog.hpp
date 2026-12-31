// fog.hpp - the marine layer: a heterogeneous scattering volume on a sparse majorant grid.
#pragma once
#include "vec.hpp"
#include "../core/rng.h"
#include <vector>

struct FogParams {
    float sigma = 0.042f;
    float amount = 1.0f;
    uint32_t seed = 1;
};

class FogVolume {
public:
    static constexpr float kG = 0.85f; // forward-scattering asymmetry of fog droplets
    void build(const FogParams& p, V3 sun, float quality);
    // Free-flight sampling (delta tracking). `scale` is used for similarity-reduced high-order scattering.
    bool sample(V3 o, V3 d, float tmin, float tmax, float scale, gg_rng& r, float& t) const;
    float sun_tau(V3 p) const; // optical depth from p to the sun
    float density(V3 p) const; // [0,1]
    bool enabled() const { return sigma > 0; }

private:
    static constexpr float X0 = -5000, Y0 = -5400, X1 = 4200, Y1 = 1000, ZT = 240;
    float base(float x, float y, float z) const;  // trilinear lookup of the coarse field
    float shape(float x, float y, float z) const; // the procedural definition that gets baked
    void column(float x, float y, float& top, float& soft) const;
    float sigma = 0, cell = 8, cz = 5;
    int nx = 0, ny = 0, nz = 0;
    std::vector<uint8_t> grid, maj, detail;
    int mx = 0, my = 0, mz = 0;
    static constexpr int MB = 8, MZ = 6, DN = 64;
    std::vector<float> tau;
    int tx = 0, ty = 0, tz = 0;
    float tc = 16, tcz = 10;
    FogParams prm;
};
