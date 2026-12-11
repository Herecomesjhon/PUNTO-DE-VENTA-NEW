import { config } from 'dotenv'
import pg from 'pg'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
config({ path: resolve(aqui, '../.env.local') })

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })

const cuentas = await pool.query(
  `SELECT id, negocio, titular_correo, plan_id::text FROM cuentas ORDER BY creado_en DESC LIMIT 20`,
)
console.log('cuentas:', cuentas.rows)

const usuarios = await pool.query(
  `SELECT correo, nombre, rol::text AS rol, activo FROM usuarios
   WHERE lower(correo) LIKE '%alianz%' OR lower(nombre) LIKE '%alianz%' OR lower(correo) LIKE '%ipaletitas%'
   ORDER BY creado_en DESC LIMIT 30`,
)
console.log('usuarios match:', usuarios.rows)

const todos = await pool.query(
  `SELECT correo, nombre, rol::text AS rol, activo FROM usuarios ORDER BY creado_en DESC LIMIT 15`,
)
console.log('ultimos usuarios:', todos.rows)

await pool.end()
