import './cargar-env.ts'
import { MongoClient, type Db } from 'mongodb'

const url = process.env.MONGO_URL
if (!url) {
  console.error('Falta MONGO_URL. Copia backend/.env.example a backend/.env.local o usa Docker Compose.')
  process.exit(1)
}

const cliente = new MongoClient(url)
let db: Db | null = null
let listo: Promise<Db> | null = null

export async function mongo(): Promise<Db> {
  if (db) return db
  if (!listo) {
    listo = (async () => {
      await cliente.connect()
      db = cliente.db()
      await asegurarIndices(db)
      return db
    })().catch((e) => {
      listo = null
      throw e
    })
  }
  return listo
}

async function asegurarIndices(base: Db) {
  await base.collection('sesiones').createIndexes([
    { key: { jti: 1 }, unique: true },
    { key: { usuarioId: 1, revocada: 1 } },
    { key: { cuentaId: 1, revocada: 1 } },
    { key: { ultimoVisto: 1 } },
  ])
  await base.collection('backups').createIndexes([
    { key: { cuentaId: 1, creadoEn: -1 } },
    { key: { tipo: 1, creadoEn: -1 } },
  ])
  await base.collection('backups_contenido').createIndex({ backupId: 1, n: 1 }, { unique: true })
  await base.collection('eventos').createIndexes([{ key: { creadoEn: -1 } }, { key: { cuentaId: 1, creadoEn: -1 } }])
}

export async function mongoSalud() {
  const base = await mongo()
  await base.command({ ping: 1 })
  return true
}
