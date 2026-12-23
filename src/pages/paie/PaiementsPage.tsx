import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { usePeriodeDuMois } from '../../lib/paie'
import { moisLabel } from '../../lib/paie'
import { formatDH } from '../../lib/montants'
import { formatDateFr } from '../../lib/dates'
import { avecRetour, useDrapeauUrl, useParamUrl, useRetourAuMemeEndroit }
  from '../../lib/urlEtat'
import { categorieDe } from '../../lib/repartitionPaie'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { useOption } from '../../lib/options'
import { lancerFete, nomDuMois } from '../../components/FeteCloture'
import OeilMontants from '../../components/MasquerMontants'

/**
 * LA DERNIÈRE ÉTAPE DU MOIS : QUI A VRAIMENT ÉTÉ PAYÉ.
 *
 * On valide le mois, on imprime les ordres de virement, les reçus et
 * les versements — puis l'argent sort. Vient alors ce que la machine ne
 * peut pas savoir : la banque a-t-elle passé l'ordre, l'agent est-il
 * venu chercher ses espèces ? Quelqu'un coche, un par un.
 *
 * LA LISTE NE SE FABRIQUE PAS, ELLE SE LIT : c'est la paie du mois avec
 * les coches posées dessus. Rien à régénérer en fin de mois, rien qui
 * traîne du mois précédent, aucun doublon possible.
 *
 * ON VALIDE MÊME SI TOUT N'EST PAS COCHÉ. Les non cochés ne bloquent
 * rien — ils restent à l'écran comme non payés, et c'est précisément ce
 * qu'on veut voir le mois suivant.
 */
interface LigneChecklist {
  employee_id: string
  matricule: number | null
  nom_prenom: string
  site_nom: string | null
  site_principal_nom: string | null
  mode_reglement: string | null
  rib: string | null
  net_a_payer: number
  jours_travailles: number
  date_sortie: string | null
  paye: boolean
  coche_par_nom: string | null
  coche_le: string | null
}

interface EtatPaiement {
  statut: 'en_cours' | 'demandee' | 'validee' | 'reouverture_demandee'
  validee_par_nom: string | null
  validee_le: string | null
  motif_reouverture: string | null
  agents: number
  payes: number
  non_payes: number
  total_paye: number
  total_non_paye: number
  mois_valide: boolean
  /* À partir de décembre 2026 (BLOC 112) : l'utilisateur demande,
     l'administrateur valide, et c'est cette validation qui clôture le
     mois. Absents tant que le BLOC 112 n'est pas passé. */
  nouvelle_regle?: boolean
  liste_ouverte?: boolean
  statut_mois?: string
  demandee_par_nom?: string | null
  demandee_le?: string | null
  motif_refus?: string | null
  mois_cloture?: boolean
}

export default function PaiementsPage({ dansSection }: { dansSection?: boolean }) {
  const { companyId } = useParams()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const qc = useQueryClient()
  const maintenant = new Date()
  const fete = useOption('opt_fete_cloture')

  // Le mois et les filtres vivent dans l'adresse : on part voir le
  // pointage d'un agent, on revient, et l'écran est tel qu'on l'a
  // quitté — même mois, mêmes filtres, même place dans la page.
  const [moisUrl, setMoisUrl] = useParamUrl(
    'm',
    `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}`,
  )
  const [annee, mois] = (() => {
    const [a, m] = moisUrl.split('-').map(Number)
    return Number.isFinite(a) && m >= 1 && m <= 12
      ? [a, m] : [maintenant.getFullYear(), maintenant.getMonth() + 1]
  })()
  const allerAu = (a: number, m: number) =>
    setMoisUrl(`${a}-${String(m).padStart(2, '0')}`)
  useRetourAuMemeEndroit(`paiements:${companyId}:${moisUrl}`)

  const [recherche, setRecherche] = useParamUrl('q')
  const [filtreEtat, setFiltreEtat] = useParamUrl('etat')     // '', 'payes', 'non'
  const [filtreMode, setFiltreMode] = useParamUrl('mode')
  /* « annexe » et non « site » : ce filtre porte sur « site_nom »,
     c'est-à-dire l'annexe — exactement le champ que la fenêtre d'à
     côté filtre sous ce nom. Sous « site », il aurait hérité du
     filtre de SITE PRINCIPAL de la Paie et vidé la liste sans rien
     dire. */
  const [filtreSite, setFiltreSite] = useParamUrl('annexe')
  const [sortisSeuls, setSortisSeuls] = useDrapeauUrl('sortis')
  const [motif, setMotif] = useState('')

  const { data: periode, isLoading: chargePeriode, error: erreurPeriode } =
    usePeriodeDuMois(companyId, annee, mois)

  const liste = useQuery({
    queryKey: ['checklist-paiement', periode?.id],
    enabled: Boolean(periode?.id),
    queryFn: async (): Promise<LigneChecklist[]> => {
      const { data, error } = await supabase.rpc('checklist_paiement', {
        p_periode: periode!.id,
      })
      if (error) throw error
      return (data ?? []) as LigneChecklist[]
    },
  })

  const etat = useQuery({
    queryKey: ['etat-paiement', periode?.id],
    enabled: Boolean(periode?.id),
    queryFn: async (): Promise<EtatPaiement> => {
      const { data, error } = await supabase.rpc('etat_cloture_paiements', {
        p_periode: periode!.id,
      })
      if (error) throw error
      const l = Array.isArray(data) ? data[0] : data
      return l as EtatPaiement
    },
  })

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['checklist-paiement', periode?.id] })
    qc.invalidateQueries({ queryKey: ['etat-paiement', periode?.id] })
  }

  const cocher = useMutation({
    mutationFn: async ({ employee, paye }: { employee: string; paye: boolean }) => {
      const { error } = await supabase.rpc('cocher_paiement', {
        p_periode: periode!.id, p_employee: employee, p_paye: paye,
      })
      if (error) throw error
    },
    onSuccess: rafraichir,
  })

  const valider = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('valider_paiements', { p_periode: periode!.id })
      if (error) throw error
      return data as string | null
    },
    onSuccess: (resultat) => {
      // FÊTE DE CLÔTURE (option) : la validation de l'administrateur,
      // sous la règle de décembre 2026, clôture le mois.
      if (fete && resultat === 'validee' && etat.data?.nouvelle_regle && periode) {
        lancerFete(`${nomDuMois(periode.annee, periode.mois)} clôturé 🎉`)
      }
      rafraichir()
      // La paie du mois change d'état quand l'administrateur clôture.
      qc.invalidateQueries({ queryKey: ['periode-du-mois'] })
    },
  })

  /* Retirer sa demande (l'utilisateur) ou la refuser (l'administrateur) :
     les coches se rouvrent. */
  const renvoyer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('renvoyer_validation_paiements', {
        p_periode: periode!.id, p_motif: motif || null,
      })
      if (error) throw error
    },
    onSuccess: () => { setMotif(''); rafraichir() },
  })

  const rouvrir = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('demander_reouverture_paiements', {
        p_periode: periode!.id, p_motif: motif,
      })
      if (error) throw error
    },
    onSuccess: () => { setMotif(''); rafraichir() },
  })

  const repondre = useMutation({
    mutationFn: async (approuver: boolean) => {
      const { error } = await supabase.rpc('repondre_reouverture_paiements', {
        p_periode: periode!.id, p_approuver: approuver,
      })
      if (error) throw error
    },
    onSuccess: rafraichir,
  })

  const nouvelleRegle = Boolean(etat.data?.nouvelle_regle)
  const verrouille = etat.data?.statut === 'validee'
    || etat.data?.statut === 'demandee'
    || (nouvelleRegle && etat.data?.liste_ouverte === false)
  const raisonVerrou = etat.data?.statut === 'validee'
    ? 'Vérification validée : demandez sa réouverture'
    : etat.data?.statut === 'demandee'
      ? 'L’administrateur examine la demande : retirez-la pour corriger'
      : 'Les paiements se cochent une fois la clôture du mois demandée'

  const sites = useMemo(
    () => [...new Set((liste.data ?? [])
      .map((l) => l.site_nom ?? '')
      .filter(Boolean))].sort(),
    [liste.data],
  )

  const q = recherche.trim().toLowerCase()
  const lignes = useMemo(() => (liste.data ?? []).filter((l) => {
    if (filtreEtat === 'payes' && !l.paye) return false
    if (filtreEtat === 'non' && l.paye) return false
    if (filtreMode && categorieDe(l as never) !== filtreMode) return false
    if (filtreSite && (l.site_nom ?? '') !== filtreSite) return false
    if (sortisSeuls && !l.date_sortie) return false
    if (!q) return true
    return l.nom_prenom.toLowerCase().includes(q)
      || String(l.matricule ?? '').includes(q)
  }), [liste.data, filtreEtat, filtreMode, filtreSite, sortisSeuls, q])

  const decaler = (pas: number) => {
    const d = new Date(annee, mois - 1 + pas, 1)
    allerAu(d.getFullYear(), d.getMonth() + 1)
  }
  const estMoisCourant =
    annee === maintenant.getFullYear() && mois === maintenant.getMonth() + 1

  return (
    <div className="mx-auto w-full max-w-none">
      {!dansSection && (
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">
          Validation de paiement des agents
        </h1>
        <p className="text-sm text-slate-500">
          Après les virements et les espèces : qui a réellement été payé. Cochez au fur
          et à mesure. La vérification se valide même si tout n’est pas coché — les non
          cochés restent visibles comme non payés, c’est tout l’intérêt.
        </p>
      </div>
      )}

      {/* Le mois */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => decaler(-1)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
          ←
        </button>
        <span className="min-w-44 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-center text-sm font-semibold text-slate-900">
          {moisLabel(annee, mois)}
        </span>
        <button onClick={() => decaler(1)} disabled={estMoisCourant}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40">
          →
        </button>
        {!estMoisCourant && (
          <button
            onClick={() => allerAu(maintenant.getFullYear(), maintenant.getMonth() + 1)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Mois en cours
          </button>
        )}
        <OeilMontants />
      </div>

      {chargePeriode && <Spinner label="Ouverture du mois…" />}
      {erreurPeriode && <ErrorNote>{(erreurPeriode as Error).message}</ErrorNote>}
      {liste.error && <ErrorNote>{(liste.error as Error).message}</ErrorNote>}
      {cocher.error && (
        <div className="mb-3"><ErrorNote>{(cocher.error as Error).message}</ErrorNote></div>
      )}

      {periode && etat.data && (
        <EnTetePaiement
          etat={etat.data}
          mois={moisLabel(annee, mois)}
          estAdmin={estAdmin}
          motif={motif}
          setMotif={setMotif}
          onValider={() => valider.mutate()}
          onRenvoyer={() => renvoyer.mutate()}
          onRouvrir={() => rouvrir.mutate()}
          onRepondre={(ok) => repondre.mutate(ok)}
          enCours={valider.isPending || renvoyer.isPending || rouvrir.isPending
            || repondre.isPending}
          erreur={(valider.error ?? renvoyer.error ?? rouvrir.error ?? repondre.error) as
            Error | null}
        />
      )}

      {periode && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-lg border border-slate-300">
            {([['', 'Tous'], ['non', 'Non payés'], ['payes', 'Payés']] as const)
              .map(([v, libelle]) => (
                <button
                  key={v || 'tous'}
                  onClick={() => setFiltreEtat(v)}
                  className={`px-3 py-2 text-sm font-medium ${
                    filtreEtat === v
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {libelle}
                </button>
              ))}
          </div>

          <select value={filtreMode} onChange={(e) => setFiltreMode(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">Tous les modes</option>
            <option value="virement">Virement</option>
            <option value="versement">Versement</option>
            <option value="especes">Espèces</option>
            <option value="sans_mode">Sans mode de règlement</option>
          </select>

          {sites.length > 1 && (
            <select value={filtreSite} onChange={(e) => setFiltreSite(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">Tous les sites</option>
              {sites.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}

          <button
            onClick={() => setSortisSeuls(!sortisSeuls)}
            className={`rounded-lg border px-3 py-2 text-sm font-medium ${
              sortisSeuls
                ? 'border-red-300 bg-red-100 text-red-900'
                : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Sortis du mois
          </button>

          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher un nom, un matricule…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-56"
          />

          <span className="ml-auto text-sm text-slate-500">
            {lignes.length} ligne(s) affichée(s)
          </span>
        </div>
      )}

      {liste.isLoading && <Spinner label="Chargement de la liste…" />}
      {periode && !liste.isLoading && lignes.length === 0 && (
        <EmptyState>
          {(liste.data ?? []).length === 0
            ? 'Aucune paie pour ce mois : la liste se remplit dès que la paie existe.'
            : 'Aucun agent ne correspond à ces filtres.'}
        </EmptyState>
      )}

      {lignes.length > 0 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {lignes.map((l) => (
            <li key={l.employee_id}
                className={`flex flex-wrap items-center gap-3 px-4 py-3 ${
                  l.paye ? 'bg-emerald-50/60' : ''
                }`}>
              <input
                type="checkbox"
                checked={l.paye}
                disabled={verrouille || cocher.isPending}
                onChange={(e) => cocher.mutate({
                  employee: l.employee_id, paye: e.target.checked,
                })}
                title={verrouille
                  ? raisonVerrou
                  : l.paye ? 'Décocher' : 'Marquer comme payé'}
                className="size-5 shrink-0"
              />

              <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                {l.matricule ?? '—'}
              </span>

              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">
                  {l.nom_prenom}
                  {l.date_sortie && (
                    <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">
                      sorti le {formatDateFr(l.date_sortie)}
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {[l.site_nom, l.mode_reglement || 'sans mode de règlement']
                    .filter(Boolean).join(' · ')}
                  {l.paye && l.coche_par_nom && (
                    <span className="ml-1.5 text-emerald-700">
                      — coché par {l.coche_par_nom}
                      {l.coche_le ? ` le ${formatDateFr(l.coche_le.slice(0, 10))}` : ''}
                    </span>
                  )}
                </span>
              </span>

              <span className="shrink-0 text-right">
                <span data-montant className="block text-sm font-semibold tabular-nums text-slate-900">
                  {formatDH(Number(l.net_a_payer))}
                </span>
                <span className="block text-xs text-slate-500 tabular-nums">
                  {Number(l.jours_travailles)} jour(s)
                </span>
              </span>

              {/* Son pointage du mois, et le retour ramène ICI : le mois
                  et les filtres sont dans l'adresse. */}
              <Link
                to={avecRetour(`../validation?agent=${encodeURIComponent(l.nom_prenom)}`)}
                className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Son pointage
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * CE QU'IL RESTE À PAYER, EN HAUT DE L'ÉCRAN.
 *
 * Le compte des payés et des non payés, les deux montants, et le geste
 * du moment : valider, demander la réouverture, ou y répondre. Un mois
 * dont la paie n'est pas encore validée le dit, plutôt que de laisser
 * cliquer pour rien.
 */
function EnTetePaiement({
  etat, mois, estAdmin, motif, setMotif,
  onValider, onRenvoyer, onRouvrir, onRepondre, enCours, erreur,
}: {
  etat: EtatPaiement
  mois: string
  estAdmin: boolean
  motif: string
  setMotif: (v: string) => void
  onValider: () => void
  onRenvoyer: () => void
  onRouvrir: () => void
  onRepondre: (approuver: boolean) => void
  enCours: boolean
  erreur: Error | null
}) {
  const reste = Number(etat.non_payes)
  return (
    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <span className="text-sm">
          <strong className="text-lg tabular-nums text-emerald-700">{etat.payes}</strong>
          {' '}payés
          <span className="mx-1.5 text-slate-300">/</span>
          <strong className={`text-lg tabular-nums ${
            reste > 0 ? 'text-red-700' : 'text-slate-400'
          }`}>{reste}</strong>
          {' '}non payés
          <span className="ml-1.5 text-slate-400">sur {etat.agents}</span>
        </span>
        <span className="text-sm text-slate-600">
          Payé : <strong data-montant className="tabular-nums">{formatDH(Number(etat.total_paye))}</strong>
          <span className="mx-1.5 text-slate-300">·</span>
          Reste : <strong data-montant className="tabular-nums">
            {formatDH(Number(etat.total_non_paye))}
          </strong>
        </span>

        <span className="ml-auto flex flex-wrap items-center gap-2">
          {etat.nouvelle_regle ? (
            <ActionsNouvelleRegle etat={etat} mois={mois} estAdmin={estAdmin}
                                  onValider={onValider} enCours={enCours} />
          ) : etat.statut === 'validee' ? (
            <span className="rounded-lg bg-emerald-100 px-3 py-1.5 text-sm font-semibold text-emerald-900">
              Validée{etat.validee_par_nom ? ` par ${etat.validee_par_nom}` : ''}
              {etat.validee_le ? ` le ${formatDateFr(etat.validee_le.slice(0, 10))}` : ''}
            </span>
          ) : etat.statut === 'reouverture_demandee' ? (
            <span className="rounded-lg bg-amber-100 px-3 py-1.5 text-sm font-semibold text-amber-900">
              Réouverture demandée
            </span>
          ) : !etat.mois_valide ? (
            <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-600">
              La paie de {mois} n’est pas encore validée
            </span>
          ) : (
            <button
              onClick={onValider}
              disabled={enCours}
              title="Les agents non cochés ne bloquent rien : ils resteront visibles comme non payés"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {enCours ? '…' : 'Valider la vérification'}
            </button>
          )}
        </span>
      </div>

      {etat.nouvelle_regle && etat.statut === 'en_cours' && etat.motif_refus && (
        <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-red-800">
          Demande refusée par l’administrateur : <strong>{etat.motif_refus}</strong>
        </p>
      )}

      {etat.nouvelle_regle && etat.statut === 'demandee' && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          {estAdmin ? (
            <>
              <input
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                placeholder="Motif du refus (facultatif)"
                className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                onClick={onRenvoyer}
                disabled={enCours}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-900 disabled:opacity-40"
              >
                Refuser
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                Les coches sont figées le temps que l’administrateur examine la demande.
              </p>
              <button
                onClick={onRenvoyer}
                disabled={enCours}
                className="rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-40"
              >
                Retirer la demande
              </button>
            </>
          )}
        </div>
      )}

      {etat.statut === 'validee' && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <input
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            placeholder={estAdmin
              ? 'Motif (facultatif pour un administrateur)'
              : 'Pourquoi la rouvrir ? (un virement rejeté, un agent revenu…)'}
            className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            onClick={onRouvrir}
            disabled={enCours || (!estAdmin && !motif.trim())}
            className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-900 disabled:opacity-40"
          >
            {estAdmin ? 'Rouvrir' : 'Demander la réouverture'}
          </button>
        </div>
      )}

      {etat.statut === 'reouverture_demandee' && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <p className="mb-2 text-sm text-slate-700">
            Motif : <strong>{etat.motif_reouverture ?? '—'}</strong>
          </p>
          {estAdmin ? (
            <div className="flex gap-2">
              <button
                onClick={() => onRepondre(true)}
                disabled={enCours}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Accorder la réouverture
              </button>
              <button
                onClick={() => onRepondre(false)}
                disabled={enCours}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
              >
                Refuser
              </button>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              En attente de l’administrateur.
            </p>
          )}
        </div>
      )}

      {erreur && <div className="mt-3"><ErrorNote>{erreur.message}</ErrorNote></div>}
    </div>
  )
}

/**
 * À PARTIR DE DÉCEMBRE 2026 : LA VALIDATION DES PAIEMENTS CLÔTURE LE MOIS.
 *
 * L'utilisateur coche, puis DEMANDE la validation. L'administrateur
 * VALIDE — demandée ou non, tout coché ou non : c'est lui qui juge que
 * l'étape est satisfaisante. Sa validation clôture le mois, et le mois
 * suivant peut alors se clôturer à son tour.
 */
function ActionsNouvelleRegle({
  etat, mois, estAdmin, onValider, enCours,
}: {
  etat: EtatPaiement
  mois: string
  estAdmin: boolean
  onValider: () => void
  enCours: boolean
}) {
  if (etat.statut === 'validee') {
    return (
      <span className="rounded-lg bg-emerald-100 px-3 py-1.5 text-sm font-semibold text-emerald-900">
        Paiements validés{etat.validee_par_nom ? ` par ${etat.validee_par_nom}` : ''}
        {etat.validee_le ? ` le ${formatDateFr(etat.validee_le.slice(0, 10))}` : ''}
        {etat.mois_cloture ? ` — ${mois} clôturé` : ''}
      </span>
    )
  }
  if (etat.statut === 'reouverture_demandee') {
    return (
      <span className="rounded-lg bg-amber-100 px-3 py-1.5 text-sm font-semibold text-amber-900">
        Réouverture demandée
      </span>
    )
  }
  if (!etat.liste_ouverte) {
    return (
      <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-600">
        {etat.statut_mois === 'validation_demandee'
          ? `La paie de ${mois} attend la validation de l’administrateur`
          : `La clôture de ${mois} n’est pas encore demandée (fenêtre « La Paie »)`}
      </span>
    )
  }
  const bouton = estAdmin ? (
    <button
      onClick={onValider}
      disabled={enCours}
      title="Même s’il reste des agents non cochés : ils resteront visibles comme non payés"
      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
    >
      {enCours ? '…' : `Valider les paiements et clôturer ${mois}`}
    </button>
  ) : null
  if (etat.statut === 'demandee') {
    return (
      <>
        <span className="rounded-lg bg-amber-100 px-3 py-1.5 text-sm font-semibold text-amber-900">
          Validation demandée{etat.demandee_par_nom ? ` par ${etat.demandee_par_nom}` : ''}
          {etat.demandee_le ? ` le ${formatDateFr(etat.demandee_le.slice(0, 10))}` : ''}
          {estAdmin ? '' : ' — attend l’administrateur'}
        </span>
        {bouton}
      </>
    )
  }
  return bouton ?? (
    <button
      onClick={onValider}
      disabled={enCours}
      title="L’administrateur vérifie ensuite et clôture le mois"
      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
    >
      {enCours ? '…' : 'Demander la validation des paiements'}
    </button>
  )
}
