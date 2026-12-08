# Decisiones técnicas

Registro de elecciones para revisarlas más adelante. Formato: decisión → motivo → alternativa descartada / cuándo reconsiderar.

## Backend
- **Go + `chi`** (router). Pedido del usuario: Go. `chi` es mínimo y compatible con `net/http`; no hace falta un framework completo. *Alternativa:* Gin/Echo — más cosas que no usamos.
- **PostgreSQL con `pgx` (vía `database/sql`).** Se migró desde SQLite para poder desplegar en plataformas sin disco persistente (Render free + Supabase): el contenedor queda sin estado. El driver va en modo *simple protocol* para funcionar igual con conexión directa y con los pooler de Supabase/pgbouncer. Las migraciones corren al arrancar bajo un `pg_advisory_lock`. Las fechas siguen siendo `TEXT` ISO-8601 (misma lógica que antes). *Alternativa descartada:* seguir con SQLite + volumen (obliga a plan de pago).
- **Imágenes en la base (`BYTEA`).** Ilustraciones del DM y retratos (máx. 2 MB c/u, ~8 jugadores) caben cómodos en Postgres y evitan un segundo servicio (Storage/S3) y el disco. *Reconsiderar:* si crece el volumen de imágenes → Supabase Storage/S3 con URLs firmadas.
- **Sin ORM, `database/sql` plano + migraciones SQL embebidas** (`internal/db/migrations`). El esquema es chico y claro; evitamos magia. *Reconsiderar:* cuando el modelo de personajes D&D crezca → `sqlc` (SQL tipado, sin ORM) antes que GORM.
- **Sesiones por cookie opaca, no JWT.** Token aleatorio de 256 bits; en la DB solo se guarda su SHA-256. Permite revocar (logout; cambiar la contraseña cierra las otras sesiones). Duran 14 días y cada perfil tiene como máximo 5 sesiones simultáneas (las más viejas se cierran).
- **Cookie endurecida:** `HttpOnly` + `SameSite=Strict` (las llamadas de la SPA son del mismo sitio, así que no molesta). En producción usa el prefijo **`__Host-`** (el navegador exige `Secure`, `Path=/` y sin `Domain`: no se puede pisar ni fijar desde un subdominio).
- **bcrypt (cost 12)** para contraseñas, con tope de 4 verificaciones simultáneas: si hay saturación responde 503 en vez de agotar la CPU (mitiga DoS por login).
- **Política de contraseñas:** mínimo 10 caracteres (máx. 72 por bcrypt); se rechazan las que contienen el nombre del perfil, palabras comunes, repetitivas o secuenciales. El frontend ofrece un **generador de contraseñas seguras** (16 caracteres, ~92 bits, `crypto.getRandomValues`) y el formulario incluye un campo de usuario oculto + `autocomplete="new-password"` para que el gestor de contraseñas del navegador (Google, etc.) ofrezca guardarla.
- **Anti fuerza bruta persistente:** los contadores viven en la base (`login_attempts`), así que sobreviven a reinicios. Tres capas independientes con espera progresiva (×2 hasta un máximo): por **perfil+IP** (5 fallos gratis), por **IP** probando varios perfiles (20) y por **perfil** atacado desde muchas IPs (30). Los contadores se limpian solos tras 1 h sin actividad. Si la base falla, el límite *bloquea* (fail closed). Contrapartida conocida: un atacante persistente podría bloquear temporalmente un perfil (hasta 10 min); se acepta a cambio de frenar el robo de cuentas.
- **IP del cliente confiable:** por defecto solo cuenta la dirección de la conexión y `X-Forwarded-For` se **ignora**. Con `TRUSTED_PROXY_HOPS=n` se toma la n-ésima IP desde la **derecha** (la que agregó nuestro propio proxy; las de la izquierda las puede inventar el cliente). Las IPv6 se agrupan por /64.
- **HTTPS:** dos modos. (1) Detrás del proxy de la plataforma: cookie `Secure`, HSTS (1 año), CSP `upgrade-insecure-requests` y redirección http→https según `X-Forwarded-Proto` (solo si el proxy es de confianza). (2) `DOMAIN=…`: el servidor termina TLS con Let's Encrypt (`autocert`, TLS ≥ 1.2) y redirige el puerto 80. HSTS no se activa en desarrollo para no romper `localhost`.
- **CSRF:** `SameSite=Strict` + los POST exigen `Content-Type: application/json`. Más cabeceras: CSP (`frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'self'`), nosniff, COOP, Permissions-Policy.
- **Contraseñas temporales:** el seed genera una aleatoria por perfil (impresa una sola vez) con `must_change_password`; el primer ingreso obliga a elegir una propia. Así nadie puede "adueñarse" de un perfil ajeno y el DM no ve contraseñas finales. `seed -reset <nombre>` regenera una.
- **El listado de perfiles es público** (necesario para el estilo Netflix): expone solo nombre, rol, color y emblema; ni hashes ni el estado de la cuenta (test lo verifica).
- **Un solo binario**: el frontend compilado se embebe con `go:embed` (`internal/web/dist`) y el servidor lo sirve (con fallback SPA). Simplifica el despliegue y evita CORS.

## Frontend
- **React + Vite + TypeScript estricto.** Vite = arranque y build rápidos; React por ecosistema. *Alternativas:* Svelte/Vue — válidas, elegí lo más común para facilitar ayuda futura.
- **React Router + TanStack Query** (estado de servidor, caché de `/api/me` y perfiles).
- **Tailwind CSS v4** con tokens de diseño en `index.css` (`@theme`).
- **Vitest + Testing Library** para tests de UI.
- **Fuentes autoalojadas** (`@fontsource`: Cinzel + Source Sans 3), sin CDNs: respeta la CSP y funciona offline.

## Diseño
- Identidad propia "taberna/grimorio": fondo oscuro con brasas y grano, acento ámbar, tipografía Cinzel. Cada perfil es un **escudo heráldico SVG** con emblema propio (corona, espada, hoja, luna, ola, llama, cuervo, estrella) y su color, en lugar de caritas. El DM va destacado arriba con borde dorado.
- Mobile-first (los jugadores van a entrar desde el celular), foco visible, soporte de teclado y `prefers-reduced-motion`.

## Personajes (parte 1 de la hoja)
- **Alcance:** solo la primera parte de la hoja (atributos, raza, clase, trasfondo, competencias, dote, equipo), **nivel 1**. Apariencia/historia y hechizos quedan para después.
- **Reglas como datos:** `backend/internal/rules/data/*.json` (razas, clases, trasfondos, habilidades, dotes, objetos, glosario), embebidos con `go:embed` y verificados al arrancar (referencias cruzadas). Corregir o ampliar contenido (homebrew incluido) es editar JSON, sin tocar código. Base: SRD 5.1 en español; los trasfondos y las dotes extra (Soldado, Criminal, Alerta…) están reescritos con texto propio solo con su mecánica.
- **El servidor es la fuente de verdad:** el cliente envía **solo elecciones** (`Choices`); el servidor valida (método de atributos, habilidades repetidas, requisitos de dotes, armas elegidas…) y **recalcula** modificadores, PG, CA, salvaciones, habilidades y ataques (`rules.Compute`). Así no hay lógica duplicada ni hojas manipulables. El asistente usa `POST /api/characters/preview` para mostrar la hoja en vivo y los pasos que faltan (`problems`).
- **Persistencia:** la tabla `characters` guarda las elecciones como JSON; la hoja se recalcula al leer. Si se corrige una regla, todos los personajes se actualizan solos.
- **Permisos:** cada jugador ve y edita solo lo suyo (un ajeno responde 404 para no revelar que existe); el DM ve todos pero no edita ni crea personajes de jugadores.
- **El DM elige el método de atributos** (serie estándar, compra de puntos o tirada) para toda la mesa: se guarda en la tabla `settings` y se cambia desde "La mesa". Los jugadores no lo eligen: ven cuál es. El servidor rechaza personajes nuevos con otro método; los ya creados conservan el suyo al editarse.
- **Atributos por tirada:** el servidor acepta valores 3–18 y la UI tira una sola vez (se guarda en el borrador). Es honor-system a propósito: son amigos y el DM ve el método. Si hiciera falta, las tiradas pasarían a hacerse en el servidor.
- **Glosario estilo Paradox:** el texto de las reglas es texto plano; el componente `RichText` busca términos del glosario (y alias) y los resalta solos, **solo la primera vez** en cada bloque para no saturar; las siglas cortas (CA, DES…) solo cuentan en mayúsculas. `Term` hace lo mismo a mano. El popup abre con hover, foco, toque, y se cierra con Esc o tocando afuera; muestra una descripción corta y un "Ver más".
- **Ilustraciones del DM:** una por raza, clase y trasfondo, en la base (`character_art`). La subida valida el tipo **por contenido** (PNG/JPEG/WebP; SVG rechazado), máximo 2 MB, nombre aleatorio, y se sirve con `nosniff` y CSP `sandbox`. Es multipart (no pasa por la regla "POST = JSON"), así que exige la cabecera `X-Requested-With: wb` (defensa CSRF extra a `SameSite=Strict`). Sin imagen se ve un marco con la inicial: nada de arte generado.
- **Simplificaciones conocidas:** idiomas extra, trucos/hechizos y el enemigo predilecto se eligen fuera de esta hoja; las armas "a elección" se eligen de la lista real del SRD; la Defensa/Duelo/Arquería se aplican al cálculo, el resto de estilos de combate son texto.

## Apariencia, personalidad e historia (parte 2 de la hoja)
- **Todo opcional y en texto libre:** las elecciones del jugador llevan un bloque `story` (alineamiento, edad/altura/peso, ojos/pelo/piel/complexión, rasgos distintivos, rasgos de personalidad, ideal, vínculo, defecto, motivación, historia, aliados). El servidor solo valida el largo de cada campo y que el alineamiento exista: nunca bloquea crear el personaje por no completarlo. Los problemas se reportan en los pasos `look` y `story`.
- **Tablas de ejemplo** (`rules/data/story.json`): rasgos d8 e ideales/vínculos/defectos d6 **por trasfondo** (originales, escritas para esta mesa, porque el SRD solo trae las del Acólito), más tablas de aspecto y de motivación. La UI deja tirar el dado o elegir una fila, pero el resultado cae en un campo editable. Los rasgos de personalidad se limitan a dos (el nuevo reemplaza al más viejo). `check()` falla al arrancar si un trasfondo no tiene sus tablas completas.
- **Retrato:** lo sube el dueño del personaje (el DM y el dueño lo ven; otros jugadores reciben 404). Misma validación que las ilustraciones (tipo real por contenido, máx. 2 MB, sin SVG, nombre aleatorio, `X-Requested-With`), guardado en la tabla `character_portraits` (`BYTEA`) con borrado en cascada. Se sube **después** de guardar: en el asistente la imagen solo vive en el navegador (no se guarda en el borrador), y si la subida falla el personaje igual queda guardado y se avisa.
- **Texto del jugador:** se muestra con `whitespace-pre-wrap` y React lo escapa; nunca se interpreta como HTML ni como glosario.

## Hechizos (parte 3 de la hoja)
- **Alcance nivel 1:** solo trucos y hechizos de nivel 1 del SRD (25 + 53, en `rules/data/spells.json`, textos en español escritos para esta mesa). Clases con magia en nivel 1: bardo, clérigo, druida, hechicero, brujo y mago. Paladín y explorador empiezan en nivel 2, así que su paso muestra un aviso y se sigue.
- **Cómo se elige** (`classes.json` → `spellcasting`): *known* (bardo, hechicero, brujo: N conocidos), *prepared* (clérigo, druida: modificador + 1 de toda su lista) y *book* (mago: 6 en el libro y modificador + 1 preparados). Exactamente N, igual que habilidades y equipo: el servidor valida y el asistente recorta si un cambio de atributo o clase baja el cupo.
- **Extras por elección:** el Dominio de la Vida da Bendecir y Curar heridas siempre preparados (no cuentan en el cupo) y el patrón Infernal suma Manos ardientes y Orden imperiosa a la lista del brujo (`granted` / `expanded` en la opción). Raza: el elfo alto elige un truco de mago (distinto de los de su clase) y el tiefling recibe Taumaturgia (`spell` en la raza), con su propio atributo de lanzamiento.
- **Derivados en el servidor:** CD = 8 + competencia + modificador, ataque = competencia + modificador, espacios (el brujo tiene 1 de pacto). Las elecciones de hechizos de una clase sin magia se ignoran.
- **Personajes ya creados:** los lanzadores creados antes de esta etapa no tienen hechizos elegidos, así que la hoja los marca como incompletos hasta que se editen y los completen.
- **Pendiente dentro de la parte 3:** espacios usados/recuperación en la mesa, y hechizos de nivel 2 en adelante junto con subir de nivel.

## Pendiente / próximas iteraciones
- Subir de nivel (con hechizos de nivel 2+, paladín y explorador).
- Panel del DM: resetear contraseñas desde la UI, alta/baja de perfiles.
- Backups de Postgres (Supabase los ofrece en planes de pago; si no, `pg_dump` programado).
