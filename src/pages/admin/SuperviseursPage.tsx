import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { useSites, useSitesPrincipaux, useSociete } from '../../lib/queries'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'

/**
 * LES SUPERVISEURS, ET CE QU'ON LEUR CONFIE.
 *
 * Rien ne se passe tant qu'on n'a rien donné : c'est ici que le
 * basculement a lieu, site par site. Affecter un SITE PRINCIPAL emporte
 * toutes ses annexes, présentes et à venir ; affecter une ANNEXE ne
 * donne que celle-là.
 *
 * Retirer ne supprime pas : cela FERME l'affectation à la date du jour.
 * Le mode d'un site se lit à une date, et effacer réécrirait le passé.
 */
interface Superviseur {
  superviseur: string
  username: string
  nom: string
  societes: number
  sites: number
  noms_societes: string | null
}

interface Affectation {
  id: string
  company_id: string
  societe: string
  lieu: string
  porte: string
  depuis: string
}

interface Permission {
  permission: string
  libelle: string
  defaut: boolean
  global: string
  propre: string
  effective: boolean
}

/* « dansSection » : logée comme carte de l'« Espace superviseur », la
   page laisse à la section son titre et sa largeur — comme les
   fenêtres de « Sortie ». Ouverte seule, rien ne change. */
export default function SuperviseursPage({ dansSection }: { dansSection?: boolean }) {
  const { profile } = useAuth()
  const { companyId } = useParams()
  const qc = useQueryClient()
  const [ouvert, setOuvert] = useState<string | null>(null)

  const liste = useQuery({
    queryKey: ['superviseurs'],
    queryFn: async (): Promise<Superviseur[]> => {
      const { data, error } = await supabase.rpc('liste_superviseurs')
      if (error) throw error
      return (data ?? []) as Superviseur[]
    },
  })

  if (!estAdministrateur(profile?.role)) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <p className="text-sm font-medium text-slate-700">
          Cet écran est réservé à l’administrateur.
        </p>
      </div>
    )
  }

  return (
    <div className={dansSection ? '' : 'mx-auto max-w-4xl'}>
{!dansSection && (
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Superviseurs</h1>
        <p className="text-sm text-slate-500">
          Un superviseur ne voit rien tant qu’on ne lui a rien confié, et les sites
          qu’on ne lui confie pas continuent de fonctionner comme avant : le bureau
          y saisit depuis les feuilles de papier.
        </p>
      </div>
      )}
      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}
      {!liste.isLoading && (liste.data ?? []).length === 0 && (
        <EmptyState>
          Aucun compte superviseur. Créez-en un dans Utilisateurs, avec le rôle
          « Superviseur ».
        </EmptyState>
      )}

      <ul className="space-y-3">
        {(liste.data ?? []).map((s) => (
          <li key={s.superviseur} className="rounded-2xl border border-slate-200 bg-white">
            <button
              onClick={() => setOuvert(ouvert === s.superviseur ? null : s.superviseur)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {s.nom}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {s.sites} site(s) · {s.societes} société(s)
                  {s.noms_societes ? ` · ${s.noms_societes}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-slate-400">
                {ouvert === s.superviseur ? '▴' : '▾'}
              </span>
            </button>

            {ouvert === s.superviseur && (
              <div className="border-t border-slate-100 p-4">
                <Affectations
                  superviseur={s.superviseur}
                  companyId={companyId}
                  onChange={() => qc.invalidateQueries({ queryKey: ['superviseurs'] })}
                />
                <Permissions superviseur={s.superviseur} nom={s.nom} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Les lieux confiés, et de quoi en donner un de plus. */
function Affectations({
  superviseur, companyId, onChange,
}: { superviseur: string; companyId: string | undefined; onChange: () => void }) {
  const qc = useQueryClient()
  const { data: societe } = useSociete(companyId)
  const { data: annexes } = useSites(companyId)
  const { data: principaux } = useSitesPrincipaux(companyId)
  const [choix, setChoix] = useState('')

  const liste = useQuery({
    queryKey: ['affectations-superviseur', superviseur],
    queryFn: async (): Promise<Affectation[]> => {
      const { data, error } = await supabase.rpc('affectations_superviseur', {
        p_superviseur: superviseur,
      })
      if (error) throw error
      return (data ?? []) as Affectation[]
    },
  })

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['affectations-superviseur', superviseur] })
    onChange()
  }

  const affecter = useMutation({
    mutationFn: async (valeur: string) => {
      const [genre, id] = valeur.split(':')
      const { error } = await supabase.rpc('affecter_superviseur_site', {
        p_superviseur: superviseur,
        p_site: genre === 'annexe' ? id : null,
        p_site_principal: genre === 'principal' ? id : null,
        p_depuis: null,
      })
      if (error) throw error
    },
    onSuccess: () => { setChoix(''); rafraichir() },
  })

  const retirer = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('retirer_superviseur_site', {
        p_affectation: id,
      })
      if (error) throw error
    },
    onSuccess: rafraichir,
  })

  return (
    <div className="mb-5">
      <p className="mb-2 text-sm font-semibold text-slate-900">Lieux confiés</p>

      {(liste.data ?? []).length === 0 && (
        <p className="mb-2 text-sm text-slate-500">
          Rien encore. Tant que cette liste est vide, ce superviseur ne voit aucun
          site et rien ne change dans le logiciel.
        </p>
      )}

      <ul className="mb-3 space-y-1.5">
        {(liste.data ?? []).map((a) => (
          <li key={a.id}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-slate-800">{a.lieu}</span>
              <span className="block truncate text-xs text-slate-500">
                {a.societe} · {a.porte} · depuis le {formatDateFr(a.depuis)}
              </span>
            </span>
            <button
              onClick={() => {
                if (window.confirm(
                  `Retirer « ${a.lieu} » à ce superviseur ?\n\nÀ partir d’aujourd’hui, `
                  + 'le site redevient traditionnel : le bureau y saisira de nouveau. '
                  + 'Les jours d’avant ne changent pas.',
                )) retirer.mutate(a.id)
              }}
              className="shrink-0 rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              Retirer
            </button>
          </li>
        ))}
      </ul>

      {(affecter.error || retirer.error) && (
        <div className="mb-2">
          <ErrorNote>
            {messageErreur((affecter.error ?? retirer.error) as Error)}
          </ErrorNote>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <select
          value={choix}
          onChange={(e) => setChoix(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">— Confier un lieu de {societe?.name ?? 'cette société'} —</option>
          <optgroup label="Sites entiers (annexes comprises)">
            {(principaux ?? []).map((p) => (
              <option key={p.id} value={`principal:${p.id}`}>{p.name}</option>
            ))}
          </optgroup>
          <optgroup label="Annexes seules">
            {(annexes ?? []).map((a) => (
              <option key={a.id} value={`annexe:${a.id}`}>{a.name}</option>
            ))}
          </optgroup>
        </select>
        <button
          onClick={() => affecter.mutate(choix)}
          disabled={!choix || affecter.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          Confier
        </button>
      </div>
    </div>
  )
}

/** Ses permissions : le défaut, le réglage global, le sien. */
function Permissions({ superviseur, nom }: { superviseur: string; nom: string }) {
  const qc = useQueryClient()
  const liste = useQuery({
    queryKey: ['permissions-superviseur', superviseur],
    queryFn: async (): Promise<Permission[]> => {
      const { data, error } = await supabase.rpc('permissions_superviseur', {
        p_superviseur: superviseur,
      })
      if (error) throw error
      return (data ?? []) as Permission[]
    },
  })

  const regler = useMutation({
    mutationFn: async (
      { permission, valeur, global }: { permission: string; valeur: string; global: boolean },
    ) => {
      const { error } = await supabase.rpc('regler_permission_superviseur', {
        p_permission: permission, p_valeur: valeur,
        p_superviseur: global ? null : superviseur,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['permissions-superviseur'] })
      qc.invalidateQueries({ queryKey: ['superviseur-permissions'] })
    },
  })

  return (
    <div>
      <p className="mb-1 text-sm font-semibold text-slate-900">Permissions</p>
      <p className="mb-2 text-xs text-slate-500">
        « Hérite » suit le réglage global, qui suit lui-même le défaut. Un changement
        prend effet tout de suite, et la base refuse aussi bien que l’écran.
      </p>
      {regler.error && (
        <div className="mb-2"><ErrorNote>{messageErreur(regler.error as Error)}</ErrorNote></div>
      )}
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {(liste.data ?? [])
          // Retirées de l'écran avec la section Tenues et matériel.
          .filter((p) => p.permission !== 'remettre_tenues' && p.permission !== 'inventaire_site')
          .map((p) => (
          <li key={p.permission} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-slate-800">{p.permission === 'demander_materiel' ? 'Demander des tenues' : p.libelle}</span>
              <span className="block text-xs text-slate-400">
                défaut : {p.defaut ? 'ouvert' : 'fermé'} · global : {p.global}
                {' · '}
                <strong className={p.effective ? 'text-emerald-700' : 'text-red-700'}>
                  {nom} : {p.effective ? 'ouvert' : 'fermé'}
                </strong>
              </span>
            </span>
            <select
              value={p.propre}
              onChange={(e) => regler.mutate({
                permission: p.permission, valeur: e.target.value, global: false,
              })}
              className="shrink-0 rounded-lg border border-slate-300 px-2 py-1 text-xs"
            >
              <option value="herite">Hérite</option>
              <option value="oui">Ouvert</option>
              <option value="non">Fermé</option>
            </select>
          </li>
        ))}
      </ul>
    </div>
  )
}
