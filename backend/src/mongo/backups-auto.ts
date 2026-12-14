import { crearBackup, configBackups } from './backups.ts'
import { mongo } from '../mongo.ts'

let temporizador: ReturnType<typeof setInterval> | undefined
let corriendo = false

async function registrarEvento(detalle: string) {
  try {
    const db = await mongo()
    await db.collection('eventos').insertOne({
      tipo: 'backup_automatico',
      autor: 'sistema',
      detalle,
      creadoEn: new Date(),
    })
  } catch {
    /* no tumbar el scheduler */
  }
}

async function correr() {
  if (corriendo) return
  corriendo = true
  try {
    const doc = await crearBackup({ tipo: 'aplicacion', creadoPor: 'sistema-auto' })
    await registrarEvento(`Backup app automático · ${doc.archivo} · offsite=${doc.offsite ?? 'omitido'}`)
    console.log(`Backup automático listo: ${doc.archivo}`)
  } catch (e) {
    console.error('Backup automático falló:', e)
    await registrarEvento(e instanceof Error ? e.message : 'error')
  } finally {
    corriendo = false
  }
}

/** Arranca backups periódicos de toda la aplicación (por defecto cada 24 h). */
export function arrancarBackupsAutomaticos() {
  const cfg = configBackups()
  if (!cfg.automatico) {
    console.log('  Backups: automáticos desactivados (BACKUP_AUTO=0)')
    return
  }
  const ms = cfg.cadaHoras * 60 * 60 * 1000
  console.log(`  Backups: automáticos cada ${cfg.cadaHoras} h → ${cfg.dir}`)
  if (cfg.offsiteDir || cfg.offsiteUrl) {
    console.log(
      `  Backups offsite: ${[cfg.offsiteDir ? 'DIR' : '', cfg.offsiteUrl ? 'URL' : ''].filter(Boolean).join('+')}`,
    )
  }
  // Primera corrida tras 2 minutos (deja que Postgres/Mongo terminen de levantar).
  setTimeout(() => void correr(), 120_000)
  clearInterval(temporizador)
  temporizador = setInterval(() => void correr(), ms)
}
