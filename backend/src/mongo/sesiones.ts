import { mongo } from '../mongo.ts'

export type TipoSesionDoc = 'usuario' | 'staff'

export interface SesionDoc {
  jti: string
  tipo: TipoSesionDoc
  usuarioId: string
  correo: string
  nombre: string
  cuentaId?: string
  negocio?: string
  ip?: string
  userAgent?: string
  creadaEn: Date
  ultimoVisto: Date
  revocada: boolean
  revocadaEn?: Date
  revocadaPor?: string
}

const ONLINE_MS = 90_000

function col() {
  return mongo().then((db) => db.collection<SesionDoc>('sesiones'))
}

export async function crearSesion(datos: Omit<SesionDoc, 'creadaEn' | 'ultimoVisto' | 'revocada'>) {
  const ahora = new Date()
  const doc: SesionDoc = {
    ...datos,
    creadaEn: ahora,
    ultimoVisto: ahora,
    revocada: false,
  }
  await (await col()).insertOne(doc)
  return doc
}

export async function sesionViva(jti: string) {
  const doc = await (await col()).findOne({ jti })
  if (!doc || doc.revocada) return null
  return doc
}

export async function tocarSesion(jti: string) {
  const ahora = new Date()
  const r = await (await col()).findOneAndUpdate(
    { jti, revocada: false },
    { $set: { ultimoVisto: ahora } },
    { returnDocument: 'after' },
  )
  return r
}

/** Tras activar la licencia, las sesiones abiertas deben mostrar el negocio. */
export async function actualizarNegocioSesion(jti: string, negocio: string) {
  const nombre = negocio.trim()
  if (!jti || !nombre) return
  await (await col()).updateOne({ jti, revocada: false }, { $set: { negocio: nombre } })
}

export async function actualizarNegocioCuenta(cuentaId: string, negocio: string) {
  const nombre = negocio.trim()
  if (!cuentaId || !nombre) return
  await (await col()).updateMany(
    { cuentaId, revocada: false },
    { $set: { negocio: nombre } },
  )
}

export async function revocarSesion(jti: string, por = 'staff') {
  const ahora = new Date()
  const r = await (await col()).findOneAndUpdate(
    { jti, revocada: false },
    { $set: { revocada: true, revocadaEn: ahora, revocadaPor: por } },
    { returnDocument: 'after' },
  )
  return r
}

export async function revocarTodasDeUsuario(usuarioId: string, por = 'staff') {
  const ahora = new Date()
  const r = await (await col()).updateMany(
    { usuarioId, revocada: false },
    { $set: { revocada: true, revocadaEn: ahora, revocadaPor: por } },
  )
  return r.modifiedCount
}

export async function revocarTodasDeCuenta(cuentaId: string, por = 'staff') {
  const ahora = new Date()
  const r = await (await col()).updateMany(
    { cuentaId, revocada: false },
    { $set: { revocada: true, revocadaEn: ahora, revocadaPor: por } },
  )
  return r.modifiedCount
}

export async function listarSesionesActivas() {
  const desde = new Date(Date.now() - 1000 * 60 * 60 * 24 * 14)
  return (await col())
    .find({ revocada: false, creadaEn: { $gte: desde } })
    .sort({ ultimoVisto: -1 })
    .limit(500)
    .toArray()
}

export async function listarConectadosAhora() {
  const desde = new Date(Date.now() - ONLINE_MS)
  return (await col())
    .find({ revocada: false, ultimoVisto: { $gte: desde } })
    .sort({ ultimoVisto: -1 })
    .toArray()
}

export async function resumenPresencia() {
  const conectados = await listarConectadosAhora()
  const activas = await listarSesionesActivas()
  return {
    conectadosAhora: conectados.length,
    sesionesActivas: activas.length,
    porTipo: {
      usuario: conectados.filter((s) => s.tipo === 'usuario').length,
      staff: conectados.filter((s) => s.tipo === 'staff').length,
    },
  }
}

export { ONLINE_MS }
