import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOption } from '../../lib/options'
import { ArriveesRemplacants, CarteFichesDuJour } from '../../components/EspaceSuperviseurPlus'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { useParamUrl } from '../../lib/urlEtat'
import { COULEUR_STATUT, LIBELLE_STATUT, useAujourdhui, type StatutFiche } from '../../lib/superviseur'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { TYPES_GARDE } from '../../lib/gardes'
import { confirmer } from '../../components/Confirmation'

/**
 * LES FICHES DES SUPERVISEURS — CE QUE LE BUREAU VÉRIFIE.
 *
 * Le bureau ne retape plus : il relit. Pour chaque fiche soumise, ce
 * que le superviseur a écrit, sa remarque, et trois gestes :
 *
 *   · VALIDER — la fiche devient le pointage officiel du jour ;
 *   · CORRIGER une ligne, avec un motif — on garde ce qu'il avait
 *     écrit, pour que la correction ne soit pas une parole contre une
 *     autre ;
 *   · RETOURNER, avec un motif — il corrige et resoumet.
 *
 * Et l'onglet qui compte autant : LES FICHES MANQUANTES. Un site
 * autonome dont personne n'a rien soumis ne se voit nulle part
 * ailleurs, et sa paie sera fausse si on l'oublie.
 */
interface FicheListe {
  fiche_id: string
  site_id: string
  annexe: string
  site_principal: string | null
  jour: string
  statut: StatutFiche
  superviseur_nom: string | null
  soumise_le: string | null
  verifiee_par_nom: string | null
  agents: number
  pointes: number
  absents: number
  motif_retour: string | null
}

interface LigneDetail {
  ligne_id: string
  employee_id: string
  nom_prenom: string
  matricule: number | null
  type_garde: string | null
  type_garde_origine: string | null
  remarque: string | null
  motif_correction: string | null
  corrigee_par_nom: string | null
  remplace_par: string | null
}

/* « dansSection » : logée comme carte de l'« Espace superviseur », la
   page laisse à la section son titre et sa largeur — comme les
   fenêtres de « Sortie ». Ouverte seule, rien ne change. */
export default function FichesSuperviseursPage({ dansSection }: { dansSection?: boolean }) {
  const { companyId } = useParams()
  const qc = useQueryClient()
  const { data: aujourdhui } = useAujourdhui()
  const [jour, setJour] = useParamUrl('j')
  const [statut, setStatut] = useParamUrl('st', 'soumise')
  const [vue, setVue] = useParamUrl('vue', 'file')
  const [ouverte, setOuverte] = useState<string | null>(null)

  const leJour = jour || aujourdhui || ''
  /* TOUT LE MOIS D'UN COUP (option, liste 2) : les fiches du mois
     choisi, au lieu de jour par jour. Éteinte, rien ne change. */
  const optionMois = useOption('opt_fiches_sup_mois')
  const [periode, setPeriode] = useParamUrl('per', 'jour')
  const [moisChoisi, setMois] = useParamUrl('m')
  const parMois = optionMois && periode === 'mois' && vue !== 'manquantes'
  const leMois = moisChoisi || leJour.slice(0, 7)
  const finMois = leMois ? new Date(Date.UTC(Number(leMois.slice(0, 4)), Number(leMois.slice(5, 7)), 0))
    .toISOString().slice(0, 10) : ''

  const fiches = useQuery({
    queryKey: ['fiches-a-verifier', companyId, parMois ? leMois : leJour, statut],
    enabled: Boolean(companyId && leJour),
    refetchInterval: 60_000,
    queryFn: async (): Promise<FicheListe[]> => {
      const { data, error } = parMois
        ? await supabase.rpc('fiches_a_verifier_periode', {
            p_company: companyId, p_du: `${leMois}-01`, p_au: finMois, p_statut: statut || null,
          })
        : await supabase.rpc('fiches_a_verifier', {
            p_company: companyId, p_jour: leJour, p_statut: statut || null,
          })
      if (error) throw error
      return (data ?? []) as FicheListe[]
    },
  })

  /* OÙ ÉTAIT LE TÉLÉPHONE (option « Pointage avec position »). Une
     fiche remplie loin du site est marquée en orange. Rien n'est
     bloqué : c'est une information pour le bureau. */
  const optionPosition = useOption('opt_pointage_position')
  const positions = useQuery({
    queryKey: ['positions-des-fiches', companyId, parMois ? leMois : leJour],
    enabled: Boolean(optionPosition && companyId && leJour),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('positions_des_fiches', {
        p_company: companyId, p_du: parMois ? `${leMois}-01` : leJour, p_au: parMois ? finMois : leJour,
      })
      if (error) throw error
      const m = new Map<string, { distance_m: number | null; loin: boolean }>()
      for (const p of (data ?? []) as { site_id: string; jour: string; distance_m: number | null; loin: boolean }[]) {
        m.set(`${p.site_id}|${String(p.jour).slice(0, 10)}`,
          { distance_m: p.distance_m == null ? null : Number(p.distance_m), loin: Boolean(p.loin) })
      }
      return m
    },
  })

  const manquantes = useQuery({
    queryKey: ['fiches-manquantes', companyId, leJour],
    enabled: Boolean(companyId && leJour) && vue === 'manquantes',
    queryFn: async () => {
      const { data, error } = await supabase.rpc('fiches_manquantes', {
        p_company: companyId, p_jour: leJour,
      })
      if (error) throw error
      return (data ?? []) as {
        site_id: string; annexe: string; site_principal: string | null
        superviseur_nom: string | null; agents: number
      }[]
    },
  })

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['fiches-a-verifier'] })
    qc.invalidateQueries({ queryKey: ['fiches-manquantes'] })
    qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
    qc.invalidateQueries({ queryKey: ['periode-du-mois'] })
  }

  const agir = useMutation({
    mutationFn: async (
      { fiche, quoi, motif }: { fiche: string; quoi: 'valider' | 'retourner'; motif?: string },
    ) => {
      if (quoi === 'valider') {
        const { error } = await supabase.rpc('fiche_verifier', { p_fiche: fiche })
        if (error) throw error
      } else {
        const { error } = await supabase.rpc('fiche_retourner', {
          p_fiche: fiche, p_motif: motif,
        })
        if (error) throw error
      }
    },
    onSuccess: rafraichir,
  })

  /* VALIDER LES CONFORMES D'UN COUP (option, liste 4). Conforme : soumise,
     chaque agent pointé, et pas remplie loin du site. Chacune passe par
     la même validation qu'un clic sur « Valider la fiche ». */
  const optConformes = useOption('opt_valider_conformes')
  // LA CINQUIÈME LISTE (BLOC 134) — chacune éteinte, rien ne change.
  const optCarte = useOption('opt_carte_fiches_jour')
  const optArrivees = useOption('opt_arrivee_remplacant')
  const conformes = (fiches.data ?? []).filter((f) => f.statut === 'soumise'
    && f.agents > 0 && f.pointes >= f.agents
    && !positions.data?.get(`${f.site_id}|${String(f.jour).slice(0, 10)}`)?.loin)
  const validerConformes = useMutation({
    mutationFn: async () => {
      const liste = conformes
      if (!await confirmer(
        `${liste.length} fiche(s) complète(s), remplie(s) sur place, deviendront le pointage officiel.`,
        { titre: 'Valider les fiches conformes', ok: 'Valider' })) return
      for (const f of liste) {
        const { error } = await supabase.rpc('fiche_verifier', { p_fiche: f.fiche_id })
        if (error) throw error
      }
    },
    onSettled: rafraichir,
  })

  return (
    <div className={dansSection ? '' : 'mx-auto max-w-4xl'}>
{!dansSection && (
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Fiches superviseurs</h1>
        <p className="text-sm text-slate-500">
          Ce que les superviseurs ont saisi depuis leur téléphone. Vous ne retapez
          plus : vous relisez, vous corrigez si besoin, et vous validez — la fiche
          devient alors le pointage officiel du jour.
        </p>
      </div>
      )}
      {optCarte && companyId && leJour && !parMois && <CarteFichesDuJour companyId={companyId} jour={leJour} />}
      {optArrivees && companyId && leJour && !parMois && <ArriveesRemplacants companyId={companyId} jour={leJour} />}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {optionMois && vue !== 'manquantes' && (
          <div className="flex overflow-hidden rounded-lg border border-slate-300">
            {([['jour', 'Par jour'], ['mois', 'Tout le mois']] as const).map(([v, l]) => (
              <button
                key={v}
                onClick={() => setPeriode(v)}
                className={`px-3 py-2 text-sm font-medium ${
                  (parMois ? 'mois' : 'jour') === v ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        {parMois ? (
          <input
            type="month"
            value={leMois}
            onChange={(e) => setMois(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        ) : (
          <input
            type="date"
            value={leJour}
            onChange={(e) => setJour(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        )}
        <div className="flex overflow-hidden rounded-lg border border-slate-300">
          {([['file', 'À vérifier'], ['manquantes', 'Fiches manquantes']] as const)
            .map(([v, l]) => (
            <button
              key={v}
              onClick={() => setVue(v)}
              className={`px-3 py-2 text-sm font-medium ${
                vue === v ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        {vue === 'file' && (
          <select
            value={statut}
            onChange={(e) => setStatut(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Tous les états</option>
            <option value="soumise">Soumises</option>
            <option value="brouillon">Brouillons</option>
            <option value="verifiee">Vérifiées</option>
            <option value="retournee">Retournées</option>
          </select>
        )}
      </div>

      {agir.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(agir.error as Error)}</ErrorNote></div>
      )}
      {optConformes && vue !== 'manquantes' && conformes.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <span className="min-w-0 flex-1 text-sm text-emerald-900">
            {conformes.length} fiche(s) n’ont rien à corriger : complètes et remplies sur place.
          </span>
          <button type="button" data-testid="valider-conformes"
            onClick={() => validerConformes.mutate()} disabled={validerConformes.isPending || agir.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {validerConformes.isPending ? 'Validation…' : `Valider les ${conformes.length} fiches conformes`}
          </button>
        </div>
      )}
      {validerConformes.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(validerConformes.error as Error)}</ErrorNote></div>
      )}

      {vue === 'manquantes' ? (
        <>
          {manquantes.isLoading && <Spinner label="Chargement…" />}
          {(manquantes.data ?? []).length === 0 && !manquantes.isLoading && (
            <EmptyState>
              Aucune fiche manquante ce jour-là : tous les sites autonomes ont soumis.
            </EmptyState>
          )}
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(manquantes.data ?? []).map((m) => (
              <li key={m.site_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">
                    {m.annexe}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {m.site_principal ?? 'sans site principal'} · {m.agents} agent(s)
                    {m.superviseur_nom ? ` · ${m.superviseur_nom}` : ''}
                  </span>
                </span>
                <span className="shrink-0 rounded-lg bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">
                  Rien de soumis
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          {fiches.isLoading && <Spinner label="Chargement…" />}
          {fiches.error && <ErrorNote>{messageErreur(fiches.error as Error)}</ErrorNote>}
          {(fiches.data ?? []).length === 0 && !fiches.isLoading && (
            <EmptyState>Aucune fiche dans cet état {parMois ? 'ce mois-là' : 'ce jour-là'}.</EmptyState>
          )}

          <ul className="space-y-3">
            {(fiches.data ?? []).map((f) => (
              <li key={f.fiche_id} className="rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900">
                      {f.annexe}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {f.site_principal ?? 'sans site principal'} ·{' '}
                      {formatDateFr(f.jour)}
                      {f.superviseur_nom ? ` · ${f.superviseur_nom}` : ''}
                      {f.soumise_le
                        ? ` · soumise à ${new Date(f.soumise_le).toLocaleTimeString('fr-FR',
                            { hour: '2-digit', minute: '2-digit' })}`
                        : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-slate-500">
                    <span className="block tabular-nums">
                      {f.pointes}/{f.agents} pointés
                    </span>
                    {f.absents > 0 && (
                      <span className="block font-medium text-red-700">
                        {f.absents} absent(s)
                      </span>
                    )}
                  </span>
                  {optionPosition && (() => {
                    const pos = positions.data?.get(`${f.site_id}|${String(f.jour).slice(0, 10)}`)
                    // Un site sans position enregistrée : pas de distance à montrer.
                    if (!pos || pos.distance_m == null) return null
                    const km = pos.distance_m >= 1000
                      ? `${(pos.distance_m / 1000).toFixed(1).replace('.', ',')} km`
                      : `${Math.round(pos.distance_m)} m`
                    return pos.loin ? (
                      <span
                        title="Le téléphone du superviseur était loin du site quand la fiche a été remplie"
                        className="shrink-0 rounded-lg bg-orange-100 px-2 py-1 text-xs font-semibold text-orange-800"
                      >
                        Loin du site · {km}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-slate-400" title="Distance du téléphone au site">
                        Sur place · {km}
                      </span>
                    )
                  })()}
                  <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${
                    COULEUR_STATUT[f.statut]
                  }`}>
                    {LIBELLE_STATUT[f.statut]}
                  </span>
                  <button
                    onClick={() => setOuverte(ouverte === f.fiche_id ? null : f.fiche_id)}
                    className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {ouverte === f.fiche_id ? 'Replier' : 'Ouvrir'}
                  </button>
                </div>

                {f.motif_retour && (
                  <p className="mx-4 mb-3 rounded-lg bg-red-50 p-2 text-xs text-red-900">
                    Retournée : {f.motif_retour}
                  </p>
                )}

                {ouverte === f.fiche_id && (
                  <DetailFiche
                    fiche={f}
                    onFait={rafraichir}
                    onValider={() => agir.mutate({ fiche: f.fiche_id, quoi: 'valider' })}
                    onRetourner={(motif) =>
                      agir.mutate({ fiche: f.fiche_id, quoi: 'retourner', motif })}
                    enCours={agir.isPending}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function DetailFiche({
  fiche, onFait, onValider, onRetourner, enCours,
}: {
  fiche: FicheListe
  onFait: () => void
  onValider: () => void
  onRetourner: (motif: string) => void
  enCours: boolean
}) {
  const qc = useQueryClient()
  const [motif, setMotif] = useState('')
  const [corrige, setCorrige] = useState<string | null>(null)

  const lignes = useQuery({
    queryKey: ['fiche-detail', fiche.fiche_id],
    queryFn: async (): Promise<LigneDetail[]> => {
      const { data, error } = await supabase.rpc('fiche_detail', { p_fiche: fiche.fiche_id })
      if (error) throw error
      return (data ?? []) as LigneDetail[]
    },
  })

  const corriger = useMutation({
    mutationFn: async (
      { ligne, type, motif: m }: { ligne: string; type: string; motif: string },
    ) => {
      const { error } = await supabase.rpc('fiche_corriger', {
        p_ligne: ligne, p_type: type, p_motif: m,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fiche-detail', fiche.fiche_id] })
      setCorrige(null)
      onFait()
    },
  })

  const modifiable = fiche.statut === 'soumise'

  return (
    <div className="border-t border-slate-100 p-4">
      {corriger.error && (
        <div className="mb-2"><ErrorNote>{messageErreur(corriger.error as Error)}</ErrorNote></div>
      )}

      <ul className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {(lignes.data ?? []).map((l) => (
          <li key={l.ligne_id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-slate-800">{l.nom_prenom}</span>
              {l.remarque && (
                <span className="block truncate text-xs text-slate-600">« {l.remarque} »</span>
              )}
              {l.remplace_par && (
                <span className="block truncate text-xs text-amber-700">
                  remplacé par {l.remplace_par}
                </span>
              )}
              {l.motif_correction && (
                <span className="block truncate text-xs text-sky-700">
                  corrigé par {l.corrigee_par_nom} : {l.motif_correction}
                </span>
              )}
            </span>

            {/* Ce que le superviseur avait écrit reste lisible, barré. */}
            {l.type_garde_origine && (
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500 line-through">
                {l.type_garde_origine}
              </span>
            )}
            <span className="shrink-0 rounded bg-slate-900 px-2 py-0.5 text-sm font-bold text-white">
              {l.type_garde ?? '·'}
            </span>

            {modifiable && (
              corrige === l.ligne_id ? (
                <form
                  className="flex w-full flex-wrap gap-2 pt-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    corriger.mutate({
                      ligne: l.ligne_id,
                      type: String(f.get('type')),
                      motif: String(f.get('motif')),
                    })
                  }}
                >
                  <select name="type" defaultValue={l.type_garde ?? 'X'}
                          className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
                    {/* Les CODES que la base connaît, pas les symboles
                        imprimés : « AJ » et non « A », sans quoi la
                        correction est refusée au moment de l'envoi. */}
                    {TYPES_GARDE.filter((g) => !g.retiree).map((g) => (
                      <option key={g.code} value={g.code}>
                        {g.symbole} — {g.label}
                      </option>
                    ))}
                  </select>
                  <input
                    name="motif"
                    required
                    placeholder="Pourquoi ? (le superviseur le lira)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  />
                  <button className="rounded-lg bg-slate-900 px-3 py-1 text-sm font-semibold text-white">
                    Corriger
                  </button>
                  <button type="button" onClick={() => setCorrige(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1 text-sm">
                    Annuler
                  </button>
                </form>
              ) : (
                <button
                  onClick={() => setCorrige(l.ligne_id)}
                  className="shrink-0 rounded-lg border border-slate-300 px-2 py-0.5 text-xs text-slate-600"
                >
                  Corriger
                </button>
              )
            )}
          </li>
        ))}
      </ul>

      {modifiable && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onValider}
            disabled={enCours}
            title="La fiche devient le pointage officiel de ce jour"
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Valider la fiche
          </button>
          <input
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            placeholder="Motif du retour…"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            onClick={() => onRetourner(motif)}
            disabled={enCours || !motif.trim()}
            className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-900 disabled:opacity-40"
          >
            Retourner au superviseur
          </button>
        </div>
      )}

      {fiche.statut === 'verifiee' && (
        <p className="text-sm text-emerald-800">
          Vérifiée{fiche.verifiee_par_nom ? ` par ${fiche.verifiee_par_nom}` : ''} — ces
          journées sont dans le pointage du mois.
        </p>
      )}
    </div>
  )
}
