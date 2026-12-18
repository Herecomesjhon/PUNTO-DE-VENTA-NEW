<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ArrowRightLeft, Banknote, CloudOff, CreditCard, HandCoins, Minus, Plus, Scale, Search, ShoppingCart, Wifi, X } from '@lucide/vue'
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
  type MetodoPago,
  type Partida,
  type Producto,
  type Venta,
} from '@/stores/negocio'
import { ErrorApi } from '@/lib/api'
import { dinero, plural } from '@/lib/formato'
import { desglosePeso, pesoEnKilos, textoPeso } from '@/lib/peso'
import { cobroPartida, fechaMexico, mejorCobro, productoEnOferta, textoOferta } from '@/lib/ofertas'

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
const pesando = ref<Producto | null>(null)
const lineaEditando = ref<Partida | null>(null)
const kilosPeso = ref(0)
const gramosPeso = ref(0)
const errorPeso = ref('')
const pesoActual = computed(() => pesoEnKilos(kilosPeso.value, gramosPeso.value))
const cobroPeso = computed(() => {
  if (!pesando.value) return { importe: 0, ofertaNombre: '', precio: 0, precioLista: 0 }
  return mejorCobro(
    pesando.value.id,
    pesando.value.precio,
    pesoActual.value,
    'kg',
    estado.ofertas ?? [],
    sucursalActiva.value?.id ?? '',
  )
})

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

const categorias = computed(() => {
  const base = ['Todas', ...new Set(estado.productos.map((p) => p.categoria))]
  if (estado.productos.some((p) => productoEnOferta(p.id, ofertasCaja.value, sucursalId.value))) base.push('Ofertas')
  return base
})

const visibles = computed(() => {
  const texto = busqueda.value.trim().toLowerCase()
  return estado.productos.filter((p) => {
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
    const cobro = mejorCobro(
      linea.productoId,
      producto?.precio ?? linea.precio,
      linea.cantidad,
      linea.unidad === 'kg' ? 'kg' : 'pza',
      ofertasCaja.value,
      sucursalId.value,
    )
    return { ...linea, ...cobro }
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
  return ofertasCaja.value.find(
    (oferta) =>
      productoEnOferta(producto.id, [oferta], sucursalId.value) && oferta.productoIds.includes(producto.id),
  )
}

function sePuedeVender(producto: Producto) {
  return Boolean(producto.ventaPorPeso) || stock(producto) > 0
}

function abrirPeso(producto: Producto, actual?: Partida) {
  pesando.value = producto
  lineaEditando.value = actual ?? null
  errorPeso.value = ''
  if (actual?.unidad === 'kg') {
    const d = desglosePeso(actual.cantidad)
    kilosPeso.value = d.kilos
    gramosPeso.value = d.gramos
  } else {
    kilosPeso.value = 0
    gramosPeso.value = 0
  }
}

function editarPeso(linea: Partida) {
  const producto = estado.productos.find((p) => p.id === linea.productoId)
  if (producto) abrirPeso(producto, linea)
}

function agregar(producto: Producto) {
  if (!sePuedeVender(producto)) return
  if (producto.ventaPorPeso) {
    abrirPeso(producto)
    return
  }
  const linea = carrito.value.find((l) => l.productoId === producto.id && l.unidad !== 'kg')
  if (linea) {
    if (linea.cantidad < stock(producto)) linea.cantidad++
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

function confirmarPeso() {
  const producto = pesando.value
  if (!producto) return
  const kilos = pesoActual.value
  if (kilos <= 0) {
    errorPeso.value = 'Escribe el peso. Ejemplo: 1 kg y 678 g.'
    return
  }
  const existente = carrito.value.find((l) => l.productoId === producto.id && l.unidad === 'kg' && l === lineaEditando.value)
  if (existente) {
    existente.cantidad = kilos
    existente.precio = producto.precio
  } else {
    carrito.value.push({
      productoId: producto.id,
      nombre: producto.nombre,
      cantidad: kilos,
      precio: producto.precio,
      unidad: 'kg',
    })
  }
  pesando.value = null
  lineaEditando.value = null
}

function cambiarCantidad(linea: Partida, cambioCantidad: number) {
  const producto = estado.productos.find((p) => p.id === linea.productoId)
  const maximo = producto ? stock(producto) : linea.cantidad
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
              <span class="ip-cifra text-lg text-blue-700">
                {{ dinero(precioEnCaja(producto).precio) }}<span v-if="producto.ventaPorPeso" class="text-sm font-semibold text-slate-500"> / kg</span>
              </span>
              <span
                v-if="precioEnCaja(producto).ofertaNombre"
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
                producto.ventaPorPeso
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
                <p class="text-sm leading-snug font-semibold [overflow-wrap:anywhere]">{{ linea.nombre }}</p>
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
            <div class="mt-2">
              <button
                v-if="linea.unidad === 'kg'"
                type="button"
                class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-white px-2.5 text-sm font-bold text-slate-800 ring-1 ring-slate-200 hover:ring-blue-300"
                @click="editarPeso(carrito[i]!)"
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

    <UiModal v-if="pesando" :titulo="lineaEditando ? 'Cambiar peso' : 'Pesar y cobrar'" ancho="max-w-md" @cerrar="pesando = null">
      <form class="grid gap-4" @submit.prevent="confirmarPeso">
        <div>
          <p class="m-0 font-semibold text-slate-900">{{ pesando.nombre }}</p>
          <p class="mt-1 mb-0 text-sm text-slate-500">
            {{ dinero(cobroPeso.precio || pesando.precio) }} por kilo
            <span v-if="cobroPeso.ofertaNombre"> · lista {{ dinero(pesando.precio) }}</span>
          </p>
        </div>
        <div class="grid grid-cols-2 gap-3">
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
        <p class="m-0 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
          {{ pesoActual > 0 ? textoPeso(pesoActual) : 'Sin peso' }}
          · {{ dinero(cobroPeso.precio || pesando.precio) }} × {{ pesoActual.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) }} kg
        </p>
        <p v-if="cobroPeso.ofertaNombre" class="m-0 text-sm font-semibold text-blue-700">{{ cobroPeso.ofertaNombre }}</p>
        <p class="m-0 flex items-end justify-between gap-3">
          <span class="text-sm font-semibold text-slate-700">A cobrar</span>
          <span class="ip-cifra text-3xl">{{ dinero(cobroPeso.importe) }}</span>
        </p>
        <p v-if="errorPeso" class="m-0 text-sm font-semibold text-rose-700" role="alert">{{ errorPeso }}</p>
        <div class="flex justify-end gap-3">
          <UiButton type="button" variant="outline" @click="pesando = null">Cancelar</UiButton>
          <UiButton type="submit">{{ lineaEditando ? 'Actualizar peso' : 'Agregar a la venta' }}</UiButton>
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
