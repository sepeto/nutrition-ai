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
TMP="$DEST/$NAME.tar.bz2.part"
curl -fL --retry 3 -o "$TMP" "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$NAME.tar.bz2"
tar xjf "$TMP" -C "$DEST"
rm -f "$TMP"
ls -la "$DEST/$NAME"
