<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import { CircleCheck, PackagePlus, Pencil, Plus, Shapes, Trash, X } from '@lucide/vue'
import IconoProducto from '../icons/IconoProducto.vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import UiModal from '../ui/Modal.vue'
import Encabezado from '../ui/Encabezado.vue'
import type { Seccion } from './secciones'
import {
  categoriasCatalogo,
  cambiarConceptos,
  conceptos,
  estado,
  puede,
  puedeAgregar,
  saltoCategoria,
  type ConceptoPropio,
} from '@/stores/negocio'
import {
  MAX_CONCEPTOS,
  MAX_NOMBRE,
  categoriasSueltas,
  claveNombre,
  conceptoDeCategoria,
  esGiroGenerico,
  limpiarNombre,
  mismoNombre,
  type OperacionConceptos,
} from '@/lib/conceptos-propios'
import { ICONOS_PRODUCTO, esIconoProducto, iconoPorCategoria, type IconoProductoId } from '@/lib/iconosProducto'
import { plural } from '@/lib/formato'

const emit = defineEmits<{ ir: [seccion: Seccion] }>()

const conteo = computed(() => {
  const mapa = new Map<string, number>()
  for (const p of estado.productos) {
    const clave = claveNombre(p.categoria ?? '')
    mapa.set(clave, (mapa.get(clave) ?? 0) + 1)
  }
  return mapa
})
const total = (categoria: string) => conteo.value.get(claveNombre(categoria)) ?? 0
const totalConcepto = (c: ConceptoPropio) => c.categorias.reduce((s, x) => s + total(x), 0)
const textoProductos = (n: number) => (n ? plural(n, 'producto', 'productos') : 'Sin productos')

const sueltas = computed(() => categoriasSueltas(conceptos.value, estado.productos.map((p) => p.categoria ?? '')))
const esPrincipal = (c: ConceptoPropio) => Boolean(estado.licencia?.giro) && mismoNombre(c.nombre, estado.licencia!.giro)
const iconoDe = (icono: string): IconoProductoId => (esIconoProducto(icono) ? icono : 'caja')

const puedeElegirPrincipal = computed(() => puede('licencia.editar'))
const hayCupo = computed(() => conceptos.value.length < MAX_CONCEPTOS)

const guardando = ref(false)
const errorForm = ref('')
const aviso = ref('')
let temporizador = 0
onBeforeUnmount(() => clearTimeout(temporizador))

async function aplicar(operacion: OperacionConceptos, mensaje: string, enLinea?: (error: string) => void) {
  if (guardando.value) return false
  guardando.value = true
  errorForm.value = ''
  try {
    await cambiarConceptos(operacion)
    aviso.value = mensaje
    clearTimeout(temporizador)
    temporizador = window.setTimeout(() => (aviso.value = ''), 3500)
    return true
  } catch (e) {
    const error = e instanceof Error && e.message ? e.message : 'No se pudo guardar el cambio. Intenta de nuevo.'
    if (enLinea) enLinea(error)
    else errorForm.value = error
    return false
  } finally {
    guardando.value = false
  }
}

function enfocar(id: string) {
  void nextTick(() => document.getElementById(id)?.focus())
}

function irAProductos(categoria: string, nuevo: boolean) {
  saltoCategoria.value = { categoria, nuevo }
  emit('ir', 'productos')
}

/* ---------- Concepto ---------- */
const modalConcepto = ref(false)
const editandoId = ref('')
const iconoElegido = ref(false)
const borrador = ref('')
const form = reactive({
  nombre: '',
  descripcion: '',
  icono: 'caja' as IconoProductoId,
  categorias: [] as string[],
  principal: false,
})

function abrirConcepto(c?: ConceptoPropio) {
  editandoId.value = c?.id ?? ''
  iconoElegido.value = Boolean(c)
  borrador.value = ''
  errorForm.value = ''
  const giro = estado.licencia?.giro ?? ''
  Object.assign(form, {
    nombre: c?.nombre ?? '',
    descripcion: c?.descripcion ?? '',
    icono: iconoDe(c?.icono ?? ''),
    categorias: [],
    // El primero se vuelve el principal si el negocio no tiene uno definido.
    principal: c ? esPrincipal(c) : puedeElegirPrincipal.value && esGiroGenerico(giro),
  })
  modalConcepto.value = true
  enfocar('c-nombre')
  mostrarIcono()
}

/** Con tantos iconos, el elegido puede quedar fuera de la vista. */
function mostrarIcono() {
  void nextTick(() => {
    const lista = document.querySelector<HTMLElement>('[aria-labelledby="c-icono"]')
    const elegido = lista?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (lista && elegido) lista.scrollTop = Math.max(0, elegido.offsetTop - 50)
  })
}

function alEscribirNombre() {
  errorForm.value = ''
  if (iconoElegido.value) return
  const sugerido = iconoPorCategoria(form.nombre)
  if (sugerido === form.icono) return
  form.icono = sugerido
  mostrarIcono()
}

function elegirIcono(icono: IconoProductoId) {
  form.icono = icono
  iconoElegido.value = true
}

const tieneCategoria = (nombre: string) => form.categorias.some((c) => mismoNombre(c, nombre))

function alternarCategoria(nombre: string) {
  form.categorias = tieneCategoria(nombre)
    ? form.categorias.filter((c) => !mismoNombre(c, nombre))
    : [...form.categorias, nombre]
}

/** Devuelve false si lo escrito no se puede agregar. */
function sumarBorrador() {
  const nombre = limpiarNombre(borrador.value, 80)
  if (!nombre) return true
  const duenio = conceptoDeCategoria(conceptos.value, nombre)
  if (duenio) {
    errorForm.value = `La categoría "${nombre}" ya está en ${duenio.nombre}.`
    return false
  }
  const existente = sueltas.value.find((c) => mismoNombre(c, nombre))
  const final = existente ?? limpiarNombre(nombre)
  if (!tieneCategoria(final)) form.categorias.push(final)
  borrador.value = ''
  errorForm.value = ''
  enfocar('c-categoria')
  return true
}

const nuevas = computed(() => form.categorias.filter((c) => !sueltas.value.some((s) => mismoNombre(s, c))))

const iconosVisibles = computed(() =>
  ICONOS_PRODUCTO.filter((i) => !i.id.startsWith('paleta') || estado.marca.iconos === 'paleta' || form.icono === i.id),
)

async function guardarConcepto() {
  const datos = {
    nombre: form.nombre,
    descripcion: form.descripcion,
    icono: form.icono,
    principal: form.principal,
  }
  const nombre = limpiarNombre(form.nombre, 80)
  let listo: boolean
  if (editandoId.value) {
    listo = await aplicar({ accion: 'editar-concepto', id: editandoId.value, ...datos }, `Se actualizó ${nombre}.`)
  } else {
    if (!sumarBorrador()) return
    listo = await aplicar(
      { accion: 'crear-concepto', ...datos, categorias: form.categorias },
      `Se creó ${nombre}.`,
    )
  }
  if (listo) modalConcepto.value = false
}

/* ---------- Alta rápida de categorías ---------- */
const rapida = reactive<Record<string, string>>({})
const errorRapido = reactive<Record<string, string>>({})

async function agregarRapida(c: ConceptoPropio) {
  const nombre = limpiarNombre(rapida[c.id] ?? '', 80)
  if (!nombre) {
    errorRapido[c.id] = 'Escribe el nombre de la categoría.'
    return
  }
  errorRapido[c.id] = ''
  const listo = await aplicar(
    { accion: 'crear-categoria', conceptoId: c.id, nombre },
    `Se agregó ${nombre} a ${c.nombre}.`,
    (error) => (errorRapido[c.id] = error),
  )
  if (listo) {
    rapida[c.id] = ''
    enfocar(`rapida-${c.id}`)
  }
}

/* ---------- Editar categoría ---------- */
const categoria = reactive({ abierta: false, actual: '', nombre: '', conceptoId: '' })

function editarCategoria(nombre: string) {
  errorForm.value = ''
  Object.assign(categoria, {
    abierta: true,
    actual: nombre,
    nombre,
    conceptoId: conceptoDeCategoria(conceptos.value, nombre)?.id ?? '',
  })
  enfocar('cat-nombre')
}

async function guardarCategoria() {
  const { actual, nombre, conceptoId } = categoria
  if (await aplicar({ accion: 'editar-categoria', actual, nombre, conceptoId }, `Se guardó ${limpiarNombre(nombre, 80)}.`)) {
    categoria.abierta = false
  }
}

/* ---------- Eliminar ---------- */
const baja = reactive({ abierta: false, concepto: null as ConceptoPropio | null, categoria: '', destino: '' })
const destinos = computed(() => categoriasCatalogo.value.filter((c) => !mismoNombre(c, baja.categoria)))

function pedirBaja(datos: { concepto?: ConceptoPropio; categoria?: string }) {
  errorForm.value = ''
  Object.assign(baja, { abierta: true, concepto: datos.concepto ?? null, categoria: datos.categoria ?? '', destino: '' })
}

const sinDestino = computed(() => !baja.concepto && total(baja.categoria) > 0 && !destinos.value.length)

async function confirmarBaja() {
  const listo = baja.concepto
    ? await aplicar({ accion: 'eliminar-concepto', id: baja.concepto.id }, `Se eliminó ${baja.concepto.nombre}.`)
    : await aplicar(
        { accion: 'eliminar-categoria', nombre: baja.categoria, destino: baja.destino },
        `Se eliminó ${baja.categoria}.`,
      )
  if (listo) baja.abierta = false
}
</script>

<template>
  <div>
    <Encabezado
      titulo="Conceptos"
      descripcion="Crea los conceptos de tu negocio, como una ferretería o una florería, y organiza en ellos las categorías de tus productos."
    >
      <UiButton v-if="puede('productos.crear') && conceptos.length" :disabled="!hayCupo" @click="abrirConcepto()">
        <Plus class="size-4" />
        Nuevo concepto
      </UiButton>
    </Encabezado>

    <p v-if="!hayCupo" class="mb-4 text-sm text-slate-600">
      Llegaste al máximo de {{ MAX_CONCEPTOS }} conceptos. Elimina uno para crear otro.
    </p>

    <UiCard v-if="!conceptos.length" class="mb-6 px-6 py-12 text-center">
      <Shapes class="mx-auto size-8 text-slate-400" aria-hidden="true" />
      <h2 class="font-display mt-3 text-xl font-bold text-slate-900">Todavía no tienes conceptos</h2>
      <p class="mx-auto mt-2 max-w-md text-sm text-slate-600">
        {{
          puede('productos.crear')
            ? 'Ponle nombre a lo que vendes o haces y agrega sus categorías. Después las eliges al crear cada producto.'
            : 'Cuando alguien con permiso cree un concepto, aparecerá aquí.'
        }}
      </p>
      <UiButton v-if="puede('productos.crear')" class="mt-5" @click="abrirConcepto()">
        <Plus class="size-4" />
        Crear mi primer concepto
      </UiButton>
    </UiCard>

    <div class="grid items-start gap-5 xl:grid-cols-2">
      <section v-for="c in conceptos" :key="c.id" class="min-w-0 rounded-xl bg-white p-4 sm:p-5" :aria-labelledby="`t-${c.id}`">
        <header class="flex items-start gap-3">
          <span class="grid size-12 shrink-0 place-items-center rounded-xl bg-slate-50">
            <IconoProducto :forzar="iconoDe(c.icono)" :size="26" :animado="false" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 :id="`t-${c.id}`" class="font-display min-w-0 text-xl leading-tight font-bold [overflow-wrap:anywhere] text-slate-900">
                {{ c.nombre }}
              </h2>
              <span v-if="esPrincipal(c)" class="rounded-md bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">Principal</span>
            </div>
            <p v-if="c.descripcion" class="mt-1 text-sm [overflow-wrap:anywhere] text-slate-600">{{ c.descripcion }}</p>
            <p class="mt-1 text-xs text-slate-500 tabular-nums">
              {{ plural(c.categorias.length, 'categoría', 'categorías') }} · {{ textoProductos(totalConcepto(c)) }}
            </p>
          </div>
          <div class="flex shrink-0">
            <UiButton
              v-if="puede('productos.editar')"
              variant="ghost"
              class="w-10 px-0"
              :aria-label="`Editar concepto ${c.nombre}`"
              title="Editar concepto"
              @click="abrirConcepto(c)"
            >
              <Pencil class="size-4" />
            </UiButton>
            <UiButton
              v-if="puede('productos.eliminar') && (!esPrincipal(c) || puedeElegirPrincipal)"
              variant="ghost"
              class="w-10 px-0 hover:text-rose-600"
              :aria-label="`Eliminar concepto ${c.nombre}`"
              title="Eliminar concepto"
              @click="pedirBaja({ concepto: c })"
            >
              <Trash class="size-4" />
            </UiButton>
          </div>
        </header>

        <ul v-if="c.categorias.length" class="mt-4 list-none divide-y divide-slate-100 border-y border-slate-100 p-0">
          <li v-for="cat in c.categorias" :key="cat" class="flex items-center gap-2 py-2">
            <button
              v-if="total(cat)"
              type="button"
              class="group min-w-0 flex-1 cursor-pointer rounded-md border-0 bg-transparent p-0 text-left"
              :title="`Ver productos de ${cat}`"
              @click="irAProductos(cat, false)"
            >
              <span class="block text-sm font-semibold [overflow-wrap:anywhere] text-slate-900 group-hover:underline">{{ cat }}</span>
              <span class="block text-xs text-slate-500 tabular-nums">{{ textoProductos(total(cat)) }}</span>
            </button>
            <div v-else class="min-w-0 flex-1">
              <p class="text-sm font-semibold [overflow-wrap:anywhere] text-slate-900">{{ cat }}</p>
              <p class="text-xs text-slate-500">Sin productos</p>
            </div>
            <div class="flex shrink-0">
              <UiButton
                v-if="puede('productos.crear')"
                variant="ghost"
                class="w-10 px-0 sm:w-auto sm:px-3"
                :disabled="!puedeAgregar('productos')"
                :aria-label="`Agregar producto a ${cat}`"
                title="Agregar producto"
                @click="irAProductos(cat, true)"
              >
                <PackagePlus class="size-4" />
                <span class="hidden sm:inline">Producto</span>
              </UiButton>
              <UiButton
                v-if="puede('productos.editar')"
                variant="ghost"
                class="w-10 px-0"
                :aria-label="`Editar categoría ${cat}`"
                title="Editar categoría"
                @click="editarCategoria(cat)"
              >
                <Pencil class="size-4" />
              </UiButton>
              <UiButton
                v-if="puede('productos.eliminar')"
                variant="ghost"
                class="w-10 px-0 hover:text-rose-600"
                :aria-label="`Eliminar categoría ${cat}`"
                title="Eliminar categoría"
                @click="pedirBaja({ categoria: cat })"
              >
                <Trash class="size-4" />
              </UiButton>
            </div>
          </li>
        </ul>
        <p v-else class="mt-4 text-sm text-slate-500">Este concepto todavía no tiene categorías.</p>

        <form v-if="puede('productos.crear')" class="mt-4" novalidate @submit.prevent="agregarRapida(c)">
          <div class="flex gap-2">
            <input
              :id="`rapida-${c.id}`"
              v-model="rapida[c.id]"
              class="ip-input min-w-0 flex-1"
              :maxlength="MAX_NOMBRE"
              placeholder="Nueva categoría"
              autocomplete="off"
              :aria-label="`Nueva categoría en ${c.nombre}`"
              :aria-invalid="Boolean(errorRapido[c.id])"
              @input="errorRapido[c.id] = ''"
            />
            <UiButton type="submit" variant="outline" class="h-auto min-h-11 shrink-0" :disabled="guardando">
              <Plus class="size-4" />
              Agregar
            </UiButton>
          </div>
          <p v-if="errorRapido[c.id]" class="mt-2 text-sm text-rose-700" role="alert">{{ errorRapido[c.id] }}</p>
        </form>
      </section>

      <section v-if="sueltas.length" class="min-w-0 rounded-xl bg-white p-4 sm:p-5" aria-labelledby="t-sueltas">
        <h2 id="t-sueltas" class="font-display text-xl leading-tight font-bold text-slate-900">Categorías sin concepto</h2>
        <p class="mt-1 text-sm text-slate-600">
          Vienen de tus productos.{{ puede('productos.editar') ? (conceptos.length ? ' Edita una para asignarla a un concepto.' : ' Puedes incluirlas al crear tu concepto.') : '' }}
        </p>
        <ul class="mt-4 list-none divide-y divide-slate-100 border-t border-slate-100 p-0">
          <li v-for="cat in sueltas" :key="cat" class="flex items-center gap-2 py-2">
            <button
              type="button"
              class="group min-w-0 flex-1 cursor-pointer rounded-md border-0 bg-transparent p-0 text-left"
              :title="`Ver productos de ${cat}`"
              @click="irAProductos(cat, false)"
            >
              <span class="block text-sm font-semibold [overflow-wrap:anywhere] text-slate-900 group-hover:underline">{{ cat }}</span>
              <span class="block text-xs text-slate-500 tabular-nums">{{ textoProductos(total(cat)) }}</span>
            </button>
            <div class="flex shrink-0">
              <UiButton
                v-if="puede('productos.editar')"
                variant="ghost"
                class="w-10 px-0"
                :aria-label="`Editar categoría ${cat}`"
                title="Editar categoría"
                @click="editarCategoria(cat)"
              >
                <Pencil class="size-4" />
              </UiButton>
              <UiButton
                v-if="puede('productos.eliminar')"
                variant="ghost"
                class="w-10 px-0 hover:text-rose-600"
                :aria-label="`Eliminar categoría ${cat}`"
                title="Eliminar categoría"
                @click="pedirBaja({ categoria: cat })"
              >
                <Trash class="size-4" />
              </UiButton>
            </div>
          </li>
        </ul>
      </section>
    </div>

    <UiModal v-if="modalConcepto" :titulo="editandoId ? 'Editar concepto' : 'Nuevo concepto'" @cerrar="modalConcepto = false">
      <form class="grid gap-5" @submit.prevent="guardarConcepto">
        <div class="min-w-0">
          <label class="ip-label" for="c-nombre">Nombre del concepto</label>
          <input
            id="c-nombre"
            v-model="form.nombre"
            class="ip-input"
            required
            minlength="2"
            :maxlength="Math.max(MAX_NOMBRE, conceptos.find((c) => c.id === editandoId)?.nombre.length ?? 0)"
            placeholder="Ej. Florería"
            autocomplete="off"
            @input="alEscribirNombre"
          />
        </div>
        <div class="min-w-0">
          <label class="ip-label" for="c-descripcion">Descripción (opcional)</label>
          <input id="c-descripcion" v-model="form.descripcion" class="ip-input" maxlength="120" placeholder="Ej. Ramos, arreglos y plantas" />
        </div>

        <template v-if="!editandoId">
          <div class="min-w-0">
            <label class="ip-label" for="c-categoria">Categorías</label>
            <div class="flex gap-2">
              <input
                id="c-categoria"
                v-model="borrador"
                class="ip-input min-w-0 flex-1"
                :maxlength="MAX_NOMBRE"
                placeholder="Ej. Ramos"
                autocomplete="off"
                @keydown.enter.prevent="sumarBorrador()"
                @input="errorForm = ''"
              />
              <UiButton variant="outline" class="h-auto min-h-11 shrink-0" @click="sumarBorrador()">
                <Plus class="size-4" />
                Agregar
              </UiButton>
            </div>
            <ul v-if="nuevas.length" class="mt-3 flex list-none flex-wrap gap-2 p-0">
              <li v-for="cat in nuevas" :key="cat" class="flex max-w-full items-center gap-1 rounded-lg bg-slate-100 pl-3 text-sm text-slate-800">
                <span class="min-w-0 py-1.5 [overflow-wrap:anywhere]">{{ cat }}</span>
                <button
                  type="button"
                  class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-slate-600 hover:text-slate-900"
                  :aria-label="`Quitar ${cat}`"
                  @click="alternarCategoria(cat)"
                >
                  <X class="size-4" />
                </button>
              </li>
            </ul>
            <p v-else class="mt-1.5 text-xs text-slate-500">También puedes agregarlas después.</p>
          </div>

          <fieldset v-if="sueltas.length" class="m-0 min-w-0 border-0 p-0">
            <legend class="ip-label p-0">Incluir categorías que ya usan tus productos</legend>
            <div class="max-h-40 overflow-y-auto rounded-lg ring-1 ring-slate-200">
              <label v-for="cat in sueltas" :key="cat" class="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                <input type="checkbox" class="size-4 shrink-0 accent-blue-600" :checked="tieneCategoria(cat)" @change="alternarCategoria(cat)" />
                <span class="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere] text-slate-900">{{ cat }}</span>
                <span class="shrink-0 text-xs text-slate-500 tabular-nums">{{ textoProductos(total(cat)) }}</span>
              </label>
            </div>
          </fieldset>
        </template>

        <div class="min-w-0">
          <p id="c-icono" class="ip-label">Icono</p>
          <div class="relative grid max-h-40 grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5 overflow-y-auto p-1" role="group" aria-labelledby="c-icono">
            <button
              v-for="opcion in iconosVisibles"
              :key="opcion.id"
              type="button"
              :aria-pressed="form.icono === opcion.id"
              :aria-label="opcion.etiqueta"
              :title="opcion.etiqueta"
              :class="[
                'grid h-11 cursor-pointer place-items-center rounded-lg border-0 ring-inset',
                form.icono === opcion.id ? 'bg-blue-50 ring-2 ring-blue-600' : 'bg-slate-50 ring-1 ring-slate-200',
              ]"
              @click="elegirIcono(opcion.id)"
            >
              <IconoProducto :forzar="opcion.id" :size="22" :animado="false" />
            </button>
          </div>
        </div>

        <label v-if="puedeElegirPrincipal" class="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <input v-model="form.principal" type="checkbox" class="mt-1 size-4 shrink-0 accent-blue-600" />
          <span>
            <span class="block text-sm font-bold text-slate-900">Concepto principal</span>
            <span class="block text-xs leading-5 text-slate-500">Se muestra debajo del nombre de tu negocio en el menú.</span>
          </span>
        </label>

        <p v-if="errorForm" class="m-0 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{{ errorForm }}</p>

        <div class="flex justify-end gap-3">
          <UiButton variant="outline" :disabled="guardando" @click="modalConcepto = false">Cancelar</UiButton>
          <UiButton type="submit" :disabled="guardando">
            {{ guardando ? 'Guardando…' : editandoId ? 'Guardar cambios' : 'Crear concepto' }}
          </UiButton>
        </div>
      </form>
    </UiModal>

    <UiModal v-if="categoria.abierta" titulo="Editar categoría" @cerrar="categoria.abierta = false">
      <form class="grid gap-5" @submit.prevent="guardarCategoria">
        <div class="min-w-0">
          <label class="ip-label" for="cat-nombre">Nombre</label>
          <input
            id="cat-nombre"
            v-model="categoria.nombre"
            class="ip-input"
            required
            :maxlength="Math.max(MAX_NOMBRE, categoria.actual.length)"
            autocomplete="off"
            @input="errorForm = ''"
          />
          <p v-if="total(categoria.actual)" class="mt-1.5 text-xs text-slate-500">
            El cambio se aplica a {{ textoProductos(total(categoria.actual)) }}.
          </p>
        </div>
        <div v-if="conceptos.length" class="min-w-0">
          <label class="ip-label" for="cat-concepto">Concepto</label>
          <select id="cat-concepto" v-model="categoria.conceptoId" class="ip-input cursor-pointer">
            <option v-for="c in conceptos" :key="c.id" :value="c.id">{{ c.nombre }}</option>
            <option v-if="total(categoria.actual)" value="">Sin concepto</option>
          </select>
        </div>
        <p v-if="errorForm" class="m-0 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{{ errorForm }}</p>
        <div class="flex justify-end gap-3">
          <UiButton variant="outline" :disabled="guardando" @click="categoria.abierta = false">Cancelar</UiButton>
          <UiButton type="submit" :disabled="guardando">{{ guardando ? 'Guardando…' : 'Guardar cambios' }}</UiButton>
        </div>
      </form>
    </UiModal>

    <UiModal v-if="baja.abierta" :titulo="baja.concepto ? 'Eliminar concepto' : 'Eliminar categoría'" ancho="max-w-md" @cerrar="baja.abierta = false">
      <form class="grid gap-5" @submit.prevent="confirmarBaja">
        <p v-if="baja.concepto" class="text-sm leading-6 [overflow-wrap:anywhere] text-slate-700">
          ¿Eliminar <strong class="text-slate-900">{{ baja.concepto.nombre }}</strong>?
          Tus productos se conservan y sus categorías quedan sin concepto. Las categorías vacías se eliminan.
          <template v-if="esPrincipal(baja.concepto)">Tu negocio se quedará sin concepto principal.</template>
        </p>
        <template v-else>
          <p class="text-sm leading-6 [overflow-wrap:anywhere] text-slate-700">
            <template v-if="sinDestino">
              <strong class="text-slate-900">{{ baja.categoria }}</strong> tiene {{ textoProductos(total(baja.categoria)) }}.
              Crea otra categoría para moverlos antes de eliminarla.
            </template>
            <template v-else>
              ¿Eliminar <strong class="text-slate-900">{{ baja.categoria }}</strong>?
              <template v-if="total(baja.categoria)">Tiene {{ textoProductos(total(baja.categoria)) }}. Elige a dónde pasan.</template>
            </template>
          </p>
          <div v-if="total(baja.categoria) && destinos.length" class="min-w-0">
            <label class="ip-label" for="baja-destino">Mover productos a</label>
            <select id="baja-destino" v-model="baja.destino" class="ip-input cursor-pointer" required>
              <option value="" disabled>Elige una categoría</option>
              <option v-for="d in destinos" :key="d" :value="d">{{ d }}</option>
            </select>
          </div>
        </template>
        <p v-if="errorForm" class="m-0 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{{ errorForm }}</p>
        <div class="flex justify-end gap-3">
          <UiButton variant="outline" :disabled="guardando" @click="baja.abierta = false">{{ sinDestino ? 'Entendido' : 'Cancelar' }}</UiButton>
          <UiButton v-if="!sinDestino" type="submit" class="bg-rose-600 text-white hover:bg-rose-700" :disabled="guardando">
            {{ guardando ? 'Eliminando…' : 'Eliminar' }}
          </UiButton>
        </div>
      </form>
    </UiModal>

    <Transition name="aviso">
      <p v-if="aviso" role="status" class="ip-aviso flex items-center gap-2">
        <CircleCheck class="size-4 shrink-0 text-emerald-400" />
        {{ aviso }}
      </p>
    </Transition>
  </div>
</template>
