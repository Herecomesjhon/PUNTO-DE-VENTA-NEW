<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ArrowRight, Eye, EyeOff } from '@lucide/vue'
import PortadaAcceso from './acceso/PortadaAcceso.vue'
import SelectorConcepto from './acceso/SelectorConcepto.vue'
import IconoProducto from './icons/IconoProducto.vue'
import paliPulgar from '@/assets/Img/pali-pulgar.webp'
import { conceptoDe, errorGiroPropio, giroPropio } from '@/lib/conceptos-negocio'
import { precio } from '@/lib/formato'
import { ErrorApi, guardarToken, registrarApi } from '@/lib/api'
import { DIAS_GARANTIA } from '@/stores/catalogo'
import { cerrarSesionAdmin } from '@/stores/admin'

const nombre = ref('')
const email = ref('')
const password = ref('')
const showPassword = ref(false)
const error = ref('')
const cargando = ref(false)

const giro = ref('')
const eligiendo = ref(true)
const concepto = computed(() => conceptoDe(giro.value))
const titulo = ref<HTMLElement | null>(null)
const creandoPropio = ref(false)
const nombrePropio = ref('')
const errorPropio = ref('')
const listoParaSeguir = computed(() => (creandoPropio.value ? Boolean(nombrePropio.value.trim()) : Boolean(giro.value)))

function elegir(nombre: string) {
  creandoPropio.value = false
  giro.value = nombre
}

async function abrirPropio() {
  creandoPropio.value = true
  giro.value = ''
  errorPropio.value = ''
  await nextTick()
  document.getElementById('concepto-propio')?.focus()
}

function continuar() {
  if (creandoPropio.value) {
    errorPropio.value = errorGiroPropio(nombrePropio.value)
    if (errorPropio.value) {
      document.getElementById('concepto-propio')?.focus()
      return
    }
    const elegido = giroPropio(nombrePropio.value)
    if (conceptoDe(elegido)) creandoPropio.value = false
    void mostrarPaso(false, elegido)
    return
  }
  if (giro.value) void mostrarPaso(false)
}

async function mostrarPaso(elegir: boolean, elegido = giro.value) {
  giro.value = elegido
  error.value = ''
  eligiendo.value = elegir
  window.scrollTo({ top: 0, behavior: 'instant' })
  await nextTick()
  titulo.value?.focus({ preventScroll: true })
}

const togglePassword = () => {
  showPassword.value = !showPassword.value
}

const emit = defineEmits<{
  irLogin: []
  irHome: []
  pendienteVerificacion: [correo: string]
  ingresar: [correo: string, comoAdmin: boolean, nombre?: string]
}>()

const handleRegister = async () => {
  cargando.value = true
  error.value = ''
  const nombreLimpio = nombre.value.trim()
  if (nombreLimpio.length < 2) {
    error.value = 'Escribe tu nombre (al menos 2 letras).'
    cargando.value = false
    return
  }
  try {
    const r = await registrarApi(email.value, password.value, nombreLimpio, giro.value)
    cerrarSesionAdmin()
    if ('pendienteVerificacion' in r && r.pendienteVerificacion) {
      emit('pendienteVerificacion', r.correo)
      return
    }
    if ('token' in r && r.token) {
      guardarToken(r.token)
      emit('ingresar', r.usuario.correo, r.tipo === 'staff', r.usuario.nombre)
      return
    }
    error.value = 'Respuesta inesperada del servidor. Intenta de nuevo.'
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo crear la cuenta.'
  } finally {
    cargando.value = false
  }
}
</script>

<template>
  <div class="login-container">
    <PortadaAcceso
      frase="Tu negocio, en su propia línea."
      :mascota="paliPulgar"
      mascota-alt="Pali, la paleta de iPaletitas, con el pulgar arriba"
      @ir-home="emit('irHome')"
    />

    <main class="right-panel">
      <div v-if="eligiendo" key="concepto" class="form-wrapper paso-concepto">
        <h1 id="titulo-concepto" ref="titulo" class="title" tabindex="-1">¿Cuál es el concepto de tu negocio?</h1>
        <p class="subtitle">
          Antes de crear tu cuenta, elige el que más se parezca. Te preparamos 5 productos de ejemplo para empezar a
          vender.
        </p>

        <SelectorConcepto :model-value="giro" :propio="creandoPropio" @update:model-value="elegir" @propio="abrirPropio" />

        <form v-if="creandoPropio" class="vista-previa" novalidate @submit.prevent="continuar">
          <div class="input-group">
            <label for="concepto-propio">Nombre de tu concepto</label>
            <input
              id="concepto-propio"
              v-model="nombrePropio"
              type="text"
              maxlength="60"
              autocomplete="off"
              placeholder="Ej. Florería"
              aria-describedby="ayuda-propio"
              :aria-invalid="Boolean(errorPropio)"
              @input="errorPropio = ''"
            />
          </div>
          <p v-if="errorPropio" class="error-propio" role="alert">{{ errorPropio }}</p>
          <p id="ayuda-propio" aria-live="polite">
            {{
              conceptoDe(nombrePropio)
                ? `Coincide con ${conceptoDe(nombrePropio)!.nombre}, así que recibirás sus 5 productos de ejemplo.`
                : 'Empiezas con el catálogo vacío. En la sección Conceptos de tu panel creas tus categorías y más conceptos.'
            }}
          </p>
        </form>

        <div aria-live="polite">
          <section v-if="concepto && !creandoPropio" class="vista-previa" aria-labelledby="titulo-previa">
            <h2 id="titulo-previa">Tus productos iniciales</h2>
            <ul>
              <li v-for="p in concepto.productos" :key="p.nombre">
                <IconoProducto :icono="p.icono" :size="20" :animado="false" />
                <span class="previa-nombre">{{ p.nombre }}</span>
                <span class="previa-precio">{{ precio(p.precio) }}{{ p.porKilo ? ' / kg' : '' }}</span>
              </li>
            </ul>
            <p>Son de ejemplo. Después puedes editarlos, borrarlos o agregar los tuyos.</p>
          </section>
        </div>

        <div class="acciones-concepto">
          <button
            type="button"
            class="btn-primary ip-boton continuar"
            :disabled="!listoParaSeguir"
            @click="continuar"
          >
            {{ listoParaSeguir ? 'Continuar' : creandoPropio ? 'Escribe tu concepto' : 'Elige un concepto' }}
            <ArrowRight v-if="listoParaSeguir" class="size-5" aria-hidden="true" />
          </button>
        </div>

        <div class="links">
          <p class="link-register">
            ¿Ya tienes una cuenta? <a href="#" @click.prevent="emit('irLogin')">Inicia sesión</a>
          </p>
        </div>
      </div>

      <div v-else key="datos" class="form-wrapper">
        <h1 ref="titulo" class="title" tabindex="-1">Crea tu cuenta</h1>
        <p class="subtitle">
          Crear tu cuenta no cuesta nada. Al elegir tu plan lo pagas con tarjeta y tu primera semana es gratis: si en
          {{ DIAS_GARANTIA }} días no te convence, te devolvemos tu dinero.
        </p>

        <div class="giro-elegido">
          <p>
            Concepto: <strong>{{ giro }}</strong>
          </p>
          <button type="button" class="enlace-boton" :disabled="cargando" @click="mostrarPaso(true)">Cambiar</button>
        </div>

        <form class="login-form" @submit.prevent="handleRegister">
          <div class="input-group">
            <label for="nombre">Tu nombre</label>
            <input
              id="nombre"
              v-model="nombre"
              type="text"
              autocomplete="name"
              placeholder="Ej. María López"
              required
              minlength="2"
              maxlength="80"
              :disabled="cargando"
              @input="error = ''"
            />
          </div>

          <div class="input-group">
            <label for="email">Correo electrónico</label>
            <input
              id="email"
              v-model="email"
              type="email"
              autocomplete="email"
              inputmode="email"
              placeholder="ejemplo@correo.com"
              required
              :disabled="cargando"
              @input="error = ''"
            />
          </div>

          <div class="input-group">
            <label for="password">Contraseña</label>
            <div class="password-input-wrapper">
              <input
                id="password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="new-password"
                placeholder="Mín. 10 caracteres, letra y número"
                required
                minlength="8"
                :disabled="cargando"
              />
              <button
                type="button"
                class="btn-eye"
                :aria-label="showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                :aria-pressed="showPassword"
                @click="togglePassword"
              >
                <EyeOff v-if="showPassword" class="size-5" />
                <Eye v-else class="size-5" />
              </button>
            </div>
          </div>

          <p v-if="error" class="login-error" role="alert">
            {{ error }}
            <a href="#" @click.prevent="emit('irLogin')">Iniciar sesión</a>
          </p>

          <button type="submit" class="btn-primary ip-boton" :disabled="cargando">
            {{ cargando ? 'Creando…' : 'Crear cuenta' }}
          </button>
        </form>

        <div class="links">
          <p class="link-register">
            ¿Ya tienes una cuenta? <a href="#" @click.prevent="$emit('irLogin')">Inicia sesión</a>
          </p>
        </div>
      </div>
    </main>
  </div>
</template>

<style src="../assets/Login.css"></style>

<style scoped>
/* Arriba fijo: al abrirse la vista previa las opciones no saltan. */
.login-container .paso-concepto {
  align-self: flex-start;
  max-width: 38rem;
}

@media (min-width: 851px) {
  .login-container .paso-concepto {
    margin-top: max(1.5rem, calc((100svh - 64rem) / 2));
  }
}

.paso-concepto .subtitle {
  margin-bottom: 1.5rem;
}

.title[tabindex='-1']:focus {
  outline: none;
}

.vista-previa {
  margin-top: 1.25rem;
  padding: 1rem 1.15rem;
  border-radius: 0.75rem;
  background: var(--hoja);
  color: var(--tinta);
}

.vista-previa h2 {
  margin: 0 0 0.5rem;
  font-size: 1rem;
  font-weight: 700;
}

.vista-previa ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.vista-previa li {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.45rem 0;
  font-size: 0.9375rem;
}

.vista-previa li + li {
  border-top: 1px solid var(--linea);
}

.previa-nombre {
  flex: 1;
  min-width: 0;
}

.previa-precio {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.vista-previa p {
  margin: 0.5rem 0 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

/* Sin caja propia para que Continuar pueda quedarse pegado abajo mientras se recorre la lista. */
.acciones-concepto {
  display: contents;
}

.login-container .continuar {
  position: sticky;
  bottom: max(0.75rem, env(safe-area-inset-bottom));
  z-index: 1;
  width: 100%;
  margin-top: 1.5rem;
  margin-bottom: 1.25rem;
}

#concepto-propio {
  scroll-margin-bottom: 7rem;
}

.vista-previa .error-propio {
  color: #b91c1c;
  font-weight: 600;
}

html.oscuro .vista-previa .error-propio {
  color: #fca5a5;
}

.login-container .continuar:disabled {
  background: var(--papel-2);
  color: var(--tinta-2);
  opacity: 1;
}

.btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.enlace-boton {
  min-height: 2.75rem;
  padding: 0.5rem 0.25rem;
  border: 0;
  background: none;
  color: var(--marca-700);
  font: inherit;
  font-size: 0.9375rem;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.enlace-boton:focus-visible {
  outline: 3px solid var(--marca-400);
  outline-offset: 2px;
  border-radius: 0.375rem;
}

html.oscuro .enlace-boton {
  color: var(--marca-300);
}

html.oscuro .vista-previa :deep(.icono-producto) {
  color: var(--marca-300);
}

.giro-elegido {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0 1rem;
  margin: -0.75rem 0 1.5rem;
  padding: 0.25rem 1rem;
  border-radius: 0.625rem;
  background: var(--hoja);
  color: var(--tinta-2);
}

.giro-elegido p {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}

.giro-elegido strong {
  color: var(--tinta);
}

.login-error {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 0.625rem;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 0.9375rem;
}

.login-error a {
  color: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
