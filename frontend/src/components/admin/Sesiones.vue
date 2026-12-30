<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { DatabaseBackup, Download, Radio, RefreshCw, RotateCcw, ShieldOff, UserX } from '@lucide/vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import Encabezado from '../ui/Encabezado.vue'
import {
  ErrorApi,
  bajaUsuarioAdminApi,
  backupsAdminApi,
  backupsConfigAdminApi,
  crearBackupAdminApi,
  descargarBackupAdminApi,
  presenciaAdminApi,
  restaurarBackupAdminApi,
  revocarSesionAdminApi,
  sesionesAdminApi,
  type BackupAdminApi,
  type SesionAdminApi,
} from '@/lib/api'

const cargando = ref(false)
const aviso = ref('')
const error = ref('')
const conectadosAhora = ref(0)
const sesionesActivas = ref(0)
const porTipo = ref({ usuario: 0, staff: 0 })
const conectados = ref<SesionAdminApi[]>([])
const sesiones = ref<SesionAdminApi[]>([])
const backups = ref<BackupAdminApi[]>([])
const cuentaBackup = ref('')
const configBackup = ref<{
  automatico: boolean
  cadaHoras: number
  retenerDias?: number
  offsiteDir: boolean
  offsiteUrl: boolean
  maxMb?: number
  dir: string
} | null>(null)
/** Evita crear o restaurar dos veces con un doble clic. */
const ocupadoBackup = ref(false)

let temporizador: ReturnType<typeof setInterval> | undefined

async function cargar() {
  cargando.value = true
  error.value = ''
  try {
    const [presencia, lista, backs, cfg] = await Promise.all([
      presenciaAdminApi(),
      sesionesAdminApi(),
      backupsAdminApi(),
      backupsConfigAdminApi(),
    ])
    conectadosAhora.value = presencia.conectadosAhora
    sesionesActivas.value = presencia.sesionesActivas
    porTipo.value = presencia.porTipo
    conectados.value = presencia.conectados
    sesiones.value = lista.sesiones
    backups.value = backs.backups
    configBackup.value = cfg.config
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo cargar el monitoreo.'
  } finally {
    cargando.value = false
  }
}

async function expulsar(jti: string) {
  try {
    await revocarSesionAdminApi(jti)
    aviso.value = 'Sesión cerrada.'
    await cargar()
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo expulsar la sesión.'
  }
}

async function darDeBaja(usuarioId: string, correo: string) {
  if (!confirm(`¿Dar de baja a ${correo} y cerrar todas sus sesiones?`)) return
  try {
    const r = await bajaUsuarioAdminApi(usuarioId)
    aviso.value = `Usuario dado de baja. Sesiones cerradas: ${r.cerradas}.`
    await cargar()
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo dar de baja.'
  }
}

async function backupApp() {
  if (ocupadoBackup.value) return
  ocupadoBackup.value = true
  aviso.value = ''
  try {
    await crearBackupAdminApi('aplicacion')
    aviso.value = 'Backup de la aplicación listo.'
    await cargar()
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo crear el backup.'
  } finally {
    ocupadoBackup.value = false
  }
}

async function backupCuenta() {
  const id = cuentaBackup.value.trim()
  if (!id) {
    error.value = 'Indica el id de la cuenta (UUID).'
    return
  }
  if (ocupadoBackup.value) return
  ocupadoBackup.value = true
  aviso.value = ''
  try {
    await crearBackupAdminApi('cuenta', id)
    aviso.value = 'Backup de la cuenta listo.'
    await cargar()
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo crear el backup de la cuenta.'
  } finally {
    ocupadoBackup.value = false
  }
}

async function descargar(b: BackupAdminApi) {
  aviso.value = ''
  error.value = ''
  try {
    await descargarBackupAdminApi(b.id, b.archivo)
    aviso.value = `Descarga: ${b.archivo}`
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo descargar.'
  }
}

async function restaurar(b: BackupAdminApi) {
  if (ocupadoBackup.value) return
  const esApp = b.tipo === 'aplicacion'
  const copia = 'Antes se guarda una copia del estado actual.'
  const ok = confirm(
    esApp
      ? `¿Restaurar TODA la aplicación? Se borran los datos actuales de todos los negocios y se cargan los del backup. ${copia}`
      : `¿Restaurar la cuenta ${b.negocio || b.cuentaId}? Se reemplazan sus datos con el backup. ${copia}`,
  )
  if (!ok) return
  if (esApp && !confirm('Confirma otra vez: restaurar aplicación completa.')) return
  ocupadoBackup.value = true
  aviso.value = ''
  error.value = ''
  try {
    const r = await restaurarBackupAdminApi(b.id, esApp)
    aviso.value = r.respaldoPrevio
      ? `Restaurado: ${b.archivo}. El estado anterior quedó guardado como "antes-de-restaurar".`
      : `Restaurado: ${b.archivo}`
    await cargar()
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo restaurar.'
  } finally {
    ocupadoBackup.value = false
  }
}

function peso(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function etiquetaOffsite(b: BackupAdminApi) {
  if (b.disponible === false) return 'Archivo perdido'
  const lugar = b.enMongo ? 'Mongo' : 'Solo disco'
  if (b.offsite === 'ok') return `${lugar} + offsite`
  if (b.offsite === 'error') return `${lugar} · offsite falló`
  return lugar
}

onMounted(() => {
  void cargar()
  temporizador = setInterval(() => void cargar(), 15_000)
})

onBeforeUnmount(() => clearInterval(temporizador))
</script>

<template>
  <div>
    <Encabezado
      titulo="Sesiones y respaldos"
      descripcion="Quién está conectado ahora, expulsar sesiones, dar de baja usuarios y generar backups."
    >
      <UiButton variant="outline" :disabled="cargando" @click="cargar">
        <RefreshCw class="size-4" />
        Actualizar
      </UiButton>
    </Encabezado>

    <p v-if="error" class="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{{ error }}</p>
    <p v-if="aviso" class="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{{ aviso }}</p>

    <div class="ip-tira mb-6 sm:grid-cols-3">
      <div class="p-5">
        <p class="text-sm text-slate-500">Conectados ahora</p>
        <p class="ip-cifra mt-2 text-3xl text-slate-900">{{ conectadosAhora }}</p>
        <p class="mt-1 text-xs text-slate-500">
          {{ porTipo.usuario }} negocio · {{ porTipo.staff }} staff
        </p>
      </div>
      <div class="p-5">
        <p class="text-sm text-slate-500">Sesiones activas</p>
        <p class="ip-cifra mt-2 text-3xl text-slate-900">{{ sesionesActivas }}</p>
        <p class="mt-1 text-xs text-slate-500">No revocadas (últimos 14 días)</p>
      </div>
      <div class="p-5">
        <p class="text-sm text-slate-500">Backups guardados</p>
        <p class="ip-cifra mt-2 text-3xl text-slate-900">{{ backups.length }}</p>
        <p class="mt-1 text-xs text-slate-500">
          <template v-if="configBackup?.automatico">Auto cada {{ configBackup.cadaHoras }} h</template>
          <template v-else>Solo manual</template>
          · se borran a los {{ configBackup?.retenerDias ?? 3 }} días
          ·
          en Mongo<template v-if="configBackup?.offsiteDir || configBackup?.offsiteUrl"> + offsite</template>
        </p>
      </div>
    </div>

    <UiCard class="mb-6 overflow-hidden bg-white">
      <div class="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
        <Radio class="size-4 text-emerald-600" />
        <h3 class="font-bold text-slate-900">Conectados en este momento</h3>
      </div>
      <div class="overflow-x-auto">
        <table class="ip-table min-w-[720px]">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Negocio</th>
              <th>Tipo</th>
              <th>Último ping</th>
              <th class="!text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in conectados" :key="s.jti">
              <td>
                <p class="font-semibold text-slate-900">{{ s.nombre }}</p>
                <p class="text-xs text-slate-500">{{ s.correo }}</p>
              </td>
              <td>{{ s.negocio || '—' }}</td>
              <td>{{ s.tipo }}</td>
              <td class="whitespace-nowrap text-slate-600">{{ new Date(s.ultimoVisto).toLocaleString('es-MX') }}</td>
              <td class="!text-right">
                <div class="flex justify-end gap-2">
                  <UiButton size="sm" variant="outline" @click="expulsar(s.jti)">
                    <ShieldOff class="size-3.5" />
                    Expulsar
                  </UiButton>
                  <UiButton
                    v-if="s.tipo === 'usuario'"
                    size="sm"
                    variant="outline"
                    class="text-rose-700"
                    @click="darDeBaja(s.usuarioId, s.correo)"
                  >
                    <UserX class="size-3.5" />
                    Baja
                  </UiButton>
                </div>
              </td>
            </tr>
            <tr v-if="!conectados.length">
              <td colspan="5" class="py-10 text-center text-slate-500">Nadie conectado en este momento.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <UiCard class="mb-6 overflow-hidden bg-white">
      <div class="border-b border-slate-100 px-5 py-4">
        <h3 class="font-bold text-slate-900">Sesiones activas</h3>
        <p class="text-sm text-slate-500">Incluye quién está en línea y quién tiene token vigente sin ping reciente.</p>
      </div>
      <div class="overflow-x-auto">
        <table class="ip-table min-w-[760px]">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Estado</th>
              <th>IP</th>
              <th>Creada</th>
              <th class="!text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in sesiones" :key="`a-${s.jti}`">
              <td>
                <p class="font-semibold text-slate-900">{{ s.nombre }}</p>
                <p class="text-xs text-slate-500">{{ s.correo }} · {{ s.negocio || s.tipo }}</p>
              </td>
              <td>
                <span :class="s.conectado ? 'text-emerald-700' : 'text-slate-500'">
                  {{ s.conectado ? 'En línea' : 'Ausente' }}
                </span>
              </td>
              <td class="text-slate-600">{{ s.ip || '—' }}</td>
              <td class="whitespace-nowrap text-slate-600">{{ new Date(s.creadaEn).toLocaleString('es-MX') }}</td>
              <td class="!text-right">
                <UiButton size="sm" variant="outline" @click="expulsar(s.jti)">Expulsar</UiButton>
              </td>
            </tr>
            <tr v-if="!sesiones.length">
              <td colspan="5" class="py-10 text-center text-slate-500">No hay sesiones activas registradas.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <UiCard class="overflow-hidden bg-white">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div class="flex items-center gap-2">
          <DatabaseBackup class="size-4 text-blue-700" />
          <h3 class="font-bold text-slate-900">Backups</h3>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <input
            v-model="cuentaBackup"
            class="ip-input w-64!"
            placeholder="UUID de cuenta (backup por negocio)"
          />
          <UiButton variant="outline" :disabled="ocupadoBackup" @click="backupCuenta">Backup de cuenta</UiButton>
          <UiButton :disabled="ocupadoBackup" @click="backupApp">Backup de aplicación</UiButton>
        </div>
      </div>
      <p v-if="configBackup" class="border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
        Se guardan comprimidos en Mongo (máximo {{ configBackup.maxMb ?? 200 }} MB) y sobreviven a reinicios del servidor.
        Incluyen ofertas. Para conservar uno más de {{ configBackup.retenerDias ?? 3 }} días, descárgalo.
        Restaurar reemplaza los datos y antes guarda una copia del estado actual.
      </p>
      <div class="overflow-x-auto">
        <table class="ip-table min-w-[880px]">
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Negocio</th>
              <th>Archivo</th>
              <th>Tamaño</th>
              <th>Guardado en</th>
              <th>Creado</th>
              <th class="!text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in backups" :key="b.id">
              <td class="font-semibold">{{ b.tipo }}</td>
              <td>{{ b.negocio || (b.tipo === 'aplicacion' ? 'Toda la plataforma' : b.cuentaId || '—') }}</td>
              <td class="font-mono text-xs">{{ b.archivo }}</td>
              <td>{{ peso(b.bytes) }}</td>
              <td class="text-xs" :title="b.offsiteDetalle || ''">{{ etiquetaOffsite(b) }}</td>
              <td class="whitespace-nowrap">
                <p>{{ new Date(b.creadoEn).toLocaleString('es-MX') }}</p>
                <p class="text-xs text-slate-500">{{ b.creadoPor }}</p>
              </td>
              <td class="!text-right">
                <div class="flex justify-end gap-2">
                  <UiButton size="sm" variant="outline" :disabled="b.disponible === false" @click="descargar(b)">
                    <Download class="size-3.5" />
                    Descargar
                  </UiButton>
                  <UiButton
                    size="sm"
                    variant="outline"
                    class="text-amber-800"
                    :disabled="b.disponible === false || ocupadoBackup"
                    @click="restaurar(b)"
                  >
                    <RotateCcw class="size-3.5" />
                    Restaurar
                  </UiButton>
                </div>
              </td>
            </tr>
            <tr v-if="!backups.length">
              <td colspan="7" class="py-10 text-center text-slate-500">Aún no hay backups.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>
  </div>
</template>
