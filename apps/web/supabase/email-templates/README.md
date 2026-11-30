# Plantillas de correo de autenticación (Supabase)

Copia en el repositorio de las plantillas que están **pegadas en el panel de Supabase**
(Authentication → Emails → Templates). Supabase no las lee de aquí: si cambias una, hay que pegarla
también en el panel (y viceversa). Todas están en español e inglés en el mismo correo y con el enlace a
**nuestro propio dominio**.

| Archivo | Plantilla en Supabase | Asunto (Subject) | ¿Se usa hoy? |
|---|---|---|---|
| `reset-password.html` | Reset password | Restablece tu contraseña · Reset your password | Sí (olvidé mi contraseña y reenvío de acceso a profesores) |
| `invite-user.html` | Invite user | Te invitaron a Dialektoz · You've been invited to Dialektoz | Sí (invitar profesores). Es un **diseño propio del equipo** (solo en español, con el nombre del profesor); aquí está tal cual está en Supabase, con los enlaces ya cambiados a nuestro dominio |
| `change-email-address.html` | Change email address | Confirma tu nuevo correo · Confirm your new email | Sí (cambiar correo en Configuración) |
| `confirm-sign-up.html` | Confirm sign up | Confirma tu correo · Confirm your email | No (el registro no pide confirmar el correo); lista por si se activa |
| `magic-link.html` | Magic link or OTP | Tu enlace para entrar · Your sign-in link | No; lista por si se usa |
| `reauthentication.html` | Reauthentication | Tu código de verificación · Your verification code | No; lista por si se usa |
| `password-changed.html` | Password changed (notificación) | Tu contraseña se cambió · Your password was changed | Sí, automática |
| `email-address-changed.html` | Email address changed (notificación) | El correo de tu cuenta se cambió · Your account email was changed | Sí, automática |
| `sign-in-method-linked.html` | Sign-in method linked (notificación) | Se vinculó un método de acceso · A sign-in method was linked | Sí, automática (p. ej. al entrar con Google) |
| `sign-in-method-removed.html` | Sign-in method removed (notificación) | Se desvinculó un método de acceso · A sign-in method was removed | Sí, automática |

Las notificaciones de seguridad (las 4 últimas) no llevan enlace: solo avisan y dan un correo de contacto. Las de
"Phone number changed" y "MFA method added/removed" siguen con el texto por defecto de Supabase porque la plataforma
no usa teléfono ni MFA.

## Por qué el enlace va a `www.dialektoz.com` y no a `supabase.co`

Los correos salían de `noreply@dialektoz.com` (SPF, DKIM y DMARC correctos, vía Zoho) pero con un enlace a
`…supabase.co`. Remitente de un dominio y enlace a otro es una señal típica de phishing: Gmail los mandaba a
spam con el aviso "este mensaje puede ser peligroso". Ahora el botón apunta a una página nuestra:

- `https://www.dialektoz.com/auth/recover?token_hash={{ .TokenHash }}&type=recovery` (recuperar contraseña)
- `https://www.dialektoz.com/auth/confirm?token_hash={{ .TokenHash }}&type=<tipo>` (invitación `invite`, cambio de
  correo `email_change`, `signup`, `magiclink`)

Esas páginas (`src/components/auth/ConfirmLink.tsx`, `src/lib/authConfirm.ts`) piden un clic en **Continuar** y
solo entonces verifican el token (`verifyOtp`), así los escáneres de enlaces no lo gastan. El destino después de
verificar lo decide `destinationAfter`.

## Reglas al editar

- Mantén `{{ .TokenHash }}` y `type=` exactos; un error rompe el enlace de todos.
- Si añades un idioma: una plantilla es **una por tipo de correo** y Supabase no elige el idioma. Hoy van
  ES + EN apilados; con más idiomas conviene enviar estos correos desde el código con una plantilla por idioma.
- Si un correo vuelve a caer en spam: revisa primero las cabeceras en Gmail (Mostrar original): SPF/DKIM/DMARC
  deben decir PASS y el enlace debe apuntar a `dialektoz.com`.
