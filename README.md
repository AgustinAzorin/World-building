# Crónicas de la Mesa

App web para que los jugadores de una campaña de D&D 5e (y el Dungeon Master) creen y mantengan sus personajes.
**Estado actual:** selector de perfiles estilo "¿Quién mira?", login con contraseña por perfil y home vacía.

- Backend: Go (`backend/`) · Frontend: TypeScript + React + Vite (`frontend/`)
- Las decisiones técnicas están en [`docs/decisiones.md`](docs/decisiones.md).

## Desarrollo

Requisitos: Go 1.23+, Node 22+, pnpm.

```powershell
# 1. Crear perfiles (imprime las contraseñas temporales UNA vez)
cd backend; go run ./cmd/seed

# 2. API en :8080
go run ./cmd/server

# 3. Frontend en :5173 (proxy a la API) — en otra terminal
cd frontend; pnpm install; pnpm dev
```

Olvidó la contraseña alguien: `go run ./cmd/seed -reset Mate` genera una nueva temporal.

Tests: `cd backend; go test ./...` · `cd frontend; pnpm test`

## Producción (un solo contenedor)

```powershell
docker compose up --build
docker compose exec app seed      # crea perfiles y muestra contraseñas temporales
```

### HTTPS y variables de entorno

| Variable | Qué hace |
|---|---|
| `DOMAIN` | Si lo definís, el servidor habla **HTTPS solo** con certificado Let's Encrypt (puertos 80 y 443, certificados en `/data/certs`). Pensado para un VPS con IP pública y el dominio apuntando a ella. |
| `COOKIE_SECURE` | `true` → cookie `__Host-` + `Secure`, y cabecera HSTS. **Obligatorio en producción.** (Con `DOMAIN` se activa solo.) |
| `TRUSTED_PROXY_HOPS` | Cuántos proxies de confianza hay delante (Fly/Railway/Render/nginx = `1`; ninguno = `0`). Define de dónde sale la IP real del cliente para el bloqueo de intentos. |
| `REDIRECT_HTTPS` | `true` → redirige `http://` a `https://` cuando el proxy avisa que llegó por http. |
| `DB_PATH`, `PORT` | Ubicación de la base SQLite (montá un volumen) y puerto. |
| `ART_DIR` | Carpeta de las ilustraciones que sube el DM. Por defecto `art/` junto a la base (por eso queda dentro del mismo volumen). |

Para Render: `render.yaml` en la raíz (New → Blueprint). Requiere plan de pago por el disco persistente.

Dos formas de desplegar:
1. **Plataforma con HTTPS propio** (Fly.io, Railway, Render…): dejá los valores por defecto de la imagen (`COOKIE_SECURE=true`, `TRUSTED_PROXY_HOPS=1`, `REDIRECT_HTTPS=true`) y montá un volumen en `/data`.
2. **VPS directo**: `DOMAIN=mesa.tudominio.com`, publicá los puertos 80 y 443 y montá `/data`.

⚠️ Nunca pongas `TRUSTED_PROXY_HOPS` mayor que 0 si el servidor está expuesto sin proxy: la IP se podría falsificar.
