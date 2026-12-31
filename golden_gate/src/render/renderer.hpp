// renderer.hpp - sky, water, camera and the volumetric path integrator.
#pragma once
#include "film.hpp"
#include "fog.hpp"
#include "materials.hpp"
#include "../core/atmosphere.h"
#include "../core/ocean.h"

struct Camera {
    V3 pos;
    float azimuth;
    float hfov;
    float shift_y;
    float roll = 0;
}; // always level: verticals stay vertical, framing uses lens shift
struct RenderParams {
    int w = 1280, h = 720, spp = 64, pass_spp = 16;
    int max_surface = 6, max_scatter = 160;
    float clamp = 6;
    float x0 = 0, y0 = 0, x1 = 1, y1 = 1;
};

class SkyDome { // clear sky + high cirrus baked to a map that is dense at the horizon
public:
    void build(const gg_atmosphere* a, V3 sun, float cirrus);
    V3 radiance(V3 d) const;

private:
    static constexpr int W = 4096, H = 1024;
    std::vector<V3> map;
    std::vector<V3> clear;
};

class Renderer {
public:
    Scene scene;
    Terrain terrain;
    FogVolume fog;
    std::vector<ObjInfo> objs;
    std::vector<Wake> wakes;
    gg_atmosphere* atmo = nullptr;
    gg_ocean ocean{};
    SkyDome sky;
    Shader shader{&scene, &terrain, &objs};
    V3 sun_dir, sun_E;
    Camera cam;
    void render(const RenderParams& p, Film& film, int first_sample, int nsamples) const;

private:
    struct WaterHit {
        V3 n;
        float foam;
        float alpha;
    };
    struct Aux {
        V3 albedo, normal;
        float depth;
    };
    V3 trace(Ray r, float px_angle, gg_rng& rng, const float u4[4], const RenderParams& p, Aux& aux) const;
    bool water_intersect(const Ray& r, bool detailed, float& t, float slope[4]) const;
    WaterHit water_surface(V3 p, V3 d, float t, const float slope[4], gg_rng& rng) const;
    bool sun_visible(V3 p, V3 n) const;
    void aerial(V3 d, float t, V3& T, V3& S) const { gg_atmo_aerial(atmo, &d.x, t, &T.x, &S.x); }
};
