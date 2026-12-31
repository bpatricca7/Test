#include "scene_parts.hpp"
namespace geom {
void obox(Mesh& m, V3 c, V3 x, V3 y, V3 z, uint16_t mat, uint32_t obj) {
    uint32_t b = uint32_t(m.verts.size());
    for (int i = 0; i < 8; i++)
        m.vert(c + x * (i & 1 ? 1.f : -1.f) + y * (i & 2 ? 1.f : -1.f) + z * (i & 4 ? 1.f : -1.f));
    static const uint8_t f[12][3] = {{0, 2, 3}, {0, 3, 1}, {4, 5, 7}, {4, 7, 6}, {0, 1, 5}, {0, 5, 4},
                                     {2, 6, 7}, {2, 7, 3}, {0, 4, 6}, {0, 6, 2}, {1, 3, 7}, {1, 7, 5}};
    for (auto& t : f) m.tri(b + t[0], b + t[1], b + t[2], mat, obj);
}
void beam(Mesh& m, V3 a, V3 b, float w, float h, uint16_t mat, V3 up, uint32_t obj) {
    V3 d = b - a, n = normalize(d);
    if (std::fabs(dot(n, up)) > 0.99f) up = {0, 1, 0};
    V3 s = normalize(cross(n, up)), u = cross(s, n);
    obox(m, (a + b) * 0.5f, d * 0.5f, s * (w * 0.5f), u * (h * 0.5f), mat, obj);
}
void tube(Mesh& m, const std::vector<V3>& p, float r, int ns, uint16_t mat, uint32_t obj) {
    uint32_t base = uint32_t(m.verts.size());
    for (size_t i = 0; i < p.size(); i++) {
        V3 d = normalize(p[std::min(i + 1, p.size() - 1)] - p[i ? i - 1 : 0]),
           up = std::fabs(d.z) > 0.95f ? V3{0, 1, 0} : V3{0, 0, 1}, s = normalize(cross(d, up)), u = cross(s, d);
        for (int k = 0; k < ns; k++) {
            float a = 2 * kPi * k / ns;
            V3 n = s * std::cos(a) + u * std::sin(a);
            m.vert(p[i] + n * r, n);
        }
    }
    for (uint32_t i = 0; i + 1 < p.size(); i++)
        for (int k = 0; k < ns; k++) {
            uint32_t a = base + i * ns + k, b = base + i * ns + (k + 1) % ns;
            m.tri(a, b, b + ns, mat, obj);
            m.tri(a, b + ns, a + ns, mat, obj);
        }
}
} // namespace geom
