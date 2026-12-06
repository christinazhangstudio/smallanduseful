cmake_minimum_required(VERSION 3.22.1)
project(fanyixia LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
include(FetchContent)
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)

# Apply to every C/C++ compute target, including development builds and KissFFT.
add_compile_options(-O3)

# Immutable sources, checked before extraction. No model is fetched by the build.
FetchContent_Declare(sherpa_ncnn
    URL https://codeload.github.com/k2-fsa/sherpa-ncnn/tar.gz/c794e1439fce79932e989220aa1c2848ecbdcdcf
    URL_HASH SHA256=2466ccb75a1d7dfefa6ec9e6f114602a1baacfdffff9a60a60e938bde1057a5d)
FetchContent_GetProperties(sherpa_ncnn)
if(NOT sherpa_ncnn_POPULATED)
    FetchContent_Populate(sherpa_ncnn)
endif()
# Declare these first so upstream's dependency helpers cannot select mirrors or
# local archives. FetchContent's first declaration wins, including the hash.
FetchContent_Declare(ncnn
    URL https://codeload.github.com/Tencent/ncnn/tar.gz/c4193aadbbb56582aa87b1850dd3d98fb8fd936d
    URL_HASH SHA256=6005bbdefb83ad6da63b2fa200d04c59882d09c9c62e977aa6325a0a6a4822ab)
FetchContent_Declare(kaldi_native_fbank
    URL https://codeload.github.com/csukuangfj/kaldi-native-fbank/tar.gz/refs/tags/v1.21.5
    URL_HASH SHA256=499966d4cdeb05060df2b26a0c171f92a6a2a119e7747b69e621e62c7fad0e9c)
FetchContent_Declare(kissfft
    URL https://codeload.github.com/mborgerding/kissfft/tar.gz/febd4caeed32e33ad8b2e0bb5ea77542c40f18ec
    URL_HASH SHA256=fe840c3e29fc98250ae3ba843696894f190037f947332296e4be281a18f341cd)

set(NCNN_VULKAN OFF CACHE BOOL "" FORCE)
set(NCNN_PYTHON OFF CACHE BOOL "" FORCE)
set(NCNN_RUNTIME_CPU ON CACHE BOOL "" FORCE)
# ncnn's own pthread-backed OpenMP implementation avoids shipping libomp.so.
set(NCNN_OPENMP ON CACHE BOOL "" FORCE)
set(NCNN_SIMPLEOMP ON CACHE BOOL "" FORCE)
# Baseline x86_64 emulators need not support AVX/F16C/FMA. ARM optional
# instruction sets remain runtime-dispatched; never use -march=native.
foreach(feature AVX AVX2 FMA F16C XOP)
    set(NCNN_${feature} OFF CACHE BOOL "" FORCE)
endforeach()
# These upstream helpers disable ncnn tools/examples/tests/pixel/C API and
# unused operators, and fbank tests/Python/check logging. All operators in the
# pinned Zipformer graphs (including custom sherpa layers below) remain enabled.
include(${sherpa_ncnn_SOURCE_DIR}/cmake/ncnn.cmake)
# Android's Bionic provides pthreads in libc. ncnn's SimpleOMP also adds the
# Unix-only -lpthread; retain Threads::Threads but remove that redundant library.
if(ANDROID)
    foreach(link_property LINK_LIBRARIES INTERFACE_LINK_LIBRARIES)
        get_target_property(ncnn_links ncnn ${link_property})
        if(ncnn_links)
            list(REMOVE_ITEM ncnn_links pthread)
            set_property(TARGET ncnn PROPERTY ${link_property} "${ncnn_links}")
        endif()
    endforeach()
endif()
include(${sherpa_ncnn_SOURCE_DIR}/cmake/kaldi-native-fbank.cmake)

# The upstream root always adds offline ASR, TTS and VAD, pulling in OpenFST,
# kaldifst and JSON without disable options. Build its unmodified streaming
# core and C API only: no binaries, server, examples, tests, PortAudio or GPU.
set(streaming_sources
    context-graph.cc
    conv-emformer-model.cc
    decoder.cc
    endpoint.cc
    features.cc
    file-utils.cc
    greedy-search-decoder.cc
    hypothesis.cc
    lstm-model.cc
    math.cc
    meta-data.cc
    model.cc
    modified-beam-search-decoder.cc
    parse-options.cc
    poolingmodulenoproj.cc
    recognizer.cc
    resample.cc
    simpleupsample.cc
    stack.cc
    stream.cc
    symbol-table.cc
    tensorasstrided.cc
    text-utils.cc
    version.cc
    zipformer-model.cc)
list(TRANSFORM streaming_sources PREPEND "${sherpa_ncnn_SOURCE_DIR}/sherpa-ncnn/csrc/")
add_library(sherpa-ncnn-core STATIC ${streaming_sources})
target_include_directories(sherpa-ncnn-core PUBLIC ${sherpa_ncnn_SOURCE_DIR})
target_link_libraries(sherpa-ncnn-core PUBLIC kaldi-native-fbank-core ncnn android log)
add_library(sherpa-ncnn-c-api STATIC
    ${sherpa_ncnn_SOURCE_DIR}/sherpa-ncnn/c-api/c-api.cc)
target_link_libraries(sherpa-ncnn-c-api PUBLIC sherpa-ncnn-core)

add_library(fanyixia SHARED mandarin_jni.cpp)
target_link_libraries(fanyixia PRIVATE sherpa-ncnn-c-api)
# Support Android devices with 16 KiB memory pages.
target_link_options(fanyixia PRIVATE "-Wl,-z,max-page-size=16384")
