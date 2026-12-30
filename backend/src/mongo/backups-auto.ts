import { AUTOR_AUTOMATICO, crearBackup, configBackups, purgarBackupsViejos, ultimoBackupAutomatico } from './backups.ts'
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

/** Crea el backup solo si ya toca. Un reinicio de Render no duplica copias ni reinicia la cuenta. */
export async function correrSiToca() {
  if (corriendo) return
  corriendo = true
  try {
    const ultimo = await ultimoBackupAutomatico()
    if (ultimo && Date.now() - ultimo.getTime() < configBackups().cadaHoras * 60 * 60 * 1000) return

    const doc = await crearBackup({ tipo: 'aplicacion', creadoPor: AUTOR_AUTOMATICO })
    await registrarEvento(`Backup app automático · ${doc.archivo} · offsite=${doc.offsite ?? 'omitido'}`)
    console.log(`Backup automático listo: ${doc.archivo}`)
  } catch (e) {
    console.error('Backup automático falló:', e)
    await registrarEvento(e instanceof Error ? e.message : 'error')
  } finally {
    corriendo = false
  }
}

async function limpiar() {
  try {
    const r = await purgarBackupsViejos()
    if (r.borrados) console.log(`Backups vencidos borrados: ${r.borrados}`)
  } catch (e) {
    console.error('No se pudieron borrar backups vencidos:', e)
  }
}

/** Arranca backups periódicos de toda la aplicación (por defecto cada 24 h). */
export function arrancarBackupsAutomaticos() {
  const cfg = configBackups()
  // Limpieza siempre activa: retiene 3 días (o BACKUP_RETENER_DIAS).
  setTimeout(() => void limpiar(), 30_000)
  setInterval(() => void limpiar(), 60 * 60 * 1000)

  if (!cfg.automatico) {
    console.log('  Backups: automáticos desactivados (BACKUP_AUTO=0)')
    console.log(`  Backups: se borran a los ${cfg.retenerDias} días`)
    return
  }
  console.log(`  Backups: automáticos cada ${cfg.cadaHoras} h → Mongo (máx. ${cfg.maxMb} MB comprimidos)`)
  console.log(`  Backups: se borran a los ${cfg.retenerDias} días`)
  if (cfg.offsiteDir || cfg.offsiteUrl) {
    console.log(
      `  Backups offsite: ${[cfg.offsiteDir ? 'DIR' : '', cfg.offsiteUrl ? 'URL' : ''].filter(Boolean).join('+')}`,
    )
  }
  // Primera revisión tras 2 minutos (deja que Postgres/Mongo terminen de levantar).
  setTimeout(() => void correrSiToca(), 120_000)
  clearInterval(temporizador)
  temporizador = setInterval(() => void correrSiToca(), 15 * 60 * 1000)
}
