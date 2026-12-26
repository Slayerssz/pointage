import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useOption, useOptions } from '../lib/options'
import { chiffresSeuls, clausesRecherche } from '../lib/verifications'
import { telephoneMarocain } from '../lib/maroc'
import { DOCUMENTS_RH, DOCUMENTS_RH_OPTIONNELS } from '../lib/documentsRh'
import { useAuth } from '../contexts/AuthContext'
import { aLeDroit } from '../lib/roles'
import type { Employee } from '../lib/types'

/**
 * LA RECHERCHE RAPIDE (option « Recherche rapide (Ctrl+F) »).
 *
 * Ctrl+F, n'importe où : une barre s'ouvre, on tape un nom ou une
 * C.I.N., la liste se resserre à chaque lettre, un clic ouvre la fiche.
 * « Fermer » referme la fiche et rend la main à l'écran qu'on avait.
 *
 * DANS UN CHAMP DE SAISIE, Ctrl+F GARDE SON EFFET HABITUEL : celui qui
 * cherche un mot dans une note ne doit pas se retrouver dans la liste
 * des agents. Éteinte, l'option laisse Ctrl+F au navigateur.
 */
/* La fiche n'arrive qu'au premier usage : le logiciel ne télécharge pas
   l'écran Employés pour qui n'appuie jamais sur Ctrl+F. */
const FicheEmployeModal = lazy(() => import('../pages/validator/EmployesPage')
  .then((m) => ({ default: m.FicheEmployeModal })))

function dansUnChamp(cible: EventTarget | null): boolean {
  const el = cible as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

export default function RechercheRapide({ companyId }: { companyId: string | undefined }) {
  const actif = useOption('opt_recherche_rapide')
  const tolerante = useOption('opt_recherche_tolerante')
  const { profile } = useAuth()
  const permis = aLeDroit(profile?.role, ['validator', 'admin', 'rh'])
  const [ouvert, setOuvert] = useState(false)
  const [q, setQ] = useState('')
  const [cherche, setCherche] = useState('')
  const [choisi, setChoisi] = useState(0)
  const [fiche, setFiche] = useState<Employee | null>(null)
  const champ = useRef<HTMLInputElement>(null)
  const naviguer = useNavigate()
  // LISTE 8 — la recherche rapide trouve plus (chacun derrière son interrupteur).
  const optTelCnss = useOption('opt_recherche_tel_cnss')
  const optRemplacants = useOption('opt_recherche_remplacants')
  const optSites = useOption('opt_recherche_sites')
  const optModeles = useOption('opt_recherche_modeles')
  const optNotes = useOption('opt_recherche_notes')
  const { data: toutesOptions } = useOptions()

  useEffect(() => {
    if (!actif || !permis || !companyId) return
    const touche = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      if (e.key.toLowerCase() !== 'f') return
      if (dansUnChamp(e.target)) return
      e.preventDefault()
      setOuvert(true)
      setTimeout(() => champ.current?.select(), 0)
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [actif, permis, companyId])

  // On attend une respiration avant d'interroger la base : pas une
  // requête par lettre tapée à toute vitesse.
  useEffect(() => {
    const t = setTimeout(() => setCherche(q.trim()), 180)
    return () => clearTimeout(t)
  }, [q])

  const resultats = useQuery({
    queryKey: ['recherche-rapide', companyId, cherche, tolerante, optTelCnss],
    enabled: ouvert && Boolean(companyId) && cherche.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      /* PAR TÉLÉPHONE OU C.N.S.S. (liste 8, idée 473) : un numéro tapé en
         entier, sous la forme où la base le range. */
      let clauses = clausesRecherche(cherche, tolerante)
      const chiffres = chiffresSeuls(cherche)
      if (optTelCnss && chiffres.length >= 9 && /^[\d\s+]+$/.test(cherche)) {
        const tel = telephoneMarocain(cherche)
        if (tel) clauses += `,telephone.eq."${tel}"`
        clauses += `,cnss.eq.${chiffres}`
      }
      const { data, error } = await supabase.from('employees')
        .select('*')
        .eq('company_id', companyId!)
        .is('archive_le', null)
        .or(clauses)
        .order('actif', { ascending: false })
        .order('nom_prenom')
        .limit(12)
      if (error) throw error
      return (data ?? []) as Employee[]
    },
  })

  /* REMPLAÇANTS, SITES ET NOTES (liste 8, idées 503, 504, 560). */
  const autres = useQuery({
    queryKey: ['recherche-rapide-autres', companyId, cherche, optRemplacants, optSites, optNotes],
    enabled: ouvert && Boolean(companyId) && cherche.length >= 2 && (optRemplacants || optSites || optNotes),
    staleTime: 30_000,
    queryFn: async () => {
      const terme = cherche.replaceAll('%', '\\%').replaceAll(',', ' ').replaceAll('(', ' ').replaceAll(')', ' ')
      const [r, s, p, n] = await Promise.all([
        optRemplacants ? supabase.from('remplacants').select('id, nom_prenom, cin, telephone')
          .is('archive_le', null).or(`nom_prenom.ilike.%${terme}%,cin.ilike.%${terme}%`).order('nom_prenom').limit(5) : null,
        optSites ? supabase.from('sites').select('id, name').eq('company_id', companyId!)
          .ilike('name', `%${terme}%`).order('name').limit(5) : null,
        optSites ? supabase.from('sites_principaux').select('id, name').eq('company_id', companyId!)
          .ilike('name', `%${terme}%`).order('name').limit(5) : null,
        optNotes ? supabase.rpc('lire_notes', { p_recherche: cherche, p_company: companyId }) : null,
      ])
      return {
        remplacants: ((r?.data ?? []) as { id: string; nom_prenom: string; cin: string | null; telephone: string | null }[]),
        sites: [...((p?.data ?? []) as { id: string; name: string }[]), ...((s?.data ?? []) as { id: string; name: string }[])]
          .filter((x, i, t) => t.findIndex((y) => y.name === x.name) === i).slice(0, 5),
        notes: ((n?.data ?? []) as { id: string; titre: string | null; texte: string; agent_nom: string | null }[]).slice(0, 5),
      }
    },
  })

  if (!actif || !permis || !companyId) return null
  const fermer = () => { setOuvert(false); setQ(''); setChoisi(0) }
  const ouvrir = (e: Employee) => { fermer(); setFiche(e) }
  const aller = (chemin: string) => { fermer(); naviguer(`/c/${companyId}/${chemin}`) }
  /* LES MODÈLES RH (idée 559) : cherchés dans la liste du logiciel, sans la base. */
  const sansAccents = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const modeles = optModeles && cherche.length >= 2 ? DOCUMENTS_RH
    .filter((d) => !DOCUMENTS_RH_OPTIONNELS[d.cle] || toutesOptions?.[DOCUMENTS_RH_OPTIONNELS[d.cle]] === 'oui')
    .filter((d) => sansAccents(d.libelle).includes(sansAccents(cherche))).slice(0, 5) : []
  /* UNE SEULE LISTE, pour que les flèches et Entrée marchent partout. */
  type Ligne = { cle: string; titre: string; detail: string; genre?: string; agir: () => void }
  const lignes: Ligne[] = [
    ...(resultats.data ?? []).map((e) => ({ cle: e.id, titre: e.nom_prenom,
      detail: `${e.cin ?? ''}${e.matricule != null ? ` · n° ${e.matricule}` : ''}${e.date_sortie ? ' · sorti' : ''}`,
      agir: () => ouvrir(e) })),
    ...(autres.data?.remplacants ?? []).map((r) => ({ cle: `r${r.id}`, titre: r.nom_prenom, genre: 'Remplaçant',
      detail: r.cin ?? '', agir: () => aller(`remplacants?remplacant=${r.id}`) })),
    ...(autres.data?.sites ?? []).map((x) => ({ cle: `s${x.id}`, titre: x.name, genre: 'Site',
      detail: 'ouvrir la grille', agir: () => aller(`validation?site=${x.id}`) })),
    ...modeles.map((d) => ({ cle: `d${d.cle}`, titre: d.libelle, genre: 'Modèle RH',
      detail: d.dossier ?? '', agir: () => aller(`documents?doc=${d.cle}`) })),
    ...(autres.data?.notes ?? []).map((n) => ({ cle: `n${n.id}`, titre: n.titre || n.agent_nom || n.texte.slice(0, 50),
      genre: 'Note', detail: n.texte.slice(0, 40), agir: () => aller(`notes?q=${encodeURIComponent(cherche)}`) })),
  ]
  const liste = lignes

  return (
    <>
      {ouvert && (
        <div className="modale fixed inset-0 z-[90] flex items-start justify-center bg-black/30 p-4 pt-[12vh]"
             onMouseDown={fermer}>
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
               onMouseDown={(e) => e.stopPropagation()}>
            <input
              ref={champ}
              autoFocus
              value={q}
              onChange={(e) => { setQ(e.target.value); setChoisi(0) }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') { e.preventDefault(); fermer() }
                else if (e.key === 'ArrowDown') { e.preventDefault(); setChoisi((i) => Math.min(i + 1, liste.length - 1)) }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setChoisi((i) => Math.max(i - 1, 0)) }
                else if (e.key === 'Enter' && liste[choisi]) { e.preventDefault(); liste[choisi].agir() }
              }}
              placeholder={optRemplacants || optSites || optModeles || optNotes
                ? 'Agent, remplaçant, site, modèle RH ou note…' : 'Nom, C.I.N. ou matricule d’un agent…'}
              className="w-full border-b border-slate-200 px-4 py-3.5 text-base outline-none"
            />
            <ul className="max-h-[50vh] overflow-y-auto py-1">
              {cherche.length < 2 && (
                <li className="px-4 py-3 text-sm text-slate-500">Tapez au moins deux lettres.</li>
              )}
              {cherche.length >= 2 && resultats.isLoading && (
                <li className="px-4 py-3 text-sm text-slate-500">Recherche…</li>
              )}
              {resultats.error && (
                <li className="px-4 py-3 text-sm text-red-700">{(resultats.error as Error).message}</li>
              )}
              {cherche.length >= 2 && !resultats.isLoading && liste.length === 0 && !resultats.error && (
                <li className="px-4 py-3 text-sm text-slate-500">Personne de ce nom.</li>
              )}
              {liste.map((l, i) => (
                <li key={l.cle}>
                  <button
                    onMouseEnter={() => setChoisi(i)}
                    onClick={l.agir}
                    className={`flex w-full items-baseline gap-2 px-4 py-2 text-left ${
                      i === choisi ? 'bg-emerald-50' : ''}`}
                  >
                    {l.genre && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        {l.genre}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">
                      {l.titre}
                    </span>
                    <span className="max-w-[45%] shrink-0 truncate text-xs text-slate-500">{l.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="border-t border-slate-100 bg-slate-50 px-4 py-1.5 text-[11px] text-slate-500">
              ↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer
            </p>
          </div>
        </div>
      )}

      {/* La fiche passe devant tout, même la grille du pointage ouverte. */}
      {fiche && (
        <div className="relative z-[85]">
          <Suspense fallback={null}>
            <FicheEmployeModal companyId={companyId} employee={fiche} onClose={() => setFiche(null)} />
          </Suspense>
        </div>
      )}
    </>
  )
}
