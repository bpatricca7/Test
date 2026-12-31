// vec.hpp - minimal 3-vector maths.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>

constexpr float kPi = 3.14159265358979f;

struct V3 {
    float x = 0, y = 0, z = 0;
    float operator[](int i) const { return (&x)[i]; }
    float& operator[](int i) { return (&x)[i]; }
};
inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 operator*(V3 a, V3 b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline V3 operator*(float s, V3 a) { return a * s; }
inline V3 operator/(V3 a, float s) { return a * (1.0f / s); }
inline V3 operator-(V3 a) { return {-a.x, -a.y, -a.z}; }
inline V3& operator+=(V3& a, V3 b) { return a = a + b; }
inline V3& operator*=(V3& a, V3 b) { return a = a * b; }
inline V3& operator*=(V3& a, float s) { return a = a * s; }
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float length(V3 a) { return std::sqrt(dot(a, a)); }
inline V3 normalize(V3 a) {
    float l = length(a);
    return l > 0 ? a / l : V3{0, 0, 1};
}
inline V3 vmin(V3 a, V3 b) { return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}; }
inline V3 vmax(V3 a, V3 b) { return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)}; }
inline float maxc(V3 a) { return std::max(a.x, std::max(a.y, a.z)); }
inline float luma(V3 a) { return 0.2126f * a.x + 0.7152f * a.y + 0.0722f * a.z; }
inline float mix(float a, float b, float t) { return a + (b - a) * t; }
inline V3 mix(V3 a, V3 b, float t) { return a + (b - a) * t; }
inline float clamp(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
inline float sat(float x) { return clamp(x, 0, 1); }
inline float smoothstep(float a, float b, float x) {
    float t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
}
inline float sqr(float x) { return x * x; }

struct Frame { // orthonormal basis around n (Duff et al. 2017)
    V3 t, b, n;
    explicit Frame(V3 n_) : n(n_) {
        float s = std::copysign(1.0f, n.z), a = -1.0f / (s + n.z), c = n.x * n.y * a;
        t = {1 + s * n.x * n.x * a, s * c, -s * n.x};
        b = {c, s + n.y * n.y * a, -n.y};
    }
    V3 to_world(V3 v) const { return t * v.x + b * v.y + n * v.z; }
    V3 to_local(V3 v) const { return {dot(v, t), dot(v, b), dot(v, n)}; }
};
