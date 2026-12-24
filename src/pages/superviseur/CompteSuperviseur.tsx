import { useMots, useChoisirLangue } from '../../lib/langue'
import { useAuth } from '../../contexts/AuthContext'
import { useMesPermissions, useMesSites } from '../../lib/superviseur'
import { useReglages } from '../../lib/reglages'
import ChangerMotDePasse from '../../components/ChangerMotDePasse'

/**
 * SON COMPTE, ET CE QU'ON LUI A OUVERT.
 *
 * Il voit ce qu'il a le droit de faire, écrit noir sur blanc : c'est
 * plus honnête qu'un bouton grisé dont on ne sait pas pourquoi il l'est.
 * Et les réglages d'affichage, parce que le soleil tape sur un poste de
 * garde et que le texte y est souvent trop petit.
 */
export default function CompteSuperviseur() {
  const t = useMots()
  const choisirLangue = useChoisirLangue()
  const { profile, signOut } = useAuth()
  const { data: permissions } = useMesPermissions()
  const sites = useMesSites()
  const [reglages, poser] = useReglages()

  const LIBELLES: Record<string, string> = {
    saisir_presence: 'Saisir la présence',
    remarque: 'Ajouter une remarque',
    planifier: 'Planifier les jours de travail',
    proposer_salaire: 'Proposer un salaire',
    ajouter_remplacant: 'Ajouter un remplaçant',
    supprimer_remplacant: 'Supprimer un remplaçant',
    remplacer_repos: 'Remplacer un agent en jour de repos',
    demander_sortie: 'Demander la sortie d’un agent',
    tout_present: '« Tout marquer présent »',
    soumettre: 'Soumettre la fiche',
    notes: 'Accéder à ses notes',
    historique: 'Consulter l’historique',
    voir_agents: 'Voir les informations des agents',
  }

  return (
    <div>
      <h1 className="mb-3 text-lg font-semibold text-slate-900">{t('monCompte')}</h1>

      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-base font-medium text-slate-900">
          {profile?.full_name || profile?.username}
        </p>
        <p className="text-sm text-slate-500">{t('roleSuperviseur')}</p>
        <p className="mt-2 text-sm text-slate-600">
          {(sites.data ?? []).length} {t('sitesConfies')}
          {(sites.data ?? []).length > 0 && (
            <span className="mt-1 block text-xs text-slate-400">
              {[...new Set((sites.data ?? []).map((s) => s.societe))].join(' · ')}
            </span>
          )}
        </p>
      </div>

      {/* SA LANGUE, SUR SON COMPTE. C'est lui qui lit l'écran : le
          choix lui revient, pas à l'administrateur. Il s'applique
          aussitôt, sans recharger — une saisie en cours ne doit pas
          disparaître parce qu'on a touché la langue. */}
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="mb-2 text-sm font-semibold text-slate-900">{t('langue')}</p>
        <div className="flex gap-2">
          {([['fr', t('francais')], ['ar', t('arabe')]] as const).map(([v, libelle]) => (
            <button
              key={v}
              onClick={() => choisirLangue.mutate(v as 'fr' | 'ar')}
              disabled={choisirLangue.isPending}
              className={`min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold disabled:opacity-60 ${
                t.langue === v ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {libelle}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="mb-2 text-sm font-semibold text-slate-900">{t('affichage')}</p>
        <div className="mb-3 flex gap-2">
          {([['clair', t('clair')], ['sombre', t('sombre')]] as const).map(([v, l]) => (
            <button
              key={v}
              onClick={() => poser({ theme: v })}
              className={`min-h-11 flex-1 rounded-xl text-sm font-medium ${
                reglages.theme === v ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {([['petit', t('petit')], ['moyen', t('moyen')], ['grand', t('grand')]] as const)
            .map(([v, l]) => (
            <button
              key={v}
              onClick={() => poser({ taille: v })}
              className={`min-h-11 flex-1 rounded-xl text-sm font-medium ${
                reglages.taille === v ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="mb-1 text-sm font-semibold text-slate-900">{t('cequeJePeuxFaire')}</p>
        <p className="mb-3 text-xs text-slate-500">
          {t('regleParAdmin')}
        </p>
        <ul className="space-y-1">
          {Object.entries(permissions ?? {}).map(([cle, ouvert]) => (
            <li key={cle} className={`flex items-center gap-2 text-sm ${
              ouvert ? 'text-slate-700' : 'text-slate-400'
            }`}>
              <span aria-hidden>{ouvert ? '☑' : '☐'}</span>
              {t('perm_' + cle) === 'perm_' + cle ? (LIBELLES[cle] ?? cle) : t('perm_' + cle)}
            </li>
          ))}
        </ul>
      </div>

      <ChangerMotDePasse grand />

      <button
        onClick={() => signOut()}
        className="min-h-12 w-full rounded-xl border border-slate-300 bg-white text-base font-medium text-slate-700"
      >
        {t('deconnexion')}
      </button>
    </div>
  )
}
