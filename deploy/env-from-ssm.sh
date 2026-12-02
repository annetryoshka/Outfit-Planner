#!/usr/bin/env bash
set -euo pipefail

OUTPUT_PATH="${1:-/opt/pinwand/Outfit-Planner/backend/.env}"
PREFIX="${2:-/pinwand/prod}"
PREFIX="${PREFIX%/}"
REGION="${AWS_REGION:-us-east-1}"

PARAMS_JSON="$(aws ssm get-parameters-by-path \
  --region "$REGION" \
  --path "$PREFIX" \
  --with-decryption \
  --recursive \
  --output json)"

OUTPUT_DIR="$(dirname "$OUTPUT_PATH")"
mkdir -p "$OUTPUT_DIR"

OLD_UMASK="$(umask)"
umask 077
TMP_FILE="$(mktemp "$OUTPUT_DIR/.env.tmp.XXXXXX")"
trap 'rm -f "$TMP_FILE"' EXIT

NAMES_OUT="$(SSM_PARAMS_JSON="$PARAMS_JSON" python3 - "$TMP_FILE" "$PREFIX" "$REGION" <<'PY'
import json
import os
import sys

tmp_file, prefix, region = sys.argv[1], sys.argv[2], sys.argv[3]
data = json.loads(os.environ["SSM_PARAMS_JSON"])
params = data.get("Parameters") or []

if not params:
    print(f"Error: no se encontraron parámetros en SSM bajo '{prefix}' (región: {region}).", file=sys.stderr)
    sys.exit(1)

names = []
with open(tmp_file, "w", encoding="utf-8") as fh:
    for item in params:
        full_name = item["Name"]
        var_name = full_name.rsplit("/", 1)[-1]
        value = item.get("Value", "")
        if "'" in value or "\n" in value or "\r" in value:
            print(
                f"Error: el parámetro '{var_name}' contiene una comilla simple o un salto de línea, no permitido en .env.",
                file=sys.stderr,
            )
            sys.exit(1)
        fh.write(f"{var_name}='{value}'\n")
        names.append(var_name)

for name in names:
    print(name)
PY
)"

mv "$TMP_FILE" "$OUTPUT_PATH"
umask "$OLD_UMASK"
trap - EXIT

mapfile -t NAMES <<<"$NAMES_OUT"
echo "Se escribieron ${#NAMES[@]} variables en $OUTPUT_PATH:"
printf '  - %s\n' "${NAMES[@]}"
