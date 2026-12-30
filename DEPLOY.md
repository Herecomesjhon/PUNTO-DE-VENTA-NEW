# Punto 4 — Publicar en HTTPS (PWA instalable)

Con HTTPS, Chrome/Edge/Android permiten **Instalar aplicación**. En local solo funciona en `localhost`.

## Qué despliegas

Un servicio Docker de app + dos bases:

- Panel Vue (PWA) en `/`
- API en `/api/...`
- **PostgreSQL** (relacional): negocio, ventas, inventario, cobros
- **MongoDB** (no relacional): sesiones, presencia, backups (lista y contenido) y eventos
- **Backups** (admin): crear / descargar / restaurar; automáticos cada `BACKUP_AUTO_HORAS` (default 24); se guardan comprimidos en Mongo (`BACKUP_MAX_MB`, default 200) y se borran a los `BACKUP_RETENER_DIAS` (default 3); offsite opcional con `BACKUP_OFFSITE_DIR` o `BACKUP_OFFSITE_URL`

En local, `docker compose up --build -d --wait` levanta Postgres + Mongo + app.

## 1. Base de datos en la nube

1. Crea un proyecto en [Neon](https://neon.tech) o [Supabase](https://supabase.com) (Postgres gratis).
2. Copia la cadena `DATABASE_URL` (con SSL si te la dan).
3. En esa base ejecuta, en orden:
   - `database/001_schema.sql`
   - `database/002_seed.sql`  
   (SQL Editor del proveedor, o `psql "$DATABASE_URL" -f ...`).

## 2. Publicar la app (Render)

1. Entra a [Render](https://render.com) → **New** → **Blueprint**.
2. Conecta el repo `iPaletitas` (rama `frontend` o `main`).
3. Usa el `render.yaml` del repo.
4. Variables de entorno:
   - `DATABASE_URL` = la de Neon/Supabase
   - `JWT_SECRET` = (Render puede generarla)
   - `API_ORIGENES` = `https://TU-SERVICIO.onrender.com` (la URL que te asigne Render)
5. Deploy. Cuando termine, abre la URL HTTPS.

Comprueba:

```text
https://TU-SERVICIO.onrender.com/api/salud
```

Debe responder `{"ok":true,...,"frontend":true}`.

## 3. Instalar la PWA

1. Abre la URL en **Chrome** o **Edge** (escritorio o Android).
2. En la portada, sección **Descargar** → **Instalar aplicación**, o el ícono ⊕ de la barra.
3. En iPhone: Safari → Compartir → **Añadir a pantalla de inicio**.

## Probar en local como en producción

```bat
cd frontend
npm run build
cd ..\backend
set NODE_ENV=production
npm run start
```

Abre `http://127.0.0.1:8788` (panel + API juntos). En local la instalación PWA también funciona.

## Alternativas

| Plataforma | Notas |
|------------|--------|
| **Railway** | New Project → Deploy from Dockerfile; misma `DATABASE_URL` / `JWT_SECRET`. |
| **Fly.io** | `fly launch` con el Dockerfile. |
| **VPS** | Nginx + HTTPS (Let’s Encrypt) delante de `npm run start`. |

## Después de publicar

- Cambia la contraseña del staff `admin@ipaletitas.com` / `ipaletitas-dev` (semilla de desarrollo).
- No subas `.env.local`, contraseñas ni `.exe`/`.apk` al repo.
- Confirma `API_ORIGENES` y `FRONTEND_URL` = la URL real (ej. `https://ipaletitas-2gym.onrender.com`).
- Si pegaste `DATABASE_URL` / `MONGO_URL` en un chat, rótalas en Neon/Atlas.
- Pagos: pon `MP_ACCESS_TOKEN` (prueba o producción) y `FRONTEND_URL` con la URL HTTPS pública. Guía en `PAGOS.md`.
- Webhooks de Mercado Pago → `https://tu-app.onrender.com/api/pagos/webhook` (tópicos de suscripciones y pagos).

## Instaladores Windows / Android

Los `.exe` / `.apk` no van en git (pesan mucho). En producción se sirven desde un **GitHub Release**:

1. En tu PC: `npm run publicar:descargas` (deja archivos en `descargas/`)
2. `gh auth login`
3. `.\scripts\publicar-release-instaladores.ps1`
4. Redeploy Render (el API ya usa por defecto `…/releases/download/apps-v1/…`)

## Correo (verificación al registrarse)

Por defecto la verificación está **apagada** (registro e inicio de sesión sin código).  
Para activarla: `EXIGIR_VERIFICACION_CORREO=1` en Render, con Resend/SMTP listo.

Sin correo configurado, si la verificación está on, el código de 6 dígitos **solo** aparece en Logs (`[correo]`).

**Opción rápida — Resend (gratis):**

1. Crea cuenta en [resend.com](https://resend.com) → API Keys → Create
2. En Render → Environment:
   - `RESEND_API_KEY` = `re_…`
   - `RESEND_FROM` = `iPaletitas <noreply@tudominio.com>` (dominio verificado en Resend)
   - `EXIGIR_VERIFICACION_CORREO=1`
3. Redeploy. Prueba registro de nuevo.

**Opción SMTP:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.

También aplica en Neon la migración `database/017_correo_verificado.sql`.

## Checklist de seguridad (app)

Ya en código:

- Cabeceras: `X-Frame-Options`, CSP `frame-ancestors`, `nosniff`, HSTS en producción.
- Rate limit en login / registro / olvidar / definir / canje de regalo.
- Contraseñas: mínimo 10 caracteres, letra + número (bcrypt via `pgcrypto`).
- Sesiones JWT con `jti` revocable en Mongo.
- Queries parametrizadas; datos de negocio filtrados por `cuenta_id` de la sesión.
- Asistente: texto de usuario acotado (anti prompt injection básico).

No cubre solo con código: phishing al usuario, malware en el PC, DDoS masivo, zero-days de Node/SO.
