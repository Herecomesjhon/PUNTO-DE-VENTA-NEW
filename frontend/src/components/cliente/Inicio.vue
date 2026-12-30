<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import { Line } from 'vue-chartjs'
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js'
import {
  ArrowRight,
  Banknote,
  Clock,
  Lightbulb,
  PackagePlus,
  Receipt,
  ShoppingCart,
  TrendingUp,
  TriangleAlert,
} from '@lucide/vue'
import paliSenalando from '@/assets/Img/pali-senalando.webp'
import paliPulgar from '@/assets/Img/pali-pulgar.webp'
import paliPensando from '@/assets/Img/pali-pensando.webp'
import paliSaludando from '@/assets/Img/pali-saludando.webp'
import tazaSaludo from '@/assets/Img/taza-saludo.png'
import cafeEscena from '@/assets/Img/cafe-escena.jpg'
import tazaPiensa from '@/assets/Img/taza-piensa.png'
import UiBadge from '../ui/Badge.vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import Ticket from './Ticket.vue'
import { puedeVer, type Seccion } from './secciones'
import {
  DIAS_COBRO,
  MODULOS,
  caducados,
  diaEntregaDe,
  diasRestantes,
  horaEntregaDe,
  nombreCliente,
  pedidosPendientes,
  saldoDe,
  sesionEsTitular,
  usuarioActual,
  enPrueba,
  estado,
  estadoStock,
  faseActual,
  limiteDe,
  porCaducar,
  puede,
  semanaGratis,
  stock,
  sucursalActiva,
  tieneServicio,
  uso,
  ventasSucursal,
  type Limite,
  type Venta,
} from '@/stores/negocio'
import { alertaWhatsappApi, ErrorApi } from '@/lib/api'
import { dinero, fechaDia, hora, iniciales, mismoDia, nombreDesdeCorreo, plural } from '@/lib/formato'
import { textoCantidad, textoVendido } from '@/lib/peso'
import { cobroPartida, fechaMexico } from '@/lib/ofertas'
import { ahora } from '@/lib/reloj'
import { logoEsClaro, rampaActual } from '@/lib/marca'
import { mensajeAlertaInventario } from '@/lib/whatsapp'
import { textoTarjeta } from '@/lib/tarjeta'
import { tema } from '@/lib/tema'

ChartJS.register(CategoryScale, LinearScale, LineElement, PointElement, Filler, Tooltip)

defineEmits<{ ir: [seccion: Seccion]; cambiarPlan: [] }>()

const puedeSurtir = computed(() => puede('entradas.crear'))
const conGraficas = computed(() => tieneServicio('graficas'))
const conAlertasPanel = computed(() => tieneServicio('alertas_panel'))
const conWhatsapp = computed(() => tieneServicio('whatsapp_enlace'))
const enviandoWa = ref(false)
const avisoWa = ref('')

const ventaVista = ref<Venta | null>(null)

async function avisarWhatsapp() {
  if (!conWhatsapp.value || !alertas.value.length) return
  enviandoWa.value = true
  avisoWa.value = ''
  const mensaje = mensajeAlertaInventario({
    negocio: estado.licencia?.negocio || 'Negocio',
    sucursal: sucursalActiva.value?.nombre,
    items: alertas.value.map((a) => ({ titulo: a.titulo, detalle: a.detalle })),
  })
  try {
    const res = await alertaWhatsappApi({ mensaje })
    if (res.modo === 'enviado') {
      avisoWa.value = 'Aviso enviado por WhatsApp.'
    } else if (res.url) {
      window.open(res.url, '_blank', 'noopener')
      avisoWa.value = res.error ? `${res.error} Se abrió el chat.` : 'Se abrió WhatsApp con el aviso.'
    } else {
      avisoWa.value = res.error || 'No se pudo preparar el aviso.'
    }
  } catch (e) {
    avisoWa.value = e instanceof ErrorApi ? e.message : 'No se pudo avisar por WhatsApp.'
  } finally {
    enviandoWa.value = false
  }
}

const nombreNegocio = computed(() => estado.licencia?.negocio?.trim() || 'tu negocio')
const logoNegocio = computed(() => estado.marca?.logo || null)
/** Muestrario vivo: al subir logo / cambiar color, el inicio muestra la paleta con presencia. */
const muestrario = computed(() => {
  const r = rampaActual.value
  return [
    { paso: '300', hex: r[300] },
    { paso: '500', hex: r[500] },
    { paso: '600', hex: r[600] },
    { paso: '800', hex: r[800] },
  ]
})

const deHoy = computed(() => ventasSucursal.value.filter((v) => mismoDia(v.fecha)))
const totalHoy = computed(() => deHoy.value.reduce((suma, v) => suma + v.total, 0))
const promedio = computed(() => (deHoy.value.length ? totalHoy.value / deHoy.value.length : 0))

const bajoStock = computed(() =>
  estado.productos.filter((p) => estadoStock(p) !== 'ok').sort((a, b) => stock(a) - stock(b)),
)

const destinoAlertas = computed<Seccion | null>(() => {
  if ((caducados.value.length || porCaducar.value.length) && puedeVer('caducados')) return 'caducados'
  if (bajoStock.value.length) return puedeSurtir.value ? 'entradas' : puedeVer('productos') ? 'productos' : null
  return puede('licencia.editar') ? 'suscripciones' : null
})

const semana = computed(() =>
  Array.from({ length: 7 }, (_, i) => {
    const dia = new Date()
    dia.setDate(dia.getDate() - (6 - i))
    const total = ventasSucursal.value
      .filter((v) => mismoDia(v.fecha, dia))
      .reduce((suma, v) => suma + v.total, 0)
    return { etiqueta: dia.toLocaleDateString('es-MX', { weekday: 'short' }), total, esHoy: i === 6 }
  }),
)
const totalSemana = computed(() => semana.value.reduce((suma, d) => suma + d.total, 0))

const semanaPasada = computed(() => {
  const desde = new Date()
  desde.setHours(0, 0, 0, 0)
  desde.setDate(desde.getDate() - 13)
  const hasta = new Date(desde)
  hasta.setDate(hasta.getDate() + 7)
  return ventasSucursal.value
    .filter((v) => {
      const fecha = new Date(v.fecha)
      return fecha >= desde && fecha < hasta
    })
    .reduce((suma, v) => suma + v.total, 0)
})

const crecimiento = computed(() =>
  semanaPasada.value ? Math.round(((totalSemana.value - semanaPasada.value) / semanaPasada.value) * 100) : null,
)

const mensajeVentas = computed(() => {
  const c = crecimiento.value
  if (c === null) return `Llevas ${dinero(totalSemana.value)} esta semana. ¡Pali te echa porras!`
  if (c >= 0) return `¡Ventas de la semana +${c}%! (¡Pali está orgulloso!)`
  return `Ventas de la semana ${c}%. ¡Pali sabe que vas a remontar!`
})

/* La línea de ventas va en el color del negocio, plana: trazo de la marca y relleno de un tono claro. */
const datosVentas = computed<ChartData<'line'>>(() => {
  const rampa = rampaActual.value
  const oscuro = tema.value === 'oscuro'
  const trazo = oscuro ? rampa[400] : rampa[600]
  const ultimo = semana.value.length - 1
  return {
    labels: semana.value.map((d) => (d.esHoy ? 'Hoy' : d.etiqueta)),
    datasets: [
      {
        label: 'Ventas',
        data: semana.value.map((d) => d.total),
        fill: true,
        tension: 0.35,
        borderWidth: 3,
        borderColor: trazo,
        backgroundColor: oscuro ? rampa[950] : rampa[100],
        pointRadius: semana.value.map((_, i) => (i === ultimo ? 5 : 0)),
        pointHoverRadius: 6,
        pointBackgroundColor: trazo,
        pointBorderColor: oscuro ? '#1e1b17' : '#ffffff',
        pointBorderWidth: 2,
      },
    ],
  }
})

const opcionesVentas = computed<ChartOptions<'line'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 300, easing: 'easeOutQuart' },
  interaction: { mode: 'index', intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: { displayColors: false, callbacks: { label: (item) => dinero(Number(item.raw)) } },
  },
  scales: {
    x: { display: false },
    y: {
      beginAtZero: true,
      grace: '10%',
      border: { display: false },
      ticks: { display: false, maxTicksLimit: 5 },
      grid: { color: tema.value === 'oscuro' ? '#27231e' : '#ece7de', drawTicks: false },
    },
  },
}))

function masVendida(ventas: Venta[]) {
  const piezas = new Map<string, { nombre: string; cantidad: number; unidad: 'pza' | 'kg'; total: number }>()
  for (const venta of ventas) {
    for (const partida of venta.partidas) {
      const actual = piezas.get(partida.productoId) ?? {
        nombre: estado.productos.find((p) => p.id === partida.productoId)?.nombre ?? partida.nombre,
        cantidad: 0,
        unidad: partida.unidad === 'kg' ? 'kg' : 'pza',
        total: 0,
      }
      actual.cantidad += partida.cantidad
      actual.total += cobroPartida(partida)
      piezas.set(partida.productoId, actual)
    }
  }
  const filas = [...piezas.values()]
  const mezclado = new Set(filas.map((fila) => fila.unidad)).size > 1
  return filas.sort((a, b) => (mezclado ? b.total - a.total : b.cantidad - a.cantidad))[0] ?? null
}

const figuras = computed(() => {
  if (estado.marca.mascota === 'pali') {
    return { id: 'pali' as const, saludo: paliSaludando, senala: paliSenalando, celebra: paliPulgar, piensa: paliPensando }
  }
  if (estado.marca.mascota === 'cafe') {
    return { id: 'cafe' as const, saludo: tazaSaludo, senala: tazaPiensa, celebra: tazaSaludo, piensa: tazaPiensa }
  }
  return null
})

const paletaDelDia = computed(() => {
  const hoy = masVendida(deHoy.value)
  if (hoy) return { ...hoy, periodo: 'hoy' }
  const desde = new Date()
  desde.setHours(0, 0, 0, 0)
  desde.setDate(desde.getDate() - 6)
  const semanal = masVendida(ventasSucursal.value.filter((v) => new Date(v.fecha) >= desde))
  return semanal ? { ...semanal, periodo: 'esta semana' } : null
})

type TipoAlerta = 'peligro' | 'aviso' | 'info'

interface Alerta {
  tipo: TipoAlerta
  titulo: string
  detalle: string
}

const iconoAlerta: Record<TipoAlerta, Component> = { peligro: TriangleAlert, aviso: Clock, info: Lightbulb }

const nombresLimite: Record<Limite, string> = { sucursales: 'sucursales', usuarios: 'usuarios', productos: 'productos' }

const alertas = computed<Alerta[]>(() => {
  const lista: Alerta[] = []
  if (!conAlertasPanel.value) {
    return [
      {
        tipo: 'info' as const,
        titulo: 'Alertas de inventario en Doble',
        detalle: 'Desde el plan Doble ves stock bajo, caducados y avisos por WhatsApp.',
      },
    ]
  }

  for (const p of caducados.value.slice(0, 2)) {
    lista.push({
      tipo: 'peligro',
      titulo: `Caducó ${p.nombre}`,
      detalle: `Quedan ${plural(stock(p), 'pieza', 'piezas')}. Pásalas a pérdida en Caducados.`,
    })
  }
  for (const p of porCaducar.value.slice(0, 1)) {
    lista.push({
      tipo: 'aviso',
      titulo: `Por caducar: ${p.nombre}`,
      detalle: `Quedan ${plural(stock(p), 'pieza', 'piezas')}. Véndelas primero o prepáralas para baja.`,
    })
  }
  for (const p of bajoStock.value.slice(0, 2)) {
    lista.push({
      tipo: 'peligro',
      titulo: stock(p) ? `Bajo stock en ${p.nombre}` : `Se agotó ${p.nombre}`,
      detalle: stock(p) ? `Quedan ${plural(stock(p), 'pieza', 'piezas')}, ¡haz un pedido!` : 'Súrtelo para volver a venderlo.',
    })
  }

  if (enPrueba.value && faseActual.value === 'vigente') {
    lista.push({
      tipo: 'aviso',
      titulo: `Te ${diasRestantes.value === 1 ? 'queda' : 'quedan'} ${plural(diasRestantes.value, 'día', 'días')} de prueba`,
      detalle: estado.licencia?.tarjeta
        ? `Al terminar, cobramos tu primer periodo a tu ${textoTarjeta(estado.licencia.tarjeta)}.`
        : `Al terminar, tienes ${DIAS_COBRO} días para pagar tu licencia por transferencia.`,
    })
  }

  if (semanaGratis.value && puede('licencia.editar')) {
    lista.push({
      tipo: 'info',
      titulo: `Semana gratis: ${semanaGratis.value.dias === 1 ? 'queda' : 'quedan'} ${plural(semanaGratis.value.dias, 'día', 'días')}`,
      detalle: 'Si el servicio no te convence, pide tu devolución completa desde Mi licencia.',
    })
  }

  for (const limite of Object.keys(nombresLimite) as Limite[]) {
    const maximo = limiteDe(limite)
    if (maximo !== Infinity && uso(limite) >= maximo * 0.8) {
      lista.push({
        tipo: 'aviso',
        titulo: `Casi llegas al límite de ${nombresLimite[limite]}`,
        detalle: `Usas ${uso(limite)} de ${maximo} en tu plan.`,
      })
    }
  }

  return lista.slice(0, 3)
})

const MAX_PEDIDOS = 4
const verPedidos = computed(() => puedeVer('pedidos'))
const diaHoy = computed(() => fechaMexico(new Date(ahora.value)))
const diaManana = computed(() => fechaMexico(new Date(ahora.value + 86_400_000)))
const proximosPedidos = computed(() => pedidosPendientes.value.slice(0, MAX_PEDIDOS))
const porCobrar = computed(() => pedidosPendientes.value.reduce((suma, v) => suma + saldoDe(v), 0))

const diaCorto = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })

function cuandoSeEntrega(venta: Venta) {
  const dia = diaEntregaDe(venta)
  if (!dia) return 'Sin fecha'
  if (dia === diaHoy.value) return 'Hoy'
  if (dia === diaManana.value) return 'Mañana'
  return diaCorto.format(new Date(`${dia}T00:00:00`))
}

const atrasado = (venta: Venta) => {
  const dia = diaEntregaDe(venta)
  return Boolean(dia) && dia < diaHoy.value
}

const sesionActual = computed(() => {
  const usuario = usuarioActual.value
  const correo = estado.sesion?.correo ?? ''
  const nombre = usuario?.nombre?.trim() || estado.sesion?.nombre?.trim() || nombreDesdeCorreo(correo)
  const rol = usuario?.rol ?? (sesionEsTitular.value ? 'Administrador' : '')
  const puesto = usuario?.puesto?.trim() ?? ''
  const conAcceso = MODULOS.filter((m) => puede(`${m.id}.ver`))
  const propias = deHoy.value.filter((v) => v.cajero === estado.sesion?.nombre || v.cajero === nombre)

  const datos: { titulo: string; valor: string }[] = []
  if (sucursalActiva.value) datos.push({ titulo: 'Sucursal', valor: sucursalActiva.value.nombre })
  if (puesto && puesto.toLowerCase() !== rol.toLowerCase()) datos.push({ titulo: 'Puesto', valor: puesto })
  // Las altas con código de regalo guardan puros ceros como relleno.
  if (usuario?.telefono && !/^0+$/.test(usuario.telefono)) datos.push({ titulo: 'Teléfono', valor: usuario.telefono })
  if (usuario?.fechaIngreso) datos.push({ titulo: 'En el equipo desde', valor: fechaDia(usuario.fechaIngreso) })
  datos.push({
    titulo: 'Acceso',
    valor:
      conAcceso.length === MODULOS.length
        ? 'Todos los módulos'
        : conAcceso.map((m) => m.nombre).join(', ') || 'Sin módulos asignados',
  })
  if (puedeVer('venta')) {
    const total = propias.reduce((suma, v) => suma + v.total, 0)
    datos.push({
      titulo: 'Tus ventas de hoy',
      valor: propias.length ? `${plural(propias.length, 'ticket', 'tickets')} · ${dinero(total)}` : 'Ninguna todavía',
    })
  }

  return { nombre, correo, rol, datos }
})

const ultimas = computed(() => [...ventasSucursal.value].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6))

const kpis = computed(() => [
  { titulo: 'Ventas de hoy', valor: dinero(totalHoy.value), detalle: 'IVA incluido', icono: Banknote, alerta: false },
  { titulo: 'Tickets', valor: deHoy.value.length.toLocaleString('es-MX'), detalle: 'emitidos hoy', icono: Receipt, alerta: false },
  { titulo: 'Ticket promedio', valor: dinero(promedio.value), detalle: 'por cliente', icono: TrendingUp, alerta: false },
  {
    titulo: 'Bajo stock',
    valor: bajoStock.value.length.toLocaleString('es-MX'),
    detalle: bajoStock.value.length === 1 ? 'producto por surtir' : 'productos por surtir',
    icono: TriangleAlert,
    alerta: bajoStock.value.length > 0,
  },
])
</script>

<template>
  <div>
    <section class="saludo-hero mb-6 overflow-hidden text-white">
      <div class="saludo-escena" aria-hidden="true">
        <span class="orbe orbe-a" />
        <span class="orbe orbe-b" />
        <span class="orbe orbe-c" />
        <span class="plano-3d" />
        <span class="malla" />
      </div>

      <div
        :class="[
          'saludo-cuerpo relative z-[1] grid gap-6 p-7 sm:p-10',
          'md:grid-cols-[minmax(0,1.05fr)_minmax(16rem,0.95fr)] md:items-center',
        ]"
      >
        <div>
          <p class="saludo-sucursal text-sm font-semibold tracking-wide">
            Sucursal {{ sucursalActiva?.nombre }}
          </p>
          <h1 class="font-display mt-2 text-[2rem] leading-[1.02] font-bold [overflow-wrap:anywhere] sm:text-[2.85rem]">
            Bienvenido a {{ nombreNegocio }}
          </h1>
          <p class="saludo-texto mt-3 max-w-[48ch] text-[1.05rem] leading-snug">
            Este es el resumen de tu negocio. ¿Qué quieres hacer ahora?
          </p>

          <div class="muestrario mt-5" aria-label="Colores de tu marca">
            <span
              v-for="tono in muestrario"
              :key="tono.paso"
              class="muestra"
              :style="{ background: tono.hex }"
              :title="`Marca ${tono.paso}`"
            />
            <span class="muestrario-nota">
              {{ logoNegocio ? 'Paleta tomada de tu logo' : 'Paleta de tu color de marca' }}
            </span>
          </div>

          <div v-if="puedeVer('venta') || puedeSurtir" class="mt-7 flex flex-wrap gap-2.5">
            <UiButton
              v-if="puedeVer('venta')"
              size="lg"
              class="saludo-cta-principal"
              @click="$emit('ir', 'venta')"
            >
              <ShoppingCart class="size-5" />
              Nueva venta
            </UiButton>
            <UiButton
              v-if="puedeSurtir"
              variant="outline"
              size="lg"
              class="saludo-cta-secundaria"
              @click="$emit('ir', 'entradas')"
            >
              <PackagePlus class="size-5" />
              Registrar entrada
            </UiButton>
          </div>
        </div>

        <div class="saludo-escaparate" aria-hidden="true">
          <div class="tarjeta-marca">
            <div
              :class="['logo-placa', logoNegocio && !logoEsClaro(logoNegocio) && 'logo-placa--clara']"
            >
              <img
                v-if="logoNegocio"
                :src="logoNegocio"
                alt=""
                class="logo-img"
              />
              <span v-else class="logo-iniciales">{{ nombreNegocio.slice(0, 2).toUpperCase() }}</span>
            </div>
            <div class="tarjeta-marca-meta">
              <strong>{{ nombreNegocio }}</strong>
              <span>{{ sucursalActiva?.nombre }}</span>
            </div>
            <div class="tarjeta-rampa">
              <i v-for="tono in muestrario" :key="`r-${tono.paso}`" :style="{ background: tono.hex }" />
            </div>
          </div>

          <div v-if="figuras" :class="['figura-saludo', figuras.id]">
            <img v-if="figuras.id === 'cafe'" :src="cafeEscena" alt="" class="escena" />
            <img :src="figuras.saludo" alt="" class="personaje" />
          </div>
        </div>
      </div>
    </section>

    <div class="ip-tira kpi-tira sm:grid-cols-2 xl:grid-cols-4">
      <div v-for="kpi in kpis" :key="kpi.titulo" class="kpi-card p-5 sm:p-6">
        <p class="flex items-center gap-1.5 text-[13px] font-semibold text-slate-500">
          <span v-if="kpi.alerta" class="size-1.5 rounded-full bg-rose-600" aria-hidden="true" />
          {{ kpi.titulo }}
        </p>
        <p :class="['ip-cifra mt-3', kpi.alerta ? 'text-rose-700' : 'text-slate-900']">{{ kpi.valor }}</p>
        <p class="mt-2 text-xs text-slate-500">{{ kpi.detalle }}</p>
      </div>
    </div>

    <div :class="['mt-6 grid gap-6', verPedidos && 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]']">
      <UiCard
        v-if="verPedidos"
        class="flex min-w-0 flex-col p-4 sm:p-6"
        role="region"
        aria-labelledby="inicio-pedidos"
      >
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div class="flex items-center gap-2">
            <h2 id="inicio-pedidos" class="font-display text-[1.375rem] leading-tight font-bold">Pedidos pendientes</h2>
            <UiBadge :class="['tabular-nums', pedidosPendientes.length && 'bg-blue-600 text-white']">
              {{ pedidosPendientes.length }}
            </UiBadge>
          </div>
          <UiButton variant="ghost" size="sm" class="-mr-3" @click="$emit('ir', 'pedidos')">
            Ver pedidos
            <ArrowRight class="size-4" />
          </UiButton>
        </div>
        <p class="mt-1 text-sm text-slate-500">
          Con saldo por cobrar o con entrega de hoy en adelante.
        </p>

        <ul v-if="proximosPedidos.length" class="lista-pedidos mt-4 list-none p-0">
          <li v-for="venta in proximosPedidos" :key="venta.id">
            <button
              type="button"
              class="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-2.5 rounded-lg border-0 sm:gap-3 bg-transparent px-2 py-3 text-left hover:bg-slate-50"
              @click="ventaVista = venta"
            >
              <span :class="['w-16 shrink-0 sm:w-[4.5rem] leading-tight', atrasado(venta) ? 'text-[var(--folio)]' : 'text-slate-900']">
                <span class="block text-sm font-bold">{{ cuandoSeEntrega(venta) }}</span>
                <span v-if="horaEntregaDe(venta)" class="block text-sm tabular-nums">{{ horaEntregaDe(venta) }}</span>
                <span v-if="atrasado(venta)" class="block text-xs font-semibold">Atrasado</span>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-bold text-slate-900">{{ nombreCliente(venta) }}</span>
                <span class="block truncate text-xs text-slate-500">
                  {{ venta.partidas.map((p) => `${textoCantidad(p)}× ${p.nombre}`).join(', ') }}
                </span>
                <span class="ip-folio mt-0.5 block text-xs">Nº {{ venta.folio }}</span>
              </span>
              <span class="shrink-0 text-right">
                <span class="block text-sm font-bold whitespace-nowrap text-slate-900 tabular-nums">
                  {{ dinero(saldoDe(venta) || venta.total) }}
                </span>
                <UiBadge :variant="saldoDe(venta) > 0 ? 'aviso' : 'default'" class="mt-1">
                  {{ saldoDe(venta) > 0 ? 'Por cobrar' : 'Pagado' }}
                </UiBadge>
              </span>
            </button>
          </li>
        </ul>
        <div v-else class="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <p class="font-semibold text-slate-700">No hay pedidos pendientes</p>
          <p class="mt-1 max-w-sm text-sm text-slate-500">
            Anota el cliente y la fecha de entrega al cobrar para seguir aquí el pedido.
          </p>
        </div>

        <p
          v-if="porCobrar > 0 || pedidosPendientes.length > MAX_PEDIDOS"
          class="pie-pedidos mt-auto flex flex-wrap justify-between gap-2 pt-3 text-sm text-slate-600"
        >
          <span v-if="porCobrar > 0">
            Por cobrar en total: <strong class="text-slate-900 tabular-nums">{{ dinero(porCobrar) }}</strong>
          </span>
          <span v-if="pedidosPendientes.length > MAX_PEDIDOS">
            {{ plural(pedidosPendientes.length - MAX_PEDIDOS, 'pedido más', 'pedidos más') }}
          </span>
        </p>
      </UiCard>

      <UiCard class="flex min-w-0 flex-col p-4 sm:p-6" role="region" aria-labelledby="inicio-sesion">
        <div class="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="inicio-sesion" class="font-display text-[1.375rem] leading-tight font-bold">Sesión actual</h2>
          <UiBadge variant="ok">Conectado</UiBadge>
        </div>

        <div class="mt-4 flex items-center gap-3.5">
          <span
            class="grid size-14 shrink-0 place-items-center rounded-full bg-blue-600 text-lg font-bold text-white"
            aria-hidden="true"
          >
            {{ iniciales(sesionActual.nombre) }}
          </span>
          <div class="min-w-0">
            <p class="text-lg leading-tight font-bold [overflow-wrap:anywhere] text-slate-900">{{ sesionActual.nombre }}</p>
            <p class="mt-0.5 text-sm [overflow-wrap:anywhere] text-slate-500">{{ sesionActual.correo }}</p>
            <p class="mt-2 flex flex-wrap gap-1.5">
              <UiBadge v-if="sesionActual.rol" class="bg-blue-600 text-white">{{ sesionActual.rol }}</UiBadge>
              <UiBadge v-if="sesionEsTitular">Titular de la cuenta</UiBadge>
            </p>
          </div>
        </div>

        <dl
          :class="[
            'm-0 mt-5 grid gap-x-6 gap-y-3',
            verPedidos ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-2' : 'grid-cols-2 md:grid-cols-4',
          ]"
        >
          <div v-for="dato in sesionActual.datos" :key="dato.titulo" class="min-w-0">
            <dt class="text-[13px] font-semibold text-slate-500">{{ dato.titulo }}</dt>
            <dd class="m-0 text-sm font-semibold [overflow-wrap:anywhere] text-slate-900 tabular-nums">{{ dato.valor }}</dd>
          </div>
        </dl>

        <div v-if="puedeVer('usuarios')" class="mt-auto pt-5">
          <UiButton variant="outline" @click="$emit('ir', 'usuarios')">Ver usuarios</UiButton>
        </div>
      </UiCard>
    </div>

    <UiCard class="mt-6 p-6 sm:p-8">
      <div class="flex flex-wrap items-baseline justify-between gap-3">
        <h2 class="font-display text-[1.625rem] leading-tight font-bold">Crecimiento de tu negocio</h2>
        <p class="text-sm font-semibold text-slate-500">Últimos 7 días</p>
      </div>

      <div class="columnas mt-7">
        <article class="columna">
          <h3 class="columna-titulo">Resumen de ventas</h3>
          <p class="text-sm text-slate-500">
            Total de la semana: <strong class="tabular-nums text-slate-900">{{ dinero(totalSemana) }}</strong>
          </p>
          <div class="mt-4 mb-5 flex w-full flex-1 items-end gap-2">
            <img
              v-if="figuras"
              :src="figuras.senala"
              alt=""
              class="w-[34%] max-w-[130px] object-contain"
            />
            <div v-if="conGraficas" class="flex min-w-0 flex-1 flex-col items-center">
              <div class="relative h-[150px] w-full">
                <Line :data="datosVentas" :options="opcionesVentas" aria-label="Ventas de los últimos 7 días" />
              </div>
              <div class="mt-1.5 flex w-full justify-between text-[11px] font-semibold text-slate-500 capitalize">
                <span v-for="dia in semana" :key="dia.etiqueta" :class="{ 'text-blue-700': dia.esHoy }">
                  {{ dia.esHoy ? 'Hoy' : dia.etiqueta.slice(0, 2) }}
                </span>
              </div>
            </div>
            <p v-else class="flex min-w-0 flex-1 items-center text-sm text-slate-500">
              Las gráficas de tendencia entran desde Doble Especial. Esta semana llevas
              <strong class="mx-1 tabular-nums text-slate-900">{{ dinero(totalSemana) }}</strong>.
            </p>
          </div>
          <p class="mb-4 text-sm font-semibold text-slate-700">{{ mensajeVentas }}</p>
          <UiButton v-if="puedeVer('historial')" variant="outline" class="mt-auto" @click="$emit('ir', 'historial')">
            Ver historial de ventas
          </UiButton>
        </article>

        <article class="columna">
          <h3 class="columna-titulo">Más vendido</h3>
          <img
            v-if="figuras"
            :src="figuras.celebra"
            alt=""
            class="my-3 max-h-[200px] w-full max-w-[220px] self-center object-contain"
          />
          <p v-if="paletaDelDia" class="mb-5 text-sm text-slate-600">
            <strong class="estrella font-display block text-[1.375rem] leading-tight text-slate-900">{{ paletaDelDia.nombre }}</strong>
            {{ textoVendido(paletaDelDia.cantidad, paletaDelDia.unidad) }} {{ paletaDelDia.periodo }}
          </p>
          <p v-else class="mb-5 text-sm text-slate-500">Aún no hay ventas. ¡Haz la primera!</p>
          <UiButton v-if="puedeVer('productos')" variant="outline" class="mt-auto" @click="$emit('ir', 'productos')">
            Analizar productos
          </UiButton>
        </article>

        <article class="columna">
          <h3 class="columna-titulo">Alertas y oportunidades</h3>
          <div class="mt-3 mb-5 flex w-full flex-1 items-center gap-3">
            <p v-if="!alertas.length" class="min-w-0 flex-1 text-sm text-slate-500">
              Todo en orden. Aquí verás avisos de inventario y de tu cuenta cuando hagan falta.
            </p>
            <TransitionGroup v-else tag="ul" name="renglon" class="flex min-w-0 flex-1 list-none flex-col gap-1.5 p-0">
              <li v-for="alerta in alertas" :key="alerta.titulo" :class="['alerta', alerta.tipo]">
                <span class="alerta-icono" aria-hidden="true">
                  <component :is="iconoAlerta[alerta.tipo]" class="size-4" />
                </span>
                <span class="min-w-0">
                  <strong>{{ alerta.titulo }}</strong>
                  <span>{{ alerta.detalle }}</span>
                </span>
              </li>
            </TransitionGroup>
            <img
              v-if="figuras"
              :src="figuras.piensa"
              alt=""
              class="w-[28%] max-w-[120px] object-contain"
            />
          </div>
          <div class="mt-auto flex flex-wrap gap-2">
            <UiButton v-if="destinoAlertas && alertas.length" @click="$emit('ir', destinoAlertas)">Tomar acción</UiButton>
            <UiButton
              v-if="conWhatsapp && conAlertasPanel && alertas.length"
              variant="outline"
              :disabled="enviandoWa"
              @click="avisarWhatsapp"
            >
              {{ enviandoWa ? 'Preparando…' : 'Avisar por WhatsApp' }}
            </UiButton>
          </div>
          <p v-if="avisoWa" class="mt-2 text-xs font-medium text-slate-500">{{ avisoWa }}</p>
        </article>
      </div>
    </UiCard>

    <UiCard class="mt-6 overflow-hidden">
      <div class="flex items-center justify-between px-6 pt-6 pb-3">
        <h3 class="font-display text-[1.375rem] leading-tight font-bold">Últimas ventas</h3>
        <UiButton v-if="puedeVer('historial')" variant="ghost" size="sm" @click="$emit('ir', 'historial')">
          Ver historial
          <ArrowRight class="size-4" />
        </UiButton>
      </div>
      <div class="overflow-x-auto px-2 pb-2">
        <table class="ip-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Hora</th>
              <th>Productos</th>
              <th>Pago</th>
              <th class="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="venta in ultimas" :key="venta.id" class="cursor-pointer" @click="ventaVista = venta">
              <td class="ip-folio whitespace-nowrap">Nº {{ venta.folio }}</td>
              <td class="whitespace-nowrap text-slate-600">{{ hora(venta.fecha) }}</td>
              <td>
                <span class="block max-w-xs truncate" :title="venta.partidas.map((p) => p.nombre).join(', ')">
                  {{ venta.partidas.map((p) => p.nombre).join(', ') }}
                </span>
              </td>
              <td><UiBadge>{{ venta.metodoPago }}</UiBadge></td>
              <td class="text-right font-bold whitespace-nowrap text-slate-900">{{ dinero(venta.total) }}</td>
            </tr>
            <tr v-if="!ultimas.length">
              <td colspan="5" class="py-10 text-center text-slate-500">Aún no hay ventas en esta sucursal.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <Ticket v-if="ventaVista" :venta="ventaVista" @cerrar="ventaVista = null" />
  </div>
</template>

<style scoped>
.saludo-hero {
  --ease-saludo: cubic-bezier(0.22, 1, 0.36, 1);
  position: relative;
  isolation: isolate;
  border-radius: 1.15rem;
  background:
    linear-gradient(
      145deg,
      var(--marca-500) 0%,
      var(--marca-700) 48%,
      var(--marca-900) 100%
    );
  box-shadow:
    0 1px 0 rgb(255 255 255 / 0.18) inset,
    0 28px 56px -32px color-mix(in oklab, var(--marca-900) 70%, #000);
  transition: background 380ms var(--ease-saludo), box-shadow 380ms var(--ease-saludo);
  perspective: 1400px;
}

.saludo-escena {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  border-radius: inherit;
}

.saludo-escena .orbe {
  position: absolute;
  border-radius: 50%;
  filter: blur(28px);
  opacity: 0.55;
  mix-blend-mode: screen;
  animation: saludo-flotar 12s ease-in-out infinite;
}

.orbe-a {
  width: 42%;
  height: 70%;
  left: -8%;
  top: -30%;
  background: var(--marca-300);
}

.orbe-b {
  width: 36%;
  height: 55%;
  right: -6%;
  bottom: -28%;
  background: var(--marca-400);
  animation-delay: -4s;
  opacity: 0.4;
}

.orbe-c {
  width: 22%;
  height: 36%;
  left: 42%;
  top: 48%;
  background: #fff;
  opacity: 0.16;
  animation-delay: -7s;
}

.plano-3d {
  position: absolute;
  right: 6%;
  top: 12%;
  width: min(42%, 280px);
  height: min(70%, 260px);
  border: 1.5px solid rgb(255 255 255 / 0.22);
  border-radius: 1.25rem;
  transform: rotateX(58deg) rotateZ(-18deg);
  box-shadow:
    inset 0 0 0 18px rgb(255 255 255 / 0.05),
    0 30px 40px -28px rgb(0 0 0 / 0.35);
}

.malla {
  position: absolute;
  inset: -20%;
  opacity: 0.14;
  background-image:
    linear-gradient(rgb(255 255 255 / 0.35) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 0.35) 1px, transparent 1px);
  background-size: 44px 44px;
  transform: perspective(600px) rotateX(62deg) scale(1.2);
  transform-origin: center top;
}

.saludo-sucursal {
  color: rgb(255 255 255 / 0.78);
}

.saludo-texto {
  color: rgb(255 255 255 / 0.9);
}

.muestrario {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 0.65rem;
}

.muestra {
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 0.4rem;
  border: 1.5px solid rgb(255 255 255 / 0.45);
  box-shadow:
    0 8px 16px -10px rgb(0 0 0 / 0.45),
    0 1px 0 rgb(255 255 255 / 0.35) inset;
  transform: translateZ(0);
  transition: transform 180ms var(--ease-saludo);
}

.muestra:hover {
  transform: translateY(-2px) scale(1.06);
}

.muestrario-nota {
  font-size: 0.75rem;
  font-weight: 650;
  color: rgb(255 255 255 / 0.72);
}

.saludo-cta-principal {
  background: #fff !important;
  color: var(--marca-900) !important;
  box-shadow: 0 14px 28px -18px rgb(0 0 0 / 0.45);
}

.saludo-cta-secundaria {
  background: rgb(255 255 255 / 0.1) !important;
  color: #fff !important;
  box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.42) !important;
}

.saludo-cta-secundaria:hover {
  background: rgb(255 255 255 / 0.18) !important;
  color: #fff !important;
}

.saludo-escaparate {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 14rem;
  perspective: 1200px;
}

.tarjeta-marca {
  position: relative;
  z-index: 2;
  width: min(100%, 17.5rem);
  padding: 1.1rem 1.15rem 1rem;
  border-radius: 1.1rem;
  background: rgb(255 255 255 / 0.96);
  color: #0f172a;
  border: 1px solid rgb(255 255 255 / 0.55);
  box-shadow:
    0 1px 0 rgb(255 255 255 / 0.9) inset,
    0 28px 50px -28px rgb(0 0 0 / 0.55);
  transform: rotateY(-12deg) rotateX(8deg) translateZ(24px);
  transform-style: preserve-3d;
  transition: transform 220ms var(--ease-saludo);
}

.saludo-escaparate:hover .tarjeta-marca {
  transform: rotateY(-4deg) rotateX(3deg) translateZ(36px);
}

.logo-placa {
  display: grid;
  place-items: center;
  width: 4.5rem;
  height: 4.5rem;
  margin-bottom: 0.85rem;
  border-radius: 1rem;
  background: linear-gradient(145deg, var(--marca-500), var(--marca-800));
  color: #fff;
  font-stretch: 75%;
  font-weight: 800;
  font-size: 1.25rem;
  box-shadow: 0 14px 24px -16px var(--marca-900);
  overflow: hidden;
}

.logo-placa--clara {
  background: #fff;
  box-shadow: inset 0 0 0 1px rgb(15 23 42 / 0.08);
}

.logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  padding: 0.45rem;
}

.logo-iniciales {
  letter-spacing: -0.03em;
}

.tarjeta-marca-meta {
  display: grid;
  gap: 0.15rem;
}

.tarjeta-marca-meta strong {
  font-size: 1.05rem;
  font-weight: 780;
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.tarjeta-marca-meta span {
  font-size: 0.8rem;
  color: #64748b;
  font-weight: 600;
}

.tarjeta-rampa {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.35rem;
  margin-top: 0.9rem;
}

.tarjeta-rampa i {
  display: block;
  height: 0.55rem;
  border-radius: 999px;
}

.figura-saludo {
  position: absolute;
  right: -0.5rem;
  bottom: -0.35rem;
  z-index: 3;
  display: none;
  align-items: flex-end;
  justify-content: center;
  filter: drop-shadow(0 18px 22px rgb(0 0 0 / 0.28));
  transform: translateZ(48px);
}

.figura-saludo .personaje {
  position: relative;
  z-index: 1;
  height: 9.5rem;
  width: auto;
}

.figura-saludo.cafe {
  right: 0;
  bottom: 0;
}

.figura-saludo .escena {
  display: none;
}

.figura-saludo.cafe .personaje {
  height: 8.75rem;
}

@media (min-width: 768px) {
  .figura-saludo {
    display: flex;
  }
}

.kpi-card {
  position: relative;
  overflow: hidden;
  transform: translateZ(0);
  box-shadow: 0 14px 28px -24px rgb(15 23 42 / 0.35);
}

.kpi-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
  background: linear-gradient(180deg, var(--marca-400), var(--marca-700));
}

@keyframes saludo-flotar {
  0%,
  100% {
    translate: 0 0;
  }
  50% {
    translate: 12px -16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .saludo-escena .orbe,
  .tarjeta-marca,
  .muestra {
    animation: none !important;
    transition: none !important;
  }
}

.lista-pedidos > li + li,
.pie-pedidos {
  border-top: 1px solid var(--linea);
}

.columnas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  gap: 2.5rem;
}

.columna {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
}

.columna-titulo {
  align-self: stretch;
  margin-bottom: 0.25rem;
  color: var(--tinta-3);
  font-size: 0.8125rem;
  font-weight: 650;
}

.estrella {
  font-stretch: var(--ancho-display);
}

/* Alertas: el ícono lleva el color del aviso; el fondo es un solo tono, sin filos de color */
.alerta {
  display: flex;
  gap: 0.65rem;
  align-items: flex-start;
  width: 100%;
  padding: 0.65rem 0.75rem;
  border-radius: 0.5rem;
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.alerta strong {
  display: block;
  color: var(--tinta);
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

.alerta-icono {
  display: grid;
  width: 1.75rem;
  height: 1.75rem;
  flex-shrink: 0;
  place-items: center;
  border-radius: 0.375rem;
  color: #fff;
}

.alerta.peligro {
  background: #fff1f2;
}

.alerta.peligro .alerta-icono {
  background: #e11d48;
}

.alerta.aviso {
  background: #fff7ed;
}

.alerta.aviso .alerta-icono {
  background: #c2410c;
}

.alerta.info {
  background: var(--marca-50);
}

.alerta.info .alerta-icono {
  background: var(--marca-600);
}

html.oscuro .alerta.peligro {
  background: rgb(244 63 94 / 0.12);
}

html.oscuro .alerta.aviso {
  background: rgb(249 115 22 / 0.12);
}

html.oscuro .alerta.info {
  background: color-mix(in oklab, var(--marca-600) 14%, transparent);
}
</style>
