# Despliegue de PinWand en AWS EC2

Guía operativa para desplegar y actualizar PinWand en la instancia EC2 (Ubuntu 24.04, usuario `ubuntu`). Para detalles de los Dockerfiles y del compose local/producción, consulta [DOCKER.md](../DOCKER.md).

## Requisitos en la EC2

- Docker Engine y el plugin `docker compose`.
- AWS CLI v2.
- Instancia asociada al rol IAM **`pinwand-ec2-role`** (acceso a Parameter Store `/pinwand/prod/*`, ECR, S3 y Bedrock; sin access keys en disco).

## Primera instalación

```bash
sudo mkdir -p /opt/pinwand
sudo chown ubuntu:ubuntu /opt/pinwand
git clone https://github.com/pabsoto/Outfit-Planner.git /opt/pinwand/Outfit-Planner
cd /opt/pinwand/Outfit-Planner
```

## Desplegar o actualizar

Con imágenes publicadas en ECR (`DEPLOY_MODE=pull`, por defecto):

```bash
cd /opt/pinwand/Outfit-Planner
GIT_PULL=true ./deploy/deploy.sh
```

Si `docker-compose.prod.yml` aún construye en la propia EC2 (`DEPLOY_MODE=build`):

```bash
GIT_PULL=true DEPLOY_MODE=build ./deploy/deploy.sh
```

El script genera `backend/.env` desde SSM Parameter Store, inicia sesión en ECR (en modo `pull`), levanta los contenedores con `docker-compose.prod.yml` y verifica `/health` en el servicio `backend`.

## Logs y rollback

- **Ver logs en vivo:**
  ```bash
  docker compose -f /opt/pinwand/Outfit-Planner/docker-compose.prod.yml logs -f
  ```
- **Volver a una versión anterior** (por tag de imagen en ECR):
  ```bash
  IMAGE_TAG=<tag> ./deploy/deploy.sh
  ```

## Construir y subir imágenes a ECR desde una PC

Con `ECR_REGISTRY` exportado (`<cuenta>.dkr.ecr.us-east-1.amazonaws.com`) e iniciada la sesión en ECR:

```bash
export ECR_REGISTRY=<cuenta>.dkr.ecr.us-east-1.amazonaws.com
export IMAGE_TAG=latest

aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "$ECR_REGISTRY"
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml push
```

Si compilas desde una PC con arquitectura ARM (por ejemplo Apple Silicon), usa `--platform linux/amd64` al construir.

## Parámetros esperados en `/pinwand/prod/`

Solo se listan los nombres (los valores secretos viven exclusivamente en Parameter Store):

- `PORT`, `NODE_ENV`
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`
- `CORS_ORIGIN`, `FRONTEND_URL`
- `STORAGE_DRIVER`, `AWS_REGION`, `S3_BUCKET`, `S3_PUBLIC_URL`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`
- `GEMINI_API_KEY`, `OPENWEATHER_API_KEY`, `REMOVE_BG_API_KEY`, `LIGHTX_API_KEY`, `CHANNEL3_API_KEY`, `SCRAPING_BEE_API_KEY`
- `AI_PROVIDER`, `BG_REMOVAL_PROVIDER`
- `BEDROCK_TEXT_MODEL_ID`, `BEDROCK_BG_REMOVAL_MODEL_ID` (opcionales; el código tiene valores por defecto)
- `INTERNAL_API_TOKEN` (opcional, para la Lambda programada)
