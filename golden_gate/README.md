# Golden Gate

A physically based render of the Golden Gate Bridge, seen from the hilltop at
Battery Spencer in the Marin Headlands, written from scratch in C and C++.
There is no game engine, no rendering library and no image texture or photograph
anywhere in it: every surface, wave, cloud and blade of grass is computed.

![Golden Gate Bridge](output/golden_gate.png)

## Build and run

Needs `make`, a C11 and a C++20 compiler with OpenMP (GCC 11+ or Clang 14+). Nothing else.

```sh
cd golden_gate
make -j
./golden_gate --size 900x600 --spp 32          # quick look, under a minute on 4 cores
./golden_gate --size 2400x1600 --spp 320       # the image above, about 27 minutes on 4 cores
./golden_gate --develop output/golden_gate.film --ev 4.6 --contrast 1.1   # re-grade without re-rendering
./golden_gate --help                           # camera, sun, fog, wind, haze, crop, resume ...
```

`-march=native` is the default; the BVH uses AVX2 when it is available and falls
back to scalar code otherwise (`make ARCH=`).

## How it is put together

**C (`src/core`)** - numerical kernels and I/O

| file | what it does |
| --- | --- |
| `atmosphere.c` | Spectral sky: Rayleigh, marine aerosol and ozone at 16 wavelengths on a spherical Earth, with multiple scattering, sun colour and aerial perspective |
| `ocean.c` | FFT wind sea (JONSWAP spectrum) plus Pacific swell, in three cascades |
| `noise.c`, `rng.h` | Gradient, ridged and Worley noise; hashing and PCG random numbers |
| `geodata.c` | Loads elevation grids and building footprints |
| `imageio.c` | PNG encoder (including DEFLATE) and PFM |

**C++ (`src/render`)** - scene and light transport

| file | what it does |
| --- | --- |
| `bridge.cpp` | The bridge as structure, from published dimensions: stepped towers, fluted portal struts, X-bracing, stiffening truss, floor beams, railings, main cables, four-rope suspenders every 15.24 m, piers, pylons, Fort Point arch |
| `terrain.cpp`, `city.cpp` | Lidar ground and San Francisco extruded from real building footprints |
| `plants.cpp`, `vehicles.cpp` | Instanced grass and scrub, traffic, sailboats, a container ship |
| `fog.cpp` | The marine layer: a 45-million-cell density field, delta tracking, baked sun visibility |
| `materials.cpp` | Procedural shading: weathered International Orange, chert cliffs, facades, foliage |
| `bvh.cpp` | 8-wide SIMD BVH with instancing |
| `renderer.cpp` | Volumetric path tracer: sun and sky light, GGX, water, multiple scattering in fog |
| `film.cpp` | Variance-guided non-local-means denoiser, lens glare, filmic tone curve, grain |

The scene holds about 5.6 million unique triangles, and roughly 2.2 billion with instancing.

## What is real and what is invented

Real: the terrain, the coastline, the building footprints and heights, the
bridge's position and main dimensions, and the sun, sky and sea physics.

Invented: the weather, vegetation placement, facades and paint colours, traffic
and boats. Smaller bridge details (strut profiles, tower step sizes, pylons, the
arch) are modelled by eye rather than from drawings, and the 2024 safety net is
not included.

## Data sources

`data/` was baked once by `tools/bake_geodata.py`; it is not needed to build or run.

* Elevation: USGS 3D Elevation Program (1 m San Francisco 2023; 1/9 arc-second Golden Gate 2010)
  and SRTM 1 arc-second. Public domain.
* `data/buildings.ggb`: derived from Overture Maps buildings, release 2026-12-16,
  which contains (c) OpenStreetMap contributors, Microsoft and Esri Community Maps data.
  This file is made available under the
  [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
