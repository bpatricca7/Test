// materials.hpp - procedural surface shading (everything is computed, nothing is an image texture).
#pragma once
#include "scene_parts.hpp"

struct Surface {
    V3 p, ng, ns;                       // position, geometric and shading normals (facing the viewer)
    V3 albedo{0.5f, 0.5f, 0.5f}, trans; // diffuse reflectance and diffuse transmittance
    V3 emit;
    float alpha = 0.3f; // GGX roughness
    float f0 = 0.04f;   // dielectric reflectance at normal incidence, 0 disables the coat
    float metal = 0;
};
struct Shader {
    const Scene* scene;
    const Terrain* terrain;
    const std::vector<ObjInfo>* objs;
    void operator()(const Ray& r, const Hit& h, float footprint, Surface& s) const;
};
