import { config } from 'dotenv'
import pg from 'pg'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
config({ path: resolve(aqui, '../.env.local') })

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const correo = 'alianzmix@ipaletitas.com'

const u = await pool.query(
  `SELECT id, correo, activo, rol::text AS rol FROM usuarios WHERE lower(correo) = $1`,
  [correo],
)
const s = await pool.query(`SELECT id, correo FROM staff WHERE lower(correo) = $1`, [correo])
console.log('usuario', u.rows)
console.log('staff', s.rows)
await pool.end()
