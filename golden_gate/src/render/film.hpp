// film.hpp - raw accumulation buffers and the "darkroom": denoise, glare, tone, grain.
#pragma once
#include "vec.hpp"
#include <string>
#include <vector>

struct FilmPixel {
    V3 rgb;
    float lum2 = 0;
    V3 albedo;
    float depth = 0;
    V3 normal;
    float n = 0;
};
struct Film {
    int w = 0, h = 0;
    std::vector<FilmPixel> px;
    void resize(int W, int H) {
        w = W;
        h = H;
        px.assign(size_t(W) * H, {});
    }
    bool save(const std::string& path) const;
    bool load(const std::string& path);
};
struct DevelopParams {
    float exposure = 4.5f;
    float denoise = 1.0f;
    float contrast = 1.15f;
    float saturation = 1.04f;
    float bloom = 0.035f;
    float grain = 0.006f;
    float vignette = 0.16f;
    V3 white{1.015f, 1, 0.975f};
};
bool develop(const Film& f, const DevelopParams& p, const std::string& png);
