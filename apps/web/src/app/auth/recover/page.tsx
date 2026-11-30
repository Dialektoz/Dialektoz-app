import ConfirmLink from '@/components/auth/ConfirmLink'

// Password-recovery links (the "Reset password" email and admin-generated links). Same
// confirmation step as /auth/confirm, restricted to type=recovery.
export default function RecoverPage() {
  return <ConfirmLink allowedTypes={['recovery']} />
}
