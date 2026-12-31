// scene_parts.hpp - material ids, geometry helpers and the builders for each part of the scene.
#pragma once
#include "bvh.hpp"
#include "../core/geodata.h"
#include "../core/rng.h"
#include <string>

enum Mat : uint16_t {
    M_STEEL,
    M_CABLE,
    M_CONCRETE,
    M_ROAD,
    M_SIDEWALK,
    M_LAMP,
    M_BEACON,
    M_HEADLAND,
    M_CITYGROUND,
    M_FAR,
    M_WALL,
    M_ROOF,
    M_GLASSWALL,
    M_LEAF,
    M_TREELEAF,
    M_BARK,
    M_GRASS,
    M_CARPAINT,
    M_CARGLASS,
    M_RUBBER,
    M_HEADLIGHT,
    M_TAILLIGHT,
    M_SAIL,
    M_HULL,
    M_WHITEPAINT,
    M_CONTAINER,
    M_SUTRO
};

namespace geom {
void obox(Mesh& m, V3 c, V3 ax, V3 ay, V3 az, uint16_t mat, uint32_t obj = 0); // half-axes
inline void box(Mesh& m, V3 lo, V3 hi, uint16_t mat, uint32_t obj = 0) {
    V3 h = (hi - lo) * 0.5f;
    obox(m, (lo + hi) * 0.5f, {h.x, 0, 0}, {0, h.y, 0}, {0, 0, h.z}, mat, obj);
}
void beam(Mesh& m, V3 a, V3 b, float w, float h, uint16_t mat, V3 up = {0, 0, 1},
          uint32_t obj = 0); // full width / height
void tube(Mesh& m, const std::vector<V3>& pts, float r, int sides, uint16_t mat, uint32_t obj = 0);
} // namespace geom

namespace bridge {
constexpr float kSpan = 1280.2f, kSide = 342.9f, kHalf = 13.72f, kCableTop = 227.0f, kPanel = 7.62f;
float road_z(float y);  // roadway surface elevation
float cable_z(float y); // main cable centreline
void build(Mesh& m);
} // namespace bridge

struct Terrain {
    gg_heightfield headlands{}, presidio{}, city{}, far_{};
    static constexpr float kSeaLevel = 0.9f; // mean sea level in the NAVD88 datum of the source grids
    bool load(const std::string& dir);
    float height(float x, float y) const; // ground elevation above the water plane, metres
    V3 normal(float x, float y, float e) const;
    void build(Mesh& m, V3 cam, float quality) const;
    // approximate distance to the nearest shoreline for surf, metres (0 on land)
    void build_shore();
    float shore_distance(float x, float y) const;

private:
    std::vector<float> shore;
    static constexpr int SW = 700, SH = 1300;
    static constexpr float SX = -1900, SY = -3600, SS = 4;
};

struct ObjInfo {
    float base = 0, height = 0;
    uint32_t seed = 0;
    uint32_t style = 0;
};

struct ViewWedge {
    V3 cam;
    float az, half;
    bool contains(float x, float y, float margin) const;
};

void build_city(Mesh& m, std::vector<ObjInfo>& objs, const Terrain& t, const std::string& dir, const ViewWedge& w);
void scatter_trees(Scene& s, const Terrain& t, const std::string& dir, const ViewWedge& w, float quality);
void scatter_headland_plants(Scene& s, const Terrain& t, const ViewWedge& w, float quality);
void place_traffic(Scene& s, uint32_t seed);
struct Wake {
    float x, y, dx, dy, len, width;
};
void place_vessels(Scene& s, std::vector<Wake>& wakes);
