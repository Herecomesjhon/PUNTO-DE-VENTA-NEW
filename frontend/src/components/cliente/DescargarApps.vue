<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Download, Monitor, Smartphone } from '@lucide/vue'
import Encabezado from '../ui/Encabezado.vue'
import UiCard from '../ui/Card.vue'

interface PaqueteDescarga {
  id: string
  etiqueta: string
  archivo: string
  url: string
  bytes: number
  actualizado: string
}

interface CatalogoDescargas {
  windows: PaqueteDescarga | null
  android: PaqueteDescarga | null
}

const catalogo = ref<CatalogoDescargas>({ windows: null, android: null })
const cargando = ref(true)
const error = ref('')

const hayAlgo = computed(() => Boolean(catalogo.value.windows || catalogo.value.android))

function mb(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function cargar() {
  cargando.value = true
  error.value = ''
  try {
    const res = await fetch('/api/descargas')
    if (!res.ok) throw new Error('No se pudo consultar los instaladores.')
    const datos = (await res.json()) as CatalogoDescargas
    catalogo.value = {
      windows: datos.windows ?? null,
      android: datos.android ?? null,
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar las descargas.'
  } finally {
    cargando.value = false
  }
}

onMounted(() => {
  void cargar()
})
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-6">
    <Encabezado
      titulo="Descargar app"
      descripcion="Instala iPaletitas en la PC de la caja o en el celular del mostrador."
    />

    <p v-if="cargando" class="text-sm text-slate-500">Buscando instaladores…</p>
    <p v-else-if="error" class="text-sm text-rose-600">{{ error }}</p>
    <p v-else-if="!hayAlgo" class="text-sm text-slate-500">
      Aún no hay instaladores publicados. Usa la app en el navegador mientras tanto.
    </p>

    <div class="grid gap-4 sm:grid-cols-2">
      <UiCard v-if="catalogo.windows" class="flex flex-col gap-4 p-5">
        <div class="flex items-start gap-3">
          <span class="grid size-11 place-items-center rounded-xl bg-blue-600/10 text-blue-700">
            <Monitor class="size-5" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <h3 class="text-base font-bold text-slate-900">Windows</h3>
            <p class="mt-0.5 text-sm text-slate-500">
              Instalador .exe<template v-if="catalogo.windows.bytes"> · {{ mb(catalogo.windows.bytes) }}</template>
            </p>
          </div>
        </div>
        <a
          class="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white no-underline hover:bg-blue-700"
          :href="catalogo.windows.url"
          :download="catalogo.windows.url.startsWith('/') ? catalogo.windows.archivo : undefined"
          rel="noopener"
        >
          <Download class="size-4" aria-hidden="true" />
          Descargar .exe
        </a>
      </UiCard>

      <UiCard v-if="catalogo.android" class="flex flex-col gap-4 p-5">
        <div class="flex items-start gap-3">
          <span class="grid size-11 place-items-center rounded-xl bg-emerald-600/10 text-emerald-700">
            <Smartphone class="size-5" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <h3 class="text-base font-bold text-slate-900">Android</h3>
            <p class="mt-0.5 text-sm text-slate-500">
              APK<template v-if="catalogo.android.bytes"> · {{ mb(catalogo.android.bytes) }}</template>
            </p>
          </div>
        </div>
        <a
          class="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white no-underline hover:bg-emerald-700"
          :href="catalogo.android.url"
          :download="catalogo.android.url.startsWith('/') ? catalogo.android.archivo : undefined"
          rel="noopener"
        >
          <Download class="size-4" aria-hidden="true" />
          Descargar .apk
        </a>
      </UiCard>
    </div>

    <p v-if="hayAlgo" class="text-sm leading-relaxed text-slate-500">
      En Android puede pedir permitir apps de origen desconocido. En Windows ejecuta el instalador y abre iPaletitas desde el
      menú Inicio.
    </p>
  </div>
</template>
