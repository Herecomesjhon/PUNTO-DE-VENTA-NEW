import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = resolve(root, '.env.local')
for (const linea of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const m = linea.match(/^([^#=]+)=(.*)$/)
  if (m) process.env[m[1].trim()] ??= m[2].trim()
}

const correo = 'cafe.premium@ejemplo.com'
const pass = 'cafe-premium'
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })

try {
  const existe = await pool.query('SELECT id FROM usuarios WHERE lower(correo)=$1', [correo])
  if (!existe.rows[0]) {
    console.log('NO_USER')
    process.exitCode = 1
  } else {
    const { rows } = await pool.query(`SELECT crypt($1, gen_salt('bf')) AS hash`, [pass])
    await pool.query(
      'UPDATE usuarios SET password_hash=$2, actualizado_en=now() WHERE lower(correo)=$1',
      [correo, rows[0].hash],
    )
    const ok = await pool.query(
      'SELECT 1 AS ok FROM usuarios WHERE lower(correo)=$1 AND password_hash=crypt($2, password_hash)',
      [correo, pass],
    )
    console.log(ok.rows[0] ? 'PASS_OK' : 'PASS_FAIL')
    const cuenta = await pool.query(
      `SELECT c.plan_id::text AS plan,
              (SELECT count(*)::int FROM sucursales s WHERE s.cuenta_id=c.id) AS sucursales,
              (SELECT count(*)::int FROM productos p WHERE p.cuenta_id=c.id) AS productos
       FROM cuentas c
       JOIN usuarios u ON u.cuenta_id=c.id
       WHERE lower(u.correo)=$1`,
      [correo],
    )
    console.log(JSON.stringify(cuenta.rows[0] || {}))
  }
} finally {
  await pool.end()
}
