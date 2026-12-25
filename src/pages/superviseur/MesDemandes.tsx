import { useMots } from '../../lib/langue'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMesPermissions, useMesSites } from '../../lib/superviseur'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { useEffect, useRef, useState } from 'react'
import { refusTraduit } from '../../lib/mots'
import { photoReduite } from '../../lib/demandesRh'
import { dataUrlEnBlob, deposerPiece } from '../../lib/piecesNotes'
import { useOption } from '../../lib/options'
import { useAuth } from '../../contexts/AuthContext'
import { confirmer } from '../../components/Confirmation'

/**
 * CE QU'IL A DEMANDÉ, ET CE QU'ON LUI A RÉPONDU.
 *
 * Le superviseur demande ; le bureau décide. Sans cet écran, il
 * demande dans le vide : il ne sait pas si la sortie qu'il a réclamée
 * mardi a été accordée, ni pourquoi le salaire qu'il proposait a été
 * refusé. Le motif du refus est ici, écrit par celui qui a tranché —
 * c'est la moitié de la conversation qui manquait.
 */
interface DemandeSortie {
  id: string
  agent: string
  site: string
  date_sortie: string
  statut: string
  motif: string | null
  motif_decision: string | null
  demande_le: string
  decide_le: string | null
}

interface PropositionSalaire {
  id: string
  qui: string
  montant: number
  du: string | null
  statut: string
  motif: string | null
  motif_decision: string | null
  propose_le: string
}

const TEINTE: Record<string, string> = {
  en_attente: 'bg-amber-100 text-amber-800',
  confirmee: 'bg-emerald-100 text-emerald-800',
  approuvee: 'bg-emerald-100 text-emerald-800',
  refusee: 'bg-red-100 text-red-800',
  acceptee: 'bg-sky-100 text-sky-800',
  livree: 'bg-emerald-100 text-emerald-800',
}

const MOT: Record<string, string> = {
  en_attente: 'En attente',
  confirmee: 'Acceptée',
  approuvee: 'Approuvée',
  refusee: 'Refusée',
}

function jour(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('fr-FR')
}

function Etat({ statut }: { statut: string }) {
  const t = useMots()
  const traduit = t('st_' + statut)
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
      TEINTE[statut] ?? 'bg-slate-100 text-slate-700'}`}>
      {traduit !== 'st_' + statut ? traduit : (MOT[statut] ?? statut)}
    </span>
  )
}

interface DemandeCongeAvance {
  id: string; genre: 'conge' | 'avance'; agent: string; site: string
  du: string; au: string | null; montant: number | null; statut: string
  motif: string | null; motif_decision: string | null; demande_le: string
}
interface DemandeMateriel {
  id: string; site: string; libelle: string; quantite: number; statut: string
  motif: string | null; motif_decision: string | null; demande_le: string
}

/** La réponse du bureau, quand il en a donné une. */
function Reponse({ statut, motif }: { statut: string; motif: string | null }) {
  if (statut === 'en_attente' || !motif) return null
  return (
    <p className={`mt-2 rounded-lg px-3 py-2 text-xs ${
      statut === 'refusee' ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
      {motif}
    </p>
  )
}

export default function MesDemandes() {
  const t = useMots()
  const sorties = useQuery({
    queryKey: ['mes-demandes-sortie'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_demandes_sortie')
      if (error) throw error
      return (data ?? []) as DemandeSortie[]
    },
  })

  const salaires = useQuery({
    queryKey: ['mes-propositions-salaire'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_propositions_salaire')
      if (error) throw error
      return (data ?? []) as PropositionSalaire[]
    },
  })

  /* BLOC 101 — congés, avances, matériel. Une base qui n'a pas encore
     le bloc répond « fonction absente » : on ne montre alors rien de
     plus, et l'écran d'avant reste intact. */
  const qc = useQueryClient()
  const { data: permissions } = useMesPermissions()
  const congesAvances = useQuery({
    queryKey: ['mes-demandes-conge-avance'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_demandes_conge_avance')
      if (error) return [] as DemandeCongeAvance[]
      return (data ?? []) as DemandeCongeAvance[]
    },
  })
  const materiel = useQuery({
    queryKey: ['mes-demandes-materiel'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_demandes_materiel')
      if (error) return [] as DemandeMateriel[]
      return (data ?? []) as DemandeMateriel[]
    },
  })
  const retirer = useMutation({
    mutationFn: async ({ genre, id }: { genre: string; id: string }) => {
      const { error } = await supabase.rpc('annuler_ma_demande', { p_genre: genre, p_id: id })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['mes-demandes-conge-avance'] })
      qc.invalidateQueries({ queryKey: ['mes-demandes-materiel'] })
    },
  })
  /* ANNULER UNE DEMANDE (option, liste 4) : la sortie demandée et le
     salaire proposé se retirent aussi, tant que le bureau n'a rien dit. */
  const optAnnuler = useOption('opt_annuler_demande')
  const retirerAutre = useMutation({
    mutationFn: async ({ genre, id }: { genre: 'sortie' | 'salaire'; id: string }) => {
      if (!await confirmer(t('annulerDemandeQ'), { arabe: t.rtl, danger: true })) return
      const { error } = await supabase.rpc('retirer_ma_demande', { p_genre: genre, p_id: id })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['mes-demandes-sortie'] })
      qc.invalidateQueries({ queryKey: ['mes-propositions-salaire'] })
    },
  })
  /* RÉPONSE VISIBLE (option) : passer ici, c'est avoir vu les réponses. */
  const optReponse = useOption('opt_reponse_visible')
  const { profile } = useAuth()
  useEffect(() => {
    if (!optReponse || !congesAvances.data) return
    localStorage.setItem(`reponses-vues:${profile?.user_id ?? ''}`, JSON.stringify(Object.fromEntries(
      congesAvances.data.filter((d) => d.statut !== 'en_attente').map((d) => [d.id, d.statut]))))
  }, [optReponse, congesAvances.data, profile?.user_id])
  // CANDIDAT ENVOYÉ PAR LE SUPERVISEUR (option, liste 5).
  const optCandidat = useOption('opt_candidat_superviseur')
  const peutDemander = Boolean(permissions?.demander_conge || permissions?.demander_avance
    || permissions?.demander_materiel)

  const erreur = sorties.error ?? salaires.error ?? retirer.error ?? retirerAutre.error
  const rien = (sorties.data?.length ?? 0) === 0 && (salaires.data?.length ?? 0) === 0
    && (congesAvances.data?.length ?? 0) === 0 && (materiel.data?.length ?? 0) === 0

  return (
    <div className="pb-6">
      <h1 className="text-lg font-semibold text-slate-900">{t('mesDemandes')}</h1>
      <p className="mt-1 text-sm text-slate-500">
        {t('cequeVousAvezDemande')}
      </p>

      {peutDemander && (
        <div className="mt-4 grid gap-2">
          {peutDemander && (
            <Link to="nouvelle"
                  className="block rounded-xl bg-emerald-600 px-4 py-3 text-center text-base font-semibold text-white">
              {t('nouvelleDemande')}
            </Link>
          )}
        </div>
      )}

      {optCandidat && <Candidats />}

      {erreur && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {messageErreur(erreur)}
        </p>
      )}

      {(sorties.isLoading || salaires.isLoading) && (
        <p className="mt-6 text-sm text-slate-500">{t('chargement')}</p>
      )}

      {!sorties.isLoading && !salaires.isLoading && !erreur && rien && (
        <p className="mt-10 text-center text-sm text-slate-500">
          {t('rienDemande')}
        </p>
      )}

      {(congesAvances.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('congesDemandes')}
          </h2>
          <ul className="mt-2 space-y-2">
            {congesAvances.data!.map((d) => (
              <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{d.agent}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {t(d.genre === 'conge' ? 'demandeConge' : 'demandeAvance')} · {d.site}
                      {' · '}{jour(d.du)}{d.au ? ` → ${jour(d.au)}` : ''}
                      {d.montant != null ? ` · ${Number(d.montant).toLocaleString('fr-FR')} ${t('dirhams')}` : ''}
                    </p>
                  </div>
                  <Etat statut={d.statut} />
                </div>
                {d.motif && <p className="mt-2 text-xs italic text-slate-600">« {d.motif} »</p>}
                <Reponse statut={d.statut} motif={d.motif_decision} />
                {d.statut === 'en_attente' && (
                  <button onClick={() => retirer.mutate({ genre: d.genre, id: d.id })}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(materiel.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('materielDemande')}
          </h2>
          <ul className="mt-2 space-y-2">
            {materiel.data!.map((d) => (
              <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{d.quantite} × {d.libelle}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{d.site} · {jour(d.demande_le)}</p>
                  </div>
                  <Etat statut={d.statut} />
                </div>
                <Reponse statut={d.statut} motif={d.motif_decision} />
                {d.statut === 'en_attente' && (
                  <button onClick={() => retirer.mutate({ genre: 'materiel', id: d.id })}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(sorties.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('sortiesDemandees')}
          </h2>
          <ul className="mt-2 space-y-2">
            {sorties.data!.map((d) => (
              <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{d.agent}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {d.site} · sortie au {jour(d.date_sortie)}
                    </p>
                  </div>
                  <Etat statut={d.statut} />
                </div>
                {d.motif && (
                  <p className="mt-2 text-xs italic text-slate-600">« {d.motif} »</p>
                )}
                <Reponse statut={d.statut} motif={d.motif_decision} />
                {optAnnuler && d.statut === 'en_attente' && (
                  <button onClick={() => retirerAutre.mutate({ genre: 'sortie', id: d.id })}
                          disabled={retirerAutre.isPending}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(salaires.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('salairesProposes')}
          </h2>
          <ul className="mt-2 space-y-2">
            {salaires.data!.map((p) => (
              <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{p.qui}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {Number(p.montant).toLocaleString('fr-FR')} DH
                      {p.du ? ` · à partir du ${jour(p.du)}` : ''}
                    </p>
                  </div>
                  <Etat statut={p.statut} />
                </div>
                {p.motif && (
                  <p className="mt-2 text-xs italic text-slate-600">« {p.motif} »</p>
                )}
                <Reponse statut={p.statut} motif={p.motif_decision} />
                {optAnnuler && p.statut === 'en_attente' && (
                  <button onClick={() => retirerAutre.mutate({ genre: 'salaire', id: p.id })}
                          disabled={retirerAutre.isPending}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/**
 * PROPOSER UNE RECRUE (option, liste 5). Le superviseur envoie un nom, un
 * téléphone, une C.I.N. et une photo ; le bureau décide. Rien n'est créé
 * tant que le bureau n'a pas rempli la fiche lui-même.
 */
function Candidats() {
  const t = useMots()
  const qc = useQueryClient()
  const { profile } = useAuth()
  const sites = useMesSites()
  const [ouvert, setOuvert] = useState(false)
  const [envoye, setEnvoye] = useState(false)
  const [photo, setPhoto] = useState<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const mes = useQuery({
    queryKey: ['mes-candidats'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_candidats')
      if (error) return []
      return (data ?? []) as { id: string; nom_prenom: string; site: string | null; statut: string
        motif_refus: string | null; propose_le: string }[]
    },
  })
  const proposer = useMutation({
    mutationFn: async (f: FormData) => {
      const chemin = photo && profile
        ? await deposerPiece(profile.user_id, 'candidats', dataUrlEnBlob(photo), 'photo.jpg') : null
      const { error } = await supabase.rpc('proposer_candidat', {
        p_site: String(f.get('site') ?? ''), p_nom: String(f.get('nom') ?? ''),
        p_telephone: String(f.get('telephone') ?? ''), p_cin: String(f.get('cin') ?? ''),
        p_note: String(f.get('note') ?? ''), p_photo: chemin,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setEnvoye(true); setOuvert(false); setPhoto(null)
      qc.invalidateQueries({ queryKey: ['mes-candidats'] })
    },
  })
  const champ = 'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm'
  return (
    <div data-testid="candidats" className="mt-4">
      {!ouvert && (
        <button type="button" onClick={() => { setOuvert(true); setEnvoye(false) }}
          className="block w-full rounded-xl border border-emerald-600 bg-white px-4 py-3 text-center text-base font-semibold text-emerald-700">
          {t('proposerCandidat')}
        </button>
      )}
      {envoye && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{t('candidatEnvoye')}</p>}
      {ouvert && (
        <form className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4"
          onSubmit={(e) => { e.preventDefault(); proposer.mutate(new FormData(e.currentTarget)) }}>
          <p className="text-sm font-semibold text-slate-900">{t('proposerCandidat')}</p>
          <select name="site" required className={champ} defaultValue={(sites.data ?? []).length === 1 ? sites.data![0].site_id : ''}>
            <option value="">{t('choisirSite')}</option>
            {(sites.data ?? []).map((s) => <option key={s.site_id} value={s.site_id}>{s.annexe}</option>)}
          </select>
          <input name="nom" required placeholder={t('nomCandidat')} className={champ} />
          <input name="telephone" inputMode="tel" placeholder={t('telephoneCandidat')} className={champ} />
          <input name="cin" placeholder={t('cinCandidat')} className={champ} />
          <input name="note" placeholder={t('remarqueFacultative')} className={champ} />
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => camera.current?.click()}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700">
              {t('prendrePhoto')}
            </button>
            {photo && (<>
              <img src={photo} alt="" className="h-14 w-14 rounded-lg object-cover" />
              <button type="button" onClick={() => setPhoto(null)} className="text-xs text-red-700 underline">{t('retirerPhoto')}</button>
            </>)}
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden"
              onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPhoto(await photoReduite(f)) }} />
          </div>
          {proposer.error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{refusTraduit((proposer.error as Error).message, t.langue)}</p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => setOuvert(false)}
              className="min-h-11 flex-1 rounded-xl border border-slate-300 text-sm font-medium text-slate-700">{t('annuler')}</button>
            <button type="submit" disabled={proposer.isPending}
              className="min-h-11 flex-1 rounded-xl bg-emerald-600 text-sm font-semibold text-white disabled:opacity-50">{t('envoyer')}</button>
          </div>
        </form>
      )}
      {(mes.data ?? []).length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('mesCandidats')}</p>
          <ul className="space-y-2">
            {(mes.data ?? []).map((c) => (
              <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900">{c.nom_prenom}</span>
                    <span className="block text-xs text-slate-500">{c.site ?? ''} · {jour(c.propose_le)}</span>
                  </span>
                  <Etat statut={c.statut} />
                </div>
                <Reponse statut={c.statut} motif={c.motif_refus} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
