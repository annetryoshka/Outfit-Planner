#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

APP_DIR="${APP_DIR:-/opt/pinwand/Outfit-Planner}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
AWS_REGION="${AWS_REGION:-us-east-1}"
DEPLOY_MODE="${DEPLOY_MODE:-pull}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
BACKEND_SERVICE="${BACKEND_SERVICE:-backend}"
GIT_PULL="${GIT_PULL:-false}"
SSM_PREFIX="${SSM_PREFIX:-/pinwand/prod}"

if [[ "$DEPLOY_MODE" != "pull" && "$DEPLOY_MODE" != "build" ]]; then
  echo "Error: DEPLOY_MODE debe ser 'pull' o 'build' (recibido: '$DEPLOY_MODE')." >&2
  exit 1
fi

if [[ "$GIT_PULL" == "true" ]]; then
  echo "Actualizando repositorio en $APP_DIR..."
  git -C "$APP_DIR" pull --ff-only
fi

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
export ECR_REGISTRY IMAGE_TAG AWS_REGION

"$SCRIPT_DIR/env-from-ssm.sh" "$APP_DIR/backend/.env" "$SSM_PREFIX"

COMPOSE_PATH="$APP_DIR/$COMPOSE_FILE"

if [[ "$DEPLOY_MODE" == "pull" ]]; then
  echo "Iniciando sesión en ECR ($ECR_REGISTRY)..."
  aws ecr get-login-password --region "$AWS_REGION" | \
    docker login --username AWS --password-stdin "$ECR_REGISTRY"
  echo "Descargando imágenes (tag: $IMAGE_TAG)..."
  docker compose -f "$COMPOSE_PATH" pull
  docker compose -f "$COMPOSE_PATH" up -d --remove-orphans
else
  echo "Construyendo e iniciando servicios en modo build..."
  docker compose -f "$COMPOSE_PATH" up -d --remove-orphans --build
fi

docker image prune -f

echo "Verificando salud de '$BACKEND_SERVICE'..."
for intento in $(seq 1 30); do
  if docker compose -f "$COMPOSE_PATH" exec -T "$BACKEND_SERVICE" \
    node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    echo "Despliegue exitoso (intento $intento/30)."
    exit 0
  fi
  sleep 2
done

echo "Error: '$BACKEND_SERVICE' no respondió /health tras 30 intentos." >&2
docker compose -f "$COMPOSE_PATH" logs --tail=50 "$BACKEND_SERVICE" || true
exit 1
