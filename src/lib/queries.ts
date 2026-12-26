import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { lireTout } from './pagination'
import type { Employee, Pointage, Site, SitePrincipal } from './types'

export const SITE_EMPLOYEES_PAGE = 100

/** Sites d'une entreprise. `pointageOnly` : uniquement ceux qui se pointent
 *  (exclut par exemple SUPERVISEUR). */
export function useSites(companyId: string | undefined, opts?: { pointageOnly?: boolean }) {
  const pointageOnly = opts?.pointageOnly ?? false
  return useQuery({
    queryKey: ['sites', companyId, pointageOnly],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Site[]> => {
      // LE POINTAGE NE CACHE PAS UN SITE QUI PORTE QUELQU'UN.
      //
      // Le filtre « pointage_actif » faisait disparaître de l'écran des
      // sites où des agents travaillaient encore — le transfert des
      // remplaçants avait éteint tous les sites nommés JOKER ou
      // REMPLACEMENT — et l'on ne pouvait plus les pointer du tout.
      // La base décide maintenant : éteint ET vide, il disparaît ;
      // éteint mais occupé, il reste, et l'on voit qu'il est éteint.
      if (pointageOnly) {
        const { data, error } = await supabase.rpc('sites_du_pointage', {
          p_company: companyId,
        })
        if (error) throw error
        return (data ?? []).map((s: Site & { agents_actifs: number }) => ({
          ...s, company_id: companyId!,
        })) as Site[]
      }
      const { data, error } = await supabase
        .from('sites')
        .select('id, company_id, name, pointage_actif, site_principal_id, ordre, saisie_avant_jour')
        .eq('company_id', companyId!)
        // L'ordre choisi par le bureau d'abord, le nom ensuite : une
        // annexe jamais rangée vaut zéro et garde sa place alphabétique.
        .order('ordre')
        .order('name')
      if (error) throw error
      return data
    },
  })
}

/** Les sites principaux d'une entreprise. */
export function useSitesPrincipaux(companyId: string | undefined) {
  return useQuery({
    queryKey: ['sites-principaux', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<SitePrincipal[]> => {
      const { data, error } = await supabase
        .from('sites_principaux')
        .select('id, company_id, name')
        .eq('company_id', companyId!)
        .order('name')
      if (error) throw error
      return data as SitePrincipal[]
    },
  })
}

/** Tous les sites de toutes les sociétés — pour la vue « toutes les
 *  entreprises », où un employé peut venir de n'importe laquelle. */
export function useTousLesSites(enabled: boolean) {
  return useQuery({
    queryKey: ['sites', 'toutes'],
    enabled,
    queryFn: async (): Promise<Site[]> => {
      const { data, error } = await supabase
        .from('sites')
        .select('id, company_id, name, pointage_actif, site_principal_id')
        .order('name')
      if (error) throw error
      return data as Site[]
    },
  })
}

export type SiteEmployee = Pick<
  Employee,
  'id' | 'nom_prenom' | 'matricule' | 'qualification' | 'jour_de_repos'
  // La date de sortie fait partie de la case : au-delà, le jour n'est
  // plus à cette personne, et le menu propose d'annuler sa sortie.
  | 'date_sortie' | 'site_id'
>

/** Employés d'un site, chargés par pages de 100 (à l'ouverture de l'accordéon). */
/**
 * Les employés d'un site, pour le pointage.
 *
 * `depuis` est le premier jour de la période affichée. Quelqu'un qui est
 * parti depuis reste visible sur les semaines qu'il a travaillées : son
 * pointage de l'époque ne doit pas disparaître avec lui. Sans date, on
 * ne montre que ceux qui sont encore là.
 */
export function useSiteEmployees(
  siteId: string,
  enabled: boolean,
  opts?: { depuis?: string },
) {
  const depuis = opts?.depuis ?? null
  return useInfiniteQuery({
    queryKey: ['site-employees', siteId, depuis],
    enabled,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<SiteEmployee[]> => {
      const from = pageParam * SITE_EMPLOYEES_PAGE
      let requete = supabase
        .from('employees')
        .select('id, nom_prenom, matricule, qualification, jour_de_repos, date_sortie, site_id')
        .eq('site_id', siteId)
        .is('archive_le', null)
      requete = depuis
        ? requete.or(`date_sortie.is.null,date_sortie.gte.${depuis}`)
        : requete.eq('actif', true)
      const { data, error } = await requete
        .order('matricule', { ascending: true, nullsFirst: false })
        .range(from, from + SITE_EMPLOYEES_PAGE - 1)
      if (error) throw error
      return data
    },
    getNextPageParam: (lastPage, pages) =>
      lastPage.length === SITE_EMPLOYEES_PAGE ? pages.length : undefined,
  })
}

/**
 * Tous les employés d'un site, d'un coup.
 *
 * La grille du mois ne pagine pas : on voit l'équipe entière, du
 * premier au dernier jour. Un site compte quelques dizaines de
 * personnes — les charger toutes coûte moins qu'un bouton « afficher
 * plus » au milieu d'un tableau qu'on parcourt des yeux.
 *
 * La fiche entière est ramenée, et non trois colonnes : on l'ouvre
 * d'un clic sur le nom, et on la modifie sans aller la chercher.
 */
export function useSiteEmployesTous(
  siteId: string | undefined,
  enabled: boolean,
  opts?: { depuis?: string },
) {
  const depuis = opts?.depuis ?? null
  return useQuery({
    queryKey: ['site-employes-tous', siteId, depuis],
    enabled: enabled && Boolean(siteId),
    queryFn: async (): Promise<Employee[]> => {
      return await lireTout<Employee>((de, a) => {
        let requete = supabase
          .from('employees')
          .select('*')
          .eq('site_id', siteId!)
          .is('archive_le', null)
        requete = depuis
          ? requete.or(`date_sortie.is.null,date_sortie.gte.${depuis}`)
          : requete.eq('actif', true)
        return requete
          .order('nom_prenom', { ascending: true })
          .order('id', { ascending: true })
          .range(de, a)
      })
    },
  })
}

/**
 * Tous les employés d'un ENSEMBLE d'annexes, d'un coup.
 *
 * La grille s'ouvre désormais sur un site principal, et montre tout
 * son monde — annexes confondues. On passe donc la liste des annexes
 * plutôt qu'une seule : un site principal sans subdivision n'en a
 * qu'une, et cela marche pareil.
 */
export function useEmployesDesAnnexes(
  siteIds: string[],
  enabled: boolean,
  opts?: { depuis?: string; jusquAu?: string; colonnes?: string },
) {
  const depuis = opts?.depuis ?? null
  const jusquAu = opts?.jusquAu ?? null
  // SEULES LES COLONNES UTILES (option, liste 7) : la grille ne demande que ce qu'elle affiche.
  const colonnes = opts?.colonnes ?? '*'
  const cle = [...siteIds].sort().join(',')
  return useQuery({
    queryKey: ['employes-des-annexes', cle, depuis, jusquAu, colonnes],
    enabled: enabled && siteIds.length > 0,
    queryFn: async (): Promise<Employee[]> => {
      return await lireTout<Employee>((de, a) => {
        let requete = supabase
          .from('employees')
          .select(colonnes)
          .in('site_id', siteIds)
          .is('archive_le', null)
        requete = depuis
          ? requete.or(`date_sortie.is.null,date_sortie.gte.${depuis}`)
          : requete.eq('actif', true)
        // ── CHAQUE MOIS DIT CE QU'IL ÉTAIT
        //
        // Un mois passé doit se relire tel qu'il a été vécu. Quelqu'un
        // embauché le 15 novembre n'a rien à faire dans la grille
        // d'octobre : il n'y était pas, et l'y montrer avec trente
        // cases vides laisse croire à un mois d'absences.
        //
        // La date d'embauche manquante ne filtre rien : on ne fait pas
        // disparaître une fiche parce qu'elle est incomplète.
        if (jusquAu) {
          requete = requete.or(`date_embauche.is.null,date_embauche.lte.${jusquAu}`)
        }
        return requete
          .order('nom_prenom', { ascending: true })
          .order('id', { ascending: true })
          .range(de, a)
          .returns<Employee[]>()
      })
    },
  })
}

/**
 * Les pointages des gens affichés, sur une période.
 *
 * ON LES CHERCHE PAR AGENT, ET NON PAR SITE.
 *
 * Un pointage porte le site où il a été posé. Déplacer quelqu'un d'une
 * annexe à une autre ne réécrit pas ses journées passées : elles
 * gardent l'ancien site. La grille, qui les cherchait par site, ne les
 * voyait donc plus — « le pointage s'enregistre mais ne s'affiche pas »
 * — et la case paraissait libre alors qu'une ligne l'occupait déjà.
 *
 * Une journée appartient à une personne et à une date. C'est sur ce
 * couple qu'on la lit.
 */
export function usePointagesDesEmployes(
  employeeIds: string[],
  debut: string,
  fin: string,
  enabled: boolean,
) {
  const cle = [...employeeIds].sort().join(',')
  return useQuery({
    queryKey: ['pointages-des-annexes', cle, debut, fin],
    enabled: enabled && employeeIds.length > 0,
    queryFn: async (): Promise<Map<string, Map<string, DayPointage>>> => {
      // Par tranches : un site de quarante agents dépasse les 1 000
      // lignes d'un mois, et au-delà Supabase coupe sans rien dire.
      // Le tri est total (employé, jour, puis le plus récent d'abord)
      // pour que les tranches ne se recouvrent pas.
      const data = await lireTout<DayPointage>((de, a) => supabase
        .from('pointages')
        .select('id, employee_id, status, photo_path, pointed_at, pointed_on, type_garde, conge_id')
        .in('employee_id', employeeIds)
        .gte('pointed_on', debut)
        .lte('pointed_on', fin)
        .order('employee_id', { ascending: true })
        .order('pointed_on', { ascending: true })
        .order('pointed_at', { ascending: false })
        .range(de, a))
      const map = new Map<string, Map<string, DayPointage>>()
      for (const p of data) {
        let days = map.get(p.employee_id)
        if (!days) { days = new Map(); map.set(p.employee_id, days) }
        if (!days.has(p.pointed_on)) days.set(p.pointed_on, p)
      }
      return map
    },
  })
}

/** Les remplaçants du groupe : la même liste depuis n'importe quel compte. */
export function useRemplacants(enabled = true) {
  return useQuery({
    queryKey: ['remplacants'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('remplacants')
        .select('id, matricule, nom_prenom, qualification, tarif_journalier, actif')
        .is('archive_le', null)
        .order('nom_prenom')
      if (error) throw error
      return data as {
        id: string; matricule: number | null; nom_prenom: string
        qualification: string | null; tarif_journalier: number | null; actif: boolean
      }[]
    },
  })
}

/** REMPLAÇANTS CHERCHÉS À LA FRAPPE (option, liste 7) : la base ne renvoie
    que ceux qui correspondent aux lettres tapées (2 au moins), 30 au plus. */
export function useRemplacantsCherches(texte: string, enabled = true) {
  const q = texte.trim()
  return useQuery({
    queryKey: ['remplacants-cherches', q.toLowerCase()],
    enabled: enabled && q.length >= 2,
    placeholderData: (avant) => avant,
    queryFn: async () => {
      const motif = `%${q.replace(/[%_,()]/g, ' ')}%`
      const filtre = /^\d+$/.test(q) ? `nom_prenom.ilike.${motif},matricule.eq.${q}` : `nom_prenom.ilike.${motif}`
      const { data, error } = await supabase
        .from('remplacants')
        .select('id, matricule, nom_prenom, qualification, tarif_journalier, actif')
        .is('archive_le', null)
        .or(filtre)
        .order('nom_prenom')
        .limit(30)
      if (error) throw error
      return data as {
        id: string; matricule: number | null; nom_prenom: string
        qualification: string | null; tarif_journalier: number | null; actif: boolean
      }[]
    },
  })
}

/**
 * Les journées remplacées du mois, rangées par absent et par jour :
 * la grille y lit quelle case montrer comme couverte, et par qui.
 */
export function useRemplacementsDuMois(debut: string, fin: string, enabled = true) {
  return useQuery({
    queryKey: ['remplacements-du-mois', debut, fin],
    enabled,
    queryFn: async (): Promise<Map<string, Map<string, { nom: string; montant: number }>>> => {
      const data = await lireTout((de, a) => supabase
        .from('remplacant_journees')
        .select('employee_id, date_jour, montant, remplacants(nom_prenom)')
        .gte('date_jour', debut)
        .lte('date_jour', fin)
        .order('date_jour', { ascending: true })
        .order('id', { ascending: true })
        .range(de, a))
      const map = new Map<string, Map<string, { nom: string; montant: number }>>()
      for (const j of data as unknown as {
        employee_id: string | null; date_jour: string; montant: number
        remplacants: { nom_prenom: string } | null
      }[]) {
        if (!j.employee_id) continue
        let jours = map.get(j.employee_id)
        if (!jours) { jours = new Map(); map.set(j.employee_id, jours) }
        jours.set(j.date_jour, {
          nom: j.remplacants?.nom_prenom ?? 'Remplaçant',
          montant: Number(j.montant),
        })
      }
      return map
    },
  })
}

export type DayPointage = Pick<
  Pointage,
  | 'id' | 'employee_id' | 'status' | 'photo_path'
  | 'pointed_at' | 'pointed_on' | 'type_garde' | 'conge_id'
>

/** Pointages d'un site pour une date donnée (yyyy-mm-dd). */
export function useSitePointages(siteId: string, date: string, enabled: boolean) {
  return useQuery({
    queryKey: ['site-pointages', siteId, date],
    enabled,
    queryFn: async (): Promise<Map<string, DayPointage>> => {
      const data = await lireTout<DayPointage>((de, a) => supabase
        .from('pointages')
        .select('id, employee_id, status, photo_path, pointed_at, pointed_on, type_garde, conge_id')
        .eq('site_id', siteId)
        .eq('pointed_on', date)
        .order('employee_id', { ascending: true })
        .order('pointed_at', { ascending: false })
        .range(de, a))
      const map = new Map<string, DayPointage>()
      // Trié du plus récent au plus ancien : on garde le plus récent par employé.
      for (const p of data) if (!map.has(p.employee_id)) map.set(p.employee_id, p)
      return map
    },
  })
}

/** Pointages d'un site pour une semaine (lundi → dimanche).
 *  Retour : employee_id → (date iso → pointage). */
export function useSiteWeekPointages(
  siteId: string,
  monday: string,
  sunday: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['site-week-pointages', siteId, monday],
    enabled,
    queryFn: async (): Promise<Map<string, Map<string, DayPointage>>> => {
      const data = await lireTout<DayPointage>((de, a) => supabase
        .from('pointages')
        .select('id, employee_id, status, photo_path, pointed_at, pointed_on, type_garde, conge_id')
        .eq('site_id', siteId)
        .gte('pointed_on', monday)
        .lte('pointed_on', sunday)
        .order('employee_id', { ascending: true })
        .order('pointed_on', { ascending: true })
        .order('pointed_at', { ascending: false })
        .range(de, a))
      const map = new Map<string, Map<string, DayPointage>>()
      for (const p of data) {
        let days = map.get(p.employee_id)
        if (!days) {
          days = new Map()
          map.set(p.employee_id, days)
        }
        // Le plus récent par employé et par jour
        if (!days.has(p.pointed_on)) days.set(p.pointed_on, p)
      }
      return map
    },
  })
}

export interface EmployeFiltres {
  villes: string[]
  qualifications: string[]
  modes_reglement: string[]
}

/** Valeurs distinctes (ville, qualification, mode de règlement) pour les filtres. */
export function useEmployeFiltres(companyId: string | undefined) {
  return useQuery({
    queryKey: ['employe-filtres', companyId],
    enabled: Boolean(companyId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<EmployeFiltres> => {
      const { data, error } = await supabase.rpc('filtres_employes', {
        p_company: companyId!,
      })
      if (error) throw error
      return data as EmployeFiltres
    },
  })
}

/**
 * La société ouverte : id, nom, et son R.I.B.
 *
 * Une seule requête pour tout le monde. Auparavant cinq écrans
 * interrogeaient la table sous la MÊME clé de cache mais avec des
 * colonnes différentes : celui qui répondait le premier remplissait le
 * cache, et la paie lisait un R.I.B. absent — d'où la ligne « RIB
 * ORDINATEUR » vide sur l'ordre de virement, un coup sur deux.
 */
export function useSociete(companyId: string | undefined) {
  return useQuery({
    queryKey: ['company', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('companies')
        .select('id, name, rib_ordinateur')
        .eq('id', companyId!)
        .single()
      if (error) throw error
      return data as { id: string; name: string; rib_ordinateur: string | null }
    },
  })
}

/**
 * Ce compte a-t-il le droit de pointer cette société ?
 *
 * Vrai d'office pour le bureau et l'administrateur. Pour le personnel,
 * cela dépend de ce que l'administrateur lui a confié — c'est la base
 * qui tranche, la même réponse que celle qui gouverne les écritures.
 */
export function usePeutPointer(companyId: string | undefined) {
  return useQuery({
    queryKey: ['peut-pointer', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase.rpc('peut_pointer', { p_company: companyId })
      if (error) throw error
      return data === true
    },
  })
}
