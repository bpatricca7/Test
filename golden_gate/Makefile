# Golden Gate path tracer. Needs only a C11 and a C++20 compiler with OpenMP.
CC      ?= gcc
CXX     ?= g++
ARCH    ?= -march=native
OPT     ?= -O3 $(ARCH) -fno-math-errno -fno-trapping-math -flto=auto -fopenmp
CFLAGS   = -std=gnu11 -Wall -Wextra $(OPT)
CXXFLAGS = -std=c++20 -Wall -Wextra $(OPT)
CSRC    := $(wildcard src/core/*.c)
XSRC    := $(wildcard src/render/*.cpp)
OBJ     := $(CSRC:src/%.c=build/%.o) $(XSRC:src/%.cpp=build/%.o)

golden_gate: $(OBJ)
	$(CXX) $(CXXFLAGS) -o $@ $^ -lm
build/%.o: src/%.c
	@mkdir -p $(@D)
	$(CC) $(CFLAGS) -MMD -c -o $@ $<
build/%.o: src/%.cpp
	@mkdir -p $(@D)
	$(CXX) $(CXXFLAGS) -MMD -c -o $@ $<
clean:
	rm -rf build golden_gate
.PHONY: clean
-include $(OBJ:.o=.d)
