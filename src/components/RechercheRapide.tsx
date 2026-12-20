import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useOption } from '../lib/options'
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
  const { profile } = useAuth()
  const permis = aLeDroit(profile?.role, ['validator', 'admin', 'rh'])
  const [ouvert, setOuvert] = useState(false)
  const [q, setQ] = useState('')
  const [cherche, setCherche] = useState('')
  const [choisi, setChoisi] = useState(0)
  const [fiche, setFiche] = useState<Employee | null>(null)
  const champ = useRef<HTMLInputElement>(null)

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
    queryKey: ['recherche-rapide', companyId, cherche],
    enabled: ouvert && Boolean(companyId) && cherche.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const terme = cherche.replaceAll('%', '\\%').replaceAll(',', ' ')
      const clauses = [`nom_prenom.ilike.%${terme}%`, `cin.ilike.%${terme}%`]
      if (/^\d+$/.test(terme)) clauses.push(`matricule.eq.${terme}`)
      const { data, error } = await supabase.from('employees')
        .select('*')
        .eq('company_id', companyId!)
        .is('archive_le', null)
        .or(clauses.join(','))
        .order('actif', { ascending: false })
        .order('nom_prenom')
        .limit(12)
      if (error) throw error
      return (data ?? []) as Employee[]
    },
  })

  if (!actif || !permis || !companyId) return null
  const liste = resultats.data ?? []
  const fermer = () => { setOuvert(false); setQ(''); setChoisi(0) }
  const ouvrir = (e: Employee) => { fermer(); setFiche(e) }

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
                else if (e.key === 'Enter' && liste[choisi]) { e.preventDefault(); ouvrir(liste[choisi]) }
              }}
              placeholder="Nom, C.I.N. ou matricule d’un agent…"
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
              {liste.map((e, i) => (
                <li key={e.id}>
                  <button
                    onMouseEnter={() => setChoisi(i)}
                    onClick={() => ouvrir(e)}
                    className={`flex w-full items-baseline gap-2 px-4 py-2 text-left ${
                      i === choisi ? 'bg-emerald-50' : ''}`}
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">
                      {e.nom_prenom}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {e.cin ?? ''}{e.matricule != null ? ` · n° ${e.matricule}` : ''}
                      {e.date_sortie ? ' · sorti' : ''}
                    </span>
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
