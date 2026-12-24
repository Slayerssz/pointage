import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useApercuMois, usePaieInvalidation, moisLabel, MOIS_FR } from '../../lib/paie'
import { Chip, ErrorNote } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { useOption } from '../../lib/options'
import { useSociete } from '../../lib/queries'
import { sauvegarderMoisExcel } from '../../lib/sauvegardeMois'
import { lancerFete, nomDuMois } from '../../components/FeteCloture'

/** Mois précédent : c'est celui qu'on clôture le plus souvent. */
function moisParDefaut(): { annee: number; mois: number } {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - 1)
  return { annee: d.getFullYear(), mois: d.getMonth() + 1 }
}

/**
 * Clôture du pointage d'un mois : une fois validé, le mois part dans
 * « La Paie » et le pointage de ce mois n'est plus modifiable.
 */
export default function ValidationMois({ companyId }: { companyId: string | undefined }) {
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const [ouvert, setOuvert] = useState(false)
  // MOIS EN COURS MIS EN AVANT (option, liste 4).
  const optMoisEnCours = useOption('opt_mois_en_cours')
  const auj = new Date()
  const defaut = moisParDefaut()
  const [annee, setAnnee] = useState(defaut.annee)
  const [mois, setMois] = useState(defaut.mois)
  const [confirme, setConfirme] = useState(false)

  const { data: apercu, isLoading } = useApercuMois(companyId, annee, mois)
  const invalider = usePaieInvalidation(companyId)
  const optionResume = useOption('opt_resume_cloture')
  const optionSauvegarde = useOption('opt_sauvegarde_mois')
  const optionFete = useOption('opt_fete_cloture')
  // IDÉE 147 de l'assistant : un problème grave bloque la clôture ; l'administrateur peut forcer.
  const optionBlocage = useOption('opt_asst_blocage_cloture')
  const [force, setForce] = useState(false)
  const { data: graves } = useQuery({
    queryKey: ['blocage-cloture', companyId, annee, mois],
    enabled: Boolean(companyId) && optionBlocage && confirme,
    queryFn: async () => {
      const { data } = await supabase.rpc('resume_cloture_mois', { p_company: companyId!, p_annee: annee, p_mois: mois })
      const r = (data ?? {}) as { jours_non_pointes?: number; demandes?: number }
      const l: string[] = []
      if ((r.jours_non_pointes ?? 0) > 0) l.push(`${r.jours_non_pointes} jour(s) non pointé(s) : ils seront payés comme vides.`)
      if ((r.demandes ?? 0) > 0) l.push(`${r.demandes} demande(s) de congé ou d’avance en attente.`)
      return l
    },
  })
  const bloqueParAssistant = optionBlocage && (graves?.length ?? 0) > 0 && !force
  const { data: societe } = useSociete(companyId)
  const [sauvegarde, setSauvegarde] = useState<
    { etat: 'en_cours' } | { etat: 'faite'; lignes: number } | { etat: 'echec'; message: string } | null
  >(null)

  /* LA SAUVEGARDE EXCEL, juste après la validation. Elle ne fait que
     lire : si elle échoue, le mois reste validé, et on le dit. */
  const sauvegarder = async () => {
    if (!companyId) return
    setSauvegarde({ etat: 'en_cours' })
    try {
      const r = await sauvegarderMoisExcel({
        companyId, entreprise: societe?.name ?? 'Societe', annee, mois,
      })
      setSauvegarde({ etat: 'faite', lignes: r.lignes })
    } catch (e) {
      setSauvegarde({ etat: 'echec', message: (e as Error).message })
    }
  }

  const valider = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('valider_pointage_mois', {
        p_company: companyId!,
        p_annee: annee,
        p_mois: mois,
      })
      if (error) throw error
    },
    onSuccess: () => {
      invalider()
      setConfirme(false)
      if (optionSauvegarde) void sauvegarder()
      // FÊTE DE CLÔTURE (option) : un petit merci, rien d'autre.
      if (optionFete) lancerFete(`${nomDuMois(annee, mois)} validé 🎉`)
    },
  })

  const annees = Array.from({ length: 4 }, (_, i) => new Date().getFullYear() - i)
  const dejaCloture = apercu && apercu.statut !== 'ouvert'
  const bloquant = apercu ? apercu.en_attente > 0 : false

  /**
   * LA CLÔTURE S'OUVRE LE DERNIER JOUR DU MOIS — pas avant : il reste
   * des journées à pointer. Un mois déjà révolu reste clôturable, sans
   * quoi on ne pourrait plus jamais fermer novembre une fois décembre
   * commencé.
   */
  const dernierJour = new Date(annee, mois, 0)
  const aujourdHui = new Date()
  aujourdHui.setHours(0, 0, 0, 0)
  const moisFini = aujourdHui >= new Date(
    dernierJour.getFullYear(), dernierJour.getMonth(), dernierJour.getDate(),
  )

  if (!ouvert) {
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <div>
          <p className="text-sm font-medium text-slate-800">Clôture du mois</p>
          <p className="text-xs text-slate-500">
            Valider tout le pointage d’un mois pour l’envoyer dans La Paie.
          </p>
        </div>
        <button
          onClick={() => setOuvert(true)}
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
        >
          Valider un mois →
        </button>
      </div>
    )
  }

  return (
    <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Clôture du mois</p>
          <p className="text-xs text-slate-500">
            Une fois validé, le pointage de ce mois est verrouillé et la paie est générée.
          </p>
        </div>
        <button onClick={() => setOuvert(false)} className="text-sm text-slate-500 hover:text-slate-800">
          Fermer
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select
          value={mois}
          onChange={(e) => { setMois(Number(e.target.value)); setConfirme(false) }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          {MOIS_FR.map((m, i) => {
            const enCours = optMoisEnCours && annee === auj.getFullYear() && i === auj.getMonth()
            return (
              <option key={m} value={i + 1} style={enCours ? { color: '#b45309', fontWeight: 700 } : undefined}>
                {enCours ? `${m} · en cours` : m}
              </option>
            )
          })}
        </select>
        <select
          value={annee}
          onChange={(e) => { setAnnee(Number(e.target.value)); setConfirme(false) }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          {annees.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        {isLoading && <span className="text-sm text-slate-400">Vérification…</span>}
        {apercu && dejaCloture && (
          <Chip tone={apercu.statut === 'paie_validee' ? 'green' : 'blue'}>
            {apercu.statut === 'paie_validee' ? 'Paie déjà validée' : 'Mois déjà clôturé'}
          </Chip>
        )}
      </div>

      {apercu && !dejaCloture && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Employés actifs" value={apercu.employes_actifs} />
            <Stat label="Jours validés" value={apercu.valides} />
            <Stat label="Photos en attente" value={apercu.en_attente} alerte={apercu.en_attente > 0} />
            <Stat label="Sans salaire saisi" value={apercu.sans_salaire} alerte={apercu.sans_salaire > 0} />
          </div>

          {bloquant && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Il reste <strong>{apercu.en_attente}</strong> photo(s) à valider sur {moisLabel(annee, mois)}.
              Traitez-les avant de clôturer le mois.
            </div>
          )}
          {!bloquant && apercu.sans_salaire > 0 && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <strong>{apercu.sans_salaire}</strong> employé(s) actif(s) n’ont pas de salaire renseigné :
              ils apparaîtront à 0 DH dans la paie.
            </div>
          )}

          {valider.error && (
            <div className="mb-3">
              <ErrorNote>{valider.error.message}</ErrorNote>
            </div>
          )}

          {!moisFini ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              {moisLabel(annee, mois)} n’est pas terminé : la clôture s’ouvre le
              dernier jour du mois.
            </p>
          ) : !confirme ? (
            <button
              onClick={() => setConfirme(true)}
              disabled={bloquant}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              Valider le pointage de {moisLabel(annee, mois)}
            </button>
          ) : (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3">
              {optionResume && companyId && (
                <ResumeCloture companyId={companyId} annee={annee} mois={mois} />
              )}
              <p className="mb-2 text-sm text-emerald-900">
                Confirmer la clôture de <strong>{moisLabel(annee, mois)}</strong> ?{' '}
                {estAdmin
                  ? 'Vous validez directement : la paie du mois est close dans la foulée.'
                  : 'Le pointage de ce mois ne sera plus modifiable sans l’accord de '
                    + 'l’administrateur.'}
              </p>
              {optionBlocage && (graves?.length ?? 0) > 0 && (
                <div data-testid="blocage-cloture" className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                  <p className="font-semibold">L’assistant bloque la clôture : un problème grave reste.</p>
                  {graves!.map((g) => <p key={g}>• {g}</p>)}
                  {estAdmin && (
                    <label className="mt-1 flex items-center gap-2 text-red-900">
                      <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> Clôturer quand même (administrateur)
                    </label>
                  )}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirme(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Annuler
                </button>
                <button
                  onClick={() => valider.mutate()}
                  disabled={valider.isPending || bloqueParAssistant}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {valider.isPending ? 'Validation…' : 'Oui, clôturer le mois'}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {apercu && dejaCloture && (
        <p className="text-sm text-slate-600">
          {moisLabel(annee, mois)} est clôturé. La suite se passe dans l’onglet <strong>Paie</strong>.
        </p>
      )}

      {/* La sauvegarde Excel : après une validation, ou à la demande sur
          un mois déjà clôturé (pour en refaire une copie). */}
      {optionSauvegarde && apercu && dejaCloture && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => void sauvegarder()}
            disabled={sauvegarde?.etat === 'en_cours'}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {sauvegarde?.etat === 'en_cours' ? 'Préparation…' : 'Télécharger la sauvegarde Excel'}
          </button>
          {sauvegarde?.etat === 'faite' && (
            <span className="text-xs text-emerald-700">
              Fichier téléchargé ({sauvegarde.lignes} lignes de paie) : rangez-le dans le
              dossier Google Drive du mois.
            </span>
          )}
          {sauvegarde?.etat === 'echec' && (
            <span className="text-xs text-red-700">
              Sauvegarde impossible : {sauvegarde.message}. Le mois reste validé.
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, alerte }: { label: string; value: number; alerte?: boolean }) {
  return (
    <div className={`rounded-xl border px-3 py-2 ${alerte ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
      <p className={`text-lg font-semibold ${alerte ? 'text-amber-700' : 'text-slate-900'}`}>{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  )
}

/**
 * CE QUI MANQUE, AVANT DE CLÔTURER (option « Résumé avant la clôture »).
 *
 * Quatre questions qu'on se posait de tête au moment de valider : des
 * jours sans pointage ? des agents sans ligne de paie ? des heures
 * au-delà du plafond ? des demandes qui attendent ? Le résumé les pose
 * et y répond. Il ne bloque rien : on valide en connaissance de cause.
 */
interface Resume {
  jours_non_pointes: number
  agents_non_pointes: { nom: string; site: string; jours: number }[]
  paie_calculee: boolean
  agents_sans_ligne: { nom: string; site: string }[]
  heures_au_dela: { nom: string; site: string; heures_sup: number }[]
  demandes: Record<'conge' | 'avance' | 'materiel' | 'sortie' | 'salaire', number>
}

function ResumeCloture({ companyId, annee, mois }:
  { companyId: string; annee: number; mois: number }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['resume-cloture', companyId, annee, mois],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('resume_cloture_mois', {
        p_company: companyId, p_annee: annee, p_mois: mois,
      })
      if (error) throw error
      return data as Resume
    },
  })
  if (isLoading) return <p className="mb-3 text-sm text-slate-500">Résumé du mois…</p>
  if (error || !data) {
    return (
      <p className="mb-3 text-xs text-slate-500">
        Le résumé n’a pas pu être lu ({(error as Error | null)?.message ?? 'réponse vide'}) :
        la clôture reste possible.
      </p>
    )
  }
  const demandes = Object.values(data.demandes ?? {}).reduce((t, n) => t + Number(n || 0), 0)
  const lignes: { ok: boolean; texte: string; detail?: string }[] = [
    {
      ok: data.jours_non_pointes === 0,
      texte: data.jours_non_pointes === 0
        ? 'Tous les jours sont pointés.'
        : `${data.jours_non_pointes} jour(s) non pointé(s), chez ${data.agents_non_pointes.length} agent(s).`,
      detail: data.agents_non_pointes.slice(0, 5)
        .map((a) => `${a.nom} (${a.site}) : ${a.jours} j`).join(' · '),
    },
    {
      ok: data.paie_calculee ? data.agents_sans_ligne.length === 0 : true,
      texte: !data.paie_calculee
        ? 'La paie sera calculée à la validation.'
        : data.agents_sans_ligne.length === 0
          ? 'Chaque agent a sa ligne de paie.'
          : `${data.agents_sans_ligne.length} agent(s) sans ligne de paie.`,
      detail: data.agents_sans_ligne.slice(0, 5).map((a) => a.nom).join(' · '),
    },
    {
      ok: data.heures_au_dela.length === 0,
      texte: data.heures_au_dela.length === 0
        ? 'Personne au-delà de son plafond d’heures.'
        : `${data.heures_au_dela.length} agent(s) au-delà de leur plafond d’heures.`,
      detail: data.heures_au_dela.slice(0, 5)
        .map((a) => `${a.nom} : ${Number(a.heures_sup).toLocaleString('fr-FR')} h sup.`).join(' · '),
    },
    {
      ok: demandes === 0,
      texte: demandes === 0
        ? 'Aucune demande en attente.'
        : `${demandes} demande(s) en attente : ${[
            data.demandes.conge && `${data.demandes.conge} congé`,
            data.demandes.avance && `${data.demandes.avance} avance`,
            data.demandes.materiel && `${data.demandes.materiel} tenue`,
            data.demandes.sortie && `${data.demandes.sortie} sortie`,
            data.demandes.salaire && `${data.demandes.salaire} salaire`,
          ].filter(Boolean).join(', ')}.`,
    },
  ]
  return (
    <div className="mb-3 rounded-lg border border-slate-200 bg-white p-3">
      <p className="mb-2 text-sm font-semibold text-slate-800">
        Avant de clôturer {moisLabel(annee, mois)}
      </p>
      <ul className="space-y-1.5">
        {lignes.map((l, i) => (
          <li key={i} className="text-sm">
            <span className={l.ok ? 'text-emerald-700' : 'text-amber-700'}>
              {l.ok ? '✓' : '!'}
            </span>{' '}
            <span className="text-slate-800">{l.texte}</span>
            {!l.ok && l.detail && (
              <span className="mt-0.5 block pl-4 text-xs text-slate-500">{l.detail}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
