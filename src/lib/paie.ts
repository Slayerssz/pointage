import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { lireTout } from './pagination'
import type {
  Conge,
  Contrat,
  ContratCourant,
  LignePaie,
  ParametresPaie,
  PeriodePaie,
  PeriodeStatut,
  TotauxPeriode,
} from './types'

// Les mois vivent avec les autres aides de date : un générateur de PDF
// n'a pas à tirer tout Supabase pour écrire « Août ». Réexporté ici,
// parce que c'est de la paie que tout le monde les lit.
export { MOIS_FR } from './dates'
import { MOIS_FR } from './dates'

export function moisLabel(annee: number, mois: number): string {
  return `${MOIS_FR[mois - 1]} ${annee}`
}

// Les formateurs de montants vivent à part, dans un fichier qui ne
// dépend de rien : les documents PDF s'en servent sans entraîner avec
// eux la connexion à la base. Ils restent exportés d'ici, où tout
// l'écran de paie va les chercher.
export { formatDH, formatMontant, formatNombre } from './montants'

export const STATUT_PERIODE: Record<PeriodeStatut, { label: string; tone: 'slate' | 'amber' | 'green' | 'blue' | 'red' }> = {
  ouvert: { label: 'Ouvert — se met à jour avec le pointage', tone: 'slate' },
  pointage_valide: { label: 'Pointage validé — paie à préparer', tone: 'blue' },
  validation_demandee: { label: 'Validation demandée — attend l’administrateur', tone: 'amber' },
  paie_validee: { label: 'Paie validée — verrouillée', tone: 'green' },
  reouverture_demandee: { label: 'Réouverture demandée', tone: 'amber' },
}

/**
 * La paie d'un mois : celle qui existe, ou une nouvelle, ouverte. Elle est
 * recalculée d'après le pointage à chaque fois qu'on l'ouvre — tant qu'elle
 * n'est pas verrouillée. Ce que la paie a saisi n'est jamais écrasé.
 */
export function usePeriodeDuMois(
  companyId: string | undefined,
  annee: number,
  mois: number,
) {
  return useQuery({
    queryKey: ['periode-du-mois', companyId, annee, mois],
    enabled: Boolean(companyId),
    // Toujours relue : c'est ce qui la garde à jour avec le pointage.
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async (): Promise<PeriodePaie | null> => {
      const { data, error } = await supabase.rpc('periode_du_mois', {
        p_company: companyId, p_annee: annee, p_mois: mois,
      })
      if (error) {
        // « Ce mois n'a pas encore commencé » n'est pas une panne.
        if (/pas encore commencé/i.test(error.message)) return null
        throw error
      }
      const { data: p, error: e2 } = await supabase
        .from('periodes_paie').select('*').eq('id', data as string).single()
      if (e2) throw e2
      return p as PeriodePaie
    },
  })
}

/** Le mode de règlement est-il un virement bancaire ? */
export function estVirement(mode: string | null | undefined): boolean {
  return (mode ?? '').toLowerCase().startsWith('vir')
}

// --- Paramètres de paie ------------------------------------------------------

export function useParametresPaie(companyId: string | undefined) {
  return useQuery({
    queryKey: ['parametres-paie', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<ParametresPaie | null> => {
      const { data, error } = await supabase
        .from('parametres_paie')
        .select('*')
        .eq('company_id', companyId!)
        .maybeSingle()
      if (error) throw error
      return data as ParametresPaie | null
    },
  })
}

// --- Périodes ----------------------------------------------------------------

export function usePeriodes(companyId: string | undefined) {
  return useQuery({
    queryKey: ['periodes-paie', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<PeriodePaie[]> => {
      const { data, error } = await supabase
        .from('periodes_paie')
        .select('*')
        .eq('company_id', companyId!)
        .order('annee', { ascending: false })
        .order('mois', { ascending: false })
      if (error) throw error
      return data as PeriodePaie[]
    },
  })
}

export interface ApercuMois {
  annee: number
  mois: number
  debut: string
  fin: string
  statut: PeriodeStatut
  employes_actifs: number
  en_attente: number
  valides: number
  sans_salaire: number
}

export function useApercuMois(companyId: string | undefined, annee: number, mois: number) {
  return useQuery({
    queryKey: ['apercu-mois', companyId, annee, mois],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<ApercuMois> => {
      const { data, error } = await supabase.rpc('apercu_mois', {
        p_company: companyId!,
        p_annee: annee,
        p_mois: mois,
      })
      if (error) throw error
      return data as ApercuMois
    },
  })
}

export function useLignesPaie(periodeId: string | undefined) {
  return useQuery({
    queryKey: ['lignes-paie', periodeId],
    enabled: Boolean(periodeId),
    queryFn: async (): Promise<LignePaie[]> => {
      // Une société de plus de mille fiches tient sur plusieurs
      // tranches : au-delà, Supabase coupe la réponse sans le dire, et
      // la paie afficherait un total faux.
      return await lireTout<LignePaie>((de, a) => supabase
        .from('lignes_paie')
        .select('*')
        .eq('periode_id', periodeId!)
        .order('site_nom')
        .order('matricule', { nullsFirst: false })
        .order('id', { ascending: true })
        .range(de, a))
    },
  })
}

export function useTotauxPeriode(periodeId: string | undefined) {
  return useQuery({
    queryKey: ['totaux-periode', periodeId],
    enabled: Boolean(periodeId),
    queryFn: async (): Promise<TotauxPeriode> => {
      const { data, error } = await supabase.rpc('totaux_periode', { p_periode: periodeId! })
      if (error) throw error
      return data as TotauxPeriode
    },
  })
}

/** Invalide tout ce qui dépend d'une période de paie. */
export function usePaieInvalidation(companyId: string | undefined, periodeId?: string) {
  const qc = useQueryClient()
  return () => {
    // LA PÉRIODE AFFICHÉE D'ABORD. C'est elle qui porte le statut, et
    // elle se lit sous une autre clé que la liste des périodes : sans
    // cette ligne, l'administrateur validait le mois et l'écran
    // continuait d'afficher « en attente de l'administrateur » jusqu'à
    // ce qu'on recharge la page à la main.
    qc.invalidateQueries({ queryKey: ['periode-du-mois', companyId] })
    qc.invalidateQueries({ queryKey: ['periodes-paie', companyId] })
    qc.invalidateQueries({ queryKey: ['apercu-mois', companyId] })
    qc.invalidateQueries({ queryKey: ['lignes-paie', periodeId] })
    qc.invalidateQueries({ queryKey: ['totaux-periode', periodeId] })
    qc.invalidateQueries({ queryKey: ['dettes'] })
  }
}

// --- Contrats ----------------------------------------------------------------

/** Contrats courants de l'entreprise, indexés par employé. */
export function useContratsCourants(companyId: string | undefined) {
  return useQuery({
    queryKey: ['contrats-courants', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Map<string, ContratCourant>> => {
      const { data, error } = await supabase
        .from('contrats_courants')
        .select('*')
        .eq('company_id', companyId!)
      if (error) throw error
      return new Map((data as ContratCourant[]).map((c) => [c.employee_id, c]))
    },
  })
}

export function useContratsEmploye(employeeId: string | undefined) {
  return useQuery({
    queryKey: ['contrats', employeeId],
    enabled: Boolean(employeeId),
    queryFn: async (): Promise<Contrat[]> => {
      const { data, error } = await supabase
        .from('contrats')
        .select('*')
        .eq('employee_id', employeeId!)
        .order('date_debut', { ascending: false })
      if (error) throw error
      return data as Contrat[]
    },
  })
}

// --- Congés ------------------------------------------------------------------

export function useCongesEmploye(employeeId: string | undefined) {
  return useQuery({
    queryKey: ['conges', employeeId],
    enabled: Boolean(employeeId),
    queryFn: async (): Promise<Conge[]> => {
      const { data, error } = await supabase
        .from('conges')
        .select('*')
        .eq('employee_id', employeeId!)
        .order('date_debut', { ascending: false })
      if (error) throw error
      return data as Conge[]
    },
  })
}

export function useCreerConge(employeeId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      debut: string; fin: string; type: string; motif: string
      /** Les mentions de l'engagement imprimé, saisies en même temps. */
      champsDocument?: Record<string, string>
    }) => {
      const { error } = await supabase.rpc('creer_conge', {
        p_employee_id: employeeId!,
        p_date_debut: v.debut,
        p_date_fin: v.fin,
        p_type: v.type,
        p_motif: v.motif || null,
      })
      if (error) throw error

      // La fonction ne renvoie pas le congé créé : on retrouve celui qui vient
      // d'être posé sur ces dates pour y attacher les mentions du document.
      if (v.champsDocument && Object.keys(v.champsDocument).length > 0) {
        const { error: e2 } = await supabase
          .from('conges')
          .update({ champs_document: v.champsDocument })
          .eq('employee_id', employeeId!)
          .eq('date_debut', v.debut)
          .eq('date_fin', v.fin)
        // Un échec ici ne doit pas faire croire que le congé n'est pas créé :
        // il l'est. Seules les mentions de l'engagement manqueraient.
        if (e2) console.warn('Mentions de l’engagement non enregistrées :', e2.message)
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conges', employeeId] })
      qc.invalidateQueries({ queryKey: ['site-week-pointages'] })
      qc.invalidateQueries({ queryKey: ['employees'] })
    },
  })
}

export function useSupprimerConge(employeeId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (congeId: string) => {
      const { error } = await supabase.rpc('supprimer_conge', { p_conge_id: congeId })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conges', employeeId] })
      qc.invalidateQueries({ queryKey: ['site-week-pointages'] })
      qc.invalidateQueries({ queryKey: ['employees'] })
    },
  })
}

// --- Dettes ------------------------------------------------------------------

/** Ce que chaque employé doit encore (pour l'écran Paie). */
export function useDettesOuvertes(companyId: string | undefined) {
  return useQuery({
    queryKey: ['dettes', 'ouvertes', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Map<string, number>> => {
      const data = await lireTout<{ id: string; dette: number }>((de, a) => supabase
        .from('employees')
        .select('id, dette')
        .eq('company_id', companyId!)
        .gt('dette', 0)
        .order('id', { ascending: true })
        .range(de, a))
      const map = new Map<string, number>()
      for (const e of data) {
        map.set(e.id, Number(e.dette))
      }
      return map
    },
  })
}

/**
 * CEUX QUI SONT PARTIS DANS LE MOIS, ET LE JOUR OÙ ILS SONT PARTIS.
 *
 * À La Paie c'est une catégorie à part, et la plus délicate : leur mois
 * est incomplet, ils touchent un solde de tout compte, on les paie
 * souvent en espèces faute de pouvoir attendre le virement, et ils ne
 * reviendront pas réclamer. Il faut donc pouvoir les isoler, sortir
 * leur liste et leurs reçus séparément — sans les chercher un par un
 * dans soixante lignes.
 *
 * La ligne de paie ne porte pas la date de sortie : elle est sur la
 * fiche. On la lit donc ici, pour le mois affiché seulement — quelqu'un
 * parti en mars n'est pas « un sortant » de la paie de novembre.
 */
export function useSortiesDuMois(
  companyId: string | undefined,
  annee: number,
  mois: number,
) {
  const premier = `${annee}-${String(mois).padStart(2, '0')}-01`
  const dernier = `${annee}-${String(mois).padStart(2, '0')}-${
    String(new Date(annee, mois, 0).getDate()).padStart(2, '0')}`
  return useQuery({
    queryKey: ['sorties-du-mois', companyId, premier],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Map<string, string>> => {
      const data = await lireTout<{ id: string; date_sortie: string }>((de, a) => supabase
        .from('employees')
        .select('id, date_sortie')
        .eq('company_id', companyId!)
        .gte('date_sortie', premier)
        .lte('date_sortie', dernier)
        .order('id', { ascending: true })
        .range(de, a))
      return new Map(data.map((e) => [e.id, e.date_sortie]))
    },
  })
}

// --- Bulletin journalier ------------------------------------------------------

export { heuresAffichees, PLAFOND_HEURES_DEFAUT } from './heures'

/**
 * BLOC 112 — À PARTIR DE DÉCEMBRE 2026, LA VALIDATION DES PAIEMENTS
 * CLÔTURE LE MOIS. Les mois d'avant gardent leur règle d'avant. La base
 * tranche (cloture_par_paiements) ; ceci n'en est que le reflet à l'écran.
 */
export function clotureParPaiements(annee: number, mois: number): boolean {
  return annee * 100 + mois >= 202612
}

