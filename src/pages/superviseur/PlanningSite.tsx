import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { useAujourdhui, useMesPermissions } from '../../lib/superviseur'
import { ErrorNote, Spinner } from '../../components/ui'

/**
 * LE PLANNING — QUI TRAVAILLE QUEL JOUR.
 *
 * C'est une INTENTION, pas un pointage. Planifier n'écrit rien dans la
 * paie : un jour marqué « travail » que personne ne pointe reste un
 * jour non pointé, et un jour marqué « repos » n'empêche pas de
 * pointer quelqu'un s'il est venu quand même.
 *
 * Le planning sert à préparer la fiche et à se souvenir de ce qu'on
 * avait prévu, pas à la remplacer. C'est pourquoi il vit ici, à côté
 * de la fiche, et non dedans.
 */
const GENRES = [
  { cle: 'travail', mot: 'Travail', couleur: 'bg-emerald-600 text-white' },
  { cle: 'repos', mot: 'Repos', couleur: 'bg-slate-600 text-white' },
  { cle: 'remplacement', mot: 'Remplacement', couleur: 'bg-amber-600 text-white' },
]

const TEINTE: Record<string, string> = {
  travail: 'bg-emerald-100 text-emerald-800',
  repos: 'bg-slate-100 text-slate-700',
  remplacement: 'bg-amber-100 text-amber-800',
}

interface JourPlanifie {
  id: string
  jour: string
  genre: string
  qui: string
  genre_personne: string
  employee_id: string | null
}

interface Agent { employee_id: string; nom_prenom: string }

/** Les sept jours à partir d'aujourd'hui : la semaine qu'on prépare. */
function septJours(depuis: string): string[] {
  const d = new Date(depuis + 'T12:00')
  return Array.from({ length: 7 }, (_, i) => {
    const j = new Date(d)
    j.setDate(d.getDate() + i)
    return j.toISOString().slice(0, 10)
  })
}

function nomDuJour(iso: string): string {
  return new Date(iso + 'T12:00')
    .toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })
}

export default function PlanningSite() {
  const { siteId } = useParams()
  const naviguer = useNavigate()
  const qc = useQueryClient()
  const { data: jour } = useAujourdhui()
  const { data: permissions } = useMesPermissions()
  const [choisi, setChoisi] = useState<string | null>(null)

  const jours = useMemo(() => (jour ? septJours(jour) : []), [jour])
  const fin = jours[jours.length - 1]

  const agents = useQuery({
    queryKey: ['fiche-du-jour', siteId, jour],
    enabled: Boolean(siteId && jour),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('fiche_du_jour', {
        p_site: siteId, p_jour: jour,
      })
      if (error) throw error
      return (data ?? []) as Agent[]
    },
  })

  const planning = useQuery({
    queryKey: ['planning-site', siteId, jour],
    enabled: Boolean(siteId && jour && fin),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('planning_du_site', {
        p_site: siteId, p_du: jour, p_au: fin,
      })
      if (error) throw error
      return (data ?? []) as JourPlanifie[]
    },
  })

  const poser = useMutation({
    mutationFn: async (
      { employee, j, genre }: { employee: string; j: string; genre: string },
    ) => {
      const { error } = await supabase.rpc('planifier_jour', {
        p_site: siteId, p_jour: j, p_genre: genre,
        p_employee: employee, p_remplacant: null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['planning-site', siteId, jour] }),
  })

  const retirer = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('retirer_jour_planifie', { p_id: id })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['planning-site', siteId, jour] }),
  })

  const peutPlanifier = permissions?.planifier !== false
  const pose = (employee: string, j: string) =>
    (planning.data ?? []).find((p) => p.employee_id === employee && p.jour === j)

  return (
    <div className="pb-6">
      <header className="mb-3">
        <button
          onClick={() => naviguer('/superviseur/accueil')}
          className="text-sm font-medium text-slate-500"
        >
          ← Mes sites
        </button>
        <h1 className="mt-1 text-lg font-semibold text-slate-900">Planning</h1>
        <p className="text-sm text-slate-500">
          Ce que vous prévoyez pour les sept prochains jours. Cela ne pointe
          personne : la fiche du jour reste à remplir.
        </p>
      </header>

      {(agents.isLoading || planning.isLoading) && <Spinner label="Chargement…" />}
      {(agents.error || planning.error) && (
        <ErrorNote>{messageErreur((agents.error ?? planning.error) as Error)}</ErrorNote>
      )}
      {poser.error && <div className="mb-3"><ErrorNote>{messageErreur(poser.error as Error)}</ErrorNote></div>}

      {!peutPlanifier && (
        <p className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
          Vous pouvez consulter le planning, mais pas le modifier.
        </p>
      )}

      <ul className="space-y-2">
        {(agents.data ?? []).map((a) => (
          <li key={a.employee_id} className="rounded-2xl border border-slate-200 bg-white p-3">
            <button
              onClick={() => setChoisi(choisi === a.employee_id ? null : a.employee_id)}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="min-w-0 flex-1 truncate text-base font-medium text-slate-900">
                {a.nom_prenom}
              </span>
              <span className="shrink-0 text-xs text-slate-400">
                {choisi === a.employee_id ? 'Replier' : 'Planifier'}
              </span>
            </button>

            {/* La semaine en pastilles : on voit d'un coup ce qui est posé. */}
            <div className="mt-2 flex flex-wrap gap-1">
              {jours.map((j) => {
                const p = pose(a.employee_id, j)
                return (
                  <span
                    key={j}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      p ? TEINTE[p.genre] : 'bg-slate-50 text-slate-400'}`}
                  >
                    {new Date(j + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'narrow' })}
                  </span>
                )
              })}
            </div>

            {choisi === a.employee_id && peutPlanifier && (
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {jours.map((j) => {
                  const p = pose(a.employee_id, j)
                  return (
                    <div key={j} className="flex flex-wrap items-center gap-1.5">
                      <span className="w-32 shrink-0 text-xs capitalize text-slate-600">
                        {nomDuJour(j)}
                      </span>
                      {GENRES.map((g) => (
                        <button
                          key={g.cle}
                          onClick={() => poser.mutate({
                            employee: a.employee_id, j, genre: g.cle,
                          })}
                          className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold ${
                            p?.genre === g.cle
                              ? g.couleur
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {g.mot}
                        </button>
                      ))}
                      {p && (
                        <button
                          onClick={() => retirer.mutate(p.id)}
                          className="min-h-9 px-2 text-xs text-slate-400 underline decoration-dotted"
                        >
                          Retirer
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </li>
        ))}
      </ul>

      {!agents.isLoading && (agents.data?.length ?? 0) === 0 && (
        <p className="mt-10 text-center text-sm text-slate-500">
          Aucun agent sur ce site.
        </p>
      )}
    </div>
  )
}
