import { createAdminClient } from '@/utils/supabase/admin'
import { deletePrefix } from '@/lib/r2'

/**
 * The one definition of "delete an account" (server only). Used when people delete their own
 * account (Configuración) and when an admin deletes a user (/admin/users).
 *
 * The database does the cleanup (migration 20261115000000): deleting the auth user cascades to
 * the profile, lesson progress, activity (XP/streak) and exam attempts; levels the person created
 * keep their row with no creator; lessons keep their author credit as text; and a BEFORE DELETE
 * trigger anonymizes their certificates ("Titular eliminado") so they stay verifiable.
 *
 * Only two things are done here:
 *   - `deleteCertificates: true` removes the certificates first (they then stop being verifiable);
 *   - the avatar uploads in R2 (`avatars/<id>/`) are removed afterwards, best effort.
 *
 * Callers must have already checked who is allowed to do this.
 */
export async function deleteAccountCompletely(
  userId: string,
  options: { deleteCertificates?: boolean } = {},
): Promise<{ ok: boolean }> {
  const admin = createAdminClient()

  if (options.deleteCertificates) {
    const { error } = await admin.from('certificates').delete().eq('user_id', userId)
    if (error) {
      console.error('[deleteAccount] certificates delete failed', { uid: userId, message: error.message })
      return { ok: false }
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId)
  if (deleteError) {
    console.error('[deleteAccount] deleteUser failed', { uid: userId, message: deleteError.message })
    return { ok: false }
  }

  // Best effort: the account is already gone, so a storage hiccup must not look like a failure.
  try {
    await deletePrefix(`avatars/${userId}/`)
  } catch (e) {
    console.error('[deleteAccount] avatar cleanup failed', { uid: userId, message: (e as Error).message })
  }

  return { ok: true }
}
