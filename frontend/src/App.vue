<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Home from './components/Home.vue'
import Login from './components/Login.vue'
import RecuperarPassword from './components/RecuperarPassword.vue'
import DefinirPassword from './components/DefinirPassword.vue'
import VistaNewCount from './components/VistaNewCount.vue'
import VerificacionCorreo from './components/VerificacionCorreo.vue'
import Planes from './components/Planes.vue'
import Activacion from './components/Activacion.vue'
import PanelCliente from './components/cliente/PanelCliente.vue'
import CuentaBloqueada from './components/cliente/CuentaBloqueada.vue'
import PanelAdmin from './components/admin/PanelAdmin.vue'
import TemaToggle from './components/ui/TemaToggle.vue'
import {
  ErrorApi,
  alSesionCerrada,
  guardarToken,
  heartbeatApi,
  leerToken,
  logoutApi,
  sincronizarPagosApi,
  tipoToken,
} from './lib/api'
import { esEscritorio } from './lib/plataforma'
import {
  aplicarSnapshot,
  bloqueo,
  cerrarSesion,
  estado,
  iniciarSesion,
  pedirLogin,
  refrescarPendientesOffline,
  sincronizarDesdeApi,
  sincronizarVentasOffline,
} from './stores/negocio'
import { cerrarSesionAdmin, esCorreoAdmin, estado as admin, iniciarSesionAdmin } from './stores/admin'

type Vista =
  | 'home'
  | 'login'
  | 'registro'
  | 'verificar'
  | 'recuperar'
  | 'definir'
  | 'planes'
  | 'activacion'
  | 'cliente'
  | 'admin'

function vistaInicial(): Vista {
  const params = new URLSearchParams(window.location.search)
  if (params.get('definir')) return 'definir'
  const tipo = tipoToken()
  // Token staff → consola. Si quedó sesion admin vieja pero el JWT ya es de cliente, no bloqueamos planes.
  if (tipo === 'staff' || (admin.sesion && tipo !== 'usuario')) return 'admin'
  if (tipo === 'usuario' && admin.sesion) cerrarSesionAdmin()
  if (estado.sesion && !leerToken()) return 'login'
  if (estado.sesion) return estado.licencia ? 'cliente' : 'planes'
  return esEscritorio ? 'login' : 'home'
}

const vistaActual = ref<Vista>(vistaInicial())
const cargandoSesion = ref(false)
const tokenDefinir = ref(new URLSearchParams(window.location.search).get('definir') ?? '')
const correoPendiente = ref('')

const puedeVerAdmin = computed(() => Boolean(admin.sesion && esCorreoAdmin(admin.sesion.correo)))
const clienteConLicencia = computed(() => Boolean(estado.sesion && estado.licencia))

function limpiarQuery(...claves: string[]) {
  const url = new URL(window.location.href)
  for (const c of claves) url.searchParams.delete(c)
  window.history.replaceState({}, '', url.pathname + url.search + url.hash)
}

function ir(vista: Vista) {
  // La página de inicio es solo de la web; el programa de Windows vive en el login.
  if (vista === 'home' && esEscritorio) vista = 'login'
  if (vista === 'admin' && !puedeVerAdmin.value) vista = 'login'
  if ((vista === 'planes' || vista === 'activacion') && !estado.sesion) vista = 'login'
  vistaActual.value = vista
  window.scrollTo({ top: 0, behavior: 'instant' })
}

function pedirVerificacion(correo: string) {
  correoPendiente.value = correo
  ir('verificar')
}

function trasVerificar(_correo: string) {
  correoPendiente.value = ''
  ir(estado.licencia ? 'cliente' : 'planes')
}

async function ingresar(correo: string, comoAdmin: boolean, nombre?: string) {
  if (comoAdmin) {
    // No mezclar token staff con panel de cliente (rompe canje de códigos, etc.).
    cerrarSesion()
    iniciarSesionAdmin(correo)
    ir('admin')
    return
  }
  cerrarSesionAdmin()
  iniciarSesion(correo, nombre)
  cargandoSesion.value = true
  try {
    await sincronizarDesdeApi()
  } catch {
    // Si la API falla, se queda con lo local (sin licencia si era cuenta nueva vía JWT).
  } finally {
    cargandoSesion.value = false
  }
  // Cuenta sin negocio activado → elegir plan (no el panel).
  ir(estado.licencia ? 'cliente' : 'planes')
}

async function cerrarSesionRemota() {
  try {
    if (leerToken()) await logoutApi()
  } catch {
    // Si la API no responde, igual limpiamos el token local.
  }
}

async function salirCliente() {
  await cerrarSesionRemota()
  guardarToken(null)
  cerrarSesion()
  ir('home')
}

async function cambiarCuenta() {
  await cerrarSesionRemota()
  guardarToken(null)
  cerrarSesion()
  ir('login')
}

async function salirAdmin() {
  await cerrarSesionRemota()
  guardarToken(null)
  cerrarSesionAdmin()
  ir('home')
}

let latido: ReturnType<typeof setInterval> | undefined
let quitarEscuchaSesion: (() => void) | undefined

function forzarSalidaPorExpulsion() {
  clearInterval(latido)
  guardarToken(null)
  if (admin.sesion) cerrarSesionAdmin()
  if (estado.sesion) cerrarSesion()
  ir('login')
}

async function latir() {
  if (!leerToken()) return
  try {
    await heartbeatApi()
  } catch (e) {
    // 401 ya limpia token y dispara alSesionCerrada; otros errores se ignoran (red).
    if (e instanceof ErrorApi && e.codigo === 401) forzarSalidaPorExpulsion()
  }
}

function arrancarLatido() {
  clearInterval(latido)
  if (!leerToken()) return
  // Cada 15 s: si admin expulsa, el celular sale en el siguiente latido.
  latido = setInterval(() => void latir(), 15_000)
  void latir()
}

watch(
  () => [vistaActual.value, Boolean(leerToken())] as const,
  () => arrancarLatido(),
  { immediate: true },
)

function alVolverRed() {
  void sincronizarVentasOffline()
  void latir()
}

onBeforeUnmount(() => {
  clearInterval(latido)
  quitarEscuchaSesion?.()
  window.removeEventListener('online', alVolverRed)
})

function trasDefinirPassword() {
  limpiarQuery('definir')
  tokenDefinir.value = ''
  ir('login')
}

watch(pedirLogin, () => {
  if (pedirLogin.value) ir('login')
})

onMounted(async () => {
  quitarEscuchaSesion = alSesionCerrada(() => forzarSalidaPorExpulsion())
  window.addEventListener('online', alVolverRed)
  const params = new URLSearchParams(window.location.search)
  const pago = params.get('pago')
  const vuelveDePago = pago === 'ok'
  const vuelveDePortal = params.get('portal') === 'ok'

  if (params.get('definir')) {
    tokenDefinir.value = params.get('definir') ?? ''
    ir('definir')
    return
  }

  if (!leerToken() || admin.sesion) {
    if (vuelveDePago && !leerToken()) ir('login')
    return
  }
  cargandoSesion.value = true
  try {
    await sincronizarDesdeApi()
    void refrescarPendientesOffline()
    void sincronizarVentasOffline()
    if (!estado.sesion) return
    if (vuelveDePago) {
      ir('activacion')
      return
    }
    if (pago === 'cancelado') {
      ir('activacion')
      return
    }
    if (vuelveDePortal) {
      try {
        aplicarSnapshot(await sincronizarPagosApi())
      } catch {
        /* sync opcional */
      }
      limpiarQuery('portal')
    }
    ir(estado.licencia ? 'cliente' : 'planes')
  } catch (e) {
    if (e instanceof ErrorApi && (e.codigo === 401 || e.codigo === 403)) guardarToken(null)
  } finally {
    cargandoSesion.value = false
  }
})
</script>

<template>
  <div
    v-if="cargandoSesion"
    class="fixed inset-0 z-[100] grid place-items-center bg-slate-950/40 text-white backdrop-blur-sm"
  >
    <p class="font-display text-lg font-semibold">Cargando tu negocio…</p>
  </div>

  <Home v-if="vistaActual === 'home'" @irLogin="ir('login')" @irRegistro="ir('registro')" />

  <Login
    v-else-if="vistaActual === 'login'"
    @irRegistro="ir('registro')"
    @irHome="ir('home')"
    @irRecuperar="ir('recuperar')"
    @ingresar="ingresar"
    @pendienteVerificacion="pedirVerificacion"
  />

  <RecuperarPassword
    v-else-if="vistaActual === 'recuperar'"
    @irLogin="ir('login')"
    @irHome="ir('home')"
  />

  <DefinirPassword
    v-else-if="vistaActual === 'definir' && tokenDefinir"
    :token="tokenDefinir"
    @irLogin="trasDefinirPassword"
    @irHome="ir('home')"
  />

  <VistaNewCount
    v-else-if="vistaActual === 'registro'"
    @irLogin="ir('login')"
    @irHome="ir('home')"
    @pendienteVerificacion="pedirVerificacion"
    @ingresar="ingresar"
  />

  <VerificacionCorreo
    v-else-if="vistaActual === 'verificar' && correoPendiente"
    :correo="correoPendiente"
    @verificado="trasVerificar"
    @irLogin="ir('login')"
    @irHome="ir('home')"
  />

  <Planes
    v-else-if="vistaActual === 'planes' && estado.sesion"
    @elegido="ir('activacion')"
    @activado="ir('cliente')"
    @volver="ir(clienteConLicencia ? 'cliente' : 'home')"
  />

  <Activacion
    v-else-if="vistaActual === 'activacion' && estado.sesion"
    @listo="ir('cliente')"
    @volver="ir('planes')"
    @cambiarCuenta="cambiarCuenta"
  />

  <PanelAdmin v-else-if="vistaActual === 'admin' && puedeVerAdmin" @salir="salirAdmin" />

  <template v-else-if="vistaActual === 'cliente' && clienteConLicencia">
    <CuentaBloqueada v-if="bloqueo" :motivo="bloqueo" @salir="salirCliente" @contratar="ir('planes')" />
    <PanelCliente v-else @salir="salirCliente" />
  </template>

  <Login
    v-else-if="esEscritorio"
    @irRegistro="ir('registro')"
    @irHome="ir('login')"
    @irRecuperar="ir('recuperar')"
    @ingresar="ingresar"
  />

  <Home v-else @irLogin="ir('login')" @irRegistro="ir('registro')" />

  <TemaToggle
    v-if="vistaActual === 'login' || vistaActual === 'registro' || vistaActual === 'verificar' || vistaActual === 'recuperar' || vistaActual === 'definir'"
    class="fixed top-[max(1.25rem,env(safe-area-inset-top))] right-[max(1.25rem,env(safe-area-inset-right))] z-50 bg-white ring-1 ring-slate-200"
  />
</template>
