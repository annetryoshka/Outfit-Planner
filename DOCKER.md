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

```bash
git clone <url-del-repo>
cd Outfit-Planner
```

Crea `backend/.env` en el servidor con estos nombres (sin commitearlo):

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
GROQ_API_KEY
OPENWEATHER_API_KEY
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
GOOGLE_CALLBACK_URL
SUPABASE_URL
SUPABASE_KEY
```

`DB_HOST` es el endpoint de RDS y `DB_SSL` debe ser `true`. `CORS_ORIGIN` y `FRONTEND_URL` son la URL pública del sitio. `GOOGLE_CALLBACK_URL` es esa misma URL más `/api/auth/google/callback`.

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

El sitio queda en el puerto 80. El backend no se publica al host: el navegador llama a `/api` y nginx lo reenvía.

## Logs, reinicio y actualización

Local:

```bash
docker compose logs -f
docker compose logs -f backend
docker compose restart
```

Servidor:

```bash
docker compose -f docker-compose.prod.yml logs -f
docker compose -f docker-compose.prod.yml logs -f backend
docker compose -f docker-compose.prod.yml restart
```

Para actualizar el código en el servidor:

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```
