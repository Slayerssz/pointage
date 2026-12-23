import { lazy, Suspense } from 'react'
import { useOption } from '../lib/options'
import { useAuth } from '../contexts/AuthContext'
import { estAdministrateur } from '../lib/roles'

/**
 * L'ASSISTANT INTÉGRÉ (option « Assistant intégré »).
 *
 * Ce fichier ne fait que décider s'il s'affiche : le panneau lui-même
 * (AssistantPanneau.tsx) n'est téléchargé que pour les comptes qui le
 * voient, après le premier écran — il ne ralentit pas l'ouverture des
 * pages.
 *
 * Éteint pour tous sauf l'administrateur, tant que « Assistant ouvert à
 * tous les utilisateurs » ne l'est pas.
 */
// Un morceau introuvable (onglet resté ouvert après une mise en ligne) :
// pas d'assistant plutôt qu'une panne de l'écran.
const AssistantPanneau = lazy(() => import('./AssistantPanneau')
  .catch(() => ({ default: (() => null) as unknown as typeof import('./AssistantPanneau').default })))

export default function Assistant({ companyId }: { companyId?: string }) {
  const actif = useOption('opt_assistant')
  const tous = useOption('opt_assistant_tous')
  const { profile } = useAuth()
  if (!actif || !companyId || !profile) return null
  if (!estAdministrateur(profile.role) && !tous) return null
  return (
    <Suspense fallback={null}>
      <AssistantPanneau companyId={companyId} role={profile.role} userId={profile.user_id} />
    </Suspense>
  )
}
