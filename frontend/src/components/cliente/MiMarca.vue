<script setup lang="ts">
import { computed, ref } from 'vue'
import { Banknote, Check, ImageUp, LayoutDashboard, Package, ReceiptText, RotateCcw, Trash2 } from '@lucide/vue'
import IconoProducto from '../icons/IconoProducto.vue'
import PaletaIcon from '../icons/PaletaIcon.vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import Encabezado from '../ui/Encabezado.vue'
import { ErrorApi } from '@/lib/api'
import {
  estado,
  guardarMarca,
  normalizarMascota,
  quitarMarca,
  tieneServicio,
  type IconosMarca,
  type MascotaMarca,
} from '@/stores/negocio'
import paliSaludando from '@/assets/Img/pali-saludando.webp'
import tazaSaludo from '@/assets/Img/taza-saludo.png'
import {
  AMBIENTES,
  COLOR_IPALETITAS,
  PASOS,
  coloresDelLogo,
  contraste,
  leerArchivo,
  logoEsClaro,
  logoReducido,
  normalizarAmbiente,
  rampaDe,
  type AmbienteMarca,
} from '@/lib/marca'
import { iniciales } from '@/lib/formato'
import { LEYENDA_TICKET } from '@/lib/servicios-caja'

const MAX_MB = 5

const negocio = ref(estado.licencia?.negocio ?? '')
const logo = ref<string | null>(estado.marca.logo)
const color = ref<string>(estado.marca.color ?? COLOR_IPALETITAS)
const iconos = ref<IconosMarca>(estado.marca.iconos ?? 'paleta')
const ambiente = ref<AmbienteMarca>(normalizarAmbiente(estado.marca.ambiente))
const mascota = ref<MascotaMarca>(normalizarMascota(estado.marca.mascota))

const mascotas: { id: MascotaMarca; titulo: string; texto: string; imagen?: string }[] = [
  {
    id: 'ninguna',
    titulo: 'Sin mascota',
    texto: 'El inicio habla de tu negocio. Sin paleta ni foto de nevería.',
  },
  {
    id: 'pali',
    titulo: 'Pali',
    texto: 'La paleta de iPaletitas. Para paleterías y neverías.',
    imagen: paliSaludando,
  },
  {
    id: 'cafe',
    titulo: 'Taza',
    texto: 'Una taza de café, hermana de Pali. Para cafeterías.',
    imagen: tazaSaludo,
  },
]
const sugeridos = ref<string[]>([])
const leyendo = ref(false)
const error = ref('')
const arrastrando = ref(false)
const guardado = ref(false)

const rampa = computed(() => rampaDe(color.value))
const marcaBlancaOk = computed(() => tieneServicio('marca_blanca'))
const cambiosNombre = computed(
  () => negocio.value.trim().length > 0 && negocio.value.trim() !== (estado.licencia?.negocio ?? ''),
)
const cambiosMarca = computed(
  () =>
    logo.value !== estado.marca.logo ||
    color.value !== (estado.marca.color ?? COLOR_IPALETITAS) ||
    iconos.value !== (estado.marca.iconos ?? 'paleta') ||
    ambiente.value !== normalizarAmbiente(estado.marca.ambiente) ||
    mascota.value !== normalizarMascota(estado.marca.mascota),
)
const cambios = computed(() => cambiosNombre.value || (marcaBlancaOk.value && cambiosMarca.value))
const esPredeterminada = computed(
  () =>
    !estado.marca.logo &&
    !estado.marca.color &&
    (estado.marca.iconos ?? 'paleta') === 'paleta' &&
    normalizarAmbiente(estado.marca.ambiente) === 'clasico' &&
    (estado.marca.mascota ?? 'ninguna') === 'ninguna',
)
const legibilidad = computed(() => contraste(rampa.value[600], '#ffffff'))

const estilosIcono: { id: IconosMarca; titulo: string; texto: string }[] = [
  {
    id: 'paleta',
    titulo: 'Paletitas',
    texto: 'Los iconos clásicos de iPaletitas (ideal si vendes nevería o paletas).',
  },
  {
    id: 'genericos',
    titulo: 'Genéricos',
    texto: 'Iconos neutrales de comida, bebidas y paquetes (mejor para otros giros).',
  },
]

/* La vista previa recibe su propia escala: lo que ves aquí todavía no cambia el resto del panel. */
const estiloVista = computed(() =>
  Object.fromEntries(PASOS.flatMap((p) => [[`--marca-${p}`, rampa.value[p]], [`--color-blue-${p}`, rampa.value[p]]])),
)

async function cargar(archivo: File | undefined) {
  error.value = ''
  if (!archivo) return
  if (!archivo.type.startsWith('image/')) {
    error.value = 'Ese archivo no es una imagen. Sube tu logo en PNG, JPG, WEBP o SVG.'
    return
  }
  if (archivo.size > MAX_MB * 1024 * 1024) {
    error.value = `Tu logo pesa más de ${MAX_MB} MB. Prueba con una versión más ligera.`
    return
  }
  leyendo.value = true
  try {
    const reducido = await logoReducido(await leerArchivo(archivo))
    const colores = await coloresDelLogo(reducido)
    logo.value = reducido
    sugeridos.value = colores
    color.value = colores[0] ?? color.value
  } catch {
    error.value = 'No pudimos leer esa imagen. Intenta con otro archivo de tu logo.'
  } finally {
    leyendo.value = false
  }
}

function alElegirArchivo(evento: Event) {
  const entrada = evento.target as HTMLInputElement
  cargar(entrada.files?.[0])
  entrada.value = ''
}

function alSoltar(evento: DragEvent) {
  arrastrando.value = false
  cargar(evento.dataTransfer?.files?.[0])
}

function quitarLogo() {
  logo.value = null
  sugeridos.value = []
}

async function guardar() {
  error.value = ''
  const nombre = negocio.value.trim()
  if (!nombre) {
    error.value = 'Escribe el nombre de tu negocio.'
    return
  }
  try {
    const payload = marcaBlancaOk.value
      ? {
          negocio: nombre,
          logo: logo.value,
          color: color.value === COLOR_IPALETITAS ? null : color.value,
          iconos: iconos.value,
          ambiente: ambiente.value,
          mascota: mascota.value,
        }
      : {
          negocio: nombre,
          logo: estado.marca.logo,
          color: estado.marca.color,
          iconos: estado.marca.iconos ?? 'paleta',
          ambiente: normalizarAmbiente(estado.marca.ambiente),
          mascota: normalizarMascota(estado.marca.mascota),
        }
    await guardarMarca(payload)
    negocio.value = estado.licencia?.negocio ?? nombre
    guardado.value = true
    setTimeout(() => (guardado.value = false), 2200)
  } catch (e) {
    error.value =
      e instanceof ErrorApi || e instanceof Error
        ? e.message
        : 'No se pudo guardar tu marca. Revisa que la API esté corriendo.'
  }
}

const MAX_LEYENDA = 300
const leyenda = ref(estado.marca.leyenda || LEYENDA_TICKET)
const guardandoLeyenda = ref(false)
const leyendaGuardada = ref(false)
const errorLeyenda = ref('')
const cambiosLeyenda = computed(() => leyenda.value.trim() !== (estado.marca.leyenda || LEYENDA_TICKET))

async function guardarLeyenda() {
  errorLeyenda.value = ''
  guardandoLeyenda.value = true
  try {
    const texto = leyenda.value.trim()
    await guardarMarca({ leyenda: texto === LEYENDA_TICKET ? '' : texto })
    leyenda.value = estado.marca.leyenda || LEYENDA_TICKET
    leyendaGuardada.value = true
    setTimeout(() => (leyendaGuardada.value = false), 2200)
  } catch (e) {
    errorLeyenda.value = e instanceof ErrorApi || e instanceof Error ? e.message : 'No se pudo guardar la leyenda.'
  } finally {
    guardandoLeyenda.value = false
  }
}

async function restablecer() {
  error.value = ''
  try {
    await quitarMarca()
    logo.value = null
    color.value = COLOR_IPALETITAS
    iconos.value = 'paleta'
    ambiente.value = 'clasico'
    mascota.value = 'ninguna'
    sugeridos.value = []
  } catch (e) {
    error.value =
      e instanceof ErrorApi || e instanceof Error ? e.message : 'No se pudo restablecer la marca.'
  }
}
</script>

<template>
  <div>
    <Encabezado
      titulo="Mi marca"
      descripcion="Cambia el nombre que sale en el ticket, sube logo y elige color: el panel se adapta a tu negocio."
    >
      <UiButton v-if="marcaBlancaOk && !esPredeterminada" variant="ghost" @click="restablecer">
        <RotateCcw class="size-4" />
        Volver a iPaletitas
      </UiButton>
    </Encabezado>

    <UiCard class="mb-6 p-6">
      <h2 class="font-display text-lg font-semibold">Nombre del negocio</h2>
      <p class="mt-1 text-sm text-slate-500">Así aparece en el ticket y en el panel. Puedes cambiarlo cuando quieras.</p>
      <div class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div class="min-w-0 flex-1">
          <label class="ip-label" for="negocio-nombre">Nombre</label>
          <input
            id="negocio-nombre"
            v-model="negocio"
            class="ip-input"
            maxlength="120"
            placeholder="Ej. Tintorería El Sol"
          />
        </div>
        <UiButton class="shrink-0" :disabled="!cambiosNombre || leyendo" @click="guardar">
          Guardar nombre
        </UiButton>
      </div>
      <p v-if="error && !marcaBlancaOk" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700" role="alert">
        {{ error }}
      </p>
      <p v-if="guardado && !cambiosMarca" class="mt-3 text-sm font-semibold text-emerald-700">Nombre actualizado.</p>
    </UiCard>

    <UiCard class="mb-6 p-6">
      <h2 class="font-display text-lg font-semibold">Leyenda del ticket</h2>
      <p class="mt-1 text-sm text-slate-500">
        Es el texto al final de cada ticket. Úsalo para tu horario, garantía o avisos. Si lo dejas vacío, sale
        “{{ LEYENDA_TICKET }}”
      </p>
      <form class="mt-4 grid gap-4 sm:grid-cols-2" @submit.prevent="guardarLeyenda">
        <div>
          <label class="ip-label" for="ticket-leyenda">Leyenda</label>
          <textarea
            id="ticket-leyenda"
            v-model="leyenda"
            class="ip-input"
            rows="4"
            :maxlength="MAX_LEYENDA"
            placeholder="Ej. Después de 30 días no nos hacemos responsables por prendas olvidadas."
          />
          <p class="mt-1 text-xs text-slate-500 tabular-nums">{{ leyenda.length }} de {{ MAX_LEYENDA }}</p>
        </div>
        <div>
          <p class="ip-label">Así se verá</p>
          <div class="rounded-xl bg-white p-4 font-mono text-[13px] text-slate-800 ring-1 ring-slate-200">
            <div class="mb-3 border-t border-dashed border-slate-300" />
            <p class="text-center whitespace-pre-line [overflow-wrap:anywhere]">{{ leyenda.trim() || LEYENDA_TICKET }}</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
          <UiButton type="submit" :disabled="!cambiosLeyenda || guardandoLeyenda">
            {{ guardandoLeyenda ? 'Guardando…' : 'Guardar leyenda' }}
          </UiButton>
          <span v-if="leyendaGuardada" class="text-sm font-semibold text-emerald-700" role="status">Leyenda actualizada.</span>
        </div>
        <p v-if="errorLeyenda" class="m-0 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 sm:col-span-2" role="alert">
          {{ errorLeyenda }}
        </p>
      </form>
    </UiCard>

    <p
      v-if="!marcaBlancaOk"
      class="mb-6 rounded-2xl bg-violet-50 px-4 py-3 text-sm font-medium text-violet-900 ring-1 ring-violet-200"
    >
      La marca blanca (logo y colores propios) entra desde el plan Doble Especial. Puedes ver la pantalla; para
      guardar cambios de logo y color, mejora tu plan. El nombre del negocio sí lo puedes cambiar arriba.
    </p>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]" :class="{ 'pointer-events-none opacity-60': !marcaBlancaOk }">
      <UiCard class="p-6">
        <h2 class="font-display text-lg font-semibold">Tu logo</h2>

        <label
          :class="['zona mt-4 flex cursor-pointer items-center gap-5 rounded-md p-5', { arrastrando }]"
          @dragover.prevent="arrastrando = true"
          @dragleave="arrastrando = false"
          @drop.prevent="alSoltar"
        >
          <input type="file" accept="image/*" class="sr-only" @change="alElegirArchivo" />
          <span
            :class="[
              'grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl',
              logoEsClaro(logo) ? 'bg-slate-800' : 'bg-slate-100',
            ]"
          >
            <img v-if="logo" :src="logo" alt="Logo de tu negocio" class="size-full object-contain p-1.5" />
            <ImageUp v-else class="size-8 text-slate-500" />
          </span>
          <span class="min-w-0">
            <span class="block font-semibold text-slate-900">
              {{ leyendo ? 'Leyendo los colores de tu logo…' : logo ? 'Cambiar logo' : 'Sube tu logo' }}
            </span>
            <span class="mt-1 block text-sm text-slate-500">
              Arrástralo aquí o elige el archivo. PNG, JPG, WEBP o SVG de hasta {{ MAX_MB }} MB.
            </span>
          </span>
        </label>
        <button
          v-if="logo"
          type="button"
          class="ip-boton mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 py-1 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-rose-600"
          @click="quitarLogo"
        >
          <Trash2 class="size-4" />
          Quitar logo
        </button>
        <p v-if="error" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700" role="alert">
          {{ error }}
        </p>

        <h2 class="font-display mt-8 text-lg font-semibold">Color de tu negocio</h2>
        <p class="mt-1 text-sm text-slate-500">
          {{ sugeridos.length ? 'Estos colores salen de tu logo. Elige el que más te represente.' : 'Elige el color con el que te reconocen tus clientes.' }}
        </p>

        <div class="mt-4 flex flex-wrap items-center gap-3" role="radiogroup" aria-label="Color de tu negocio">
          <button
            v-for="opcion in sugeridos"
            :key="opcion"
            type="button"
            role="radio"
            :aria-checked="color === opcion"
            :aria-label="`Usar ${opcion}`"
            class="muestra ip-boton grid size-12 cursor-pointer place-items-center rounded-md border-0"
            :style="{ backgroundColor: opcion }"
            @click="color = opcion"
          >
            <Check
              v-if="color === opcion"
              class="size-5"
              :style="{ color: contraste(opcion, '#ffffff') >= 3 ? '#ffffff' : '#0f172a' }"
            />
          </button>
          <label class="otro-color flex h-12 cursor-pointer items-center gap-2 rounded-md px-3">
            <input v-model="color" type="color" class="selector size-7 cursor-pointer" aria-label="Elegir otro color" />
            <span class="text-sm font-semibold text-slate-800">Otro color</span>
            <span class="text-sm font-semibold text-slate-800 tabular-nums">{{ color.toUpperCase() }}</span>
          </label>
        </div>

        <div class="mt-6">
          <p class="text-sm font-semibold text-slate-700">Tu línea de color</p>
          <div class="mt-2 flex h-9 overflow-hidden rounded-lg" aria-hidden="true">
            <span v-for="paso in PASOS" :key="paso" class="flex-1" :style="{ backgroundColor: rampa[paso] }" />
          </div>
          <p class="mt-2 text-sm text-slate-500">
            Ajustamos los tonos para que el texto siempre se lea: blanco sobre tu color mide
            <strong class="tabular-nums text-slate-700">{{ legibilidad.toFixed(1) }}:1</strong>
            {{ legibilidad >= 4.5 ? '(cumple con la norma de lectura).' : '(un poco bajo; prueba un tono más oscuro).' }}
          </p>
        </div>

        <h2 class="mt-10 font-display text-lg font-semibold">Ambiente del panel</h2>
        <p class="mt-1 text-sm text-slate-500">
          Decide cuánto se tiñe el entorno con tu color: solo botones, un tinte suave o el panel completo.
        </p>
        <div class="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Ambiente del panel">
          <button
            v-for="opcion in AMBIENTES"
            :key="opcion.id"
            type="button"
            role="radio"
            :aria-checked="ambiente === opcion.id"
            :class="['opcion', { activa: ambiente === opcion.id }]"
            :style="{ '--acento': color }"
            @click="ambiente = opcion.id"
          >
            <span
              class="ambiente-muestra"
              :data-ambiente-preview="opcion.id"
              :style="{ '--preview': color }"
              aria-hidden="true"
            >
              <span class="ambiente-muestra-riel" />
              <span class="ambiente-muestra-cuerpo">
                <span class="ambiente-muestra-barra" />
              </span>
            </span>
            <span class="opcion-cuerpo">
              <p class="opcion-titulo">{{ opcion.titulo }}</p>
              <p class="opcion-nota">{{ opcion.texto }}</p>
            </span>
          </button>
        </div>

        <h2 class="mt-10 font-display text-lg font-semibold">Iconos del catálogo</h2>
        <p class="mt-1 text-sm text-slate-500">
          Se ven en Productos, Punto de venta e historial. El menú del panel ya usa iconos genéricos.
        </p>
        <div class="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Estilo de iconos">
          <button
            v-for="opcion in estilosIcono"
            :key="opcion.id"
            type="button"
            role="radio"
            :aria-checked="iconos === opcion.id"
            :class="['opcion', { activa: iconos === opcion.id }]"
            :style="{ '--acento': color }"
            @click="iconos = opcion.id"
          >
            <span class="opcion-iconos">
              <IconoProducto :forzar="opcion.id === 'paleta' ? 'paleta' : 'comida'" :size="28" />
              <IconoProducto :forzar="opcion.id === 'paleta' ? 'paleta-verde' : 'bebida'" :size="28" />
              <IconoProducto :forzar="opcion.id === 'paleta' ? 'paleta-oro' : 'caja'" :size="28" />
            </span>
            <span class="opcion-cuerpo">
              <p class="opcion-titulo">{{ opcion.titulo }}</p>
              <p class="opcion-nota">{{ opcion.texto }}</p>
            </span>
          </button>
        </div>

        <h2 class="mt-10 font-display text-lg font-semibold">Mascota del inicio</h2>
        <p class="mt-1 text-sm text-slate-700">
          El saludo de Inicio puede ir solo, con Pali o con Taza.
        </p>
        <div class="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Mascota del inicio">
          <button
            v-for="opcion in mascotas"
            :key="opcion.id"
            type="button"
            role="radio"
            :aria-checked="mascota === opcion.id"
            :class="['opcion', { activa: mascota === opcion.id }]"
            :style="{ '--acento': color }"
            @click="mascota = opcion.id"
          >
            <img
              v-if="opcion.imagen"
              :src="opcion.imagen"
              alt=""
              class="mascota-muestra"
            />
            <span class="opcion-cuerpo">
              <p class="opcion-titulo">{{ opcion.titulo }}</p>
              <p class="opcion-nota">{{ opcion.texto }}</p>
            </span>
          </button>
        </div>

        <div class="mt-8 flex flex-wrap items-center gap-3">
          <UiButton class="aplicar" :disabled="!cambios || leyendo" @click="guardar">Aplicar a mi panel</UiButton>
          <span v-if="guardado" class="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700" role="status">
            <Check class="size-4" />
            Listo, tu panel ya tiene tu marca
          </span>
          <span v-else-if="cambios" class="text-sm text-slate-500">Tienes cambios sin aplicar.</span>
        </div>
        <p v-if="error" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700" role="alert">
          {{ error }}
        </p>
      </UiCard>

      <section aria-label="Vista previa" class="vista" :style="estiloVista" :data-ambiente-preview="ambiente">
        <p class="mb-3 text-sm font-semibold text-slate-500">Así se verá tu panel</p>
        <div class="vista-marco overflow-hidden rounded-md">
          <div class="vista-riel flex items-center gap-3 border-b p-4">
            <span class="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-blue-600 text-sm font-bold text-white">
              <img
                v-if="logo"
                :src="logo"
                alt=""
                :class="['size-full object-contain p-1', !logoEsClaro(logo) && 'bg-[#fff] ring-1 ring-slate-200 ring-inset']"
              />
              <template v-else>{{ iniciales(estado.licencia?.negocio ?? 'N') }}</template>
            </span>
            <div class="min-w-0">
              <p class="line-clamp-2 leading-tight font-bold [overflow-wrap:anywhere]">{{ estado.licencia?.negocio ?? 'Tu negocio' }}</p>
              <p class="truncate text-xs text-slate-500">{{ estado.licencia?.giro }}</p>
            </div>
          </div>

          <div class="vista-cuerpo p-4">
            <span class="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 font-display text-sm font-semibold text-white">
              <Banknote class="size-5" />
              Punto de venta
            </span>

            <ol class="linea relative mt-4 grid gap-1">
              <li
                v-for="(estacion, i) in [
                  { nombre: 'Inicio', icono: LayoutDashboard },
                  { nombre: 'Productos', icono: Package },
                  { nombre: 'Historial de ventas', icono: ReceiptText },
                ]"
                :key="estacion.nombre"
                class="relative flex items-center gap-3 py-1.5 text-sm font-semibold"
              >
                <span
                  :class="[
                    'relative z-10 grid size-8 place-items-center rounded-lg',
                    i === 0 ? 'bg-blue-600 text-white' : 'bg-white text-blue-700 ring-2 ring-blue-600 ring-inset',
                  ]"
                >
                  <component :is="estacion.icono" class="size-4" />
                </span>
                <span :class="i === 0 ? 'text-slate-900' : 'text-slate-600'">{{ estacion.nombre }}</span>
              </li>
            </ol>

            <div class="mt-4 rounded-xl bg-blue-50 p-4">
              <p class="text-sm text-blue-900">Ventas de hoy</p>
              <p class="font-display mt-1 text-2xl font-semibold tabular-nums text-blue-700">$2,480.00</p>
            </div>

            <div class="mt-4 flex items-center gap-3 rounded-xl bg-white/70 p-3 ring-1 ring-slate-200/60 ring-inset">
              <IconoProducto
                :forzar="iconos === 'paleta' ? 'paleta' : 'comida'"
                :size="36"
              />
              <div class="min-w-0">
                <p class="text-sm font-semibold text-slate-900">Producto de ejemplo</p>
                <p class="text-xs text-slate-500">Así se verá en tu catálogo</p>
              </div>
            </div>
          </div>
        </div>
        <p class="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <PaletaIcon variant="blue" :size="16" />
          Tu panel sigue funcionando con iPaletitas.
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.zona {
  background: #f3f0ea;
  transition: background-color 160ms ease, transform 140ms cubic-bezier(0.23, 1, 0.32, 1);
}

.zona:active {
  transform: scale(0.99);
}

.zona.arrastrando {
  background: color-mix(in oklab, var(--marca-600) 16%, #f3f0ea);
}

.otro-color {
  background: #f3f0ea;
}

.opcion {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  min-width: 0;
  padding: 0 0 1rem;
  border: 0;
  border-radius: 6px;
  background: #fff;
  color: #1d1a16;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  box-shadow: inset 0 0.4rem 0 var(--acento, var(--marca-600));
  transition:
    background-color 160ms ease,
    transform 140ms cubic-bezier(0.23, 1, 0.32, 1);
}

.opcion:active {
  transform: scale(0.97);
}

.opcion:focus-visible {
  outline: 3px solid var(--acento, var(--marca-600));
  outline-offset: 2px;
}

.opcion-cuerpo,
.opcion-iconos {
  padding-inline: 1rem;
}

.opcion-iconos {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding-top: 1rem;
}

.mascota-muestra {
  width: auto;
  max-width: calc(100% - 2rem);
  height: 5.5rem;
  margin: 1rem 1rem 0;
  object-fit: contain;
  object-position: left bottom;
}

.opcion-titulo {
  font-size: 1rem;
  font-weight: 650;
  line-height: 1.2;
}

.opcion-nota {
  margin-top: 0.35rem;
  color: #463f37;
  font-size: 0.95rem;
  line-height: 1.35;
}

.opcion.activa {
  background: color-mix(in oklab, var(--acento, var(--marca-600)) 74%, #000);
  color: #fff;
  box-shadow: inset 0 0.4rem 0 color-mix(in oklab, #000 28%, var(--acento, var(--marca-600)));
}

.opcion.activa .opcion-nota {
  color: #fff;
}

:deep(.aplicar) {
  transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1), background-color 140ms ease;
}

:deep(.aplicar:active:not(:disabled)) {
  transform: scale(0.97);
}

.muestra {
  transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1);
}

.muestra:active {
  transform: scale(0.97);
}

.muestra[aria-checked='true'] {
  box-shadow:
    0 0 0 2px #fff,
    0 0 0 4px #1d1a16;
}

.selector {
  padding: 0;
  border: 0;
  background: none;
}

.selector::-webkit-color-swatch-wrapper {
  padding: 0;
}

.selector::-webkit-color-swatch {
  border: 0;
  border-radius: 0.4rem;
}

/* La línea del metro que une las estaciones */
.linea::before {
  content: '';
  position: absolute;
  top: 1.25rem;
  bottom: 1.25rem;
  left: calc(1rem - 1.5px);
  width: 3px;
  border-radius: 2px;
  background: var(--marca-600);
}

.vista :is(.bg-blue-600, .bg-blue-50, .ring-blue-600, .text-blue-700, .text-blue-900) {
  transition:
    background-color 200ms ease,
    color 200ms ease,
    box-shadow 200ms ease;
}

.vista-marco {
  background: #faf8f4;
  transition: background-color 240ms ease;
}

.vista-riel {
  background: #fff;
  border-color: #f3f0ea;
  transition:
    background-color 240ms ease,
    border-color 240ms ease;
}

.vista-cuerpo {
  transition: background-color 240ms ease;
}

.vista[data-ambiente-preview='tinte'] .vista-marco {
  background: color-mix(in oklab, var(--marca-50) 92%, #faf8f4);
}

.vista[data-ambiente-preview='tinte'] .vista-riel {
  background: color-mix(in oklab, var(--marca-50) 55%, #fff);
  border-color: color-mix(in oklab, var(--marca-200) 55%, #f3f0ea);
}

.vista[data-ambiente-preview='vivo'] .vista-marco {
  background: color-mix(in oklab, var(--marca-100) 50%, #f2eee7);
}

.vista[data-ambiente-preview='vivo'] .vista-riel {
  background: var(--marca-700);
  border-color: var(--marca-700);
}

.ambiente-muestra {
  display: grid;
  grid-template-columns: 28% 1fr;
  height: 3.5rem;
  margin: 1rem 1rem 0;
  overflow: hidden;
  border-radius: 6px;
  background: #faf8f4;
}

.ambiente-muestra-riel {
  background: #fff;
  border-right: 1px solid #e7e2d9;
}

.ambiente-muestra-cuerpo {
  display: flex;
  align-items: flex-start;
  padding: 0.45rem;
}

.ambiente-muestra-barra {
  display: block;
  height: 0.55rem;
  width: 70%;
  border-radius: 999px;
  background: var(--preview, var(--marca-600));
}

.ambiente-muestra[data-ambiente-preview='tinte'] {
  background: color-mix(in oklab, var(--preview, var(--marca-600)) 12%, #faf8f4);
}

.ambiente-muestra[data-ambiente-preview='tinte'] .ambiente-muestra-riel {
  background: color-mix(in oklab, var(--preview, var(--marca-600)) 10%, #fff);
  border-color: color-mix(in oklab, var(--preview, var(--marca-600)) 22%, #e7e2d9);
}

.ambiente-muestra[data-ambiente-preview='vivo'] {
  background: color-mix(in oklab, var(--preview, var(--marca-600)) 18%, #f2eee7);
}

.ambiente-muestra[data-ambiente-preview='vivo'] .ambiente-muestra-riel {
  background: color-mix(in oklab, var(--preview, var(--marca-600)) 85%, #000);
  border-color: transparent;
}

html.oscuro .zona,
html.oscuro .otro-color,
html.oscuro .opcion:not(.activa) {
  background: #1c2636;
  color: #faf8f4;
}

html.oscuro .opcion:not(.activa) .opcion-nota {
  color: #e7e2d9;
}

html.oscuro .muestra[aria-checked='true'] {
  box-shadow:
    0 0 0 2px #1e1b17,
    0 0 0 4px #e7e2d9;
}

@media (hover: hover) and (pointer: fine) {
  .opcion:not(.activa):hover {
    background: color-mix(in oklab, var(--acento, var(--marca-600)) 8%, #fff);
  }

  html.oscuro .opcion:not(.activa):hover {
    background: color-mix(in oklab, var(--acento, var(--marca-600)) 16%, #1c2636);
  }
}

@media (prefers-reduced-motion: reduce) {
  .zona,
  .zona:active,
  .opcion,
  .opcion:active,
  .muestra,
  .muestra:active,
  .aplicar:active {
    transition: background-color 160ms ease;
    transform: none;
  }
}
</style>
