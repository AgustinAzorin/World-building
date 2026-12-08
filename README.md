# Crónicas de la Mesa

App web para que los jugadores de una campaña de D&D 5e (y el Dungeon Master) creen y mantengan sus personajes.
**Estado actual:** selector de perfiles estilo "¿Quién mira?", login con contraseña por perfil y home vacía.

- Backend: Go (`backend/`) · Frontend: TypeScript + React + Vite (`frontend/`)
- Las decisiones técnicas están en [`docs/decisiones.md`](docs/decisiones.md).

## Desarrollo

Requisitos: Go 1.23+, Node 22+, pnpm y un Postgres (por ejemplo `docker compose up db`, o una base de Supabase).

```powershell
# 0. Cadena de conexión (con el db del docker-compose publicado en 5432, o la de Supabase)
$env:DATABASE_URL = "postgres://wb:wb@localhost:5432/wb?sslmode=disable"

# 1. Crear perfiles (imprime las contraseñas temporales UNA vez)
cd backend; go run ./cmd/seed

# 2. API en :8080
go run ./cmd/server

# 3. Frontend en :5173 (proxy a la API) — en otra terminal
cd frontend; pnpm install; pnpm dev
```

Olvidó la contraseña alguien: `go run ./cmd/seed -reset Mate` genera una nueva temporal.

Tests: `cd backend; $env:TEST_DATABASE_URL = "<postgres url>"; go test ./...` (sin `TEST_DATABASE_URL` se saltean los de la API; cada test usa un esquema aislado) · `cd frontend; pnpm test`

## Producción

```powershell
docker compose up --build         # app + Postgres local
docker compose exec app seed      # crea perfiles y muestra contraseñas temporales
```

### Variables de entorno

| Variable | Qué hace |
|---|---|
| `DATABASE_URL` | **Obligatoria.** Cadena de conexión de Postgres. Los datos y las imágenes (ilustraciones y retratos, en `BYTEA`) viven ahí: el contenedor no necesita disco. Las migraciones corren solas al arrancar. |
| `DOMAIN` | Si lo definís, el servidor habla **HTTPS solo** con certificado Let's Encrypt (puertos 80 y 443, certificados en `CERT_DIR`, por defecto `certs/`). Pensado para un VPS con IP pública. |
| `COOKIE_SECURE` | `true` → cookie `__Host-` + `Secure`, y cabecera HSTS. **Obligatorio en producción.** (Con `DOMAIN` se activa solo.) |
| `TRUSTED_PROXY_HOPS` | Cuántos proxies de confianza hay delante (Fly/Railway/Render/nginx = `1`; ninguno = `0`). Define de dónde sale la IP real del cliente para el bloqueo de intentos. |
| `REDIRECT_HTTPS` | `true` → redirige `http://` a `https://` cuando el proxy avisa que llegó por http. |
| `PORT` | Puerto HTTP (8080 por defecto). |

### Render + Supabase

1. En Supabase: Project Settings → Database → **Connection string → Session pooler** (puerto 5432). Render sale por IPv4 y la conexión directa de Supabase es solo IPv6. Reemplazá `[YOUR-PASSWORD]`.
2. En Render: New → Blueprint con este repo (`render.yaml`). Cuando pida `DATABASE_URL`, pegá esa cadena.
3. Una vez desplegado, en la Shell del servicio (o en local apuntando a la misma `DATABASE_URL`): `seed` para crear los perfiles.

El plan free de Render duerme el servicio tras 15 min sin tráfico (el primer pedido tarda ~1 min) y el de Supabase pausa proyectos tras una semana sin actividad. Alcanza para una mesa; si molesta, pasá el servicio a `starter`.

⚠️ Nunca pongas `TRUSTED_PROXY_HOPS` mayor que 0 si el servidor está expuesto sin proxy: la IP se podría falsificar.
