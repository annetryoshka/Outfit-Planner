# Lambda de miniaturas (`pinwand-lambda-thumbnails`)

Función AWS Lambda empaquetada como imagen de contenedor (Node 22 + `sharp`) que reacciona a eventos de S3 sobre la carpeta `prendas/`:

- Al subir una imagen (`ObjectCreated:*`) en `prendas/...`, genera una miniatura WebP (máximo 300×300 px, calidad 80, respetando orientación EXIF) y la guarda en `thumbs/prendas/...webp` con caché inmutable.
- Al eliminar una imagen (`ObjectRemoved:*`) de `prendas/...`, elimina su miniatura correspondiente en `thumbs/prendas/...webp`.
- Incluye protección contra bucle infinito: ignora cualquier key que no comience con `prendas/` (en particular `thumbs/`).

## Construcción local

Desde `lambdas/thumbnails/`:

```bash
docker build --platform linux/amd64 --provenance=false -t pinwand-thumbnails .
```

## Prueba local con el emulador de Lambda

1. Sube una imagen de prueba a `s3://pinwand-media-mlb/prendas/agente-test/prueba.png`.
2. Exporta credenciales temporales del perfil local a un archivo temporal:

```powershell
aws configure export-credentials --profile pinwand-s3 --format env-no-export > $env:TEMP\lambda.env
```

3. Levanta el contenedor con el Runtime Interface Emulator (puerto 9000):

```powershell
docker run --rm -p 9000:8080 --env-file $env:TEMP\lambda.env -e AWS_REGION=us-east-1 pinwand-thumbnails
```

4. En otra terminal, invoca con los eventos de ejemplo:

```powershell
# Crear miniatura
Invoke-RestMethod -Method Post -Uri http://localhost:9000/2015-03-31/functions/function/invocations -InFile events/creada.json -ContentType 'application/json'

# Eliminar miniatura
Invoke-RestMethod -Method Post -Uri http://localhost:9000/2015-03-31/functions/function/invocations -InFile events/borrada.json -ContentType 'application/json'
```

## Publicación en Amazon ECR

Crea el repositorio `pinwand-lambda-thumbnails` en ECR (`us-east-1`) y luego ejecuta:

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION=us-east-1

aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com

docker tag pinwand-thumbnails:latest $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/pinwand-lambda-thumbnails:latest
docker push $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/pinwand-lambda-thumbnails:latest
```

## Configuración en la consola de AWS

1. **Crear función:** *Container image*, seleccionando la imagen de `pinwand-lambda-thumbnails:latest`.
2. **Arquitectura:** `x86_64`.
3. **Memoria y timeout:** `512 MB` de memoria y `30 s` de timeout.
4. **Rol IAM de ejecución:** adjuntar `AWSLambdaBasicExecutionRole` y la política `pinwand-s3-media` (lectura/escritura/borrado sobre `pinwand-media-mlb`).
5. **Triggers en S3 (`pinwand-media-mlb`):**
   - Trigger 1: **All object create events** con prefijo **`prendas/`**.
   - Trigger 2: **All object delete events** con prefijo **`prendas/`**.

> **Advertencia de recursión:** Nunca configures un trigger de S3 sin el prefijo `prendas/`. Si el trigger escucha todo el bucket, el `PutObject` en `thumbs/` volvería a disparar la Lambda en bucle infinito.
