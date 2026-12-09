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

## Despliegue automático (GitHub Actions)

El workflow [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) hace solo lo que antes se hacía a mano:

| Evento | Qué hace |
|---|---|
| Pull request a `main` | Compila las dos imágenes para detectar errores antes de unir. No toca AWS. |
| Push a `main` (al unir un PR) | Compila, sube las imágenes a ECR con el tag del commit y `latest`, y ejecuta `deploy.sh` en la EC2 mediante Systems Manager. |
| Ejecución manual (Actions → CI/CD → Run workflow) | Lo mismo que un push a `main`. |

- **Sin access keys en GitHub.** El workflow obtiene credenciales temporales con OIDC y asume el rol `pinwand-github-deploy`, que solo puede usar la rama `main` de este repositorio. Su confianza está en [`iam/github-deploy-trust.json`](iam/github-deploy-trust.json) y sus permisos en [`iam/github-deploy-policy.json`](iam/github-deploy-policy.json): subir imágenes a los dos repositorios de ECR y enviar comandos a esta EC2.
- **Trazabilidad.** Cada despliegue usa las imágenes con el tag del commit (`IMAGE_TAG=<sha>`) y su resultado queda en la pestaña Actions.
- **Volver a una versión anterior:** en la EC2, `IMAGE_TAG=<sha anterior> ./deploy/deploy.sh`. ECR conserva las últimas 5 imágenes.
- Las Lambdas (`lambdas/`) no se despliegan con este workflow.

## Construir y subir imágenes a ECR desde una PC

Con `ECR_REGISTRY` exportado (`<cuenta>.dkr.ecr.us-east-1.amazonaws.com`) e iniciada la sesión en ECR:

```bash
export ECR_REGISTRY=<cuenta>.dkr.ecr.us-east-1.amazonaws.com
export IMAGE_TAG=latest

aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "$ECR_REGISTRY"
docker compose -f docker-compose.prod.yml build
docker push "$ECR_REGISTRY/pinwand-backend:$IMAGE_TAG"
docker push "$ECR_REGISTRY/pinwand-frontend:$IMAGE_TAG"
```

`docker compose push` no sirve aquí: exige que exista `backend/.env`, que en una PC no está.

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
