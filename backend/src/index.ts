import './cargar-env.ts'
import { createServer } from 'node:http'
import { manejarAdmin } from './admin/rutas.ts'
import { manejarAuth } from './auth/rutas.ts'
import { query } from './db.ts'
import { hayDescargasPublicadas, manejarDescargas, resumenDescargasAlArrancar } from './descargas.ts'
import { hayFrontend, servirEstatico } from './estaticos.ts'
import { cabecerasSeguridad, cors, error, json } from './http.ts'
import { mongoSalud } from './mongo.ts'
import { manejarNegocio } from './negocio/rutas.ts'
import { manejarPagos } from './pagos/rutas.ts'
import { exigirVerificacionCorreo } from './auth/verificar.ts'
import { mercadoPagoActivo } from './pagos/mercadopago.ts'
import { whatsappApiActiva } from './negocio/whatsapp.ts'
import { arrancarBackupsAutomaticos } from './mongo/backups-auto.ts'
import { configBackups } from './mongo/backups.ts'

const PUERTO = Number(process.env.PORT ?? process.env.API_PUERTO ?? 8788)
const HOST = process.env.API_HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')

const servidor = createServer(async (req, res) => {
  cabecerasSeguridad(res)
  cors(req, res)
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
  const ruta = url.pathname.replace(/\/+$/, '') || '/'

  try {
    if (req.method === 'GET' && ruta === '/api/salud') {
      await query('SELECT 1')
      await mongoSalud()
      return json(res, 200, {
        ok: true,
        servicio: 'ipaletitas-api',
        frontend: hayFrontend(),
        postgres: true,
        mongo: true,
        descargas: hayDescargasPublicadas(),
      })
    }

    if (ruta === '/api/descargas' || ruta === '/descargas' || ruta.startsWith('/descargas/')) {
      return await manejarDescargas(req, res, ruta)
    }

    if (ruta.startsWith('/api/auth')) {
      return await manejarAuth(req, res, ruta)
    }

    if (ruta.startsWith('/api/admin')) {
      return await manejarAdmin(req, res, ruta)
    }

    if (ruta.startsWith('/api/negocio')) {
      return await manejarNegocio(req, res, ruta)
    }

    if (ruta.startsWith('/api/pagos')) {
      return await manejarPagos(req, res, ruta)
    }

    // Escapa el service worker viejo (denylist /api/) y limpia caché del panel.
    if (req.method === 'GET' && ruta === '/api/actualizar-cliente') {
      const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Actualizando iPaletitas…</title>
  <style>
    body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#0b0f17;color:#e2e8f0}
    p{opacity:.85}
  </style>
</head>
<body>
  <p>Actualizando la app… un momento.</p>
  <script>
    (async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations()
          await Promise.all(regs.map((r) => r.unregister()))
        }
        if (window.caches) {
          const keys = await caches.keys()
          await Promise.all(keys.map((k) => caches.delete(k)))
        }
      } catch (e) {}
      location.replace('/?v=' + Date.now())
    })()
  </script>
</body>
</html>`
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      })
      res.end(html)
      return
    }

    if (ruta.startsWith('/api/')) {
      return error(res, 404, 'Ruta no encontrada.')
    }

    // Producción: misma origen sirve el panel (PWA) + API.
    if ((req.method === 'GET' || req.method === 'HEAD') && servirEstatico(req, res, url.pathname)) {
      return
    }

    error(res, 404, 'Ruta no encontrada.')
  } catch (e) {
    console.error(e)
    error(res, 500, 'Error interno del servidor.')
  }
})

servidor.listen(PUERTO, HOST, () => {
  console.log(`iPaletitas en http://${HOST}:${PUERTO}`)
  console.log(hayFrontend() ? '  Panel (PWA) + API' : '  Solo API (sin frontend/dist)')
  console.log(
    mercadoPagoActivo()
      ? '  Pagos: Mercado Pago activo'
      : '  Pagos: modo demo (sin MP_ACCESS_TOKEN)',
  )
  console.log(
    exigirVerificacionCorreo()
      ? '  Auth: verificación de correo ON'
      : '  Auth: verificación de correo OFF (registro directo)',
  )
  console.log(
    whatsappApiActiva()
      ? '  WhatsApp: Cloud API activa'
      : '  WhatsApp: modo enlace (sin WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID)',
  )
  const b = configBackups()
  console.log(`  Backups: contenido comprimido en Mongo (${b.maxMb} MB máx.)`)
  resumenDescargasAlArrancar()
  arrancarBackupsAutomaticos()
})