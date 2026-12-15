<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Download, Monitor, Smartphone, Tablet } from '@lucide/vue'
import UiButton from './ui/Button.vue'
import {
  alCambiarInstalacion,
  esAppInstalada,
  esIos,
  pedirInstalacion,
  puedeInstalarNativo,
} from '@/lib/app'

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

const instalada = ref(esAppInstalada())
const disponible = ref(puedeInstalarNativo())
const instalando = ref(false)
const ios = ref(false)
const catalogo = ref<CatalogoDescargas>({ windows: null, android: null })
const cargandoDescargas = ref(true)
let dejarDeEscuchar: (() => void) | undefined

const hayNativos = computed(() => Boolean(catalogo.value.windows || catalogo.value.android))

function mb(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function cargarDescargas() {
  cargandoDescargas.value = true
  try {
    const res = await fetch('/api/descargas')
    if (!res.ok) return
    const datos = (await res.json()) as CatalogoDescargas
    catalogo.value = {
      windows: datos.windows ?? null,
      android: datos.android ?? null,
    }
  } catch {
    /* sin instaladores publicados */
  } finally {
    cargandoDescargas.value = false
  }
}

onMounted(() => {
  ios.value = esIos()
  instalada.value = esAppInstalada()
  dejarDeEscuchar = alCambiarInstalacion((ok) => {
    disponible.value = ok
    instalada.value = esAppInstalada()
  })
  void cargarDescargas()
})

onBeforeUnmount(() => dejarDeEscuchar?.())

async function instalar() {
  instalando.value = true
  try {
    await pedirInstalacion()
    instalada.value = esAppInstalada()
  } finally {
    instalando.value = false
  }
}
</script>

<template>
  <section id="descargar" class="instalar" aria-labelledby="titulo-descargar">
    <div class="instalar-texto">
      <p class="instalar-ojo">Aplicación</p>
      <h2 id="titulo-descargar" class="font-display" data-revela>Instálala en tu caja, tablet o celular</h2>
      <p data-revela style="--i: 1">
        iPaletitas no es una página para navegar: es la app de tu mostrador. Descarga el instalador de Windows o Android,
        o instálala desde el navegador como aplicación.
      </p>

      <ul class="instalar-dispositivos" data-revela style="--i: 2">
        <li>
          <Monitor class="size-5" aria-hidden="true" />
          <span><strong>Windows</strong> — instalador .exe para la caja o la oficina.</span>
        </li>
        <li>
          <Smartphone class="size-5" aria-hidden="true" />
          <span><strong>Android</strong> — APK para el celular o la tableta del mostrador.</span>
        </li>
        <li>
          <Tablet class="size-5" aria-hidden="true" />
          <span><strong>Navegador</strong> — PWA en Chrome/Edge; en iPhone: Compartir → Añadir a pantalla de inicio.</span>
        </li>
      </ul>

      <div class="instalar-nativos" data-revela style="--i: 3">
        <p class="instalar-nativos-titulo">Descargar instalador</p>
        <div class="instalar-botones">
          <a
            v-if="catalogo.windows"
            class="instalar-enlace"
            :href="catalogo.windows.url"
            download
          >
            <Monitor class="size-5" aria-hidden="true" />
            <span class="instalar-enlace-texto">
              <strong>Windows (.exe)</strong>
              <small>{{ mb(catalogo.windows.bytes) }}</small>
            </span>
            <Download class="size-4 opacity-70" aria-hidden="true" />
          </a>
          <span v-else class="instalar-faltante" :aria-busy="cargandoDescargas">
            <Monitor class="size-5" aria-hidden="true" />
            <span>{{ cargandoDescargas ? 'Buscando .exe…' : 'Windows (.exe) próximamente' }}</span>
          </span>

          <a
            v-if="catalogo.android"
            class="instalar-enlace"
            :href="catalogo.android.url"
            download
          >
            <Smartphone class="size-5" aria-hidden="true" />
            <span class="instalar-enlace-texto">
              <strong>Android (.apk)</strong>
              <small>{{ mb(catalogo.android.bytes) }}</small>
            </span>
            <Download class="size-4 opacity-70" aria-hidden="true" />
          </a>
          <span v-else class="instalar-faltante" :aria-busy="cargandoDescargas">
            <Smartphone class="size-5" aria-hidden="true" />
            <span>{{ cargandoDescargas ? 'Buscando .apk…' : 'Android (.apk) próximamente' }}</span>
          </span>
        </div>
        <p v-if="hayNativos" class="instalar-ayuda">
          En Android puede pedir “permitir instalar apps de origen desconocido”. El .exe de Windows no requiere tienda.
        </p>
      </div>

      <div class="instalar-accion" data-revela style="--i: 4">
        <p class="instalar-nativos-titulo">O instala desde el navegador</p>
        <p v-if="instalada" class="instalar-ok" role="status">
          Ya la tienes instalada. Ábrela desde tu menú de aplicaciones o la pantalla de inicio.
        </p>
        <template v-else-if="disponible">
          <UiButton size="lg" :disabled="instalando" @click="instalar">
            <Download class="size-5" aria-hidden="true" />
            {{ instalando ? 'Instalando…' : 'Instalar aplicación' }}
          </UiButton>
          <p class="instalar-ayuda">Se descarga en este dispositivo y queda en tu lista de apps.</p>
        </template>
        <template v-else-if="ios">
          <p class="instalar-pasos">
            En iPhone o iPad: toca <strong>Compartir</strong> → <strong>Añadir a pantalla de inicio</strong> → Añadir.
          </p>
        </template>
        <template v-else>
          <p class="instalar-pasos">
            En Chrome o Edge: menú <strong>⋮</strong> → <strong>Instalar iPaletitas</strong> (o el ícono ⊕ en la barra de
            dirección). En Android también puedes usar “Añadir a la pantalla de inicio”.
          </p>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.instalar {
  margin: 0 auto;
  max-width: 52rem;
  padding: 4rem 1.25rem 5rem;
}

.instalar-ojo {
  margin: 0 0 0.5rem;
  font-size: 0.875rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--linea-negocio, #295bdc) 85%, #5c544a);
}

.instalar h2 {
  margin: 0 0 0.75rem;
  font-size: clamp(1.5rem, 4vw, 2rem);
  font-weight: 600;
  letter-spacing: -0.02em;
  color: #1d1a16;
}

.instalar > .instalar-texto > p {
  margin: 0 0 1.5rem;
  max-width: 42rem;
  line-height: 1.55;
  color: #5c544a;
}

.instalar-dispositivos {
  margin: 0 0 1.75rem;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.85rem;
}

.instalar-dispositivos li {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.85rem 1rem;
  border-radius: 12px;
  background: color-mix(in srgb, var(--linea-negocio, #295bdc) 6%, #faf8f4);
  color: #463f37;
  font-size: 0.95rem;
  line-height: 1.45;
}

.instalar-dispositivos li :deep(svg) {
  flex-shrink: 0;
  margin-top: 0.15rem;
  color: var(--linea-negocio, #295bdc);
}

.instalar-nativos {
  margin: 0 0 1.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.instalar-nativos-titulo {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #786f63;
}

.instalar-botones {
  display: grid;
  gap: 0.75rem;
}

@media (min-width: 560px) {
  .instalar-botones {
    grid-template-columns: 1fr 1fr;
  }
}

.instalar-enlace {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.95rem 1.1rem;
  border-radius: 12px;
  background: #1d4ed8;
  color: #fff;
  text-decoration: none;
  font-size: 0.95rem;
  transition: background 0.15s ease, transform 0.15s ease;
}

.instalar-enlace:hover {
  background: #1e40af;
}

.instalar-enlace:active {
  transform: translateY(1px);
}

.instalar-enlace-texto {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.instalar-enlace-texto strong {
  font-weight: 700;
}

.instalar-enlace-texto small {
  font-size: 0.78rem;
  opacity: 0.85;
}

.instalar-faltante {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.95rem 1.1rem;
  border-radius: 12px;
  border: 1px dashed color-mix(in srgb, var(--linea-negocio, #295bdc) 35%, #cfc7bb);
  color: #786f63;
  font-size: 0.92rem;
  background: color-mix(in srgb, var(--linea-negocio, #295bdc) 4%, #faf8f4);
}

.instalar-accion {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.65rem;
}

.instalar-ayuda,
.instalar-pasos,
.instalar-ok {
  margin: 0;
  max-width: 36rem;
  font-size: 0.9rem;
  line-height: 1.45;
  color: #786f63;
}

.instalar-ok {
  font-weight: 600;
  color: #047857;
}

html.oscuro .instalar h2 {
  color: #f3f0ea;
}

html.oscuro .instalar > .instalar-texto > p,
html.oscuro .instalar-dispositivos li {
  color: #d4cdc1;
}

html.oscuro .instalar-dispositivos li {
  background: color-mix(in srgb, var(--linea-negocio, #295bdc) 18%, #1e1b17);
}

html.oscuro .instalar-nativos-titulo,
html.oscuro .instalar-ayuda,
html.oscuro .instalar-pasos,
html.oscuro .instalar-faltante {
  color: #a59d90;
}

html.oscuro .instalar-faltante {
  background: color-mix(in srgb, var(--linea-negocio, #295bdc) 14%, #1e1b17);
  border-color: color-mix(in srgb, var(--linea-negocio, #295bdc) 40%, #3a342c);
}

html.oscuro .instalar-ok {
  color: #6ee7b7;
}
</style>
