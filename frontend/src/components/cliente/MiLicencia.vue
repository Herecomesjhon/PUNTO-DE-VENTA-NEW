<script setup lang="ts">
import { computed, ref } from 'vue'
import { Briefcase, CalendarDays, Check, Clock, Copy, CreditCard, Gift, Mail, Phone, ShieldCheck } from '@lucide/vue'
import PaletaIcon from '../icons/PaletaIcon.vue'
import LogoTarjeta from '../pago/LogoTarjeta.vue'
import ModalTarjeta from '../pago/ModalTarjeta.vue'
import UiBadge from '../ui/Badge.vue'
import UiButton from '../ui/Button.vue'
import UiCard from '../ui/Card.vue'
import UiModal from '../ui/Modal.vue'
import Encabezado from '../ui/Encabezado.vue'
import {
  CORREO_PAGOS,
  DIAS_COBRO,
  DIAS_PRUEBA,
  aplicarSnapshot,
  canjearCodigoRegalo,
  diasRestantes,
  enPrueba,
  estado,
  limiteDe,
  planActual,
  plazoDeCobro,
  precioPlan,
  puede,
  semanaGratis,
  tieneServicio,
  uso,
  type Limite,
} from '@/stores/negocio'
import { cargoDevolvible, devolverSemanaGratis } from '@/stores/admin'
import { ErrorApi, guardarWhatsappApi, portalPagosApi, sincronizarPagosApi } from '@/lib/api'
import { dinero, fecha, precio } from '@/lib/formato'
import { textoTarjeta } from '@/lib/tarjeta'
import { copiarTexto } from '@/lib/utils'

defineEmits(['cambiarPlan'])

const cambiandoTarjeta = ref(false)
const confirmandoDevolucion = ref(false)
const aviso = ref('')
const abriendoPortal = ref(false)
const devolvible = computed(() => (confirmandoDevolucion.value ? cargoDevolvible() : null))

async function abrirPortalStripe() {
  abriendoPortal.value = true
  aviso.value = ''
  try {
    const { url } = await portalPagosApi()
    window.location.href = url
  } catch (e) {
    // Sin customer de Stripe: fallback al modal local / mensaje.
    if (e instanceof ErrorApi && e.codigo === 400) {
      cambiandoTarjeta.value = true
    } else {
      aviso.value = e instanceof ErrorApi ? e.message : 'No se pudo abrir el portal de pagos.'
    }
    abriendoPortal.value = false
  }
}

async function sincronizarSuscripcion() {
  try {
    aplicarSnapshot(await sincronizarPagosApi())
    aviso.value = 'Suscripción sincronizada con Stripe.'
  } catch (e) {
    aviso.value = e instanceof ErrorApi ? e.message : 'No se pudo sincronizar.'
  }
}

function pedirDevolucion() {
  devolverSemanaGratis()
  confirmandoDevolucion.value = false
}

const copiado = ref(false)
const administra = computed(() => puede('licencia.editar'))
const codigoRegalo = ref('')
const canjeando = ref(false)
const avisoRegalo = ref('')
const clave = computed(() => {
  const real = estado.licencia?.clave ?? ''
  return administra.value ? real : real.replace(/[A-Z0-9](?=.{4})/gi, '•')
})

async function canjearRegalo() {
  if (!administra.value) return
  const codigo = codigoRegalo.value.trim()
  if (!codigo) {
    avisoRegalo.value = 'Escribe el código de regalo.'
    return
  }
  canjeando.value = true
  avisoRegalo.value = ''
  try {
    await canjearCodigoRegalo({ codigo })
    codigoRegalo.value = ''
    avisoRegalo.value = 'Código canjeado. Tu licencia quedó en prueba gratis.'
  } catch (e) {
    avisoRegalo.value = e instanceof ErrorApi ? e.message : 'No se pudo canjear el código.'
  } finally {
    canjeando.value = false
  }
}

const whatsappOk = computed(() => tieneServicio('whatsapp_enlace'))
const whatsappAuto = computed(() => tieneServicio('whatsapp_auto'))
const waAvisos = ref(Boolean(estado.licencia?.whatsappAvisos))
const waNumero = ref(estado.licencia?.whatsappNumero || estado.licencia?.telefono || '')
const guardandoWa = ref(false)

async function guardarWhatsapp() {
  if (!administra.value || !whatsappOk.value) return
  guardandoWa.value = true
  aviso.value = ''
  try {
    aplicarSnapshot(await guardarWhatsappApi({ avisos: waAvisos.value, numero: waNumero.value }))
    aviso.value = 'Preferencias de WhatsApp guardadas.'
  } catch (e) {
    aviso.value = e instanceof ErrorApi ? e.message : 'No se pudo guardar WhatsApp.'
  } finally {
    guardandoWa.value = false
  }
}

const usos = computed(() =>
  (['sucursales', 'usuarios', 'productos'] as Limite[]).map((limite) => {
    const maximo = limiteDe(limite)
    const usados = uso(limite)
    return {
      limite,
      usados,
      texto: maximo === Infinity ? 'Sin límite' : `${usados} de ${maximo.toLocaleString('es-MX')}`,
      porcentaje: maximo === Infinity ? 8 : Math.min(100, (usados / maximo) * 100),
    }
  }),
)

const detalles = computed(() => {
  const licencia = estado.licencia
  if (!licencia || !planActual.value) return []
  return [
    { etiqueta: 'Inicio', valor: fecha(licencia.inicio) },
    {
      etiqueta: plazoDeCobro.value
        ? enPrueba.value ? 'Terminó la prueba' : 'Venció'
        : enPrueba.value ? 'Fin de la prueba' : 'Próxima renovación',
      valor: fecha(licencia.vence),
    },
    { etiqueta: 'Facturación', valor: licencia.ciclo === 'anual' ? 'Anual' : 'Mensual' },
    {
      etiqueta: enPrueba.value ? 'Después de la prueba' : 'Precio',
      valor: `${precio(precioPlan(planActual.value, licencia.ciclo))} / ${licencia.ciclo === 'anual' ? 'año' : 'mes'}`,
    },
  ]
})

async function copiar() {
  if (!estado.licencia) return
  await copiarTexto(estado.licencia.clave)
  copiado.value = true
  setTimeout(() => (copiado.value = false), 2000)
}
</script>

<template>
  <div>
    <Encabezado titulo="Mi licencia" descripcion="Consulta tu plan, tu clave de activación y cuánto estás usando.">
      <UiButton v-if="administra" @click="$emit('cambiarPlan')">Cambiar de plan</UiButton>
    </Encabezado>

    <div class="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div class="space-y-6">
        <section class="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
          <div class="flex items-start justify-between gap-4">
            <div class="min-w-0">
              <UiBadge variant="outline">
                <template v-if="plazoDeCobro"><Clock class="size-3.5" /> Pago pendiente</template>
                <template v-else>
                  <ShieldCheck class="size-3.5" />
                  {{ enPrueba ? 'Prueba gratis activa' : semanaGratis ? 'Semana gratis' : 'Suscripción activa' }}
                </template>
              </UiBadge>
              <h2 class="mt-4 font-display text-4xl font-semibold tracking-tight">Plan {{ planActual?.nombre }}</h2>
              <p class="mt-1 text-slate-300">{{ planActual?.lema }}</p>
            </div>
            <PaletaIcon variant="gold" :size="64" class="shrink-0" />
          </div>

          <div class="mt-8">
            <p class="text-sm font-semibold text-slate-300">Clave de licencia</p>
            <div class="mt-2 flex flex-wrap items-center gap-3 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
              <code class="min-w-0 flex-1 font-mono text-lg tracking-widest break-all text-blue-200">{{ clave }}</code>
              <UiButton
                v-if="administra"
                variant="outline"
                size="sm"
                class="bg-white/10 text-white ring-white/20 hover:bg-white/15 hover:ring-white/30"
                @click="copiar"
              >
                <component :is="copiado ? Check : Copy" class="size-4" />
                {{ copiado ? 'Copiada' : 'Copiar' }}
              </UiButton>
            </div>
          </div>

          <div v-if="plazoDeCobro" class="mt-6">
            <div class="flex justify-between gap-3 text-sm">
              <span class="text-slate-300">Días para pagar antes de la suspensión</span>
              <strong class="tabular-nums">{{ plazoDeCobro.dias }} de {{ DIAS_COBRO }}</strong>
            </div>
            <div class="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div class="h-full rounded-full bg-orange-400" :style="{ width: `${(plazoDeCobro.dias / DIAS_COBRO) * 100}%` }" />
            </div>
          </div>
          <div v-else-if="enPrueba" class="mt-6">
            <div class="flex justify-between gap-3 text-sm">
              <span class="text-slate-300">Días de prueba restantes</span>
              <strong class="tabular-nums">{{ diasRestantes }} de {{ DIAS_PRUEBA }}</strong>
            </div>
            <div class="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div class="h-full rounded-full bg-blue-400" :style="{ width: `${(diasRestantes / DIAS_PRUEBA) * 100}%` }" />
            </div>
          </div>

          <dl class="mt-8 grid grid-cols-2 gap-4">
            <div v-for="d in detalles" :key="d.etiqueta">
              <dt class="text-xs text-slate-300">{{ d.etiqueta }}</dt>
              <dd class="m-0 mt-1 font-semibold tabular-nums">{{ d.valor }}</dd>
            </div>
          </dl>
        </section>

        <UiCard class="bg-white p-6">
          <h3 class="font-display text-lg font-semibold">Uso de tu licencia</h3>
          <div class="mt-5 space-y-5">
            <div v-for="u in usos" :key="u.limite">
              <div class="flex justify-between text-sm">
                <span class="font-semibold capitalize">{{ u.limite }}</span>
                <span class="text-slate-500 tabular-nums">{{ u.texto }}</span>
              </div>
              <div class="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  :class="['h-full rounded-full', u.porcentaje >= 100 ? 'bg-rose-600' : u.porcentaje >= 80 ? 'bg-orange-500' : 'bg-blue-600']"
                  :style="{ width: `${u.porcentaje}%` }"
                />
              </div>
            </div>
          </div>
        </UiCard>
      </div>

      <div class="space-y-6">
        <UiCard v-if="administra" class="bg-white p-6">
          <h3 class="font-display text-lg font-semibold flex items-center gap-2">
            <Gift class="size-5 text-blue-600" aria-hidden="true" />
            Código de regalo
          </h3>
          <p class="mt-2 text-sm text-slate-500">
            Si iPaletitas te regaló un código, escríbelo aquí para activar o extender una prueba gratis.
          </p>
          <div class="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              v-model="codigoRegalo"
              type="text"
              class="ip-input font-mono uppercase tracking-wide"
              placeholder="REGALO-XXXX-XXXX"
              autocomplete="off"
              spellcheck="false"
            />
            <UiButton :disabled="canjeando" @click="canjearRegalo">
              {{ canjeando ? 'Canjeando…' : 'Canjear' }}
            </UiButton>
          </div>
          <p
            v-if="avisoRegalo"
            class="mt-3 text-sm font-semibold"
            :class="avisoRegalo.includes('canjeado') ? 'text-emerald-700' : 'text-rose-600'"
          >
            {{ avisoRegalo }}
          </p>
        </UiCard>

        <UiCard class="bg-white p-6">
          <h3 class="font-display text-lg font-semibold">Datos del negocio</h3>
          <ul class="mt-5 list-none space-y-4 p-0 text-sm">
            <li class="flex items-center gap-3">
              <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Briefcase class="size-4" /></span>
              <div class="min-w-0">
                <p class="font-semibold [overflow-wrap:anywhere]">{{ estado.licencia?.negocio }}</p>
                <p class="text-xs text-slate-500">{{ estado.licencia?.giro }}</p>
              </div>
            </li>
            <li class="flex items-center gap-3">
              <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Mail class="size-4" /></span>
              <div class="min-w-0">
                <p class="font-semibold [overflow-wrap:anywhere]">{{ estado.sesion?.correo }}</p>
                <p class="text-xs text-slate-500">Titular de la cuenta</p>
              </div>
            </li>
            <li class="flex items-center gap-3">
              <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Phone class="size-4" /></span>
              <div class="min-w-0">
                <p class="font-semibold [overflow-wrap:anywhere]">{{ estado.licencia?.telefono || 'Sin teléfono' }}</p>
                <p class="text-xs text-slate-500">Contacto</p>
              </div>
            </li>
            <li class="flex items-center gap-3">
              <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><CalendarDays class="size-4" /></span>
              <div class="min-w-0">
                <p class="font-semibold [overflow-wrap:anywhere]">{{ estado.licencia ? fecha(estado.licencia.inicio) : '' }}</p>
                <p class="text-xs text-slate-500">Cliente desde</p>
              </div>
            </li>
          </ul>
        </UiCard>

        <UiCard v-if="whatsappOk" class="bg-white p-6">
          <h3 class="font-display text-lg font-semibold">Avisos por WhatsApp</h3>
          <p class="mt-2 text-sm text-slate-500">
            Desde Inicio puedes mandar el resumen de alertas al dueño.
            <template v-if="whatsappAuto"> Con API configurada en el servidor, el envío puede ser automático.</template>
            <template v-else> En Doble se abre el chat (enlace); el envío automático entra en Doble Especial.</template>
          </p>
          <label class="mt-4 flex cursor-pointer items-center justify-between gap-3">
            <span class="text-sm font-semibold">Activar avisos</span>
            <input v-model="waAvisos" type="checkbox" class="interruptor" :disabled="!administra" />
          </label>
          <div class="mt-4">
            <label class="ip-label" for="wa-num">Número de WhatsApp</label>
            <input
              id="wa-num"
              v-model="waNumero"
              type="tel"
              class="ip-input"
              placeholder="10 dígitos o con 52"
              :disabled="!administra"
            />
          </div>
          <UiButton
            v-if="administra"
            class="mt-4"
            size="sm"
            :disabled="guardandoWa"
            @click="guardarWhatsapp"
          >
            {{ guardandoWa ? 'Guardando…' : 'Guardar WhatsApp' }}
          </UiButton>
        </UiCard>

        <UiCard class="bg-white p-6">
          <h3 class="font-display text-lg font-semibold">Tu plan incluye</h3>
          <ul class="mt-4 list-none space-y-3 p-0">
            <li v-for="item in planActual?.incluye" :key="item" class="flex items-start gap-3 text-sm text-slate-600">
              <span class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-600">
                <Check class="size-3.5" />
              </span>
              {{ item }}
            </li>
          </ul>
        </UiCard>

        <UiCard class="bg-white p-6">
          <h3 class="font-display text-lg font-semibold">Forma de pago</h3>
          <div class="mt-4 flex items-center gap-3">
            <LogoTarjeta
              v-if="estado.licencia?.tarjeta && estado.licencia.tarjeta.marca !== 'Tarjeta'"
              :marca="estado.licencia.tarjeta.marca"
              :ancho="42"
              aria-hidden="true"
            />
            <span v-else class="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
              <CreditCard class="size-4" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="font-semibold">
                {{ estado.licencia?.tarjeta ? textoTarjeta(estado.licencia.tarjeta) : 'Sin tarjeta registrada' }}
              </p>
              <p v-if="estado.licencia?.tarjeta?.vence" class="text-xs text-slate-500">Vence {{ estado.licencia.tarjeta.vence }}</p>
              <p v-else-if="estado.licencia?.tarjeta" class="text-xs text-slate-500">Las renovaciones se cobran ahí solas</p>
            </div>
            <UiButton
              v-if="administra"
              variant="outline"
              size="sm"
              :disabled="abriendoPortal"
              @click="abrirPortalStripe"
            >
              {{ abriendoPortal ? 'Abriendo…' : plazoDeCobro ? 'Pagar / cambiar tarjeta' : 'Administrar pago' }}
            </UiButton>
          </div>
          <p class="mt-4 mb-0 text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">
            <template v-if="estado.licencia?.tarjeta">
              Las renovaciones las cobra Stripe solo a esta tarjeta. Desde el portal puedes cambiarla o cancelar. Si un
              cobro falla, tienes {{ DIAS_COBRO }} días de gracia; también puedes pagar por transferencia ({{ CORREO_PAGOS }}).
            </template>
            <template v-else>
              Contrata con tarjeta (Stripe) para renovaciones automáticas, o paga por transferencia y manda tu comprobante a
              {{ CORREO_PAGOS }}.
            </template>
          </p>
          <UiButton v-if="administra" variant="ghost" size="sm" class="mt-3" @click="sincronizarSuscripcion">
            Sincronizar con Stripe
          </UiButton>
          <p v-if="aviso" class="mt-4 mb-0 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{{ aviso }}</p>
        </UiCard>

        <UiCard v-if="semanaGratis && administra" class="garantia p-6">
          <h3 class="flex items-center gap-2 font-display text-lg font-semibold">
            <ShieldCheck class="size-5" aria-hidden="true" />
            Semana gratis
          </h3>
          <p class="mt-3 mb-0 text-sm leading-6">
            Si el servicio no te convence, hasta el <strong>{{ fecha(semanaGratis.hasta) }}</strong>
            ({{ semanaGratis.dias === 1 ? 'queda 1 día' : `quedan ${semanaGratis.dias} días` }}) te devolvemos tu pago
            completo. Solo se puede usar una vez por cuenta.
          </p>
          <UiButton variant="outline" class="mt-4 w-full" @click="confirmandoDevolucion = true">Pedir devolución</UiButton>
        </UiCard>
      </div>
    </div>

    <ModalTarjeta
      v-if="cambiandoTarjeta"
      @cerrar="cambiandoTarjeta = false"
      @listo="(mensaje) => ((aviso = mensaje), (cambiandoTarjeta = false))"
    />

    <UiModal v-if="confirmandoDevolucion" titulo="Pedir devolución" @cerrar="confirmandoDevolucion = false">
      <p class="m-0 text-base leading-7 text-slate-600">
        Te devolvemos <strong class="text-slate-900">{{ devolvible ? dinero(devolvible.monto) : '' }}</strong>
        a tu {{ devolvible?.referencia ?? 'tarjeta' }} y tu suscripción termina hoy. Tus productos, ventas y sucursales
        se quedan guardados por si vuelves, pero ya no tendrás otra semana gratis.
      </p>
      <div class="mt-6 flex justify-end gap-3">
        <UiButton variant="outline" @click="confirmandoDevolucion = false">Seguir con mi plan</UiButton>
        <UiButton class="bg-rose-600 hover:bg-rose-700" @click="pedirDevolucion">Sí, devolver mi pago</UiButton>
      </div>
    </UiModal>
  </div>
</template>

<style scoped>
.garantia {
  background: #ecfdf5;
  color: #065f46;
}

html.oscuro .garantia {
  background: rgb(16 185 129 / 0.12);
  color: #a7f3d0;
}
</style>
