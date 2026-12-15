# Pagos con Mercado Pago (suscripciones)

Primer cobro al contratar y **renovaciones automáticas** vía suscripción (preapproval) de Mercado Pago. Stripe quedó retirado.

## Sin claves (modo demo)

Si `MP_ACCESS_TOKEN` no está en el backend, Activación usa el formulario local con el aviso **Modo demo: no se cobra de verdad**.

## Configurar modo prueba

1. Cuenta en [Mercado Pago Developers](https://www.mercadopago.com.mx/developers) → Tu integración → Credenciales de prueba.
2. Copia el **Access Token** de prueba (`TEST-…`).
3. Completa la verificación de datos del vendedor (requerida en México para suscripciones).
4. En Render / `.env.local`:

```env
MP_ACCESS_TOKEN=TEST-tu_token
FRONTEND_URL=https://ipaletitas-2gym.onrender.com
```

5. Aplica en Neon la migración `database/018_mercadopago.sql` (también se crea sola al primer checkout).
6. Reinicia. Debe verse `Pagos: Mercado Pago activo`.

## Flujo (contratación)

1. Registro → plan → Activación → **Pagar con Mercado Pago**.
2. Checkout de suscripción (MXN, mensual o anual = cada 12 meses).
3. Vuelves a `/?pago=ok` → `POST /api/pagos/confirmar` activa la licencia, guarda `mp_preapproval_id` e inserta el cobro.

Cupones (`PALETA10`, `BIENVENIDA15`) se aplican al monto enviado a Mercado Pago.

## Renovaciones

- Mercado Pago cobra según la frecuencia de la suscripción.
- Webhook `POST /api/pagos/webhook` (tópicos `subscription_preapproval`, `subscription_authorized_payment`, `payment`) actualiza `vence` / `cobros` / suspensión.
- En **Mi licencia**: **Administrar pago** abre el `init_point` de la suscripción; **Sincronizar con Mercado Pago** alinea el estado.

### Webhook en producción

En [Tus integraciones](https://www.mercadopago.com.mx/developers/panel/app) → Webhooks:

- URL: `https://ipaletitas-2gym.onrender.com/api/pagos/webhook`
- Tópicos: Planes y suscripciones + Pagos

## API

| Ruta | Auth | Descripción |
|------|------|-------------|
| `GET /api/pagos/estado` | no | `{ mercadoPago: boolean }` |
| `POST /api/pagos/checkout` | JWT | Crea preapproval `pending` + `init_point` |
| `POST /api/pagos/confirmar` | JWT | Activa licencia si la suscripción está `authorized` |
| `POST /api/pagos/portal` | JWT | URL para administrar el medio de pago |
| `POST /api/pagos/sincronizar` | JWT | Alinea licencia con el preapproval |
| `POST /api/pagos/webhook` | MP | Renovaciones / cambios de estado |

## Producción

- Access Token **de producción** solo cuando cobres de verdad.
- `FRONTEND_URL` = dominio HTTPS público (Mercado Pago exige HTTPS en `back_url`).
- Webhooks apuntando a tu URL pública.
