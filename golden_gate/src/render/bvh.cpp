#include "bvh.hpp"
#include <atomic>
#include <cfloat>

namespace {
struct Ref {
    V3 lo;
    uint32_t id;
    V3 hi;
    uint32_t pad;
};
struct Bin {
    V3 lo{FLT_MAX, FLT_MAX, FLT_MAX}, hi{-FLT_MAX, -FLT_MAX, -FLT_MAX};
    uint32_t n = 0;
};
} // namespace
static float half_area(V3 lo, V3 hi) {
    V3 d = hi - lo;
    return d.x < 0 ? 0 : d.x * d.y + d.y * d.z + d.z * d.x;
}

struct Builder {
    struct N2 {
        V3 lo, hi;
        uint32_t left, first, count;
    }; // count>0: leaf, children are left and left+1
    std::vector<Ref> refs;
    std::vector<N2> n2;
    std::atomic<uint32_t> used{0};
    uint32_t leaf_size;

    void split(uint32_t node, uint32_t first, uint32_t count) {
        N2& n = n2[node];
        Bin all;
        V3 clo{FLT_MAX, FLT_MAX, FLT_MAX}, chi{-FLT_MAX, -FLT_MAX, -FLT_MAX};
        for (uint32_t i = first; i < first + count; i++) {
            const Ref& r = refs[i];
            all.lo = vmin(all.lo, r.lo);
            all.hi = vmax(all.hi, r.hi);
            V3 c = r.lo + r.hi;
            clo = vmin(clo, c);
            chi = vmax(chi, c);
        }
        n.lo = all.lo;
        n.hi = all.hi;
        n.first = first;
        n.count = count;
        n.left = 0;
        if (count <= leaf_size) return;
        constexpr int NB = 16;
        float best = FLT_MAX;
        int bax = -1, bbin = 0;
        V3 ext = chi - clo;
        if (maxc(ext) > 0) {
            Bin b[3][NB];
            V3 k;
            for (int a = 0; a < 3; a++) k[a] = ext[a] > 0 ? NB * 0.99999f / ext[a] : 0;
            for (uint32_t i = first; i < first + count; i++) {
                const Ref& r = refs[i];
                V3 c = r.lo + r.hi;
                for (int a = 0; a < 3; a++) {
                    Bin& q = b[a][std::min(NB - 1, int((c[a] - clo[a]) * k[a]))];
                    q.lo = vmin(q.lo, r.lo);
                    q.hi = vmax(q.hi, r.hi);
                    q.n++;
                }
            }
            for (int a = 0; a < 3; a++)
                if (ext[a] > 0) {
                    float ra[NB];
                    uint32_t rn[NB];
                    Bin acc;
                    for (int i = NB - 1; i > 0; i--) {
                        acc.lo = vmin(acc.lo, b[a][i].lo);
                        acc.hi = vmax(acc.hi, b[a][i].hi);
                        acc.n += b[a][i].n;
                        ra[i] = half_area(acc.lo, acc.hi);
                        rn[i] = acc.n;
                    }
                    acc = Bin{};
                    for (int i = 0; i < NB - 1; i++) {
                        acc.lo = vmin(acc.lo, b[a][i].lo);
                        acc.hi = vmax(acc.hi, b[a][i].hi);
                        acc.n += b[a][i].n;
                        if (!acc.n || !rn[i + 1]) continue;
                        float c =
                            half_area(acc.lo, acc.hi) * float((acc.n + 7) / 8) + ra[i + 1] * float((rn[i + 1] + 7) / 8);
                        if (c < best) {
                            best = c;
                            bax = a;
                            bbin = i;
                        }
                    }
                }
        }
        uint32_t mid = first + count / 2;
        if (bax >= 0) {
            float k = NB * 0.99999f / ext[bax], o = clo[bax];
            Ref* m = std::partition(refs.data() + first, refs.data() + first + count, [&](const Ref& r) {
                return std::min(NB - 1, int((r.lo[bax] + r.hi[bax] - o) * k)) <= bbin;
            });
            mid = uint32_t(m - refs.data());
        }
        if (mid == first || mid == first + count) mid = first + count / 2;
        uint32_t l = used.fetch_add(2);
        n.left = l;
        n.count = 0;
        uint32_t c1 = mid - first, c2 = count - c1;
        if (count > 8192) {
#pragma omp task
            split(l, first, c1);
#pragma omp task
            split(l + 1, mid, c2);
        } else {
            split(l, first, c1);
            split(l + 1, mid, c2);
        }
    }
    template <class MakeLeaf> uint32_t collapse(Bvh8& out, uint32_t node, MakeLeaf&& make_leaf) {
        if (n2[node].count && node != 0) return make_leaf(n2[node]);
        uint32_t id = uint32_t(out.nodes.size());
        out.nodes.emplace_back();
        uint32_t kids[8];
        int n = 0;
        if (n2[node].count)
            kids[n++] = node;
        else {
            kids[0] = n2[node].left;
            kids[1] = kids[0] + 1;
            n = 2;
        }
        while (n < 8) {
            int b = -1;
            float ba = -1;
            for (int i = 0; i < n; i++)
                if (!n2[kids[i]].count) {
                    float a = half_area(n2[kids[i]].lo, n2[kids[i]].hi);
                    if (a > ba) ba = a, b = i;
                }
            if (b < 0) break;
            uint32_t l = n2[kids[b]].left;
            kids[b] = l;
            kids[n++] = l + 1;
        }
        Node8 q;
        std::memset(&q, 0, sizeof q);
        for (int i = 0; i < 8; i++)
            for (int a = 0; a < 3; a++) {
                q.lo[a][i] = i < n ? n2[kids[i]].lo[a] : FLT_MAX;
                q.hi[a][i] = i < n ? n2[kids[i]].hi[a] : -FLT_MAX;
            }
        for (int i = 0; i < n; i++)
            q.child[i] = kids[i] == node ? make_leaf(n2[node]) : collapse(out, kids[i], make_leaf);
        out.nodes[id] = q;
        return id;
    }
    void run(uint32_t leaf) {
        leaf_size = leaf;
        n2.resize(refs.size() * 2 + 2);
        used = 1;
#pragma omp parallel
#pragma omp single
        split(0, 0, uint32_t(refs.size()));
    }
};

void Bvh8::build_mesh(const Mesh& m) {
    nodes.clear();
    blocks.clear();
    if (m.tris.empty()) return;
    Builder b;
    b.refs.resize(m.tris.size());
#pragma omp parallel for
    for (size_t i = 0; i < m.tris.size(); i++) {
        const Tri& t = m.tris[i];
        V3 p = m.verts[t.v[0]].p, q = m.verts[t.v[1]].p, r = m.verts[t.v[2]].p;
        b.refs[i] = {vmin(p, vmin(q, r)), uint32_t(i), vmax(p, vmax(q, r)), 0};
    }
    b.run(8);
    nodes.reserve(m.tris.size() / 20 + 8);
    blocks.reserve(m.tris.size() / 5 + 8);
    b.collapse(*this, 0, [&](const Builder::N2& n) {
        Tri8 k;
        std::memset(&k, 0, sizeof k);
        for (uint32_t i = 0; i < 8; i++) {
            k.prim[i] = ~0u;
            if (i >= n.count) continue; // zero edges never hit
            uint32_t id = b.refs[n.first + i].id;
            const Tri& t = m.tris[id];
            V3 p = m.verts[t.v[0]].p, e1 = m.verts[t.v[1]].p - p, e2 = m.verts[t.v[2]].p - p;
            for (int a = 0; a < 3; a++) {
                k.v0[a][i] = p[a];
                k.e1[a][i] = e1[a];
                k.e2[a][i] = e2[a];
            }
            k.prim[i] = id;
        }
        blocks.push_back(k);
        return kLeaf | uint32_t(blocks.size() - 1);
    });
    bounds_lo = b.n2[0].lo;
    bounds_hi = b.n2[0].hi;
}
void Bvh8::build_boxes(const std::vector<V3>& lo, const std::vector<V3>& hi) {
    nodes.clear();
    blocks.clear();
    if (lo.empty()) return;
    Builder b;
    b.refs.resize(lo.size());
    for (size_t i = 0; i < lo.size(); i++) b.refs[i] = {lo[i], uint32_t(i), hi[i], 0};
    b.run(1);
    b.collapse(*this, 0, [&](const Builder::N2& n) { return kLeaf | b.refs[n.first].id; });
    bounds_lo = b.n2[0].lo;
    bounds_hi = b.n2[0].hi;
}

// Moeller-Trumbore on eight triangles; returns the index of the closest hit or -1
template <bool ANY> static inline int hit8(const Tri8& k, const Ray& r, float& T, float& U, float& V) {
#ifdef GG_AVX2
    using F = __m256;
    auto L = [](const float* p) { return _mm256_load_ps(p); };
    F dx = _mm256_set1_ps(r.d.x), dy = _mm256_set1_ps(r.d.y), dz = _mm256_set1_ps(r.d.z);
    F e1x = L(k.e1[0]), e1y = L(k.e1[1]), e1z = L(k.e1[2]), e2x = L(k.e2[0]), e2y = L(k.e2[1]), e2z = L(k.e2[2]);
    F px = _mm256_fmsub_ps(dy, e2z, _mm256_mul_ps(dz, e2y)), py = _mm256_fmsub_ps(dz, e2x, _mm256_mul_ps(dx, e2z)),
      pz = _mm256_fmsub_ps(dx, e2y, _mm256_mul_ps(dy, e2x));
    F det = _mm256_fmadd_ps(e1x, px, _mm256_fmadd_ps(e1y, py, _mm256_mul_ps(e1z, pz))),
      inv = _mm256_div_ps(_mm256_set1_ps(1), det);
    F sx = _mm256_sub_ps(_mm256_set1_ps(r.o.x), L(k.v0[0])), sy = _mm256_sub_ps(_mm256_set1_ps(r.o.y), L(k.v0[1])),
      sz = _mm256_sub_ps(_mm256_set1_ps(r.o.z), L(k.v0[2]));
    F u = _mm256_mul_ps(_mm256_fmadd_ps(sx, px, _mm256_fmadd_ps(sy, py, _mm256_mul_ps(sz, pz))), inv);
    F qx = _mm256_fmsub_ps(sy, e1z, _mm256_mul_ps(sz, e1y)), qy = _mm256_fmsub_ps(sz, e1x, _mm256_mul_ps(sx, e1z)),
      qz = _mm256_fmsub_ps(sx, e1y, _mm256_mul_ps(sy, e1x));
    F v = _mm256_mul_ps(_mm256_fmadd_ps(dx, qx, _mm256_fmadd_ps(dy, qy, _mm256_mul_ps(dz, qz))), inv);
    F t = _mm256_mul_ps(_mm256_fmadd_ps(e2x, qx, _mm256_fmadd_ps(e2y, qy, _mm256_mul_ps(e2z, qz))), inv);
    F z = _mm256_setzero_ps(),
      ok = _mm256_and_ps(_mm256_and_ps(_mm256_cmp_ps(u, z, _CMP_GE_OQ), _mm256_cmp_ps(v, z, _CMP_GE_OQ)),
                         _mm256_cmp_ps(_mm256_add_ps(u, v), _mm256_set1_ps(1), _CMP_LE_OQ));
    ok = _mm256_and_ps(ok, _mm256_and_ps(_mm256_cmp_ps(t, _mm256_set1_ps(r.tmin), _CMP_GT_OQ),
                                         _mm256_cmp_ps(t, _mm256_set1_ps(r.tmax), _CMP_LT_OQ)));
    uint32_t m = uint32_t(_mm256_movemask_ps(ok));
    if (!m) return -1;
    if (ANY) return 0;
    alignas(32) float ta[8], ua[8], va[8];
    _mm256_store_ps(ta, t);
    _mm256_store_ps(ua, u);
    _mm256_store_ps(va, v);
    int b = -1;
    while (m) {
        int i = __builtin_ctz(m);
        m &= m - 1;
        if (b < 0 || ta[i] < ta[b]) b = i;
    }
    T = ta[b];
    U = ua[b];
    V = va[b];
    return b;
#else
    int b = -1;
    float best = r.tmax;
    for (int i = 0; i < 8; i++) {
        V3 e1{k.e1[0][i], k.e1[1][i], k.e1[2][i]}, e2{k.e2[0][i], k.e2[1][i], k.e2[2][i]}, p = cross(r.d, e2);
        float det = dot(e1, p);
        if (det == 0) continue;
        float inv = 1 / det;
        V3 s = r.o - V3{k.v0[0][i], k.v0[1][i], k.v0[2][i]};
        float u = dot(s, p) * inv;
        if (u < 0 || u > 1) continue;
        V3 q = cross(s, e1);
        float v = dot(r.d, q) * inv;
        if (v < 0 || u + v > 1) continue;
        float t = dot(e2, q) * inv;
        if (t > r.tmin && t < best) {
            best = t;
            b = i;
            T = t;
            U = u;
            V = v;
            if (ANY) return 0;
        }
    }
    return b;
#endif
}
bool Bvh8::intersect(Ray& r, Hit& h) const {
    bool any = false;
    traverse(r, [&](uint32_t b, Ray& q) {
        float t, u, v;
        int i = hit8<false>(blocks[b], q, t, u, v);
        if (i >= 0) {
            q.tmax = t;
            h.t = t;
            h.u = u;
            h.v = v;
            h.prim = blocks[b].prim[i];
            any = true;
        }
        return false;
    });
    return any;
}
bool Bvh8::occluded(const Ray& r) const {
    Ray q = r;
    return traverse(q, [&](uint32_t b, Ray& s) {
        float t, u, v;
        return hit8<true>(blocks[b], s, t, u, v) >= 0;
    });
}

// ---- scene ------------------------------------------------------------------------------------
uint32_t Scene::add_proto(Mesh&& m) {
    protos.push_back(std::make_unique<Mesh>(std::move(m)));
    proto_bvhs.push_back(std::make_unique<Bvh8>());
    proto_bvhs.back()->build_mesh(*protos.back());
    return uint32_t(protos.size() - 1);
}
void Scene::place(uint32_t proto, V3 pos, float yaw, V3 up, float s, uint32_t seed, float zs) {
    V3 z = normalize(up), h{std::cos(yaw), std::sin(yaw), 0}, y = normalize(cross(z, h)), x = cross(y, z);
    Instance I;
    I.mesh = proto;
    I.seed = seed;
    I.scale_inv = 1 / s;
    V3 ax[3] = {x, y, z};
    float sc[3] = {s, s, s * zs};
    for (int r = 0; r < 3; r++) {
        for (int c = 0; c < 3; c++) I.m[r][c] = ax[r][c] / sc[r];
        I.m[r][3] = -dot(ax[r], pos) / sc[r];
    }
    const Bvh8& b = *proto_bvhs[proto];
    V3 lo{FLT_MAX, FLT_MAX, FLT_MAX}, hi = -lo;
    for (int k = 0; k < 8; k++) {
        V3 q{(k & 1 ? b.bounds_hi : b.bounds_lo).x * sc[0], (k & 2 ? b.bounds_hi : b.bounds_lo).y * sc[1],
             (k & 4 ? b.bounds_hi : b.bounds_lo).z * sc[2]};
        V3 w = pos + x * q.x + y * q.y + z * q.z;
        lo = vmin(lo, w);
        hi = vmax(hi, w);
    }
    instances.push_back(I);
    inst_lo.push_back(lo);
    inst_hi.push_back(hi);
}
void Scene::commit() {
    world_bvh.build_mesh(world);
    tlas.build_boxes(inst_lo, inst_hi);
    inst_lo = {};
    inst_hi = {};
}

static inline Ray to_object(const Instance& I, const Ray& r) {
    Ray q;
    q.tmin = r.tmin;
    q.tmax = r.tmax;
    for (int k = 0; k < 3; k++) {
        q.o[k] = I.m[k][0] * r.o.x + I.m[k][1] * r.o.y + I.m[k][2] * r.o.z + I.m[k][3];
        q.d[k] = I.m[k][0] * r.d.x + I.m[k][1] * r.d.y + I.m[k][2] * r.d.z;
    }
    return q;
}
bool Scene::intersect(Ray& r, Hit& h) const {
    bool any = world_bvh.intersect(r, h);
    if (any) h.inst = ~0u;
    tlas.traverse(r, [&](uint32_t i, Ray& w) {
        Ray q = to_object(instances[i], w);
        Hit g;
        if (proto_bvhs[instances[i].mesh]->intersect(q, g)) {
            w.tmax = g.t;
            h = g;
            h.inst = i;
            any = true;
        }
        return false;
    });
    return any;
}
bool Scene::occluded(const Ray& r) const {
    if (world_bvh.occluded(r)) return true;
    Ray w = r;
    return tlas.traverse(
        w, [&](uint32_t i, Ray& q) { return proto_bvhs[instances[i].mesh]->occluded(to_object(instances[i], q)); });
}
