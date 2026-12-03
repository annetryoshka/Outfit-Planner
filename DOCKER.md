# Docker

Los secretos viven en `backend/.env`. Ese archivo no se sube a git.

## Local

En la raíz del repo, con Postgres en el propio compose:

```bash
docker compose up --build
```

La app queda en http://localhost:8080. La base queda en el puerto 5432. El compose local fuerza `DB_HOST=db` y `DB_SSL=false`.

Para dejarlo en segundo plano:

```bash
docker compose up -d --build
```

## Servidor (EC2)

La base es RDS. No hay servicio `db` en este compose.

`backend/.env` no se escribe a mano en la EC2. Un script lo genera desde AWS Parameter Store y otro script hace el despliegue. Los dos viven en `deploy/` (esa carpeta entra en otra rama). Los pasos están en [deploy/README.md](deploy/README.md).

Nombres que lleva ese archivo (sin valores):

```
PORT
DB_HOST
DB_PORT
DB_NAME
DB_USER
DB_PASSWORD
DB_SSL
CORS_ORIGIN
FRONTEND_URL
JWT_SECRET
JWT_EXPIRES_IN
REMOVE_BG_API_KEY
LIGHTX_API_KEY
CHANNEL3_API_KEY
SCRAPING_BEE_API_KEY
GEMINI_API_KEY
OPENWEATHER_API_KEY
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
GOOGLE_CALLBACK_URL
NODE_ENV
STORAGE_DRIVER
AWS_REGION
S3_BUCKET
S3_PUBLIC_URL
AI_PROVIDER
BG_REMOVAL_PROVIDER
```

- `NODE_ENV`: entorno del proceso. En el servidor tiene que ser `production`. Así el logger escribe solo en consola, que es lo que recoge CloudWatch, y no usa archivos en `/app/logs`. `docker-compose.prod.yml` fija `NODE_ENV=production` y pisa lo que venga del `env_file`.
- `STORAGE_DRIVER`: dónde se guardan las imágenes (`local` en desarrollo, `s3` en AWS).
- `AWS_REGION`: región del bucket S3 y de Bedrock.
- `S3_BUCKET`: nombre del bucket de imágenes.
- `S3_PUBLIC_URL`: URL pública de lectura de esas imágenes (CloudFront o el endpoint del bucket).
- `AI_PROVIDER`: proveedor de la IA de texto (chat y outfit del día).
- `BG_REMOVAL_PROVIDER`: proveedor que quita el fondo de las fotos.

`DB_HOST` es el endpoint de RDS y `DB_SSL` debe ser `true`. `CORS_ORIGIN` y `FRONTEND_URL` son la URL pública del sitio. `GOOGLE_CALLBACK_URL` es esa misma URL más `/api/auth/google/callback`.

El sitio queda en el puerto 80. El backend no se publica al host: el navegador llama a `/api` y nginx lo reenvía. El compose espera a que el healthcheck del backend pase (`GET /health` con `node` y `fetch` dentro del contenedor) antes de levantar el frontend. El driver `awslogs` de los dos servicios solo funciona en la EC2; para probar el compose en local hay que comentar ese bloque.

## Subir imágenes a ECR

El build y el push se hacen desde la PC. La EC2 solo descarga las imágenes.

Repositorios en `us-east-1`: `pinwand-backend` y `pinwand-frontend`.

Instala AWS CLI y configúrala con tu usuario IAM. Las claves quedan en el perfil local de AWS CLI y nunca van en el repo:

```powershell
aws configure
```

`ECR_REGISTRY` tiene la forma `<ID_CUENTA>.dkr.ecr.us-east-1.amazonaws.com`. `IMAGE_TAG` es la etiqueta de la imagen (`latest` si no se define). En PowerShell, desde la raíz del repo:

```powershell
$env:ECR_REGISTRY = "<ID_CUENTA>.dkr.ecr.us-east-1.amazonaws.com"
$env:IMAGE_TAG = "latest"

aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin $env:ECR_REGISTRY

docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml push
```

## Logs y reinicio

Local:

```bash
docker compose logs -f
docker compose logs -f backend
docker compose restart
```

Servidor (el despliegue y la actualización están en [deploy/README.md](deploy/README.md)):

```bash
docker compose -f docker-compose.prod.yml logs -f
docker compose -f docker-compose.prod.yml logs -f backend
docker compose -f docker-compose.prod.yml restart
```

No ejecutes `docker compose config` sin `--quiet` ni pegues su salida en chats o issues: imprime el contenido de backend/.env, incluidas las claves.
