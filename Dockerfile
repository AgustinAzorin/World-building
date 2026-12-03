# 1) Frontend
FROM node:24-alpine AS front
WORKDIR /app/frontend
RUN corepack enable
COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm exec vite build --outDir /out

# 2) Backend (un solo binario con el frontend embebido; SQLite puro Go, sin CGO)
FROM golang:1.27-alpine AS back
WORKDIR /app/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY --from=front /out ./internal/web/dist
RUN CGO_ENABLED=0 go build -o /server ./cmd/server && CGO_ENABLED=0 go build -o /seed ./cmd/seed

# 3) Imagen final
FROM alpine:3.21
RUN adduser -D -u 10001 app && mkdir /data && chown app /data
COPY --from=back /server /seed /usr/local/bin/
USER app
# Por defecto: detrás de un proxy HTTPS de la plataforma (1 salto de confianza).
# Si exponés el contenedor directo a internet, definí DOMAIN=tu.dominio.com (HTTPS automático) y mapeá 80 y 443.
ENV PORT=8080 DB_PATH=/data/worldbuilding.db COOKIE_SECURE=true TRUSTED_PROXY_HOPS=1 REDIRECT_HTTPS=true
VOLUME /data
EXPOSE 8080 80 443
CMD ["server"]
