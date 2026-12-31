// bvh.hpp - 8-wide SIMD bounding volume hierarchy with one level of instancing.
#pragma once
#include "vec.hpp"
#include <cstring>
#include <memory>
#include <vector>
#if defined(__AVX2__) && defined(__FMA__)
#include <immintrin.h>
#define GG_AVX2 1
#endif

struct Ray {
    V3 o;
    float tmin;
    V3 d;
    float tmax;
};
struct Hit {
    float t = 0, u = 0, v = 0;
    uint32_t prim = ~0u, inst = ~0u;
};

struct Vertex {
    V3 p, n;
}; // n == 0 means "use the face normal"
struct Tri {
    uint32_t v[3];
    uint16_t mat;
    uint16_t pad;
    uint32_t obj;
};

struct Mesh {
    std::vector<Vertex> verts;
    std::vector<Tri> tris;
    uint32_t vert(V3 p, V3 n = {0, 0, 0}) {
        verts.push_back({p, n});
        return uint32_t(verts.size() - 1);
    }
    void tri(uint32_t a, uint32_t b, uint32_t c, uint16_t mat, uint32_t obj = 0) {
        tris.push_back({{a, b, c}, mat, 0, obj});
    }
    void quad(V3 a, V3 b, V3 c, V3 d, uint16_t mat, uint32_t obj = 0) {
        uint32_t i = vert(a);
        vert(b);
        vert(c);
        vert(d);
        tri(i, i + 1, i + 2, mat, obj);
        tri(i, i + 2, i + 3, mat, obj);
    }
    void append(const Mesh& m) {
        uint32_t o = uint32_t(verts.size());
        verts.insert(verts.end(), m.verts.begin(), m.verts.end());
        tris.reserve(tris.size() + m.tris.size());
        for (Tri t : m.tris) {
            for (auto& i : t.v) i += o;
            tris.push_back(t);
        }
    }
};

template <class T> struct AlignedAlloc {
    using value_type = T;
    AlignedAlloc() = default;
    template <class U> AlignedAlloc(const AlignedAlloc<U>&) {}
    T* allocate(size_t n) {
        void* p = ::operator new(n * sizeof(T), std::align_val_t(64));
        return static_cast<T*>(p);
    }
    void deallocate(T* p, size_t) { ::operator delete(p, std::align_val_t(64)); }
    template <class U> bool operator==(const AlignedAlloc<U>&) const { return true; }
};

struct alignas(32) Node8 {
    float lo[3][8], hi[3][8];
    uint32_t child[8];
    uint32_t pad[8];
};
struct alignas(32) Tri8 {
    float v0[3][8], e1[3][8], e2[3][8];
    uint32_t prim[8];
    uint32_t pad[8];
};

class Bvh8 {
public:
    static constexpr uint32_t kLeaf = 0x80000000u;
    void build_mesh(const Mesh& m);                                         // leaves are Tri8 blocks
    void build_boxes(const std::vector<V3>& lo, const std::vector<V3>& hi); // leaves are single items
    bool intersect(Ray& r, Hit& h) const;
    bool occluded(const Ray& r) const;
    V3 bounds_lo, bounds_hi;
    size_t bytes() const { return nodes.size() * sizeof(Node8) + blocks.size() * sizeof(Tri8); }
    bool empty() const { return nodes.empty(); }
    // leaf(item, ray) -> true to stop the traversal early
    template <class Leaf> bool traverse(Ray& r, Leaf&& leaf) const;

private:
    std::vector<Node8, AlignedAlloc<Node8>> nodes;
    std::vector<Tri8, AlignedAlloc<Tri8>> blocks;
    friend struct Builder;
};

template <class Leaf> bool Bvh8::traverse(Ray& r, Leaf&& leaf) const {
    if (nodes.empty()) return false;
    struct Entry {
        float t;
        uint32_t c;
    } stack[192];
    int sp = 0;
    auto safe = [](float d) { return std::fabs(d) < 1e-12f ? std::copysign(1e12f, d) : 1.0f / d; };
    const float inv[3] = {safe(r.d.x), safe(r.d.y), safe(r.d.z)};
    const bool neg[3] = {inv[0] < 0, inv[1] < 0, inv[2] < 0};
#ifdef GG_AVX2
    const __m256 ox = _mm256_set1_ps(r.o.x), oy = _mm256_set1_ps(r.o.y), oz = _mm256_set1_ps(r.o.z);
    const __m256 ix = _mm256_set1_ps(inv[0]), iy = _mm256_set1_ps(inv[1]), iz = _mm256_set1_ps(inv[2]);
    const __m256 tmin = _mm256_set1_ps(r.tmin), grow = _mm256_set1_ps(1.0000005f);
#endif
    uint32_t cur = 0;
    float curt = r.tmin;
    for (;;) {
        if (curt <= r.tmax) {
            if (cur & kLeaf) {
                if (leaf(cur & ~kLeaf, r)) return true;
            } else {
                const Node8& n = nodes[cur];
                alignas(32) float t0[8];
                uint32_t mask;
#ifdef GG_AVX2
                __m256 ax = _mm256_mul_ps(_mm256_sub_ps(_mm256_load_ps(neg[0] ? n.hi[0] : n.lo[0]), ox), ix);
                __m256 ay = _mm256_mul_ps(_mm256_sub_ps(_mm256_load_ps(neg[1] ? n.hi[1] : n.lo[1]), oy), iy);
                __m256 az = _mm256_mul_ps(_mm256_sub_ps(_mm256_load_ps(neg[2] ? n.hi[2] : n.lo[2]), oz), iz);
                __m256 bx = _mm256_mul_ps(_mm256_sub_ps(_mm256_load_ps(neg[0] ? n.lo[0] : n.hi[0]), ox), ix);
                __m256 by = _mm256_mul_ps(_mm256_sub_ps(_mm256_load_ps(neg[1] ? n.lo[1] : n.hi[1]), oy), iy);
                __m256 bz = _mm256_mul_ps(_mm256_sub_ps(_mm256_load_ps(neg[2] ? n.lo[2] : n.hi[2]), oz), iz);
                __m256 a = _mm256_max_ps(_mm256_max_ps(ax, ay), _mm256_max_ps(az, tmin));
                __m256 b = _mm256_min_ps(_mm256_min_ps(bx, by), _mm256_min_ps(bz, _mm256_set1_ps(r.tmax)));
                mask = uint32_t(_mm256_movemask_ps(_mm256_cmp_ps(a, _mm256_mul_ps(b, grow), _CMP_LE_OQ)));
                _mm256_store_ps(t0, a);
#else
                mask = 0;
                for (int i = 0; i < 8; i++) {
                    float a = r.tmin, b = r.tmax;
                    for (int k = 0; k < 3; k++) {
                        a = std::max(a, ((neg[k] ? n.hi : n.lo)[k][i] - r.o[k]) * inv[k]);
                        b = std::min(b, ((neg[k] ? n.lo : n.hi)[k][i] - r.o[k]) * inv[k]);
                    }
                    t0[i] = a;
                    if (a <= b * 1.0000005f) mask |= 1u << i;
                }
#endif
                if (mask) {
                    // push far-to-near so the closest child is visited next
                    int base = sp;
                    while (mask) {
                        int i = __builtin_ctz(mask);
                        mask &= mask - 1;
                        Entry e{t0[i], n.child[i]};
                        int k = sp++;
                        while (k > base && stack[k - 1].t < e.t) {
                            stack[k] = stack[k - 1];
                            k--;
                        }
                        stack[k] = e;
                    }
                }
            }
        }
        if (sp == 0) return false;
        --sp;
        cur = stack[sp].c;
        curt = stack[sp].t;
    }
}

struct Instance {
    float m[3][4];   // world -> object
    float scale_inv; // uniform scale, for normals
    uint32_t mesh, seed;
};

struct Scene {
    Mesh world;
    Bvh8 world_bvh;
    std::vector<std::unique_ptr<Mesh>> protos;
    std::vector<std::unique_ptr<Bvh8>> proto_bvhs;
    std::vector<Instance> instances;
    Bvh8 tlas;

    uint32_t add_proto(Mesh&& m);
    // place a prototype: yaw about z, then tilt so that its z axis follows `up`
    void place(uint32_t proto, V3 pos, float yaw, V3 up, float scale, uint32_t seed, float zscale = 1.0f);
    void commit();
    bool intersect(Ray& r, Hit& h) const;
    bool occluded(const Ray& r) const;

private:
    std::vector<V3> inst_lo, inst_hi;
};
