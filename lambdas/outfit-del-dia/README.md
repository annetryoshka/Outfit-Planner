# Lambda de outfit del día por correo (`pinwand-lambda-outfit`)

Función AWS Lambda empaquetada como imagen de contenedor (Node 22) que se ejecuta diariamente para recomendar el outfit del día por correo electrónico:

1. Consulta `GET {API_BASE_URL}/internal/resumen-diario` con el header `x-internal-token`.
2. Obtiene el clima de la ciudad de cada usuario con OpenWeather (`units=metric`, `lang=es`).
3. Selecciona las prendas con Amazon Bedrock (`ConverseCommand`, por defecto `us.amazon.nova-2-lite-v1:0`).
4. Envía el correo HTML con Amazon SES v2 (`SendEmailCommand`), o registra el HTML sin enviar cuando `DRY_RUN=true` o `SES_FROM` está vacío.

## Construcción local

Desde `lambdas/outfit-del-dia/`:

```bash
docker build --platform linux/amd64 --provenance=false -t pinwand-outfit-email .
```

## Prueba local con el emulador de Lambda

1. Arranca el backend local en el puerto `3000` con `INTERNAL_API_TOKEN` definido.
2. Exporta credenciales temporales del perfil local en UTF-8 sin BOM:

```powershell
$c = (& 'C:\Program Files\Amazon\AWSCLIV2\aws.exe' configure export-credentials --profile pinwand-s3 --format env-no-export) -join "`n"
[System.IO.File]::WriteAllText("$env:TEMP\lambda.env", $c + "`n", (New-Object System.Text.UTF8Encoding $false))
```

3. Levanta el contenedor en modo `DRY_RUN=true`:

```powershell
docker run --rm -p 9000:8080 --env-file "$env:TEMP\lambda.env" `
  -e AWS_REGION=us-east-1 `
  -e API_BASE_URL=http://host.docker.internal:3000/api `
  -e INTERNAL_API_TOKEN=<tu_token> `
  -e OPENWEATHER_API_KEY=<tu_openweather_key> `
  -e DRY_RUN=true `
  pinwand-outfit-email
```

4. Invoca en otra terminal:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:9000/2015-03-31/functions/function/invocations -InFile events/programado.json -ContentType 'application/json'
```

## Publicación en Amazon ECR

Crea el repositorio `pinwand-lambda-outfit` en ECR (`us-east-1`) y ejecuta:

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION=us-east-1

aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com

docker tag pinwand-outfit-email:latest $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/pinwand-lambda-outfit:latest
docker push $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/pinwand-lambda-outfit:latest
```

## Configuración en la consola de AWS

1. **Amazon SES:** verifica las direcciones de correo remitente (`SES_FROM`) y, si la cuenta sigue en *sandbox*, también las direcciones de prueba destinatarias.
2. **Función Lambda:**
   - Origen: *Container image* (`pinwand-lambda-outfit:latest`).
   - Arquitectura: `x86_64`.
   - Memoria: `512 MB`, timeout: `5 min` (`300 s`).
3. **Rol IAM de ejecución:** adjuntar `AWSLambdaBasicExecutionRole`, más permisos para `bedrock:InvokeModel` y `ses:SendEmail`.
4. **Variables de entorno:**
   - `API_BASE_URL` (por ejemplo `https://dxxxx.cloudfront.net/api`)
   - `SES_FROM` (correo verificado en SES)
   - `BEDROCK_TEXT_MODEL_ID` (opcional, por defecto `us.amazon.nova-2-lite-v1:0`)
   - `MAX_EMAILS` (opcional, por defecto `50`)
   - `INTERNAL_API_TOKEN` y `OPENWEATHER_API_KEY` (idealmente referenciados desde Parameter Store `/pinwand/prod/...`).
5. **EventBridge Scheduler:**
   - Expresión cron: `0 7 * * ? *`
   - Zona horaria: `America/La_Paz`
   - Destino: la función Lambda `pinwand-lambda-outfit`.
