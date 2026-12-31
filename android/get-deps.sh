#!/usr/bin/env bash
# Fetches the pinned engine libraries. Usage: android/get-deps.sh
set -euo pipefail; cd "$(dirname "$0")"; mkdir -p deps/include deps/jniLibs; cd deps
SHERPA=2.0.4 ORT=1.28.2 LLAMA=b13718
while read -r abi pkg sha; do
  [ -f "jniLibs/$abi/libsherpa-onnx-c-api.so" ] && continue
  curl -fsSL --retry 6 --retry-all-errors --retry-delay 5 -o p.tgz "https://pub.dev/api/archives/sherpa_onnx_android_$pkg-$SHERPA.tar.gz"; echo "$sha  p.tgz" | sha256sum -c -
  mkdir -p p "jniLibs/$abi"; tar xzf p.tgz -C p; cp "p/android/src/main/jniLibs/$abi/"{libsherpa-onnx-c-api,libonnxruntime}.so "jniLibs/$abi/"; rm -rf p p.tgz
done <<< "arm64-v8a arm64 8aab5f9db91711210e61eb059ac9f15d674101f595136a96aa07fc9feab84e92
x86_64 x86_64 9492bc2c14f1ad28bc338786371312ab852e0ddf9cea5f0bd21744f6d1dcca8e"
curl -fsSL --retry 6 --retry-all-errors --retry-delay 5 -o include/c-api.h "https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/v$SHERPA/sherpa-onnx/c-api/c-api.h"
for h in c_api cxx_api cxx_inline float16 ep_c_api error_code; do curl -fsSL --retry 6 --retry-all-errors --retry-delay 5 -o "include/onnxruntime_$h.h" "https://raw.githubusercontent.com/microsoft/onnxruntime/v$ORT/include/onnxruntime/core/session/onnxruntime_$h.h"; done
[ -d llama.cpp ] || git clone -q --depth 1 -b "$LLAMA" https://github.com/ggml-org/llama.cpp
[ "$(git -C llama.cpp rev-parse HEAD)" = 5595b906da7fe0e9b60bdfa70ad657db6ca9e230 ] || { echo 'llama.cpp is not the expected version'; exit 1; }
ls include jniLibs/*; git -C llama.cpp rev-parse HEAD
