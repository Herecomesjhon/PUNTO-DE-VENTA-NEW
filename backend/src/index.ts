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
import { stripeActivo } from './pagos/stripe.ts'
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
  console.log(stripeActivo() ? '  Pagos: Stripe activo' : '  Pagos: modo demo (sin STRIPE_SECRET_KEY)')
  console.log(
    whatsappApiActiva()
      ? '  WhatsApp: Cloud API activa'
      : '  WhatsApp: modo enlace (sin WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID)',
  )
  const b = configBackups()
  console.log(`  Backups: ${b.dir}`)
  resumenDescargasAlArrancar()
  arrancarBackupsAutomaticos()
})