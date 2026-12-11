import { config } from 'dotenv'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
config({ path: resolve(aqui, '../.env.local') })
config({ path: resolve(aqui, '../.env') })

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const sql = readFileSync(resolve(aqui, '../../database/008_ambiente_marca.sql'), 'utf8')
await pool.query(sql)
const r = await pool.query(
  `SELECT column_name FROM information_schema.columns
   WHERE table_name = 'cuentas' AND column_name = 'ambiente_marca'`,
)
console.log(r.rows.length ? 'ok: ambiente_marca lista' : 'fallo: columna no aparece')
await pool.end()
