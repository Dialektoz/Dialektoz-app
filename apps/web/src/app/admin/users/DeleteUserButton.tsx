'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react'
import { deleteUser } from '../actions'
import { ROLE_LABEL } from '../roles'

/**
 * Permanently deletes a user from the platform. Two guards against accidents: a required
 * "I understand" checkbox and typing the person's exact email. The server re-checks
 * permissions, the email and the hierarchy (see deleteUser in ../actions.ts).
 */
export default function DeleteUserButton({
  userId,
  name,
  email,
  role,
}: {
  userId: string
  name: string
  email: string | null
  role: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [understood, setUnderstood] = useState(false)
  const [deleteCertificates, setDeleteCertificates] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const emailMatches = !!email && confirmEmail.trim().toLowerCase() === email.toLowerCase()
  const canDelete = understood && emailMatches && !isPending

  const close = () => {
    if (isPending) return
    setOpen(false)
    setUnderstood(false)
    setDeleteCertificates(false)
    setConfirmEmail('')
    setError(null)
  }

  const handleDelete = () => {
    if (!canDelete) return
    setError(null)
    startTransition(async () => {
      const result = await deleteUser(userId, { confirmEmail, deleteCertificates })
      if (result.error) {
        setError(result.error)
        return
      }
      setOpen(false)
      router.refresh()
    })
  }

  if (!email) {
    return <span className="text-foreground/30" title="Sin correo: no se puede confirmar">—</span>
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Eliminar a ${name}`}
        aria-label={`Eliminar a ${name}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold text-red-400/80 hover:text-red-400 bg-transparent hover:bg-red-500/10 border border-red-500/20 hover:border-red-500/40 transition-colors cursor-pointer"
      >
        <Trash2 size={12} />
        Eliminar
      </button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />

            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center gap-3 text-destructive">
                <div className="rounded-lg bg-destructive/10 p-2">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <h3 className="text-xl font-bold">Eliminar usuario</h3>
              </div>

              <div className="mb-4 rounded-xl border border-border bg-background p-3 text-sm">
                <p className="font-semibold text-foreground">{name}</p>
                <p className="text-foreground/70">{email}</p>
                <p className="text-xs text-foreground/50 mt-0.5">{ROLE_LABEL[role] ?? role}</p>
              </div>

              <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm font-semibold text-destructive mb-4">
                Esta acción es permanente e irreversible. Se borra la cuenta y sus datos de la plataforma y de la base de datos;
                no se puede recuperar.
              </p>

              <div className="grid gap-3 sm:grid-cols-2 text-sm mb-4">
                <div>
                  <p className="font-bold mb-1">Se elimina</p>
                  <ul className="list-disc pl-5 space-y-0.5 text-foreground/70">
                    <li>Su cuenta y acceso</li>
                    <li>Su perfil y su foto</li>
                    <li>Su progreso en las lecciones</li>
                    <li>Su racha y sus puntos (XP)</li>
                    <li>Sus intentos de examen</li>
                  </ul>
                </div>
                <div>
                  <p className="font-bold mb-1">Se conserva</p>
                  <ul className="list-disc pl-5 space-y-0.5 text-foreground/70">
                    <li>Su nombre como crédito en el contenido que creó</li>
                    <li>Sus certificados, sin su nombre (“Titular eliminado”), salvo que marques la casilla de abajo</li>
                  </ul>
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-border bg-background p-3 cursor-pointer mb-3">
                <input
                  type="checkbox"
                  checked={deleteCertificates}
                  onChange={(e) => setDeleteCertificates(e.target.checked)}
                  disabled={isPending}
                  className="mt-0.5 size-4 accent-destructive"
                />
                <span className="text-sm text-foreground">
                  También eliminar sus certificados <span className="text-foreground/60">(dejarán de poder verificarse)</span>
                </span>
              </label>

              <label className="flex items-start gap-3 rounded-xl border border-border bg-background p-3 cursor-pointer mb-4">
                <input
                  type="checkbox"
                  checked={understood}
                  onChange={(e) => setUnderstood(e.target.checked)}
                  disabled={isPending}
                  className="mt-0.5 size-4 accent-destructive"
                />
                <span className="text-sm font-semibold text-foreground">
                  Entiendo que esta acción es permanente y que no se puede deshacer.
                </span>
              </label>

              <label className="block mb-4">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
                  Escribe el correo del usuario para confirmar
                </span>
                <input
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={email}
                  disabled={isPending}
                  autoComplete="off"
                  className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm outline-none focus:border-destructive focus:ring-2 focus:ring-destructive/20"
                />
              </label>

              {error && <p className="mb-3 text-sm font-semibold text-destructive">{error}</p>}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={close}
                  disabled={isPending}
                  className="flex-1 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={!canDelete}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-destructive px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  {isPending ? 'Eliminando…' : 'Eliminar definitivamente'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
