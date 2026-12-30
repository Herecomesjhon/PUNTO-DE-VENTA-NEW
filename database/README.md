# Base de datos iPaletitas (PostgreSQL)

Esquema alineado con el panel actual: cuentas, sucursales, usuarios, productos, existencias, entradas, caducados/pérdidas, ventas, cobros y bitácora admin.

## Bases de datos (relacional + no relacional)

| Motor | Rol |
|-------|-----|
| **PostgreSQL** | Fuente de verdad del negocio: cuentas, usuarios, productos, ventas, inventario, cobros |
| **MongoDB** | Sesiones activas, presencia (“quién está conectado”), backups (lista y contenido comprimido) y eventos de plataforma |

En Docker Compose ambos se levantan juntos (`database` + `mongo`). La API usa `DATABASE_URL` y `MONGO_URL`.

## Qué incluye

| Archivo | Contenido |
|---------|-----------|
| `001_schema.sql` | Extensiones, tipos, tablas, índices y vista `v_stock_sucursal` |
| `002_seed.sql` | Planes, cupones y staff `admin@ipaletitas.com` |
| `011_demo_cafeteria_premium.sql` | Demo cafetería: plan Especial Super, 5 sucursales, 30 productos |
| `012_demo_cafeteria_historial_empleados.sql` | Demo cafetería: empleados + historial de ventas |
| `013_demo_cafeteria_equipo_por_sucursal.sql` | Demo: equipo distinto por sucursal + historial local |
| `014_demo_cafeteria_entradas_proveedores.sql` | Demo: historial de entradas con proveedores |
| `015_servicios_planes.sql` | Textos de planes (offline/WhatsApp) + columnas WhatsApp en cuentas |
| `003_auth_pagos.sql` | Tokens de contraseña + columnas legacy Stripe en `cuentas` (migración) |
| `018_mercadopago.sql` | `mp_preapproval_id` + `activacion_pendiente` en `cuentas` |
| `019_venta_por_peso.sql` | Productos por kilo y partidas con cantidad decimal |
| `020_ofertas.sql` | Ofertas del negocio y cobro con descuento en la venta |
| `021_pedido_nota.sql` | Cliente/hora en el ticket e idempotencia anti cobro doble |
| `022_servicios_y_ticket.sql` | Servicios sin inventario, opciones con extra, precio al momento y leyenda del ticket |
| `023_conceptos.sql` | Conceptos propios del negocio y sus categorías |
| `024_estado_pedido.sql` | Estado de los pedidos: recibida, en proceso, lista o entregada |
| `004_iconos_marca.sql` | Estilo de iconos en Mi marca (`paleta` / `genericos`) |
| `005_producto_icono.sql` | Columna `icono` por producto |
| `crear.ps1` | Script Windows: crea la base y aplica los SQL |
| `.env.example` | Plantilla de conexión para la API (punto 2) |

Si la base ya existía, ejecuta también `003_auth_pagos.sql` en el Query Tool / `psql`.

**No se guarda** el número completo de tarjeta ni el CVV; solo marca, últimos 4, vencimiento y titular (o correo de billetera).

## Crear la base (local) — Punto 1

**Desde CMD (ventana negra):**

```bat
cd C:\Users\Cristian\OneDrive\Documents\GitHub\iPaletitas\database
crear.bat
```

**Desde PowerShell:**

```powershell
cd C:\Users\Cristian\OneDrive\Documents\GitHub\iPaletitas\database
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\crear.ps1
```

Te pide la contraseña de `postgres`, crea la base `ipaletitas` y aplica el esquema + semilla.

**Alternativa (pgAdmin):** crea la base `ipaletitas` → Query Tool → ejecuta primero `001_schema.sql`, luego `002_seed.sql`.

## Staff de desarrollo

- Correo: `admin@ipaletitas.com`
- Contraseña: `ipaletitas-dev`

Cámbiala antes de cualquier entorno real.

## Demo cafetería (plan premium / Especial Super)

Tras crear la base, aplica la semilla.

**Si usas Docker (`compose.yaml`):**

```powershell
docker cp .\011_demo_cafeteria_premium.sql ipaletitas-database-1:/tmp/011.sql
docker exec -e PGPASSWORD=ipaletitas-local ipaletitas-database-1 psql -U ipaletitas -d ipaletitas -f /tmp/011.sql
```

**Si usas Postgres local:**

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h 127.0.0.1 -d ipaletitas -f .\011_demo_cafeteria_premium.sql
```

- Correo: `cafe.premium@ejemplo.com`
- Contraseña: `cafe-premium`
- Negocio: Café Aroma+
- Plan: `especial-super` (tope del catálogo)
- 5 sucursales y 30 productos con existencias por sucursal
- Empleados (gerente, 2 cajeros, almacén) e historial de ventas (~14 días)

Después de `011`, aplica `012` y luego `013` (equipo distinto por sucursal).
Contraseña de los empleados demo: `cafe-premium`.
En Usuarios, el filtro por defecto es «Esta sucursal»: al cambiar de sucursal ves otro personal.

## Tablas principales

```
planes
cuentas ──┬─ medios_pago
          ├─ sucursales
          ├─ usuarios
          ├─ productos ── existencias (por sucursal)
          ├─ entradas
          ├─ perdidas
          ├─ ventas ── venta_partidas
          │         └─ anticipo_pagos
          └─ cobros
staff
bitacora
cupones
```

Vista: `v_stock_sucursal` (estado de stock y caducidad listos para el panel).

## Conexión (punto 2 — API)

Copia `.env.example` a `.env.local` y pon tu contraseña:

```
DATABASE_URL=postgresql://postgres:TU_CONTRASEÑA@127.0.0.1:5432/ipaletitas
```

Nunca uses variables `VITE_` para esto.

## Orden del proyecto

1. **Esta base** (punto 1)
2. API + login
3. Conectar el panel
4. Publicar HTTPS / PWA
5. Planes honestos, pagos, recuperar contraseña, POS tablet…
