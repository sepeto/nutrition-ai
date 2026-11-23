#!/usr/bin/env bash
# Descarga el modelo de voz a texto (Parakeet TDT 0.6B v3, int8, formato sherpa-onnx; ~490 MB comprimido).
# Uso: npm run stt:modelo            → ./data/models  (local)
#      bash infrastructure/stt-modelo.sh ~/nutrition-ai/models   (servidor; el compose lo monta en /app/data/models)
# Si ya está, no hace nada.
set -euo pipefail
NAME=sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8
DEST="${1:-./data/models}"
if [ -f "$DEST/$NAME/tokens.txt" ]; then echo "Ya está: $DEST/$NAME"; exit 0; fi
mkdir -p "$DEST"
DEST="$(cd "$DEST" && pwd)"
TMP="$DEST/$NAME.tar.bz2.part"
[ -s "$TMP" ] || curl -fL --retry 3 -o "$TMP" "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$NAME.tar.bz2"
# El servidor no trae bzip2: entonces se descomprime con un contenedor desechable (busybox sabe hacerlo).
if command -v bzip2 >/dev/null; then tar xjf "$TMP" -C "$DEST"
else sudo docker run --rm -v "$DEST:/d" alpine:3 tar xjf "/d/$(basename "$TMP")" -C /d; fi
rm -f "$TMP"
ls -la "$DEST/$NAME"
