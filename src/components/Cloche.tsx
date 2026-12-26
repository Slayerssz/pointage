import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useOption } from '../lib/options'
import { useAuth } from '../contexts/AuthContext'
import { formatDateFr } from '../lib/dates'
import { estAdministrateur } from '../lib/roles'

/**
 * LA CLOCHE (option « Alertes automatiques »).
 *
 * Ce qui demande qu'on s'en occupe, sans aller le chercher : un site
 * resté sans pointage, une C.I.N. ou un contrat qui expire dans le
 * mois, une demande qui attend depuis deux jours. La base fait le tour
 * à la lecture — chaque matin, à la première ouverture, et toutes les
 * dix minutes ensuite. Rien de planifié à oublier.
 *
 * Elle ne fait que montrer. Un clic mène à l'écran où l'on agit.
 */
export interface Alerte {
  genre: 'site_sans_pointage' | 'cin' | 'contrat' | 'demande' | 'fin_marche'
  titre: string
  detail: string
  lien: string
  ref_id: string | null
  quand: string | null
}

/* LA QUATRIÈME LISTE (BLOC 132) : deux genres de plus, lus à part, pour
   ne pas toucher à la tournée de la base ni à ce que l'assistant lit. */
type AlerteCloche = Omit<Alerte, 'genre'> & { genre: Alerte['genre'] | 'mot_de_passe' | 'rappel_note'
  // LA CINQUIÈME LISTE (BLOC 134), lus à part de la même façon.
  | 'cnss' | 'compte_bloque' | 'superviseur_silencieux' | 'candidat'
  // LA LISTE 8 (BLOC 136) : les notes où un collègue vous a mentionné.
  | 'mention' }
const cleLue = (a: AlerteCloche) => `${a.genre}|${a.ref_id ?? a.titre}|${a.quand ?? ''}`

const GROUPES: { genre: AlerteCloche['genre']; titre: string }[] = [
  { genre: 'mention', titre: 'On vous a mentionné dans une note' },
  { genre: 'mot_de_passe', titre: 'Mots de passe oubliés' },
  { genre: 'rappel_note', titre: 'Rappels de vos notes' },
  { genre: 'cnss', titre: 'Déclaration C.N.S.S.' },
  { genre: 'compte_bloque', titre: 'Comptes bloqués' },
  { genre: 'superviseur_silencieux', titre: 'Superviseurs silencieux' },
  { genre: 'candidat', titre: 'Candidats proposés' },
  { genre: 'site_sans_pointage', titre: 'Sites sans pointage' },
  { genre: 'cin', titre: 'C.I.N. qui expirent' },
  { genre: 'contrat', titre: 'Contrats qui finissent' },
  { genre: 'demande', titre: 'Demandes en attente' },
  // BLOC 119 — la fin des marchés (option), 60 jours avant.
  { genre: 'fin_marche', titre: 'Marchés qui finissent' },
]

/** Les alertes du jour (option allumée, comptes du bureau) : la cloche et l'assistant lisent les mêmes. */
export function useAlertesDuJour(companyId: string | undefined) {
  const actif = useOption('opt_alertes')
  const { profile } = useAuth()
  const bureau = ['validator', 'admin', 'rh', 'paie', 'owner', 'dev']
    .includes(String(profile?.role ?? ''))
  const alertes = useQuery({
    queryKey: ['alertes-du-jour', companyId],
    enabled: actif && bureau && Boolean(companyId),
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('alertes_du_jour', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as Alerte[]
    },
  })
  return { alertes, visible: actif && bureau && Boolean(companyId) }
}

export default function Cloche({ companyId, sombre = true }:
  { companyId: string | undefined; sombre?: boolean }) {
  const { alertes, visible } = useAlertesDuJour(companyId)
  const [ouvert, setOuvert] = useState(false)
  const versAssistant = useOption('opt_asst_cloche_assistant')
  const boite = useRef<HTMLDivElement>(null)
  const naviguer = useNavigate()
  const { profile } = useAuth()
  const optMdp = useOption('opt_mot_de_passe_oublie') && estAdministrateur(profile?.role)
  const optRappel = useOption('opt_rappel_note')
  const optLu = useOption('opt_tout_lu')
  const admin = estAdministrateur(profile?.role)
  const role = String(profile?.role ?? '')
  const optCnss = useOption('opt_rappel_cnss') && (admin || role === 'paie' || role === 'validator')
  const optBloque = useOption('opt_blocage_essais') && admin
  const optSilencieux = useOption('opt_superviseur_silencieux') && admin
  const optCandidat = useOption('opt_candidat_superviseur') && (admin || role === 'validator' || role === 'rh')
    && Boolean(companyId)
  const optMention = useOption('opt_mention_note') && (admin || ['validator', 'rh', 'paie'].includes(role))
  const extrasOuverts = optMdp || optRappel || optCnss || optBloque || optSilencieux || optCandidat || optMention
  const extras = useQuery({
    queryKey: ['cloche-extras', optMdp, optRappel, optCnss, optBloque, optSilencieux, optCandidat, optMention, companyId],
    enabled: extrasOuverts,
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<AlerteCloche[]> => {
      const liste: AlerteCloche[] = []
      if (optMdp) {
        const { data } = await supabase.rpc('demandes_mot_de_passe_en_attente')
        for (const d of (data ?? []) as { id: string; identifiant: string; nom: string | null; demande_le: string }[]) {
          liste.push({ genre: 'mot_de_passe', titre: d.nom ?? d.identifiant,
            detail: `Identifiant « ${d.identifiant} » : donnez-lui un nouveau mot de passe`,
            lien: 'gestion?vue=utilisateurs', ref_id: d.id, quand: d.demande_le })
        }
      }
      /* RAPPEL C.N.S.S. (option, liste 5) : du 5 au 10 du mois. */
      if (optCnss) {
        const { data: jour } = await supabase.rpc('jour_de_casablanca')
        const j = Number(String(jour ?? '').slice(8, 10))
        if (j >= 5 && j <= 10) {
          liste.push({ genre: 'cnss', titre: 'Déclaration C.N.S.S. avant le 10',
            detail: j === 10 ? 'C’est aujourd’hui le dernier jour.' : `Il reste ${10 - j} jour(s).`,
            lien: 'paie', ref_id: `cnss-${String(jour).slice(0, 7)}`, quand: String(jour).slice(0, 7) })
        }
      }
      /* COMPTES BLOQUÉS APRÈS 5 ESSAIS (option, liste 5). */
      if (optBloque) {
        const { data } = await supabase.rpc('comptes_bloques')
        for (const b of (data ?? []) as { user_id: string; username: string; nom: string; bloque_le: string }[]) {
          liste.push({ genre: 'compte_bloque', titre: b.nom,
            detail: `Identifiant « ${b.username} » : 5 mauvais mots de passe. Débloquez-le dans Utilisateurs.`,
            lien: 'gestion?vue=utilisateurs', ref_id: b.user_id, quand: b.bloque_le })
        }
      }
      /* SUPERVISEUR SILENCIEUX (option, liste 5) : rien depuis 2 jours. */
      if (optSilencieux) {
        const { data } = await supabase.rpc('superviseurs_silencieux')
        for (const x of (data ?? []) as { superviseur: string; nom: string; derniere_fiche: string | null }[]) {
          liste.push({ genre: 'superviseur_silencieux', titre: x.nom,
            detail: x.derniere_fiche ? `Aucune fiche depuis le ${formatDateFr(x.derniere_fiche.slice(0, 10))}`
              : 'Aucune fiche envoyée depuis 2 jours',
            lien: 'espace-superviseur?vue=fiches', ref_id: x.superviseur, quand: x.derniere_fiche })
        }
      }
      /* CANDIDATS PROPOSÉS PAR LES SUPERVISEURS (option, liste 5). */
      if (optCandidat) {
        const { data } = await supabase.rpc('candidats_societe', { p_company: companyId })
        for (const c of (data ?? []) as { id: string; nom_prenom: string; site: string | null; propose_par_nom: string | null
          statut: string; propose_le: string }[]) {
          if (c.statut !== 'en_attente') continue
          liste.push({ genre: 'candidat', titre: c.nom_prenom,
            detail: `Proposé par ${c.propose_par_nom ?? 'un superviseur'}${c.site ? ` pour ${c.site}` : ''}`,
            lien: 'demandes', ref_id: c.id, quand: c.propose_le })
        }
      }
      /* MENTIONNÉ DANS UNE NOTE (liste 8) : le texte de la note, puisqu'on ne la lit pas ailleurs. */
      if (optMention) {
        const { data } = await supabase.rpc('mes_mentions')
        for (const m of (data ?? []) as { id: string; auteur_nom: string | null; titre: string | null; texte: string; le: string }[]) {
          liste.push({ genre: 'mention', titre: `${m.auteur_nom ?? 'Un collègue'} vous a mentionné`,
            detail: [m.titre, m.texte].filter(Boolean).join(' — ').slice(0, 160), lien: 'notes', ref_id: m.id, quand: m.le })
        }
      }
      if (optRappel) {
        const [{ data: notes }, { data: jour }] = await Promise.all([
          supabase.rpc('mes_rappels_notes'), supabase.rpc('jour_de_casablanca')])
        for (const n of (notes ?? []) as { id: string; rappel_le: string; titre: string | null; texte: string }[]) {
          if (String(n.rappel_le).slice(0, 10) !== String(jour)) continue
          liste.push({ genre: 'rappel_note', titre: n.titre || n.texte.slice(0, 60),
            detail: 'Rappel posé sur votre note', lien: 'notes', ref_id: n.id, quand: n.rappel_le })
        }
      }
      return liste
    },
  })
  /* TOUT MARQUER COMME LU (option) : les alertes vues sont rangées sur ce
     poste ; seules les nouvelles se comptent et s'affichent. */
  const cleLues = `cloche-lues:${companyId ?? ''}`
  const [lues, setLues] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(cleLues) ?? '[]') as string[] } catch { return [] }
  })
  const poserLues = (v: string[]) => { localStorage.setItem(cleLues, JSON.stringify(v)); setLues(v) }

  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: MouseEvent) => {
      if (!boite.current?.contains(e.target as Node)) setOuvert(false)
    }
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('mousedown', dehors)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('mousedown', dehors)
      document.removeEventListener('keydown', touche)
    }
  }, [ouvert])

  const extrasListe = extras.data ?? []
  if (!visible && extrasListe.length === 0) return null
  const toutes: AlerteCloche[] = [...extrasListe, ...(visible ? (alertes.data ?? []) : [])]
  const liste = optLu ? toutes.filter((a) => !lues.includes(cleLue(a))) : toutes
  const rangees = toutes.length - liste.length

  return (
    <div ref={boite} className="relative">
      <button
        onClick={() => {
          setOuvert((v) => !v)
          if (!ouvert) { void alertes.refetch(); if (extrasOuverts) void extras.refetch() }
        }}
        title="Alertes"
        aria-label={`Alertes : ${liste.length}`}
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl ${
          sombre ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                 : 'text-slate-600 hover:bg-slate-100'}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {liste.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {liste.length > 99 ? '99+' : liste.length}
          </span>
        )}
      </button>

      {ouvert && (
        <div className="fixed top-16 right-2 z-[70] max-h-[70vh] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white text-left shadow-2xl md:top-auto md:right-auto md:bottom-4 md:left-64">
          <div className="sticky top-0 border-b border-slate-100 bg-white px-3 py-2">
            <p className="text-sm font-semibold text-slate-900">Alertes</p>
            <p className="text-[11px] text-slate-500">Vérifiées à l’ouverture, puis toutes les 10 minutes.</p>
            {optLu && (liste.length > 0 || rangees > 0) && (
              <div className="mt-1 flex gap-3 text-[11px] font-medium">
                {liste.length > 0 && (
                  <button type="button" data-testid="cloche-tout-lu"
                    onClick={() => poserLues(toutes.map(cleLue))}
                    className="text-emerald-700 hover:underline">Tout marquer comme lu</button>
                )}
                {rangees > 0 && (
                  <button type="button" onClick={() => poserLues([])}
                    className="text-slate-500 hover:underline">Revoir les alertes lues ({rangees})</button>
                )}
              </div>
            )}
          </div>
          {alertes.isLoading && <p className="px-3 py-3 text-sm text-slate-500">Vérification…</p>}
          {alertes.error && (
            <p className="px-3 py-3 text-sm text-red-700">{(alertes.error as Error).message}</p>
          )}
          {!alertes.isLoading && !alertes.error && liste.length === 0 && (rangees > 0 ? (
            <p className="px-3 py-4 text-sm text-slate-500">Rien de nouveau.</p>
          ) : (
            <p className="px-3 py-4 text-sm text-slate-500">Rien à signaler.</p>
          ))}
          {GROUPES.map((g) => {
            const dans = liste.filter((a) => a.genre === g.genre)
            if (dans.length === 0) return null
            return (
              <div key={g.genre} className="border-b border-slate-100 py-1 last:border-0">
                <p className="px-3 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {g.titre} ({dans.length})
                </p>
                <ul>
                  {dans.slice(0, 30).map((a, i) => (
                    <li key={`${a.ref_id ?? a.titre}-${a.quand ?? ''}-${i}`} className="flex items-center">
                      <button
                        onClick={() => {
                          setOuvert(false)
                          // Ouvrir la demande, c'est la prendre en main : elle quitte la cloche.
                          if (a.genre === 'mot_de_passe' && a.ref_id) {
                            void supabase.rpc('traiter_demande_mot_de_passe', { p_id: a.ref_id })
                              .then(() => extras.refetch())
                          }
                          naviguer(`/c/${companyId}/${a.lien}`)
                        }}
                        className="block w-full px-3 py-1.5 text-left hover:bg-slate-50"
                      >
                        <span className="block truncate text-sm font-medium text-slate-800">{a.titre}</span>
                        <span className="block text-xs text-slate-500">
                          {a.detail}
                          {a.genre === 'site_sans_pointage' && a.quand ? ` (${formatDateFr(a.quand)})` : ''}
                        </span>
                      </button>
                      {/* IDÉE 174 de l'assistant : l'alerte expliquée, avec la correction. */}
                      {versAssistant && GENRES_BASE.includes(a.genre) && (
                        <button type="button" data-testid="cloche-demander" title="Demander à l’assistant"
                          onClick={() => { setOuvert(false); window.dispatchEvent(new CustomEvent('assistant:demander', { detail: { texte: questionAlerte(a as Alerte) } })) }}
                          className="mr-2 flex-none rounded-full border border-emerald-300 px-2 py-0.5 text-[11px] text-emerald-700 hover:bg-emerald-50">
                          Demander
                        </button>
                      )}
                    </li>
                  ))}
                  {dans.length > 30 && (
                    <li className="px-3 py-1 text-xs text-slate-400">… et {dans.length - 30} autre(s).</li>
                  )}
                </ul>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Les genres de la tournée de la base : seuls ceux-là se demandent à l'assistant. */
const GENRES_BASE: AlerteCloche['genre'][] = ['site_sans_pointage', 'cin', 'contrat', 'demande', 'fin_marche']

/** IDÉE 174 : la question posée à l'assistant pour une alerte de la cloche. */
function questionAlerte(a: Alerte): string {
  switch (a.genre) {
    case 'site_sans_pointage': return `Pourquoi le site ${a.titre} est rouge ?`
    case 'cin': return `Pourquoi la fiche de ${a.titre} est orange ?`
    case 'contrat': return `Parle-moi de ${a.titre}`
    case 'fin_marche': return `fin du marché de ${a.titre}`
    default: return 'Demandes en attente'
  }
}
