# Publicar iPaletitas en Render (HTTPS + PWA)

Un servicio Node sirve el panel Vue y la API. Necesitas **dos bases** en la nube:

| Qué | Para qué | Opción gratis |
|-----|----------|---------------|
| **PostgreSQL** | Negocio, ventas, inventario, cobros | [Neon](https://neon.tech) o [Supabase](https://supabase.com) |
| **MongoDB** | Sesiones, presencia, backups, eventos | [MongoDB Atlas](https://www.mongodb.com/atlas) (M0) |

## 1. Postgres

1. Crea un proyecto y copia `DATABASE_URL` (con `?sslmode=require` si hace falta).
2. Aplica el esquema, en orden:
   - `database/001_schema.sql`
   - `database/002_seed.sql`
   - `database/003_auth_pagos.sql` … hasta el último `0xx_*.sql` que no sea demo (`011`–`014` son opcionales).

Staff de prueba tras el seed: `admin@ipaletitas.com` / `ipaletitas-dev` — **cámbialo** en cuanto entre.

## 2. MongoDB Atlas

1. Cluster gratis → Database Access (usuario) → Network Access (`0.0.0.0/0` para Render).
2. Connect → Drivers → copia `MONGO_URL` (sustituye usuario/contraseña).
3. La app usa la base `ipaletitas` (o la que indiques en la URL).

## 3. Subir el código

Repo: `https://github.com/Herecomesjhon/PUNTO-DE-VENTA-NEW` · rama `main`.

```bat
git push -u origin main
```

## 4. Blueprint en Render

1. [Render](https://render.com) → **New** → **Blueprint**.
2. Conecta el repo `PUNTO-DE-VENTA-NEW` (rama `main`).
3. Usa el `render.yaml` del repo.
4. Completa las variables `sync: false`:

| Variable | Valor |
|----------|--------|
| `DATABASE_URL` | Cadena de Neon/Supabase |
| `MONGO_URL` | Cadena de Atlas |
| `API_ORIGENES` | `https://ipaletitas.onrender.com` (o la URL que te asigne Render) |
| `FRONTEND_URL` | La misma URL HTTPS |

5. **Apply** / Deploy. El build corre `frontend` + `backend` (plan free; no uses Docker en free).

Comprueba:

```text
https://TU-SERVICIO.onrender.com/api/salud
```

Debe responder algo como `{"ok":true,"frontend":true,"postgres":true,"mongo":true}`.

## 5. PWA e instaladores

- En Chrome/Edge: sección **Descargar** o menú del panel → **Descargar app**.
- Los `.exe` / `.apk` solo aparecen si existen en `descargas/` del deploy (en free suelen omitirse por tamaño; la PWA basta para probar).

## Después de publicar

- Cambia la contraseña del staff.
- No subas `.env.local`.
- Pagos reales: `STRIPE_SECRET_KEY` + `FRONTEND_URL` — ver `PAGOS.md`.
- Free de Render se duerme sin tráfico; el primer request puede tardar ~30–60 s.
