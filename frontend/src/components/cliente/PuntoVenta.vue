<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ArrowRightLeft, Banknote, CloudOff, CreditCard, HandCoins, Minus, Pencil, Plus, Scale, Search, ShoppingCart, Wifi, X } from '@lucide/vue'
import IconoProducto from '../icons/IconoProducto.vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import UiModal from '../ui/Modal.vue'
import Ticket from './Ticket.vue'
import Anticipos from './Anticipos.vue'
import {
  IVA,
  anticiposPendientes,
  estado,
  pendientesOffline,
  refrescarPendientesOffline,
  registrarVenta,
  sincronizarVentasOffline,
  stock,
  sucursalActiva,
  tieneServicio,
  usaInventario,
  type MetodoPago,
  type Partida,
  type Producto,
  type Venta,
} from '@/stores/negocio'
import { ErrorApi } from '@/lib/api'
import { dinero, plural } from '@/lib/formato'
import { desglosePeso, pesoEnKilos, textoPeso } from '@/lib/peso'
import { cobroPartida, fechaMexico, mejorCobro, productoEnOferta, textoOferta } from '@/lib/ofertas'
import { cobrarLinea, nombreConOpcion } from '@/lib/servicios-caja'
import { claveNombre } from '@/lib/conceptos-propios'
import { conceptos } from '@/stores/negocio'

const busqueda = ref('')
const categoria = ref('Todas')
const carrito = ref<Partida[]>([])
const metodo = ref<MetodoPago>('Efectivo')
const recibido = ref<number | null>(null)
const ventaHecha = ref<Venta | null>(null)
const verAnticipos = ref(false)

const conAnticipo = ref(false)
const cliente = ref('')
const telefono = ref('')
const entrega = ref('')
const horaEntrega = ref('')
const anticipo = ref<number | null>(null)
const cobrando = ref(false)
const offlineOk = computed(() => tieneServicio('offline_caja'))
const anticiposOk = computed(() => tieneServicio('anticipos'))
const avisoCaja = ref('')
const syncando = ref(false)
const enLinea = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
/** Producto que pide datos antes de entrar al carrito: peso, opción o precio al momento. */
const configurando = ref<Producto | null>(null)
const lineaEditando = ref<Partida | null>(null)
const kilosPeso = ref(0)
const gramosPeso = ref(0)
const opcionElegida = ref('')
const extraElegido = ref<number | null>(0)
const precioAcordado = ref<number | null>(null)
const errorConfig = ref('')
const pesoActual = computed(() => pesoEnKilos(kilosPeso.value, gramosPeso.value))
const opcionesConfig = computed(() => configurando.value?.variantes ?? [])

/** La línea tal como quedaría con lo capturado en la ventana. */
const lineaConfig = computed<Partida | null>(() => {
  const producto = configurando.value
  if (!producto) return null
  const extra = opcionesConfig.value.length ? Math.max(0, Number(extraElegido.value) || 0) : 0
  const base = producto.precioAbierto ? Math.max(0, Number(precioAcordado.value) || 0) : producto.precio
  return {
    productoId: producto.id,
    nombre: producto.nombre,
    cantidad: producto.ventaPorPeso ? pesoActual.value : (lineaEditando.value?.cantidad ?? 1),
    precio: base + extra,
    unidad: producto.ventaPorPeso ? 'kg' : 'pza',
    opcion: opcionesConfig.value.length ? opcionElegida.value : '',
    extra,
    precioAcordado: producto.precioAbierto ? base : undefined,
  }
})
const cobroConfig = computed(() =>
  configurando.value && lineaConfig.value
    ? cobrarLinea(configurando.value, lineaConfig.value, estado.ofertas ?? [], sucursalActiva.value?.id ?? '')
    : { importe: 0, ofertaNombre: '', precio: 0, precioLista: 0 },
)

function alCambiarRed() {
  enLinea.value = navigator.onLine
  if (navigator.onLine) void sincronizar()
}

async function sincronizar() {
  if (!offlineOk.value || syncando.value) return
  syncando.value = true
  avisoCaja.value = ''
  try {
    const n = await sincronizarVentasOffline()
    if (n > 0) avisoCaja.value = `Se sincronizaron ${n} venta${n === 1 ? '' : 's'} pendientes.`
  } catch {
    avisoCaja.value = 'No se pudieron sincronizar las ventas offline.'
  } finally {
    syncando.value = false
  }
}

onMounted(() => {
  void refrescarPendientesOffline()
  window.addEventListener('online', alCambiarRed)
  window.addEventListener('offline', alCambiarRed)
})
onUnmounted(() => {
  window.removeEventListener('online', alCambiarRed)
  window.removeEventListener('offline', alCambiarRed)
})

const metodos = [
  { id: 'Efectivo' as const, icono: Banknote },
  { id: 'Tarjeta' as const, icono: CreditCard },
  { id: 'Transferencia' as const, icono: ArrowRightLeft },
]
const billetes = [50, 100, 200, 500]

const sucursalId = computed(() => sucursalActiva.value?.id ?? '')
const ofertasCaja = computed(() => estado.ofertas ?? [])

/* Filtro por concepto: solo aparece cuando hay productos en más de un grupo. */
const conceptoElegido = ref('')
const grupoPorCategoria = computed(() => {
  const mapa = new Map<string, string>()
  for (const c of conceptos.value) for (const cat of c.categorias) mapa.set(claveNombre(cat), c.id)
  return mapa
})
const grupoDe = (p: { categoria: string }) => grupoPorCategoria.value.get(claveNombre(p.categoria ?? '')) ?? 'sueltos'
const gruposConcepto = computed(() => {
  const usados = new Set(estado.productos.map(grupoDe))
  const grupos = conceptos.value.filter((c) => usados.has(c.id)).map((c) => ({ id: c.id, nombre: c.nombre }))
  if (!grupos.length) return []
  if (usados.has('sueltos')) grupos.push({ id: 'sueltos', nombre: 'Otros' })
  return grupos.length > 1 ? grupos : []
})
const productosDelGrupo = computed(() =>
  gruposConcepto.value.some((g) => g.id === conceptoElegido.value)
    ? estado.productos.filter((p) => grupoDe(p) === conceptoElegido.value)
    : estado.productos,
)
function elegirConcepto(evento: Event) {
  conceptoElegido.value = (evento.target as HTMLSelectElement).value
  categoria.value = 'Todas'
}

const categorias = computed(() => {
  const base = ['Todas', ...new Set(productosDelGrupo.value.map((p) => p.categoria))]
  if (productosDelGrupo.value.some((p) => productoEnOferta(p.id, ofertasCaja.value, sucursalId.value))) base.push('Ofertas')
  return base
})

const visibles = computed(() => {
  const texto = busqueda.value.trim().toLowerCase()
  return productosDelGrupo.value.filter((p) => {
    const enCategoria =
      categoria.value === 'Todas' ||
      (categoria.value === 'Ofertas'
        ? productoEnOferta(p.id, ofertasCaja.value, sucursalId.value)
        : p.categoria === categoria.value)
    return enCategoria && `${p.nombre} ${p.sku}`.toLowerCase().includes(texto)
  })
})

const lineasCobro = computed(() =>
  carrito.value.map((linea) => {
    const producto = estado.productos.find((p) => p.id === linea.productoId)
    return { ...linea, ...cobrarLinea(producto, linea, ofertasCaja.value, sucursalId.value) }
  }),
)

const total = computed(() => lineasCobro.value.reduce((suma, l) => suma + cobroPartida(l), 0))
const subtotal = computed(() => total.value / (1 + IVA))
const piezas = computed(() =>
  carrito.value.filter((l) => l.unidad !== 'kg').reduce((suma, l) => suma + l.cantidad, 0),
)
const pesajes = computed(() => carrito.value.filter((l) => l.unidad === 'kg').length)
const resumenCarrito = computed(() => {
  const partes: string[] = []
  if (piezas.value) partes.push(plural(piezas.value, 'pieza', 'piezas'))
  if (pesajes.value) partes.push(plural(pesajes.value, 'pesaje', 'pesajes'))
  return partes.join(' · ') || 'vacío'
})
/** Anticipo válido: nombre + monto 0…total (0 = solo ticket, paga al entregar). */
const anticipoValido = computed(() => {
  const monto = anticipo.value ?? -1
  return cliente.value.trim().length > 0 && monto >= 0 && monto < total.value
})
const aCobrar = computed(() => (conAnticipo.value ? (anticipo.value ?? 0) : total.value))
const saldo = computed(() => Math.max(0, total.value - (anticipo.value ?? 0)))
const cambio = computed(() => Math.max(0, (recibido.value ?? 0) - aCobrar.value))
const soloTicket = computed(() => conAnticipo.value && (anticipo.value ?? 0) === 0)
const puedeCobrar = computed(
  () =>
    !cobrando.value &&
    carrito.value.length > 0 &&
    (!conAnticipo.value || anticipoValido.value) &&
    (soloTicket.value ||
      metodo.value !== 'Efectivo' ||
      recibido.value == null ||
      (recibido.value ?? 0) >= aCobrar.value),
)

function activarPagaAlEntregar() {
  conAnticipo.value = true
  anticipo.value = 0
}

function alToggleEncargo() {
  if (conAnticipo.value && anticipo.value == null) anticipo.value = 0
}

/** HH:MM en horario de México para el input type="time". */
function horaMexico(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Mexico_City',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(fecha)
}

function asegurarFechaEntrega() {
  if (!entrega.value) entrega.value = fechaMexico()
}

function ponerHoraAhora() {
  asegurarFechaEntrega()
  horaEntrega.value = horaMexico()
}

/** Suma horas a la hora actual (México). Si pasa de medianoche, mueve el día de entrega. */
function ponerHoraDespues(horasMas: number) {
  asegurarFechaEntrega()
  const [hStr, mStr] = horaMexico().split(':')
  const minutos = Number(hStr) * 60 + Number(mStr) + Math.round(horasMas * 60)
  const diasExtra = Math.floor(minutos / (24 * 60))
  const enDia = ((minutos % (24 * 60)) + 24 * 60) % (24 * 60)
  const hh = Math.floor(enDia / 60)
  const mm = enDia % 60
  horaEntrega.value = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  if (diasExtra > 0) {
    const base = new Date(`${entrega.value || fechaMexico()}T12:00:00`)
    base.setDate(base.getDate() + diasExtra)
    entrega.value = fechaMexico(base)
  }
}

function notaPedido() {
  return {
    cliente: cliente.value.trim(),
    telefono: telefono.value.trim(),
    entrega: entrega.value,
    hora: horaEntrega.value,
  }
}

function anticipoPorcentaje(porcentaje: number) {
  anticipo.value = Math.round(total.value * porcentaje) / 100
}

const enCarrito = (id: string) => carrito.value.find((l) => l.productoId === id)

function distintivoCarrito(producto: Producto) {
  const lineas = carrito.value.filter((l) => l.productoId === producto.id)
  if (!lineas.length) return ''
  if (producto.ventaPorPeso) {
    const kilos = lineas.reduce((suma, l) => suma + l.cantidad, 0)
    return textoPeso(kilos)
  }
  return String(lineas.reduce((suma, l) => suma + l.cantidad, 0))
}

function precioEnCaja(producto: Producto) {
  return mejorCobro(
    producto.id,
    producto.precio,
    1,
    producto.ventaPorPeso ? 'kg' : 'pza',
    ofertasCaja.value,
    sucursalId.value,
  )
}

function ofertaDe(producto: Producto) {
  if (producto.precioAbierto) return undefined
  return ofertasCaja.value.find(
    (oferta) =>
      productoEnOferta(producto.id, [oferta], sucursalId.value) && oferta.productoIds.includes(producto.id),
  )
}

function sePuedeVender(producto: Producto) {
  return !usaInventario(producto) || stock(producto) > 0
}

function pideDatos(producto: Producto) {
  return Boolean(producto.ventaPorPeso || producto.precioAbierto || producto.variantes?.length)
}

/** Piezas que aún caben en `linea`: el mismo producto puede ir en varias líneas con distinta opción. */
function maximoDe(producto: Producto, linea?: Partida) {
  if (!usaInventario(producto)) return 999
  const enOtras = carrito.value
    .filter((l) => l.productoId === producto.id && l !== linea)
    .reduce((suma, l) => suma + l.cantidad, 0)
  return Math.max(0, stock(producto) - enOtras)
}

function abrirConfig(producto: Producto, actual?: Partida) {
  configurando.value = producto
  lineaEditando.value = actual ?? null
  errorConfig.value = ''
  opcionElegida.value = actual?.opcion ?? ''
  extraElegido.value = actual?.extra ?? 0
  precioAcordado.value = actual?.precioAcordado ?? (producto.precio || null)
  if (actual?.unidad === 'kg') {
    const d = desglosePeso(actual.cantidad)
    kilosPeso.value = d.kilos
    gramosPeso.value = d.gramos
  } else {
    kilosPeso.value = 0
    gramosPeso.value = 0
  }
}

function elegirOpcion(nombre: string, extra: number) {
  opcionElegida.value = nombre
  extraElegido.value = extra
}

function editarLinea(linea: Partida) {
  const producto = estado.productos.find((p) => p.id === linea.productoId)
  if (producto) abrirConfig(producto, linea)
}

function esEditable(linea: Partida) {
  const producto = estado.productos.find((p) => p.id === linea.productoId)
  return Boolean(producto && pideDatos(producto))
}

function agregar(producto: Producto) {
  if (!sePuedeVender(producto)) return
  if (pideDatos(producto)) {
    if (maximoDe(producto) > 0) abrirConfig(producto)
    return
  }
  const linea = carrito.value.find((l) => l.productoId === producto.id && l.unidad !== 'kg')
  if (linea) {
    if (linea.cantidad < maximoDe(producto, linea)) linea.cantidad++
  } else {
    carrito.value.push({
      productoId: producto.id,
      nombre: producto.nombre,
      cantidad: 1,
      precio: producto.precio,
      unidad: 'pza',
    })
  }
}

function confirmarConfig() {
  const producto = configurando.value
  const linea = lineaConfig.value
  if (!producto || !linea) return
  if (producto.precioAbierto && !(linea.precioAcordado! > 0)) {
    errorConfig.value = 'Escribe el precio que vas a cobrar.'
    return
  }
  if (producto.ventaPorPeso && linea.cantidad <= 0) {
    errorConfig.value = 'Escribe el peso. Ejemplo: 1 kg y 678 g.'
    return
  }
  const existente = carrito.value.find((l) => l === lineaEditando.value)
  if (existente) Object.assign(existente, linea)
  else carrito.value.push({ ...linea })
  configurando.value = null
  lineaEditando.value = null
}

function cambiarCantidad(linea: Partida, cambioCantidad: number) {
  const producto = estado.productos.find((p) => p.id === linea.productoId)
  const maximo = producto ? maximoDe(producto, linea) : linea.cantidad
  linea.cantidad = Math.min(maximo, linea.cantidad + cambioCantidad)
  if (linea.cantidad <= 0) quitar(linea)
}

function quitar(linea: Partida) {
  carrito.value = carrito.value.filter((l) => l !== linea)
}

function vaciar() {
  carrito.value = []
  recibido.value = null
  conAnticipo.value = false
  cliente.value = ''
  telefono.value = ''
  entrega.value = ''
  horaEntrega.value = ''
  anticipo.value = null
}

async function cobrar() {
  if (cobrando.value || !carrito.value.length) return
  if (conAnticipo.value && anticiposOk.value && !anticipoValido.value) {
    avisoCaja.value =
      'Para encargo o anticipo escribe el nombre del cliente. El monto puede ser $0 (paga al entregar) o menor al total.'
    return
  }
  if (!soloTicket.value) {
    // Efectivo: sin "Recibido", asumimos pago exacto para no bloquear el ticket.
    if (metodo.value === 'Efectivo' && (recibido.value == null || !(recibido.value > 0))) {
      recibido.value = aCobrar.value
    }
    if (metodo.value === 'Efectivo' && (recibido.value ?? 0) < aCobrar.value) {
      avisoCaja.value = `En efectivo falta dinero: recibido ${dinero(recibido.value ?? 0)}, total ${dinero(aCobrar.value)}.`
      return
    }
  }
  if (!puedeCobrar.value) return
  cobrando.value = true
  avisoCaja.value = ''
  try {
    const nota = notaPedido()
    const conNota = Boolean(nota.cliente)
    const venta = await registrarVenta(
      lineasCobro.value.map((l) => ({ ...l })),
      metodo.value,
      soloTicket.value ? 0 : (recibido.value ?? aCobrar.value),
      conAnticipo.value && anticiposOk.value
        ? {
            anticipo: {
              ...nota,
              monto: aCobrar.value,
            },
          }
        : conNota
          ? { pedido: nota }
          : undefined,
    )
    // Asegura nombre/hora en el ticket aunque el snapshot no los traiga aún.
    if (conNota && venta) {
      venta.cliente = nota.cliente
      venta.telefono = nota.telefono
      venta.entrega = nota.entrega
      venta.hora = nota.hora
      if (venta.anticipo) {
        venta.anticipo.cliente = nota.cliente
        venta.anticipo.telefono = nota.telefono
        venta.anticipo.entrega = nota.entrega
        venta.anticipo.hora = nota.hora
      }
    }
    ventaHecha.value = venta
    if (!enLinea.value && offlineOk.value) {
      avisoCaja.value = 'Venta guardada sin red. Se subirá cuando vuelva la conexión.'
    }
    vaciar()
    metodo.value = 'Efectivo'
  } catch (e) {
    avisoCaja.value = e instanceof ErrorApi ? e.message : e instanceof Error ? e.message : 'No se pudo cobrar.'
  } finally {
    cobrando.value = false
  }
}

function alAbonar(venta: Venta) {
  verAnticipos.value = false
  ventaHecha.value = venta
}
</script>

<template>
  <div class="grid gap-6 xl:grid-cols-[1fr_400px]">
    <section class="min-w-0">
      <div
        v-if="offlineOk && (!enLinea || pendientesOffline > 0 || avisoCaja)"
        class="mb-4 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium"
        :class="
          !enLinea
            ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-200'
            : 'bg-sky-50 text-sky-900 ring-1 ring-sky-200'
        "
      >
        <CloudOff v-if="!enLinea" class="size-4 shrink-0" />
        <Wifi v-else class="size-4 shrink-0" />
        <p class="min-w-0 flex-1">
          <template v-if="!enLinea">Sin conexión · las ventas se guardan en este dispositivo.</template>
          <template v-else-if="avisoCaja">{{ avisoCaja }}</template>
          <template v-else>{{ pendientesOffline }} venta{{ pendientesOffline === 1 ? '' : 's' }} pendiente{{ pendientesOffline === 1 ? '' : 's' }} de subir.</template>
        </p>
        <UiButton
          v-if="enLinea && pendientesOffline > 0"
          size="sm"
          variant="outline"
          :disabled="syncando"
          @click="sincronizar"
        >
          {{ syncando ? 'Subiendo…' : 'Sincronizar' }}
        </UiButton>
      </div>

      <div class="flex flex-col gap-4 sm:flex-row sm:items-center">
        <label class="relative flex-1">
          <span class="sr-only">Buscar producto</span>
          <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" />
          <input v-model="busqueda" class="ip-input ip-input-icono" placeholder="Buscar por nombre o código (SKU)" />
        </label>
        <UiButton v-if="anticiposOk" variant="outline" class="h-[2.9rem] shrink-0" @click="verAnticipos = true">
          <HandCoins class="size-4" />
          Anticipos
          <span
            v-if="anticiposPendientes.length"
            class="grid min-w-5 place-items-center rounded-full bg-rose-600 px-1.5 text-[11px] leading-5 font-bold text-white tabular-nums"
          >
            {{ anticiposPendientes.length }}
          </span>
        </UiButton>
      </div>

      <div class="mt-4 flex flex-wrap gap-2">
        <select
          v-if="gruposConcepto.length"
          class="ip-input cursor-pointer"
          style="width: auto; max-width: min(100%, 15rem); min-height: 2.5rem; padding: 0.25rem 0.75rem; border-radius: 9999px; font-size: 0.875rem; font-weight: 600"
          aria-label="Filtrar por concepto"
          :value="productosDelGrupo === estado.productos ? '' : conceptoElegido"
          @change="elegirConcepto"
        >
          <option value="">Todos los conceptos</option>
          <option v-for="g in gruposConcepto" :key="g.id" :value="g.id">{{ g.nombre }}</option>
        </select>
        <button
          v-for="opcion in categorias"
          :key="opcion"
          type="button"
          :class="[
            'min-h-10 cursor-pointer rounded-full border-0 px-4 py-2 text-sm font-semibold transition-colors',
            categoria === opcion
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-blue-300',
          ]"
          @click="categoria = opcion"
        >
          {{ opcion }}
        </button>
      </div>

      <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        <button
          v-for="producto in visibles"
          :key="producto.id"
          type="button"
          :disabled="!sePuedeVender(producto)"
          :class="[
            'ip-boton group relative flex min-w-0 cursor-pointer flex-col rounded-2xl border-0 bg-white p-5 text-left ring-1 disabled:cursor-not-allowed disabled:opacity-50',
            enCarrito(producto.id) ? 'ring-2 ring-blue-500' : 'ring-slate-200 hover:ring-blue-300',
          ]"
          :title="producto.nombre"
          @click="agregar(producto)"
        >
          <span
            v-if="enCarrito(producto.id)"
            class="absolute top-3 right-3 grid h-7 min-w-7 place-items-center rounded-full bg-blue-600 px-1.5 text-xs font-bold text-white tabular-nums"
          >
            {{ distintivoCarrito(producto) }}
          </span>
          <div class="grid h-20 place-items-center rounded-xl bg-slate-50">
            <IconoProducto :icono="producto.icono" :categoria="producto.categoria" :size="44" />
          </div>
          <p class="mt-4 line-clamp-2 leading-snug font-bold [overflow-wrap:anywhere] text-slate-900">{{ producto.nombre }}</p>
          <p class="truncate text-xs text-slate-500">{{ producto.sku }} · {{ producto.categoria }}</p>
          <div class="mt-auto flex flex-wrap items-center justify-between gap-x-2 pt-3">
            <span class="min-w-0">
              <span v-if="producto.precioAbierto" class="text-sm font-bold text-blue-700">Precio al momento</span>
              <span v-else class="ip-cifra text-lg text-blue-700">
                {{ dinero(precioEnCaja(producto).precio) }}<span v-if="producto.ventaPorPeso" class="text-sm font-semibold text-slate-500"> / kg</span>
              </span>
              <span
                v-if="!producto.precioAbierto && precioEnCaja(producto).ofertaNombre"
                class="mt-0.5 block text-xs font-semibold text-slate-500"
              >
                <span class="line-through tabular-nums">{{ dinero(producto.precio) }}</span>
                · {{ precioEnCaja(producto).ofertaNombre }}
              </span>
              <span
                v-else-if="ofertaDe(producto)"
                class="mt-0.5 block text-xs font-semibold text-blue-700"
              >
                {{ textoOferta(ofertaDe(producto)!) }}
              </span>
            </span>
            <span
              :class="[
                'text-xs font-semibold tabular-nums',
                !usaInventario(producto)
                  ? 'text-slate-500'
                  : stock(producto) === 0
                    ? 'text-rose-700'
                    : stock(producto) <= producto.stockMinimo
                      ? 'text-orange-700'
                      : 'text-slate-500',
              ]"
            >
              {{
                producto.ventaPorPeso
                  ? 'Pesa en caja'
                  : producto.esServicio
                    ? 'Servicio'
                    : stock(producto) === 0
                    ? 'Agotado'
                    : `${stock(producto).toLocaleString('es-MX')} disp.`
              }}
            </span>
          </div>
        </button>
      </div>

      <p v-if="!visibles.length" class="mt-10 text-center text-slate-500">No encontramos productos con esa búsqueda.</p>
    </section>

    <aside>
      <UiCard class="sticky top-24 flex flex-col bg-white p-6">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="font-display text-lg font-semibold">Venta actual</h3>
            <p class="text-xs text-slate-500 tabular-nums">Ticket <span class="ip-folio">Nº {{ estado.folioVenta }}</span> · {{ resumenCarrito }}</p>
          </div>
          <UiButton v-if="carrito.length" variant="ghost" size="sm" @click="vaciar">Vaciar</UiButton>
        </div>

        <ul v-if="lineasCobro.length" class="mt-5 max-h-72 list-none space-y-3 overflow-y-auto p-0">
          <li v-for="(linea, i) in lineasCobro" :key="`${linea.productoId}-${i}`" class="rounded-xl bg-slate-50 p-3">
            <div class="flex items-start gap-3">
              <div class="min-w-0 flex-1">
                <p class="text-sm leading-snug font-semibold [overflow-wrap:anywhere]">{{ nombreConOpcion(linea) }}</p>
                <p class="text-xs text-slate-500 tabular-nums">
                  {{ dinero(linea.precio) }} {{ linea.unidad === 'kg' ? '/ kg' : 'c/u' }}
                </p>
                <p v-if="linea.ofertaNombre" class="text-xs font-semibold text-blue-700">{{ linea.ofertaNombre }}</p>
              </div>
              <p class="shrink-0 text-sm font-bold whitespace-nowrap tabular-nums">{{ dinero(cobroPartida(linea)) }}</p>
              <button type="button" class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-slate-500 hover:text-rose-600" aria-label="Eliminar" @click="quitar(carrito[i]!)">
                <X class="size-4" />
              </button>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2">
              <button
                v-if="linea.unidad === 'kg'"
                type="button"
                class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-white px-2.5 text-sm font-bold text-slate-800 ring-1 ring-slate-200 hover:ring-blue-300"
                @click="editarLinea(carrito[i]!)"
              >
                <Scale class="size-3.5 text-blue-700" aria-hidden="true" />
                {{ textoPeso(linea.cantidad) }}
              </button>
              <div v-else class="inline-flex items-center gap-1 rounded-lg bg-white p-1 ring-1 ring-slate-200">
                <button type="button" class="grid size-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-slate-600 hover:bg-slate-100" aria-label="Quitar una" @click="cambiarCantidad(carrito[i]!, -1)">
                  <Minus class="size-3.5" />
                </button>
                <span class="min-w-6 text-center text-sm font-bold tabular-nums">{{ linea.cantidad }}</span>
                <button type="button" class="grid size-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-slate-600 hover:bg-slate-100" aria-label="Agregar una" @click="cambiarCantidad(carrito[i]!, 1)">
                  <Plus class="size-3.5" />
                </button>
              </div>
              <button
                v-if="linea.unidad !== 'kg' && esEditable(linea)"
                type="button"
                class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-white px-2.5 text-sm font-bold text-slate-800 ring-1 ring-slate-200 hover:ring-blue-300"
                @click="editarLinea(carrito[i]!)"
              >
                <Pencil class="size-3.5 text-blue-700" aria-hidden="true" />
                Cambiar precio
              </button>
            </div>
          </li>
        </ul>

        <div v-else class="mt-5 grid place-items-center rounded-2xl border-2 border-dashed border-slate-200 py-10 text-center">
          <ShoppingCart class="size-8 text-slate-300" />
          <p class="mt-3 text-sm text-slate-500">Toca un producto para agregarlo</p>
        </div>

        <div class="mt-5 space-y-2 border-t border-slate-100 pt-5 text-sm">
          <p class="flex justify-between text-slate-500"><span>Subtotal</span><span class="tabular-nums">{{ dinero(subtotal) }}</span></p>
          <p class="flex justify-between text-slate-500"><span>IVA 16%</span><span class="tabular-nums">{{ dinero(total - subtotal) }}</span></p>
          <p class="flex flex-wrap items-end justify-between gap-x-3 pt-1">
            <span class="font-bold">Total</span>
            <span class="ip-cifra text-3xl">{{ dinero(total) }}</span>
          </p>
        </div>

        <div class="mt-5 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <p class="text-sm font-bold text-slate-900">Nota del pedido</p>
          <p class="mt-0.5 text-xs text-slate-500">
            El nombre sale en el ticket aunque paguen todo (sin anticipo). La hora ordena la sección Pedidos.
          </p>
          <div class="mt-4 space-y-3">
            <div>
              <label class="ip-label" for="a-cliente">Cliente</label>
              <input id="a-cliente" v-model="cliente" class="ip-input" placeholder="Nombre de quien encarga" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="ip-label" for="a-telefono">Teléfono</label>
                <input id="a-telefono" v-model="telefono" type="tel" class="ip-input" placeholder="Opcional" />
              </div>
              <div>
                <label class="ip-label" for="a-entrega">Entrega</label>
                <input id="a-entrega" v-model="entrega" type="date" class="ip-input" />
              </div>
            </div>
            <div>
              <label class="ip-label" for="a-hora">Hora de entrega</label>
              <input id="a-hora" v-model="horaEntrega" type="time" class="ip-input" />
              <div class="mt-2 grid grid-cols-4 gap-2">
                <button
                  type="button"
                  class="min-h-9 cursor-pointer rounded-lg border-0 bg-blue-50 py-1.5 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100"
                  @click="ponerHoraAhora"
                >
                  Ahora
                </button>
                <button
                  v-for="h in [1, 2, 3]"
                  :key="h"
                  type="button"
                  class="min-h-9 cursor-pointer rounded-lg border-0 bg-slate-100 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200"
                  @click="ponerHoraDespues(h)"
                >
                  +{{ h }} h
                </button>
              </div>
            </div>
          </div>

          <template v-if="anticiposOk">
            <label class="mt-4 flex cursor-pointer items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <span>
                <span class="block text-sm font-bold text-slate-900">Encargo / anticipo</span>
                <span class="block text-xs text-slate-500">
                  Ticket ahora; el cliente puede pagar $0 hoy y liquidar al entregar.
                </span>
              </span>
              <input
                v-model="conAnticipo"
                type="checkbox"
                class="interruptor"
                :disabled="!carrito.length"
                @change="alToggleEncargo"
              />
            </label>

            <div v-if="conAnticipo" class="mt-4 space-y-3">
              <div>
                <label class="ip-label" for="a-monto">Anticipo ahora</label>
                <input
                  id="a-monto"
                  v-model.number="anticipo"
                  type="number"
                  inputmode="decimal"
                  min="0"
                  :max="total"
                  step="0.01"
                  class="ip-input"
                  placeholder="$0.00"
                />
                <div class="mt-2 grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    class="min-h-9 cursor-pointer rounded-lg border-0 bg-amber-50 py-1.5 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100"
                    @click="activarPagaAlEntregar"
                  >
                    $0
                  </button>
                  <button
                    v-for="porcentaje in [30, 50, 70]"
                    :key="porcentaje"
                    type="button"
                    class="min-h-9 cursor-pointer rounded-lg border-0 bg-blue-50 py-1.5 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100"
                    @click="anticipoPorcentaje(porcentaje)"
                  >
                    {{ porcentaje }}%
                  </button>
                </div>
                <p class="mt-2 text-xs text-slate-500">
                  $0 = solo ticket, paga al entregar. Un % = deja anticipo y el resto después.
                </p>
              </div>
              <p v-if="(anticipo ?? 0) >= total" class="text-xs font-semibold text-rose-700">
                Si paga todo ahora, desactiva encargo y cobra como venta normal.
              </p>
              <p v-else class="flex justify-between rounded-xl bg-white px-4 py-2.5 text-sm font-semibold ring-1 ring-slate-200">
                <span class="text-slate-500">{{ soloTicket ? 'Por cobrar al entregar' : 'Saldo pendiente' }}</span>
                <span class="text-rose-700 tabular-nums">{{ dinero(saldo) }}</span>
              </p>
            </div>
          </template>
        </div>

        <template v-if="!soloTicket">
          <p class="mt-5 mb-2 text-sm font-semibold text-slate-700">Método de pago</p>
          <div class="grid grid-cols-3 gap-2">
            <button
              v-for="opcion in metodos"
              :key="opcion.id"
              type="button"
              :class="[
                'ip-boton flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-xl border-0 px-1 py-3 text-xs font-semibold',
                metodo === opcion.id ? 'bg-blue-600 text-white' : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:ring-blue-300',
              ]"
              :aria-pressed="metodo === opcion.id"
              @click="metodo = opcion.id"
            >
              <component :is="opcion.icono" class="size-5" />
              {{ opcion.id }}
            </button>
          </div>

          <div v-if="metodo === 'Efectivo'" class="mt-4">
            <label class="ip-label" for="recibido">Recibido</label>
            <input id="recibido" v-model.number="recibido" type="number" inputmode="decimal" min="0" class="ip-input" placeholder="$0.00" />
            <div class="mt-2 grid grid-cols-4 gap-2">
              <button
                v-for="billete in billetes"
                :key="billete"
                type="button"
                class="min-h-9 cursor-pointer rounded-lg border-0 bg-emerald-50 py-1.5 text-xs font-bold text-emerald-700 tabular-nums transition-colors hover:bg-emerald-100"
                @click="recibido = billete"
              >
                ${{ billete }}
              </button>
            </div>
            <p class="mt-3 flex justify-between rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
              <span>Cambio</span><span class="tabular-nums">{{ dinero(cambio) }}</span>
            </p>
          </div>
        </template>
        <p v-else class="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          No cobras nada ahora. Se imprime el ticket y el total queda pendiente hasta la entrega.
        </p>

        <UiButton size="lg" class="mt-5 w-full" :disabled="!puedeCobrar" @click="cobrar">
          <template v-if="cobrando">Cobrando…</template>
          <template v-else-if="soloTicket">Generar ticket · {{ dinero(total) }} pendiente</template>
          <template v-else-if="conAnticipo">Cobrar anticipo {{ dinero(aCobrar) }}</template>
          <template v-else>Cobrar {{ dinero(aCobrar) }}</template>
        </UiButton>
      </UiCard>
    </aside>

    <Ticket v-if="ventaHecha" :venta="ventaHecha" @cerrar="ventaHecha = null" />
    <Anticipos v-if="verAnticipos" @cerrar="verAnticipos = false" @abonado="alAbonar" />

    <UiModal
      v-if="configurando"
      :titulo="lineaEditando ? 'Cambiar en la venta' : configurando.ventaPorPeso ? 'Pesar y cobrar' : 'Agregar a la venta'"
      ancho="max-w-md"
      @cerrar="configurando = null"
    >
      <form class="grid gap-4" @submit.prevent="confirmarConfig">
        <div>
          <p class="m-0 font-semibold text-slate-900">{{ configurando.nombre }}</p>
          <p v-if="!configurando.precioAbierto" class="mt-1 mb-0 text-sm text-slate-500">
            Precio base {{ dinero(configurando.precio) }}{{ configurando.ventaPorPeso ? ' por kilo' : '' }}
          </p>
        </div>

        <div v-if="configurando.precioAbierto">
          <label class="ip-label" for="c-precio">Precio de esta pieza</label>
          <input
            id="c-precio"
            v-model.number="precioAcordado"
            type="number"
            inputmode="decimal"
            min="0"
            max="999999"
            step="0.01"
            class="ip-input"
            placeholder="$0.00"
          />
        </div>

        <template v-if="opcionesConfig.length">
          <div>
            <p id="c-opciones" class="ip-label">Elige una opción</p>
            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="c-opciones">
              <button
                v-for="opcion in [{ nombre: '', extra: 0 }, ...opcionesConfig]"
                :key="opcion.nombre"
                type="button"
                role="radio"
                :aria-checked="opcionElegida === opcion.nombre"
                :class="[
                  'min-h-12 min-w-0 cursor-pointer rounded-xl border-0 px-3 py-2 text-left text-sm font-semibold [overflow-wrap:anywhere]',
                  opcionElegida === opcion.nombre
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200 hover:ring-blue-300',
                ]"
                @click="elegirOpcion(opcion.nombre, opcion.extra)"
              >
                {{ opcion.nombre || 'Normal' }}
                <span v-if="opcion.extra > 0" class="block text-xs tabular-nums">
                  +{{ dinero(opcion.extra) }}{{ configurando.ventaPorPeso ? ' / kg' : '' }}
                </span>
              </button>
            </div>
          </div>
          <div>
            <label class="ip-label" for="c-extra">Cargo extra{{ configurando.ventaPorPeso ? ' por kilo' : '' }}</label>
            <input
              id="c-extra"
              v-model.number="extraElegido"
              type="number"
              inputmode="decimal"
              min="0"
              max="999999"
              step="0.01"
              class="ip-input"
              placeholder="$0.00"
            />
            <p class="mt-1 mb-0 text-xs text-slate-500">Cámbialo si esta pieza necesita más o menos.</p>
          </div>
        </template>

        <div v-if="configurando.ventaPorPeso" class="grid grid-cols-2 gap-3">
          <div>
            <label class="ip-label" for="peso-kg">Kilos</label>
            <input
              id="peso-kg"
              v-model.number="kilosPeso"
              type="number"
              inputmode="numeric"
              min="0"
              max="999"
              step="1"
              class="ip-input"
            />
          </div>
          <div>
            <label class="ip-label" for="peso-g">Gramos</label>
            <input
              id="peso-g"
              v-model.number="gramosPeso"
              type="number"
              inputmode="numeric"
              min="0"
              max="999"
              step="1"
              class="ip-input"
              placeholder="678"
            />
          </div>
        </div>
        <p v-if="configurando.ventaPorPeso" class="m-0 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
          {{ pesoActual > 0 ? textoPeso(pesoActual) : 'Sin peso' }}
          · {{ dinero(cobroConfig.precio) }} × {{ pesoActual.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) }} kg
        </p>
        <p v-if="cobroConfig.ofertaNombre" class="m-0 text-sm font-semibold text-blue-700">{{ cobroConfig.ofertaNombre }}</p>
        <p class="m-0 flex items-end justify-between gap-3">
          <span class="text-sm font-semibold text-slate-700">A cobrar</span>
          <span class="ip-cifra text-3xl">{{ dinero(cobroConfig.importe) }}</span>
        </p>
        <p v-if="errorConfig" class="m-0 text-sm font-semibold text-rose-700" role="alert">{{ errorConfig }}</p>
        <div class="flex justify-end gap-3">
          <UiButton type="button" variant="outline" @click="configurando = null">Cancelar</UiButton>
          <UiButton type="submit">{{ lineaEditando ? 'Guardar cambio' : 'Agregar a la venta' }}</UiButton>
        </div>
      </form>
    </UiModal>
  </div>
</template>

<style scoped>
.interruptor {
  position: relative;
  width: 2.75rem;
  height: 1.5rem;
  flex-shrink: 0;
  appearance: none;
  border-radius: 999px;
  background: #d4cdc1;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.interruptor::after {
  content: '';
  position: absolute;
  top: 0.2rem;
  left: 0.2rem;
  width: 1.1rem;
  height: 1.1rem;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 1px 3px rgba(29, 26, 22, 0.3);
  transition: transform 160ms var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
  .interruptor::after {
    transition: none;
  }
}

.interruptor:checked {
  background: var(--marca-600);
}

.interruptor:checked::after {
  transform: translateX(1.25rem);
}

.interruptor:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.interruptor:focus-visible {
  outline: 2px solid var(--marca-500);
  outline-offset: 2px;
}

html.oscuro .interruptor:not(:checked) {
  background: #403930;
}
</style>
