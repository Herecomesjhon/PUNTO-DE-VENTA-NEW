import { config } from 'dotenv'
import pg from 'pg'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
config({ path: resolve(aqui, '../.env.local') })
config({ path: resolve(aqui, '../.env') })

const correo = 'admin@ipaletitas.com'
const password = 'ipaletitas-dev'

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })

const antes = await pool.query(
  `SELECT id, correo, activo FROM staff WHERE lower(correo) = $1`,
  [correo],
)
console.log('staff antes:', antes.rows)

if (!antes.rows.length) {
  await pool.query(
    `INSERT INTO staff (nombre, correo, password_hash, activo)
     VALUES ('Admin iPaletitas', $1, crypt($2, gen_salt('bf')), true)`,
    [correo, password],
  )
  console.log('creado staff')
} else {
  await pool.query(
    `UPDATE staff
     SET password_hash = crypt($2, gen_salt('bf')), activo = true
     WHERE lower(correo) = $1`,
    [correo, password],
  )
  console.log('password reiniciada')
}

const prueba = await pool.query(
  `SELECT id, correo, activo
   FROM staff
   WHERE lower(correo) = $1
     AND activo
     AND password_hash = crypt($2, password_hash)`,
  [correo, password],
)
console.log('login ok?:', prueba.rows.length === 1, prueba.rows[0] ?? null)

await pool.end()
