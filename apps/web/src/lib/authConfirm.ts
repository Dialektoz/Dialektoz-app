/**
 * Email links that land on /auth/confirm (and /auth/recover): which kinds are accepted, the copy
 * for each, and where to send the person after the token is verified. Pure and import-free so it
 * can be tested under plain Node.
 *
 * The emails link straight to our own domain (https://www.dialektoz.com/auth/confirm?token_hash=…&type=…)
 * instead of the supabase.co verify URL: a sender whose links point to another domain is a classic
 * phishing signal and made Gmail send them to spam. The token is only redeemed when the person
 * clicks the button on that page, so link scanners can't burn the single-use token.
 */

export const CONFIRM_TYPES = ['recovery', 'invite', 'email_change', 'signup', 'email', 'magiclink'] as const;
export type ConfirmType = (typeof CONFIRM_TYPES)[number];

/** The `type` query value if it is one of the accepted kinds, else null. */
export function parseConfirmType(
  value: string | null | undefined,
  allowed: readonly ConfirmType[] = CONFIRM_TYPES
): ConfirmType | null {
  return (allowed as readonly string[]).includes(value ?? '') ? (value as ConfirmType) : null;
}

export interface ConfirmCopy {
  title: string;
  description: string;
}

export function confirmCopy(type: ConfirmType): ConfirmCopy {
  switch (type) {
    case 'recovery':
      return { title: 'Recupera tu acceso', description: 'Pulsa continuar para crear una nueva contraseña para tu cuenta de Dialektoz.' };
    case 'invite':
      return { title: 'Te invitaron a Dialektoz', description: 'Pulsa continuar para activar tu cuenta y crear tu contraseña.' };
    case 'email_change':
      return { title: 'Confirma tu nuevo correo', description: 'Pulsa continuar para confirmar el cambio de correo de tu cuenta de Dialektoz.' };
    case 'signup':
    case 'email':
      return { title: 'Confirma tu correo', description: 'Pulsa continuar para confirmar tu correo y entrar a Dialektoz.' };
    case 'magiclink':
      return { title: 'Entra a Dialektoz', description: 'Pulsa continuar para iniciar sesión en tu cuenta.' };
  }
}

/** Shown when the link is invalid on arrival (missing or unknown type / token). */
export function invalidLinkMessage(): string {
  return 'Este enlace no es válido. Pide uno nuevo desde Dialektoz.';
}

/** Shown when verifying fails (the link was already used or expired), with how to get a new one. */
export function expiredMessage(type: ConfirmType): string {
  switch (type) {
    case 'recovery':
      return 'Este enlace ya fue usado o venció. Pide uno nuevo desde «¿Olvidaste tu contraseña?» en la pantalla de inicio de sesión.';
    case 'invite':
      return 'Esta invitación ya fue usada o venció. Pide a un administrador que te envíe una nueva.';
    case 'email_change':
      return 'Este enlace ya fue usado o venció. Vuelve a pedir el cambio de correo desde Configuración.';
    default:
      return 'Este enlace ya fue usado o venció. Vuelve a iniciar sesión o pide uno nuevo.';
  }
}

/**
 * Where to go once the token is verified. Everything except password recovery and email change
 * goes to /dashboard: the middleware then sends a first-time teacher to /change-password and a new
 * student to /onboarding. For an email change, `new_email` still set on the user means the second
 * confirmation (the other address) is pending.
 */
export function destinationAfter(type: ConfirmType, user: { new_email?: string | null } | null | undefined): string {
  if (type === 'recovery') return '/change-password?recovery=1';
  if (type === 'email_change') return user?.new_email ? '/settings?email=pending' : '/settings?email=updated';
  return '/dashboard';
}
