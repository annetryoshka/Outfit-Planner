#!/usr/bin/env bash
set -euo pipefail

OUTPUT_PATH="${1:-/opt/pinwand/Outfit-Planner/backend/.env}"
PREFIX="${2:-/pinwand/prod}"
PREFIX="${PREFIX%/}"
REGION="${AWS_REGION:-us-east-1}"

PARAMS="$(aws ssm get-parameters-by-path \
  --region "$REGION" \
  --path "$PREFIX" \
  --with-decryption \
  --recursive \
  --query 'Parameters[].[Name,Value]' \
  --output text)"

if [[ -z "${PARAMS//[[:space:]]/}" ]]; then
  echo "Error: no se encontraron parámetros en SSM bajo '$PREFIX' (región: $REGION)." >&2
  exit 1
fi

OUTPUT_DIR="$(dirname "$OUTPUT_PATH")"
mkdir -p "$OUTPUT_DIR"

OLD_UMASK="$(umask)"
umask 077
TMP_FILE="$(mktemp "$OUTPUT_DIR/.env.tmp.XXXXXX")"
trap 'rm -f "$TMP_FILE"' EXIT

NAMES=()
while IFS=$'\t' read -r full_name value; do
  [[ -z "$full_name" ]] && continue
  var_name="${full_name#"$PREFIX"/}"
  var_name="${var_name##*/}"
  printf '%s=%s\n' "$var_name" "$value" >> "$TMP_FILE"
  NAMES+=("$var_name")
done <<< "$PARAMS"

if [[ "${#NAMES[@]}" -eq 0 ]]; then
  echo "Error: no se pudo extraer ninguna variable de '$PREFIX'." >&2
  exit 1
fi

mv "$TMP_FILE" "$OUTPUT_PATH"
umask "$OLD_UMASK"
trap - EXIT

echo "Se escribieron ${#NAMES[@]} variables en $OUTPUT_PATH:"
printf '  - %s\n' "${NAMES[@]}"
