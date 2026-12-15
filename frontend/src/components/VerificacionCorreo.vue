<script setup lang="ts">
import { ref } from 'vue'
import PortadaAcceso from './acceso/PortadaAcceso.vue'
import paliPensando from '@/assets/Img/pali-pensando.webp'
import { ErrorApi, guardarToken, reenviarCodigoApi, verificarCorreoApi } from '@/lib/api'
import { cerrarSesionAdmin } from '@/stores/admin'
import { iniciarSesion, sincronizarDesdeApi } from '@/stores/negocio'

const props = defineProps<{ correo: string }>()

const emit = defineEmits<{
  verificado: [correo: string]
  irLogin: []
  irHome: []
}>()

const codigo = ref('')
const error = ref('')
const aviso = ref('')
const cargando = ref(false)
const reenviando = ref(false)

async function verificar() {
  error.value = ''
  aviso.value = ''
  const digits = codigo.value.replace(/\D/g, '')
  if (digits.length !== 6) {
    error.value = 'Escribe el código de 6 dígitos.'
    return
  }
  cargando.value = true
  try {
    const sesion = await verificarCorreoApi(props.correo, digits)
    cerrarSesionAdmin()
    guardarToken(sesion.token)
    iniciarSesion(sesion.usuario.correo, sesion.usuario.nombre)
    try {
      await sincronizarDesdeApi()
    } catch {
      /* local basta */
    }
    emit('verificado', sesion.usuario.correo)
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo verificar.'
  } finally {
    cargando.value = false
  }
}

async function reenviar() {
  reenviando.value = true
  error.value = ''
  aviso.value = ''
  try {
    const r = await reenviarCodigoApi(props.correo)
    aviso.value = r.mensaje
  } catch (e) {
    error.value = e instanceof ErrorApi ? e.message : 'No se pudo reenviar.'
  } finally {
    reenviando.value = false
  }
}
</script>

<template>
  <div class="login-container">
    <PortadaAcceso
      frase="Un código, y tu cuenta queda lista."
      :mascota="paliPensando"
      mascota-alt="Pali pensando"
      @ir-home="emit('irHome')"
    />

    <main class="right-panel">
      <div class="form-wrapper">
        <h1 class="title">Verifica tu correo</h1>
        <p class="subtitle">
          Enviamos un código de 6 dígitos a <strong>{{ correo }}</strong>. Escríbelo para activar tu cuenta.
        </p>

        <form class="login-form" @submit.prevent="verificar">
          <div class="input-group">
            <label for="codigo">Código</label>
            <input
              id="codigo"
              v-model="codigo"
              type="text"
              inputmode="numeric"
              pattern="[0-9]*"
              maxlength="6"
              autocomplete="one-time-code"
              placeholder="000000"
              class="codigo"
              required
              :disabled="cargando"
              @input="error = ''"
            />
          </div>

          <p v-if="error" class="error-message" role="alert">{{ error }}</p>
          <p v-if="aviso" class="aviso" role="status">{{ aviso }}</p>

          <button type="submit" class="login-button" :disabled="cargando">
            {{ cargando ? 'Verificando…' : 'Verificar y continuar' }}
          </button>
        </form>

        <p class="footer-text">
          <button type="button" class="linkish" :disabled="reenviando" @click="reenviar">
            {{ reenviando ? 'Reenviando…' : 'Reenviar código' }}
          </button>
          ·
          <button type="button" class="linkish" @click="emit('irLogin')">Volver al inicio de sesión</button>
        </p>
      </div>
    </main>
  </div>
</template>

<style scoped>
@import '@/assets/Login.css';

.codigo {
  letter-spacing: 0.35em;
  font-family: ui-monospace, monospace;
  font-size: 1.25rem !important;
  font-weight: 700;
  text-align: center;
}

.aviso {
  margin: 0.5rem 0 0;
  color: #047857;
  font-size: 0.9rem;
  font-weight: 600;
}

.linkish {
  border: 0;
  background: transparent;
  padding: 0;
  color: inherit;
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;
}

.linkish:disabled {
  opacity: 0.6;
  cursor: wait;
}
</style>
