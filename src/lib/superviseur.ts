import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useAuth } from '../contexts/AuthContext'

/**
 * L'ESPACE SUPERVISEUR, CÔTÉ ÉCRAN.
 *
 * Le superviseur n'a qu'un seul endroit : « /superviseur/… ». Il ne voit
 * ni la paie, ni les employés, ni la grille de pointage — non pas
 * parce qu'on les lui cache, mais parce que la base les lui refuse. Ce
 * qui suit ne fait qu'éviter de lui montrer des portes fermées.
 *
 * ET TANT QU'AUCUN COMPTE NE PORTE LE RÔLE, RIEN DE TOUT CECI
 * N'EXISTE : pas d'entrée de menu, pas de route atteignable.
 */

export function estSuperviseur(role: string | null | undefined): boolean {
  return role === 'superviseur'
}

export interface SiteSuperviseur {
  site_id: string
  annexe: string
  site_principal: string | null
  company_id: string
  societe: string
  agents: number
}

/** Ses sites, dans la société ouverte. Vide tant qu'on ne lui a rien donné. */
export function useMesSites(companyId?: string) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['superviseur-mes-sites', companyId ?? null],
    enabled: estSuperviseur(profile?.role),
    queryFn: async (): Promise<SiteSuperviseur[]> => {
      const { data, error } = await supabase.rpc('superviseur_mes_sites', {
        p_company: companyId ?? null,
      })
      if (error) throw error
      return (data ?? []) as SiteSuperviseur[]
    },
  })
}

/**
 * Ses permissions, telles que la base les calcule — défaut global, puis
 * exception du compte. L'écran s'y plie ; la base, elle, refuse.
 */
export function useMesPermissions() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['superviseur-permissions', profile?.user_id ?? null],
    enabled: estSuperviseur(profile?.role),
    staleTime: 30_000,
    queryFn: async (): Promise<Record<string, boolean>> => {
      const { data, error } = await supabase.rpc('superviseur_permissions_connues')
      if (error) throw error
      const connues = (data ?? []) as { permission: string; defaut: boolean }[]
      const effectives: Record<string, boolean> = {}
      // Une requête par permission serait treize allers-retours sur une
      // ligne de téléphone : on lit les réglages d'un coup et l'on
      // applique la même règle que la base.
      const { data: reglages } = await supabase
        .from('superviseur_permissions')
        .select('superviseur, permission, valeur')
      const perso = new Map<string, boolean>()
      const global = new Map<string, boolean>()
      for (const r of (reglages ?? []) as {
        superviseur: string | null; permission: string; valeur: boolean
      }[]) {
        if (r.superviseur === null) global.set(r.permission, r.valeur)
        else if (r.superviseur === profile?.user_id) perso.set(r.permission, r.valeur)
      }
      for (const c of connues) {
        effectives[c.permission] =
          perso.get(c.permission) ?? global.get(c.permission) ?? c.defaut
      }
      return effectives
    },
  })
}

export type StatutFiche = 'non_commencee' | 'brouillon' | 'soumise' | 'verifiee' | 'retournee'

export const LIBELLE_STATUT: Record<StatutFiche, string> = {
  non_commencee: 'Non commencée',
  brouillon: 'Brouillon',
  soumise: 'Soumise',
  verifiee: 'Vérifiée',
  retournee: 'Retournée',
}

export const COULEUR_STATUT: Record<StatutFiche, string> = {
  non_commencee: 'bg-slate-100 text-slate-600',
  brouillon: 'bg-amber-100 text-amber-900',
  soumise: 'bg-sky-100 text-sky-900',
  verifiee: 'bg-emerald-100 text-emerald-900',
  retournee: 'bg-red-100 text-red-900',
}

/** Le jour d'aujourd'hui, à Casablanca — demandé à la base, jamais au téléphone. */
export function useAujourdhui() {
  return useQuery({
    queryKey: ['jour-casablanca'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase.rpc('jour_de_casablanca')
      if (error) throw error
      return String(data)
    },
  })
}

/** « 9 h 12 », à l'heure du téléphone (option « Heure d'envoi »). */
export function heureEnvoi(iso: string): string {
  const d = new Date(iso)
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`
}
