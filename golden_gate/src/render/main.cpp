// main.cpp - command line driver.
#include "renderer.hpp"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <map>
#include <omp.h>

using Clock = std::chrono::steady_clock;
static double since(Clock::time_point t) { return std::chrono::duration<double>(Clock::now() - t).count(); }
static const char* kHelp =
    "golden_gate - a volumetric path tracer with one very specific scene\n\n"
    "  golden_gate [options]            render, then write <out>.png and <out>.film\n"
    "  golden_gate --develop <f.film>   re-process an existing render (exposure, denoise, ...)\n\n"
    "  --size WxH        image size                      (1800x1200)\n"
    "  --spp N           samples per pixel               (128)\n"
    "  --time SECONDS    stop after this long            (off)\n"
    "  --resume          continue from <out>.film\n"
    "  --out PATH        output path without extension   (output/golden_gate)\n"
    "  --data DIR        baked elevation / footprints    (data)\n"
    "  --quality Q       geometry density, 0.5 or 1      (1)\n"
    "  --crop x0,y0,x1,y1  render part of the frame, 0..1\n"
    "  --cam x,y,h  --look az  --fov deg  --shift s      camera (h is height above ground)\n"
    "  --sun az,el       sun direction, degrees          (178,10.5)\n"
    "  --fog amount      0 disables the marine layer     (1)\n"
    "  --wind m/s        wind speed for the sea state    (11.5)\n"
    "  --haze b          aerosol scattering, 1/m         (4e-5)\n"
    "  --cirrus a        high cloud amount               (1)\n"
    "  --ev, --contrast, --saturation, --denoise, --bloom, --white r,g,b, --threads N\n";

int main(int argc, char** argv) {
    std::map<std::string, std::string> o;
    for (int i = 1; i < argc; i++) {
        std::string a = argv[i];
        if (a == "--help" || a == "-h") {
            std::fputs(kHelp, stdout);
            return 0;
        }
        if (a.rfind("--", 0)) {
            std::fprintf(stderr, "unexpected argument: %s\n", a.c_str());
            return 2;
        }
        bool val = i + 1 < argc && std::strncmp(argv[i + 1], "--", 2) != 0;
        o[a.substr(2)] = val ? argv[++i] : "1";
    }
    auto num = [&](const char* k, double d) {
        auto it = o.find(k);
        return it == o.end() ? d : std::atof(it->second.c_str());
    };
    auto str = [&](const char* k, std::string d) {
        auto it = o.find(k);
        return it == o.end() ? d : it->second;
    };
    auto vec = [&](const char* k, float* v, int n) {
        auto it = o.find(k);
        if (it == o.end()) return;
        const char* s = it->second.c_str();
        for (int i = 0; i < n; i++) {
            char* e;
            v[i] = std::strtof(s, &e);
            if (e == s) break;
            s = *e ? e + 1 : e;
        }
    };
    if (o.count("threads")) omp_set_num_threads(std::max(1, int(num("threads", 4))));
    DevelopParams dp;
    dp.exposure = float(num("ev", dp.exposure));
    dp.denoise = float(num("denoise", dp.denoise));
    dp.contrast = float(num("contrast", dp.contrast));
    dp.saturation = float(num("saturation", dp.saturation));
    dp.bloom = float(num("bloom", dp.bloom));
    dp.grain = float(num("grain", dp.grain));
    vec("white", &dp.white.x, 3);
    std::string out = str("out", "output/golden_gate");
    if (o.count("develop")) {
        Film f;
        if (!f.load(o["develop"])) {
            std::fprintf(stderr, "cannot read %s\n", o["develop"].c_str());
            return 1;
        }
        return develop(f, dp, out + ".png") ? 0 : 1;
    }

    RenderParams P;
    if (std::sscanf(str("size", "1800x1200").c_str(), "%dx%d", &P.w, &P.h) != 2 || P.w < 16 || P.h < 16 ||
        P.w > 16384 || P.h > 16384) {
        std::fprintf(stderr, "bad --size\n");
        return 2;
    }
    P.spp = std::max(1, int(num("spp", 128)));
    P.pass_spp = std::max(1, int(num("pass", 8)));
    float crop[4] = {0, 0, 1, 1};
    vec("crop", crop, 4);
    P.x0 = sat(crop[0]);
    P.y0 = sat(crop[1]);
    P.x1 = sat(crop[2]);
    P.y1 = sat(crop[3]);
    float cam[3] = {-226, 224, 2.4f}, sun[2] = {178, 10.5f};
    vec("cam", cam, 3);
    vec("sun", sun, 2);
    const float q = float(num("quality", 1));
    std::string data = str("data", "data");
    const double budget = num("time", 0);

    auto R = std::make_unique<Renderer>();
    auto t0 = Clock::now();
    auto lap = [&](const char* s) {
        std::printf("[%6.1fs] %s\n", since(t0), s);
        std::fflush(stdout);
    };
    if (!R->terrain.load(data)) {
        std::fprintf(stderr, "missing scene data in '%s' (use --data)\n", data.c_str());
        return 1;
    }
    float sa = sun[0] * kPi / 180, se = sun[1] * kPi / 180;
    R->sun_dir = {std::cos(se) * std::cos(sa), std::cos(se) * std::sin(sa), std::sin(se)};
    R->cam.pos = {cam[0], cam[1], R->terrain.height(cam[0], cam[1]) + cam[2]};
    R->cam.azimuth = float(num("look", -59)) * kPi / 180;
    R->cam.hfov = float(num("fov", 67)) * kPi / 180;
    R->cam.shift_y = float(num("shift", -0.085));
    std::printf("camera at %.1f, %.1f, %.1f m\n", R->cam.pos.x, R->cam.pos.y, R->cam.pos.z);
    gg_atmo_params ap{{R->sun_dir.x, R->sun_dir.y, R->sun_dir.z}, float(num("haze", 4e-5)), 1000, R->cam.pos.z};
    R->atmo = gg_atmo_create(&ap);
    if (!R->atmo) return 1;
    gg_atmo_sun_irradiance(R->atmo, 80, &R->sun_E.x);
    R->sky.build(R->atmo, R->sun_dir, float(1.6 * num("cirrus", 1)));
    lap("atmosphere");
    if (gg_ocean_create(&R->ocean, float(num("wind", 11.5)), 0.12f, 16000, 0.42f, 0.05f, 3)) return 1;
    lap("ocean");
    FogParams fp;
    fp.amount = float(2 * num("fog", 1));
    fp.seed = uint32_t(num("fogseed", 3));
    R->fog.build(fp, R->sun_dir, q);
    lap("fog");
    ViewWedge vw{R->cam.pos, R->cam.azimuth, R->cam.hfov * 0.5f + 0.05f};
    bridge::build(R->scene.world);
    std::printf("  bridge: %zu triangles\n", R->scene.world.tris.size());
    R->terrain.build(R->scene.world, R->cam.pos, q);
    R->terrain.build_shore();
    build_city(R->scene.world, R->objs, R->terrain, data, vw);
    lap("bridge, terrain, city");
    place_traffic(R->scene, 11);
    place_vessels(R->scene, R->wakes);
    scatter_trees(R->scene, R->terrain, data, vw, q);
    scatter_headland_plants(R->scene, R->terrain, vw, q);
    lap("instances");
    R->scene.commit();
    size_t it = 0;
    for (auto& i : R->scene.instances) it += R->scene.protos[i.mesh]->tris.size();
    std::printf("  %zu world triangles, %zu instances (%.0f M instanced triangles), BVH %.0f MB\n",
                R->scene.world.tris.size(), R->scene.instances.size(), it / 1e6, R->scene.world_bvh.bytes() / 1e6);
    lap("acceleration structures");

    if (auto dir = std::filesystem::path(out).parent_path(); !dir.empty()) std::filesystem::create_directories(dir);
    Film film;
    int done = 0;
    if (o.count("resume") && film.load(out + ".film") && film.w == P.w && film.h == P.h) {
        done = int(film.px[film.px.size() / 2].n);
        std::printf("resuming at %d spp\n", done);
    } else
        film.resize(P.w, P.h);
    auto tr = Clock::now();
    double saved = 0;
    while (done < P.spp) {
        int n = std::min(P.pass_spp, P.spp - done);
        R->render(P, film, done, n);
        done += n;
        double e = since(tr);
        std::printf("[%6.1fs] %d/%d spp, %.1f s render\n", since(t0), done, P.spp, e);
        std::fflush(stdout);
        if (e - saved > 300) {
            film.save(out + ".film");
            saved = e;
        }
        if (budget > 0 && e > budget) break;
    }
    if (!film.save(out + ".film") || !develop(film, dp, out + ".png")) {
        std::fprintf(stderr, "cannot write %s\n", out.c_str());
        return 1;
    }
    lap("done");
    gg_atmo_free(R->atmo);
    gg_ocean_free(&R->ocean);
    return 0;
}
