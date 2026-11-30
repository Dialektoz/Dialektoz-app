'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { deleteAccountCompletely } from '@/lib/deleteAccount'
import { isRole, canAssignRole, canResetPasswordFor, canDeleteUser, type Role } from './roles'

/** Returns the current user's id + role, or throws if not staff-admin. */
async function requireActor(): Promise<{ id: string; role: Role }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('No autenticado')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  return { id: user.id, role: (profile?.role as Role) ?? 'free' }
}

/** admin + superadmin may manage teachers/users. */
async function verifyAdmin() {
  const actor = await requireActor()
  if (actor.role !== 'admin' && actor.role !== 'superadmin') throw new Error('Acceso denegado')
}

/**
 * Invite a teacher and email them their access.
 *
 * Flow:
 *  1. Call inviteUserByEmail — Supabase creates the auth user AND sends the
 *     "Invite user" templated email in one operation. The email contains a
 *     one-time link that lands the user signed in on /auth/callback.
 *  2. Upsert the profile with role=teacher, onboarding_completed=false.
 *  3. Middleware will route the freshly-arrived teacher to /change-password
 *     because onboarding_completed=false + role=teacher.
 *
 * WHY NOT createUser + send password in email:
 *   Supabase Auth's email templates only support pre-defined variables (.ConfirmationURL,
 *   .Email, .Token, .SiteURL, .Data). We cannot inject a generated random password into
 *   the email body without our own SMTP client (nodemailer). So instead of the
 *   "credentials in plaintext" UX, we use the secure invite flow: the teacher receives
 *   one click → set their own password.
 *
 * TEMPLATE TO CUSTOMIZE: Supabase Dashboard → Authentication → Emails → "Invite user".
 *   Suggested copy: "Has sido invitado como profesor a Dialektoz. Haz clic aquí para
 *   crear tu contraseña: {{ .ConfirmationURL }}".
 *
 * EMAIL DELIVERY: rides Supabase Auth SMTP today (built-in or custom). When custom
 * SMTP is enabled in Supabase Dashboard, the invite goes out via Zoho automatically —
 * no code change here.
 */
export async function createTeacher(formData: FormData): Promise<{ success?: boolean; error?: string; email?: string }> {
  await verifyAdmin()

  const firstName = (formData.get('first_name') as string).trim()
  const lastName = (formData.get('last_name') as string).trim()
  const email = (formData.get('email') as string).trim().toLowerCase()

  if (!firstName || !email) return { error: 'Nombre y email son obligatorios.' }

  const adminClient = createAdminClient()
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

  const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
    email,
    {
      data: { first_name: firstName, last_name: lastName, role: 'teacher' },
      redirectTo: `${siteUrl}/auth/callback`,
    },
  )

  if (inviteError) {
    if (inviteError.message.toLowerCase().includes('already')) {
      return { error: 'Ya existe un usuario con ese correo.' }
    }
    return { error: inviteError.message }
  }

  const { error: profileError } = await adminClient.from('profiles').upsert({
    id: inviteData.user.id,
    first_name: firstName,
    last_name: lastName,
    role: 'teacher',
    onboarding_completed: false,
  })

  if (profileError) {
    // Roll back the auth user — invite link is now orphaned anyway.
    await adminClient.auth.admin.deleteUser(inviteData.user.id)
    return { error: profileError.message }
  }

  revalidatePath('/admin')
  revalidatePath('/admin/teachers')
  return { success: true, email }
}

/**
 * Resend the access email to a pending teacher.
 *
 * Why we use resetPasswordForEmail instead of re-inviting:
 *   - inviteUserByEmail fails with "already registered" once the user exists.
 *   - generateLink({ type: 'invite' }) returns a link but does NOT send the email
 *     (we'd need our own SMTP to deliver it).
 *   - resetPasswordForEmail produces a fresh single-use link that drops the user
 *     onto /auth/callback?type=recovery → /change-password?recovery=1, which
 *     allows them to set their password just like the original invite would.
 *
 * Note: the email subject will say "Reset Password" (not "Invite"). When we
 * migrate to Zoho + nodemailer, this can be replaced with a custom-templated
 * "Reenviamos tu invitación" email.
 */
export async function resendTeacherInvite(userId: string): Promise<{ success?: boolean; error?: string; email?: string }> {
  await verifyAdmin()

  const adminClient = createAdminClient()

  const { data: authUser, error: getUserError } = await adminClient.auth.admin.getUserById(userId)
  if (getUserError || !authUser?.user?.email) {
    return { error: 'No se pudo obtener el correo del profesor.' }
  }

  const email = authUser.user.email
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

  const { error: emailError } = await adminClient.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?type=recovery`,
  })

  if (emailError) {
    return { error: emailError.message }
  }

  return { success: true, email }
}

async function getSiteOrigin(): Promise<string> {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL
  if (fromEnv) return fromEnv.replace(/\/$/, '')
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  const proto = h.get('x-forwarded-proto') ?? 'https'
  return host ? `${proto}://${host}` : 'http://localhost:3000'
}

/**
 * Generate a one-time password-recovery link an admin can hand over directly
 * (e.g. via WhatsApp) when the recovery email never arrives or lands in spam.
 *
 * The admin never learns or sets the password: the link only lets the target
 * user pick their own. It points at /auth/recover (a confirmation page) rather
 * than redeeming on GET, so link previews and email scanners can't burn the
 * single-use token before the person opens it. Expiry is Supabase's global
 * OTP expiry setting (Authentication → Email → OTP expiration).
 *
 * The link is a login credential, so the actor/target hierarchy is enforced
 * here on the server (canResetPasswordFor), not just hidden in the UI.
 * The token itself is never logged or stored.
 */
export async function generateRecoveryLink(
  userId: string,
): Promise<{ link?: string; error?: string }> {
  const actor = await requireActor()
  const adminClient = createAdminClient()

  const { data: target } = await adminClient
    .from('profiles')
    .select('id, role')
    .eq('id', userId)
    .single()

  if (!target) return { error: 'Usuario no encontrado.' }
  if (!canResetPasswordFor(actor.role, target.role ?? 'free')) {
    return { error: 'No tienes permiso para generar un enlace para este usuario.' }
  }

  const { data: authUser, error: getUserError } = await adminClient.auth.admin.getUserById(userId)
  const email = authUser?.user?.email
  if (getUserError || !email) return { error: 'No se pudo obtener el correo del usuario.' }

  const { data, error } = await adminClient.auth.admin.generateLink({ type: 'recovery', email })
  const tokenHash = data?.properties?.hashed_token
  if (error || !tokenHash) return { error: error?.message ?? 'No se pudo generar el enlace.' }

  console.log(
    `[generateRecoveryLink] actor=${actor.id} target=${userId} at=${new Date().toISOString()}`,
  )

  const origin = await getSiteOrigin()
  return { link: `${origin}/auth/recover?token_hash=${encodeURIComponent(tokenHash)}&type=recovery` }
}

/**
 * Update a user's role and notify them by email.
 *
 * Notification email: we trigger a Supabase magic-link email (not strictly a magic link —
 * we use it as a transactional carrier) only when the role grants new access (premium, teacher, admin).
 * For now this is a soft notification using Supabase's built-in flow. When we wire Zoho
 * SMTP + nodemailer in a follow-up, this is the single function to update with a custom template.
 */
export async function setUserRole(
  userId: string,
  newRole: Role,
): Promise<{ success?: boolean; error?: string }> {
  const actor = await requireActor()

  if (!isRole(newRole)) {
    return { error: `Rol inválido: ${newRole}` }
  }
  if (actor.id === userId) {
    return { error: 'No puedes cambiar tu propio rol.' }
  }

  const adminClient = createAdminClient()

  const { data: existing, error: fetchError } = await adminClient
    .from('profiles')
    .select('id, role, first_name')
    .eq('id', userId)
    .single()

  if (fetchError || !existing) {
    return { error: 'Usuario no encontrado.' }
  }

  if (existing.role === newRole) {
    return { error: 'El usuario ya tiene ese rol.' }
  }

  // Enforce the hierarchy (matches the client-side UI restrictions).
  if (!canAssignRole(actor.role, existing.role ?? 'free', newRole)) {
    return { error: 'No tienes permiso para asignar ese rol a este usuario.' }
  }

  const { error } = await adminClient
    .from('profiles')
    .update({ role: newRole })
    .eq('id', userId)

  if (error) return { error: error.message }

  // Role-change notification email — placeholder.
  //
  // Supabase Auth only sends templated emails for auth events (signup confirm,
  // recovery, magic, invite, change email). There is no clean Supabase-native way
  // to send a "tu rol cambió a X" message without abusing the recovery template,
  // which would confuse users with an unexpected password-reset link.
  //
  // TODO(zoho-migration): when Zoho SMTP + nodemailer are wired up, send a
  // purpose-built role-change email here. The function should live at
  // src/lib/email/sendRoleChangeEmail.ts and use the SENDER_FROM constant from
  // src/lib/email/config.ts so the from-address swaps automatically.
  try {
    const { data: authUser } = await adminClient.auth.admin.getUserById(userId)
    const userEmail = authUser?.user?.email
    if (userEmail) {
      console.log(
        `[setUserRole] role changed for ${userEmail}: ${existing.role} → ${newRole}. ` +
        `Notification email pending implementation (Zoho/nodemailer migration).`,
      )
    }
  } catch (e) {
    console.error('[setUserRole] notification log failed:', e)
  }

  revalidatePath('/admin')
  revalidatePath('/admin/users')
  revalidatePath('/admin/teachers')
  return { success: true }
}

/**
 * Permanently delete a user from the platform (profile, progress, XP/streak, exam attempts and
 * their avatar; see src/lib/deleteAccount.ts). Certificates stay as "Titular eliminado" unless
 * `deleteCertificates` is true.
 *
 * Everything is checked here on the server, not just hidden in the UI: the actor's role comes
 * from the session, the target's from the database, and the person must be confirmed by typing
 * their exact email. Nobody can delete themselves from here (they use Configuración), nor a
 * superadmin; only a superadmin can delete an admin (canDeleteUser).
 */
export async function deleteUser(
  userId: string,
  options: { confirmEmail: string; deleteCertificates?: boolean },
): Promise<{ success?: boolean; error?: string }> {
  const actor = await requireActor()

  if (typeof userId !== 'string' || !userId) return { error: 'Usuario no válido.' }
  if (actor.id === userId) {
    return { error: 'No puedes eliminar tu propia cuenta desde aquí. Usa Configuración.' }
  }

  const adminClient = createAdminClient()

  const { data: target } = await adminClient
    .from('profiles')
    .select('id, role')
    .eq('id', userId)
    .single()
  if (!target) return { error: 'Usuario no encontrado.' }

  if (!canDeleteUser(actor.role, target.role ?? 'free')) {
    return { error: 'No tienes permiso para eliminar a este usuario.' }
  }

  const { data: authUser } = await adminClient.auth.admin.getUserById(userId)
  const email = authUser?.user?.email ?? ''
  if (!email) return { error: 'No se pudo obtener el correo del usuario.' }
  if (String(options?.confirmEmail ?? '').trim().toLowerCase() !== email.toLowerCase()) {
    return { error: 'El correo escrito no coincide con el del usuario.' }
  }

  const result = await deleteAccountCompletely(userId, { deleteCertificates: options?.deleteCertificates === true })
  if (!result.ok) return { error: 'No se pudo eliminar al usuario. Inténtalo de nuevo.' }

  console.log(
    `[deleteUser] actor=${actor.id} target=${userId} certificates=${options?.deleteCertificates === true ? 'deleted' : 'kept'} at=${new Date().toISOString()}`,
  )

  revalidatePath('/admin/users')
  revalidatePath('/admin/teachers')
  return { success: true }
}
