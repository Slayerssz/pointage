import { useMots, useChoisirLangue } from '../../lib/langue'
import { useAuth } from '../../contexts/AuthContext'
import { useMesPermissions, useMesSites } from '../../lib/superviseur'
import { useReglages } from '../../lib/reglages'
import ChangerMotDePasse from '../../components/ChangerMotDePasse'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useOption } from '../../lib/options'
import { refusTraduit } from '../../lib/mots'
import { formatDateFr } from '../../lib/dates'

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
  // SITES CONFIÉS PENDANT UN CONGÉ (option, liste 5).
  const optConfies = useOption('opt_sites_confies')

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

      {optConfies && <SitesConfies />}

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

/**
 * CONFIER SES SITES PENDANT UN CONGÉ (option, liste 5). Ses affectations
 * ne bougent pas : du premier au dernier jour, son collègue tient ses
 * sites à sa place, puis ils lui reviennent tout seuls.
 */
function SitesConfies() {
  const t = useMots()
  const qc = useQueryClient()
  const [delegue, setDelegue] = useState('')
  const [du, setDu] = useState('')
  const [au, setAu] = useState('')
  const collegues = useQuery({
    queryKey: ['collegues-superviseurs'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('collegues_superviseurs')
      if (error) throw error
      return (data ?? []) as { user_id: string; nom: string }[]
    },
  })
  const delegations = useQuery({
    queryKey: ['mes-delegations'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_delegations')
      if (error) throw error
      return (data ?? []) as { id: string; sens: 'confie' | 'recu'; collegue: string; du: string; au: string }[]
    },
  })
  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['mes-delegations'] })
    qc.invalidateQueries({ queryKey: ['superviseur-mes-sites'] })
  }
  const confier = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('confier_mes_sites', { p_delegue: delegue, p_du: du, p_au: au })
      if (error) throw error
    },
    onSuccess: () => { setDelegue(''); setDu(''); setAu(''); rafraichir() },
  })
  const annuler = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('annuler_delegation', { p_id: id })
      if (error) throw error
    },
    onSuccess: rafraichir,
  })
  const erreur = (confier.error ?? annuler.error) as Error | null
  return (
    <div data-testid="sites-confies" className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
      <p className="mb-1 text-sm font-semibold text-slate-900">{t('confierSites')}</p>
      <p className="mb-3 text-xs text-slate-500">{t('confierAide')}</p>
      {(delegations.data ?? []).length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {(delegations.data ?? []).map((d) => (
            <li key={d.id} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
              d.sens === 'recu' ? 'bg-sky-50 text-sky-900' : 'bg-emerald-50 text-emerald-900'}`}>
              <span className="min-w-0 flex-1">
                <strong>{t(d.sens === 'recu' ? 'sitesRecusDe' : 'sitesConfiesA')}</strong> {d.collegue}
                <span className="block text-xs">{formatDateFr(d.du)} → {formatDateFr(d.au)}</span>
              </span>
              {d.sens === 'confie' && (
                <button type="button" onClick={() => annuler.mutate(d.id)} disabled={annuler.isPending}
                  className="min-h-10 shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700">
                  {t('annuler')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {collegues.data && collegues.data.length === 0 ? (
        <p className="text-sm text-slate-500">{t('aucunCollegue')}</p>
      ) : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); confier.mutate() }}>
          <select value={delegue} onChange={(e) => setDelegue(e.target.value)} required
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm">
            <option value="">{t('choisirCollegue')}</option>
            {(collegues.data ?? []).map((c) => <option key={c.user_id} value={c.user_id}>{c.nom}</option>)}
          </select>
          <div className="flex gap-2">
            <label className="flex-1 text-xs text-slate-500">{t('dateDu')}
              <input type="date" value={du} onChange={(e) => setDu(e.target.value)} required
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-2 text-sm text-slate-900" />
            </label>
            <label className="flex-1 text-xs text-slate-500">{t('dateAu')}
              <input type="date" value={au} onChange={(e) => setAu(e.target.value)} required
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-2 text-sm text-slate-900" />
            </label>
          </div>
          <button type="submit" disabled={confier.isPending || !delegue || !du || !au}
            className="min-h-11 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-50">
            {t('confier')}
          </button>
        </form>
      )}
      {erreur && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{refusTraduit(erreur.message, t.langue)}</p>}
    </div>
  )
}
