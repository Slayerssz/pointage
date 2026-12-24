/**
 * L'ASSISTANT — LES RÉPONSES DES 119 IDÉES (BLOC 130).
 *
 * La compréhension est dans lib/assistantIdees.ts ; ici, les lectures et
 * les actions. Chargé avec le panneau, jamais avant : rien de ceci ne
 * pèse sur l'ouverture des pages.
 *
 * Les lectures passent par les droits du compte (la base applique les
 * siens). Une action rend une carte à confirmer : rien n'est écrit sans
 * le clic. La paie n'est jamais recalculée ici : on lit ses lignes.
 */
import { supabase } from './supabase'
import { MOIS_FR, formatDateFr } from './dates'
import { formatDH } from './montants'
import { decaler, ICI, LIBELLE_LETTRE, normaliser, type Lettre, type SiteResolu } from './assistant'
import { trouverProcedure } from './assistantAide'
import {
  IDEES, appliquerTon, ecartAnormal, expliquerTerme, noteFiabilite, noteSante, prevoir, regleLisible, type Plus, type Regle, type Ton,
} from './assistantIdees'
import { cinRangee, nomNettoye, refusCin, refusCnss, refusRib, refusTelephone, telephoneEspace } from './verifications'
import type { ContexteEcran } from './contexteEcran'
import type { UserRole } from './types'

export interface AgentP {
  id: string
  nom_prenom: string
  cin: string | null
  matricule: number | null
  company_id: string
  site_id: string | null
  date_sortie: string | null
  site: { name: string } | null
  photo_path?: string | null
}

export interface TableauP {
  colonnes: string[]
  lignes: (string | number)[][]
  ids?: (string | null)[]
  total?: boolean
  liste?: boolean
  titre?: string
}

export interface ChoixP {
  libelle: string
  lien?: string
  question?: string
  /** Un geste sans écriture en base (ouvrir un fichier, retenir un réglage) : fait au clic. */
  faire?: () => Promise<ReponseP>
  /** Idée 244 : la photo de l'agent proposé. */
  photo?: string | null
}

/** Une action à confirmer : `details` montre ce qui va changer, case par case. */
export interface ActionP {
  genre: 'plus'
  libelle: string
  details: string[]
  avertissements?: string[]
  /** Les cases de pointage touchées, pour « annule » et le journal. */
  cases?: { employee_id: string; nom: string; date: string; lettre: Lettre }[]
  executer: () => Promise<string>
}

export interface ReponseP {
  texte: string
  lignes?: string[]
  tableau?: TableauP
  graphique?: { libelle: string; valeur: number }[]
  choix?: ChoixP[]
  action?: ActionP
  montant?: boolean
  chiffre?: { valeur: string; legende: string }
  source?: { libelle: string; lien?: string }
  brouillon?: string
  etapes?: { texte: string; fait?: boolean; lien?: string }[]
  /** Les agents dont parle la réponse : « et parmi eux » repart de là (idée 114). */
  groupe?: { ids: string[]; libelle: string }
  agentLien?: { id: string; nom: string }
}

export interface Preferences {
  surnoms?: Record<string, string>
  ton?: Ton
  longueur?: 'court' | 'long'
  /** Rapports programmés (16) et tâches récurrentes (88). */
  recurrents?: { id: string; regle: Regle; texte: string; genre: 'rapport' | 'rappel'; dernier?: string }[]
  /** Combien de fois chaque site a été regardé (62). */
  sitesVus?: Record<string, number>
  derniereVisite?: string
  /* ── Les 210 idées (BLOC 131) ── */
  couleur?: string
  grandTexte?: boolean
  sombre?: boolean
  flottant?: boolean
  debutant?: boolean
  checklist?: string[]
  alertesPerso?: { site: string; seuil: number }[]
  surveilles?: { id: string; nom: string; empreinte?: string }[]
  epingles?: { texte: string; lignes?: string[]; chiffre?: { valeur: string; legende: string }; tableau?: TableauP; quand: string }[]
  agentsRecents?: { id: string; nom: string }[]
  attentes?: { site: string; ids: string[]; jour: string }[]
  suivis?: { question: string; jour: string; avant: number }[]
  vus?: Record<string, string>
}

export interface EnvPlus {
  companyId: string
  role: UserRole
  userId: string
  jour: string
  ctx: ContexteEcran
  admin: boolean
  peut: (roles: UserRole[]) => boolean
  chercherAgents: (nom: string) => Promise<AgentP[]>
  trouverSite: (s: SiteResolu) => Promise<{ ids: string[]; nom: string; devine?: string[] } | null>
  aller: (route: string) => void
  prefs: Preferences
  majPrefs: (p: Partial<Preferences>) => void
  dernierGroupe: { ids: string[]; libelle: string } | null
  questionsDuJour: { texte: string; quand: string }[]
  /** Faux : ce compte est en lecture seule (idées 30 et 53). */
  peutAgir: boolean
  /** L'agent cité en dernier (115) : « lui ». */
  dernierAgent: { id: string; nom: string } | null
  ajouterRappel: (texte: string, date: string) => void
  /** L'heure de la dernière réponse en base, mesurée par le panneau (102). */
  versionApp: string
}

const ROLES_PAIE: UserRole[] = ['paie', 'admin', 'validator']
const TRAVAIL = ['X', 'XX', 'RT', 'X05']
const p2 = (n: number) => String(n).padStart(2, '0')
const moisLisible = (a: number, m: number) => `${MOIS_FR[m - 1]} ${a}`
const bornes = (a: number, m: number) => [`${a}-${p2(m)}-01`, `${a}-${p2(m)}-${p2(new Date(Date.UTC(a, m, 0)).getUTCDate())}`] as const
const pl = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`
const nombre = (v: unknown) => Number(v ?? 0) || 0

export function jourLisible(iso: string): string {
  const [a, m, j] = iso.split('-').map(Number)
  const n = new Date(Date.UTC(a, m - 1, j)).getUTCDay()
  return `${['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][n]} ${p2(j)}/${p2(m)}`
}

/** Toutes les lignes d'une lecture, par pages de mille. */
export async function toutLire<T>(lire: (de: number, a: number) => PromiseLike<{ data: unknown; error: unknown }>, max = 20000): Promise<T[]> {
  const tout: T[] = []
  for (let de = 0; de < max; de += 1000) {
    const { data, error } = await lire(de, de + 999)
    if (error) throw error
    const l = (data ?? []) as T[]
    tout.push(...l)
    if (l.length < 1000) break
  }
  return tout
}

/* ═══════ LES LECTURES COMMUNES ═══════ */

export interface LignePaie {
  employee_id: string; nom_prenom: string; site_id: string | null; site_nom: string | null; jours_payes: number
  gardes_travaillees: number; jours_absent: number; jours_maladie: number; jours_conge: number; salaire_base: number
  salaire_brut: number; prime: number; retenue_dette: number; autres_retenues: number; net_a_payer: number
  retenue_cnss?: number; retenue_amo?: number; ir?: number; heures_sup?: number; montant_heures_sup?: number
  jours_feries_travailles?: number; frais_panier?: number; frais_transport?: number; gain_montant?: number; gain_libelle?: string
}

export async function periode(env: EnvPlus, a: number, m: number) {
  const { data } = await supabase.from('periodes_paie').select('id, statut, annee, mois')
    .eq('company_id', env.companyId).eq('annee', a).eq('mois', m).maybeSingle()
  return data as { id: string; statut: string } | null
}

export async function lignesPaie(env: EnvPlus, a: number, m: number, employee?: string): Promise<LignePaie[]> {
  const p = await periode(env, a, m)
  if (!p) return []
  return toutLire<LignePaie>((de, fin) => {
    let q = supabase.from('lignes_paie').select('*').eq('periode_id', p.id)
    if (employee) q = q.eq('employee_id', employee)
    return q.order('nom_prenom').range(de, fin)
  })
}

export interface Pt { employee_id: string; pointed_on: string; type_garde: string | null; site_id: string | null }

export async function pointages(env: EnvPlus, du: string, au: string, o: { sites?: string[]; employes?: string[]; lettres?: string[] } = {}) {
  return toutLire<Pt>((de, fin) => {
    let q = supabase.from('pointages').select('employee_id, pointed_on, type_garde, site_id')
      .eq('company_id', env.companyId).gte('pointed_on', du).lte('pointed_on', au)
    if (o.sites) q = q.in('site_id', o.sites)
    if (o.employes) q = q.in('employee_id', o.employes.slice(0, 300))
    if (o.lettres) q = q.in('type_garde', o.lettres)
    return q.order('pointed_on').range(de, fin)
  }, 60000)
}

export async function nomsAgents(ids: string[]): Promise<Map<string, { nom: string; site: string | null; site_id: string | null }>> {
  const m = new Map<string, { nom: string; site: string | null; site_id: string | null }>()
  const u = [...new Set(ids)]
  for (let k = 0; k < u.length; k += 300) {
    const { data } = await supabase.from('employees').select('id, nom_prenom, site_id, site:sites(name)').in('id', u.slice(k, k + 300))
    for (const e of (data ?? []) as unknown as { id: string; nom_prenom: string; site_id: string | null; site: { name: string } | null }[]) {
      m.set(e.id, { nom: e.nom_prenom, site: e.site?.name ?? null, site_id: e.site_id })
    }
  }
  return m
}

export async function sitesDeLaSociete(env: EnvPlus) {
  const { data } = await supabase.from('sites').select('id, name, site_principal_id').eq('company_id', env.companyId)
  return (data ?? []) as { id: string; name: string; site_principal_id: string | null }[]
}

/** Un seul agent, ou la question « lequel ? » (avec les boutons). */
export async function unAgent(env: EnvPlus, nom: string | undefined, suite: (a: AgentP) => Promise<ReponseP>,
                       quoi = 'Le nom de l’agent'): Promise<ReponseP> {
  if (!nom || nom === ICI) {
    const id = env.ctx.agent?.id ?? (nom === ICI ? env.dernierAgent?.id : undefined)
    if (!id) return { texte: `Il me manque : ${quoi}.` }
    const { data } = await supabase.from('employees')
      .select('id, nom_prenom, cin, matricule, company_id, site_id, date_sortie, site:sites(name)').eq('id', id).maybeSingle()
    if (!data) return { texte: 'Je ne retrouve pas cet agent.' }
    return suite(data as unknown as AgentP)
  }
  const l = await env.chercherAgents(nom)
  if (l.length === 0) return { texte: `Je ne trouve aucun agent « ${nom} » dans cette société.` }
  if (l.length > 1) {
    return {
      texte: `${l.length} agents correspondent à « ${nom} ». Lequel ?`,
      choix: l.map((a) => ({ libelle: `${a.nom_prenom}${a.cin ? ` · ${a.cin}` : ''}${a.site ? ` — ${a.site.name}` : ''}${a.date_sortie ? ' (sorti)' : ''}`, photo: a.photo_path ?? null, faire: () => suite(a) })),
    }
  }
  return suite(l[0])
}

/** Le site nommé, ou celui de l'écran ; null avec la phrase qui le dit. */
export async function leSite(env: EnvPlus, nom: string | undefined): Promise<{ ids: string[]; nom: string; note?: string } | string> {
  if (!nom || nom === ICI) {
    if (env.ctx.sites?.length) return { ids: env.ctx.sites.map((s) => s.id), nom: env.ctx.titreSite ?? env.ctx.sites.map((s) => s.nom).join(', ') }
    if (nom === ICI) return 'Aucun site n’est ouvert à l’écran : donnez le nom du site.'
    return 'Le nom du site.'
  }
  const s = await env.trouverSite({ ids: null, nom })
  if (!s) return `Je ne trouve pas de site « ${nom} ».`
  return { ...s, note: s.devine?.length ? `J’ai compris « ${s.nom} » (aussi possible : ${s.devine.join(', ')}).` : undefined }
}

/** Les cases à poser, avec le garde-fou (24) : jour de repos, férié, agent sorti, date à venir. */
export async function preparerCases(env: EnvPlus, cases: { agent: AgentP; date: string; lettre: Lettre }[], gardeFou: boolean) {
  const avert: string[] = []
  const details: string[] = []
  const avant = new Map<string, string | null>()
  if (cases.length) {
    const { data } = await supabase.from('pointages').select('employee_id, pointed_on, type_garde')
      .in('employee_id', [...new Set(cases.map((c) => c.agent.id))]).in('pointed_on', [...new Set(cases.map((c) => c.date))])
    for (const p of (data ?? []) as Pt[]) avant.set(`${p.employee_id}|${p.pointed_on}`, p.type_garde)
  }
  for (const c of cases.slice(0, 60)) {
    details.push(`${c.agent.nom_prenom} · ${jourLisible(c.date)} : ${avant.get(`${c.agent.id}|${c.date}`) ?? 'vide'} → ${c.lettre}`)
  }
  if (cases.length > 60) details.push(`… et ${cases.length - 60} case(s) de plus.`)
  if (gardeFou && cases.length) {
    const ids = [...new Set(cases.map((c) => c.agent.id))]
    const [{ data: fiches }, { data: feries }] = await Promise.all([
      supabase.from('employees').select('id, nom_prenom, jour_de_repos, date_sortie').in('id', ids.slice(0, 300)),
      supabase.from('jours_feries').select('nom, date_debut, date_fin'),
    ])
    const parId = new Map(((fiches ?? []) as { id: string; nom_prenom: string; jour_de_repos: number | null; date_sortie: string | null }[]).map((f) => [f.id, f]))
    const vus = new Set<string>()
    const dire = (s: string) => { if (!vus.has(s)) { vus.add(s); avert.push(s) } }
    for (const c of cases) {
      const f = parId.get(c.agent.id)
      const [a, m, j] = c.date.split('-').map(Number)
      const iso = ((new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7) + 1
      if (f?.jour_de_repos === iso && TRAVAIL.includes(c.lettre) && c.lettre !== 'RT') dire(`${f.nom_prenom} : ${jourLisible(c.date)} est son jour de repos (RT plutôt que ${c.lettre} ?).`)
      if (f?.date_sortie && f.date_sortie < c.date) dire(`${f.nom_prenom} est sorti le ${formatDateFr(f.date_sortie)}.`)
      if (c.date > env.jour) dire(`Le ${jourLisible(c.date)} n’est pas encore arrivé.`)
      const ferie = ((feries ?? []) as { nom: string; date_debut: string; date_fin: string }[]).find((x) => x.date_debut <= c.date && x.date_fin >= c.date)
      if (ferie) dire(`Le ${jourLisible(c.date)} est férié (${ferie.nom}).`)
    }
  }
  return { details, avert }
}

/** Les cases posées une à une par marquer_present ; arrêt au premier refus de la base. */
export function executerCasesPubliques(c: { employee_id: string; nom: string; date: string; lettre: Lettre }[]) { return executerCases(c) }
function executerCases(cases: { employee_id: string; nom: string; date: string; lettre: Lettre }[]) {
  return async () => {
    let faits = 0
    for (const c of cases) {
      const { error } = await supabase.rpc('marquer_present', { p_employee_id: c.employee_id, p_date: c.date, p_type: c.lettre })
      if (error) return `${faits} case(s) sur ${cases.length} posée(s). Arrêt au premier refus de la base — ${c.nom} : ${error.message}`
      faits++
    }
    return `C’est fait : ${pl(faits, 'case')} posée${faits > 1 ? 's' : ''}.`
  }
}

/* ═══════ LE PARTAGE ENTRE COMPTES (assistant_partage) ═══════ */

export async function partageEcrire(env: EnvPlus, genre: string, contenu: Record<string, unknown>, pour?: string | null, quand?: string) {
  const { error } = await supabase.from('assistant_partage').insert({
    company_id: env.companyId, genre, contenu, pour_user: pour ?? null, quand: quand ?? null,
  })
  return error
}

export async function utilisateurs(): Promise<{ user_id: string; username: string; full_name: string | null; role: string; actif: boolean }[]> {
  const { data, error } = await supabase.rpc('admin_liste_utilisateurs')
  if (error) return []
  return ((data ?? []) as { user_id: string; username: string; full_name: string | null; role: string; actif: boolean }[]).filter((u) => u.actif !== false)
}

export async function unUtilisateur(nom: string) {
  const l = await utilisateurs()
  const n = normaliser(nom)
  return l.filter((u) => normaliser(`${u.full_name ?? ''} ${u.username}`).split(' ').some((m) => m && (m === n || m.startsWith(n) || n.split(' ').includes(m))))
}

/* ═══════ LE TRAITEMENT DES IDÉES ═══════ */

export async function traiterPlus(i: Plus, env: EnvPlus, actives: Set<number>): Promise<ReponseP> {
  const r = await traiterBrut(i, env, actives)
  // 56 : le ton choisi par le compte.
  if (actives.has(56) && env.prefs.ton) r.texte = appliquerTon(r.texte, env.prefs.ton)
  return r
}

async function traiterBrut(i: Plus, env: EnvPlus, actives: Set<number>): Promise<ReponseP> {
  const a = (n: number) => actives.has(n)
  const annee = i.annee ?? Number(env.jour.slice(0, 4))
  const mois = i.mois ?? Number(env.jour.slice(5, 7))
  const salaires = env.peut(ROLES_PAIE)
  const pasSalaires: ReponseP = { texte: 'Les salaires ne sont pas ouverts pour ce compte.' }
  const lectureSeule: ReponseP = { texte: 'Ce compte est en lecture seule pour l’assistant : je peux répondre, pas agir.' }

  switch (i.n) {
    /* ── 1. La checklist de clôture ── */
    case 1: {
      const [, au] = bornes(annee, mois)
      const finEcoulee = au <= env.jour ? au : env.jour
      const [resume, p, manq, att] = await Promise.all([
        supabase.rpc('resume_cloture_mois', { p_company: env.companyId, p_annee: annee, p_mois: mois }),
        periode(env, annee, mois),
        supabase.rpc('fiches_manquantes', { p_company: env.companyId, p_jour: finEcoulee }),
        supabase.from('demandes_conge').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).eq('statut', 'en_attente'),
      ])
      const sites = await supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: finEcoulee })
      const sansPointage = ((sites.data ?? []) as { agents: number; pointes: number; nom: string }[]).filter((s) => s.agents > 0 && s.pointes === 0)
      const res = (resume.data ?? {}) as { jours_non_pointes?: number; agents_non_pointes?: { nom: string; jours: number }[]; paie_calculee?: boolean; agents_sans_ligne?: unknown[]; demandes?: number }
      const trous = nombre(res.jours_non_pointes)
      const qui = (res.agents_non_pointes ?? []).slice(0, 3).map((x) => `${x.nom} (${x.jours})`).join(', ')
      const demandes = typeof res.demandes === 'number' ? res.demandes : att.count ?? 0
      const etapes = [
        { texte: `Jours non pointés jusqu’à aujourd’hui : ${trous}${qui ? ` — ${qui}` : ''}`, fait: trous === 0, lien: 'validation' },
        { texte: `Sites avec des agents mais sans pointage le ${jourLisible(finEcoulee)} : ${sansPointage.length}`, fait: sansPointage.length === 0, lien: 'validation' },
        { texte: `Fiches de superviseurs manquantes ce jour-là : ${((manq.data ?? []) as unknown[]).length}`, fait: ((manq.data ?? []) as unknown[]).length === 0, lien: 'fiches' },
        { texte: `Demandes en attente : ${demandes}`, fait: demandes === 0, lien: 'demandes' },
        { texte: res.paie_calculee ? `Paie calculée : ${(res.agents_sans_ligne ?? []).length} agent(s) sans ligne` : 'Paie pas encore calculée (elle le sera à l’ouverture de La Paie)', fait: res.paie_calculee ? (res.agents_sans_ligne ?? []).length === 0 : undefined, lien: `paie?m=${annee}-${p2(mois)}` },
        { texte: `Période de paie : ${p ? p.statut.replace(/_/g, ' ') : 'pas encore ouverte'}`, lien: 'paie' },
      ]
      const pret = etapes.every((e) => e.fait !== false)
      return {
        texte: `${moisLisible(annee, mois)} : ${pret ? 'tout est prêt pour la clôture, à part la validation elle-même.' : 'il reste des points avant de clôturer.'}`,
        etapes, source: { libelle: 'Pointage, Fiches, Demandes, La Paie', lien: 'paie' },
      }
    }

    /* ── 2. Les anomalies : un agent absent toujours le même jour, un site dont les absences montent ── */
    case 2: {
      const du = decaler(env.jour, -56)
      const abs = await pointages(env, du, env.jour, { lettres: ['AJ'] })
      const parAgentJour = new Map<string, number>()
      for (const p of abs) {
        const [x, y, z] = p.pointed_on.split('-').map(Number)
        const js = new Date(Date.UTC(x, y - 1, z)).getUTCDay()
        const k = `${p.employee_id}|${js}`
        parAgentJour.set(k, (parAgentJour.get(k) ?? 0) + 1)
      }
      const motifs = [...parAgentJour.entries()].filter(([, n]) => n >= 4)
      const noms = await nomsAgents(motifs.map(([k]) => k.split('|')[0]))
      const JS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
      const lignes = motifs.map(([k, n]) => `${noms.get(k.split('|')[0])?.nom ?? '?'} : absent ${n} ${JS[Number(k.split('|')[1])]}s sur les 8 dernières semaines`)
      // Les sites : les absences des 7 derniers jours contre la moyenne des 7 semaines d'avant.
      const recent = decaler(env.jour, -7)
      const parSite = new Map<string, { avant: number; apres: number }>()
      for (const p of abs) {
        const s = p.site_id ?? '?'
        const v = parSite.get(s) ?? { avant: 0, apres: 0 }
        if (p.pointed_on > recent) v.apres++; else v.avant++
        parSite.set(s, v)
      }
      const sites = new Map((await sitesDeLaSociete(env)).map((s) => [s.id, s.name]))
      for (const [s, v] of parSite) {
        const moyenne = v.avant / 7
        if (v.apres >= 5 && v.apres >= moyenne * 2.5) lignes.push(`${sites.get(s) ?? 'Un site'} : ${v.apres} absences cette semaine, contre ${moyenne.toFixed(1)} d’habitude`)
      }
      return lignes.length
        ? { texte: `${pl(lignes.length, 'chose inhabituelle', 'choses inhabituelles')} sur les 8 dernières semaines :`, lignes, source: { libelle: 'Pointage (lettres AJ)', lien: 'validation' } }
        : { texte: 'Rien d’inhabituel dans les absences des 8 dernières semaines.' }
    }

    /* ── 3. L'aperçu de paie d'un agent ── */
    case 3: {
      if (!salaires) return pasSalaires
      return unAgent(env, i.agent, async (ag) => {
        const [l] = await lignesPaie(env, annee, mois, ag.id)
        if (!l) return { texte: `${ag.nom_prenom} n’a pas encore de ligne de paie en ${moisLisible(annee, mois)}.` }
        const retenues = nombre(l.retenue_cnss) + nombre(l.retenue_amo) + nombre(l.ir) + nombre(l.retenue_dette) + nombre(l.autres_retenues)
        return {
          texte: `${ag.nom_prenom} — ${moisLisible(annee, mois)} : ${formatDH(nombre(l.net_a_payer))} net, d’après la ligne de paie.`,
          lignes: [
            `Jours payés : ${l.jours_payes} (gardes ${l.gardes_travaillees}, absences ${l.jours_absent}, maladie ${l.jours_maladie}, congé ${l.jours_conge})`,
            `Brut : ${formatDH(nombre(l.salaire_brut))}${nombre(l.prime) ? ` · primes ${formatDH(nombre(l.prime))}` : ''}${nombre(l.montant_heures_sup) ? ` · heures sup. ${formatDH(nombre(l.montant_heures_sup))}` : ''}`,
            `Retenues : ${formatDH(retenues)} (CNSS ${formatDH(nombre(l.retenue_cnss))}, AMO ${formatDH(nombre(l.retenue_amo))}, I.R. ${formatDH(nombre(l.ir))}, dettes ${formatDH(nombre(l.retenue_dette))}, autres ${formatDH(nombre(l.autres_retenues))})`,
          ],
          montant: true, source: { libelle: 'La Paie, ligne du mois', lien: `paie?m=${annee}-${p2(mois)}&q=${encodeURIComponent(ag.nom_prenom)}` },
          agentLien: { id: ag.id, nom: ag.nom_prenom },
        }
      })
    }

    /* ── 4. Ce qui a changé ── */
    case 4: {
      let siteId: string | undefined
      let siteNom: string | undefined
      if (i.site) {
        const s = await leSite(env, i.site)
        if (typeof s === 'string') return { texte: s.startsWith('Le nom') ? `Il me manque : ${s}` : s }
        siteId = s.ids[0]; siteNom = s.nom
      }
      const jour = i.date ?? env.jour
      const { data, error } = await supabase.rpc('journal_rechercher', { p_company: env.companyId, p_site: siteId ?? null, p_du: jour, p_au: jour, p_limite: 200 })
      if (error) return { texte: `Le journal n’a pas répondu : ${error.message}` }
      const l = (data ?? []) as { fait_le: string; auteur: string; resume: string }[]
      if (l.length === 0) return { texte: `Aucune modification enregistrée le ${jourLisible(jour)}${siteNom ? ` sur ${siteNom}` : ''}.` }
      return {
        texte: `${pl(l.length, 'modification')} le ${jourLisible(jour)}${siteNom ? ` sur ${siteNom}` : ''} :`,
        tableau: { colonnes: ['Heure', 'Qui', 'Quoi'], lignes: l.slice(0, 80).map((x) => [new Date(x.fait_le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }), x.auteur, x.resume]), titre: 'Modifications' },
        source: { libelle: 'Le journal', lien: 'journal' },
      }
    }

    /* ── 5. Qui a fait quoi ── */
    case 5: {
      const { data, error } = await supabase.rpc('journal_rechercher', {
        p_company: env.companyId, p_agent: i.agent || null, p_du: i.date ?? decaler(env.jour, -30), p_au: i.date ?? env.jour, p_limite: 50,
      })
      if (error) return { texte: `Le journal n’a pas répondu : ${error.message}` }
      const l = ((data ?? []) as { fait_le: string; auteur: string; resume: string; objet: string }[]).filter((x) => /pointage|case/i.test(`${x.objet} ${x.resume}`) || !i.agent)
      if (l.length === 0) return { texte: `Le journal ne montre aucune modification${i.agent ? ` pour « ${i.agent} »` : ''}${i.date ? ` le ${jourLisible(i.date)}` : ' ces 30 derniers jours'}.` }
      return {
        texte: `D’après le journal${i.date ? `, le ${jourLisible(i.date)}` : ''} :`,
        tableau: { colonnes: ['Quand', 'Qui', 'Quoi'], lignes: l.slice(0, 30).map((x) => [new Date(x.fait_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Casablanca' }), x.auteur, x.resume]) },
        source: { libelle: 'Le journal', lien: 'journal' },
      }
    }

    /* ── 6. Remplir une semaine ── */
    case 6: {
      if (!env.peutAgir) return lectureSeule
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s.startsWith('Le nom') ? `Il me manque : ${s}` : s }
      const { data } = await supabase.from('employees').select('id, nom_prenom, cin, matricule, company_id, site_id, date_sortie, site:sites(name)')
        .in('site_id', s.ids).is('archive_le', null).is('date_sortie', null)
      const agents = (data ?? []) as unknown as AgentP[]
      if (agents.length === 0) return { texte: `Aucun agent en poste sur ${s.nom}.` }
      const jours: string[] = []
      for (let d = i.du!; d <= i.au! && d <= env.jour; d = decaler(d, 1)) jours.push(d)
      if (jours.length === 0) return { texte: 'Cette semaine n’a pas encore commencé.' }
      const deja = await pointages(env, jours[0], jours[jours.length - 1], { employes: agents.map((x) => x.id) })
      const pleines = new Set(deja.map((p) => `${p.employee_id}|${p.pointed_on}`))
      const cases = agents.flatMap((ag) => jours.filter((j) => !pleines.has(`${ag.id}|${j}`)).map((j) => ({ agent: ag, date: j, lettre: i.lettre ?? 'X' as Lettre })))
      if (cases.length === 0) return { texte: `Toutes les cases de la semaine sont déjà remplies sur ${s.nom}.` }
      const { details, avert } = await preparerCases(env, cases, a(24))
      const c = cases.map((x) => ({ employee_id: x.agent.id, nom: x.agent.nom_prenom, date: x.date, lettre: x.lettre }))
      return {
        texte: `${s.note ? `${s.note}\n` : ''}${pl(cases.length, 'case vide')} sur ${s.nom}, du ${jourLisible(jours[0])} au ${jourLisible(jours[jours.length - 1])}. Les cases déjà remplies ne bougent pas.`,
        action: { genre: 'plus', libelle: `Semaine de ${s.nom} en ${i.lettre ?? 'X'}`, details: a(52) ? details : details.slice(0, 5), avertissements: avert, cases: c, executer: executerCases(c) },
      }
    }

    /* ── 8. Trouver un remplaçant ── */
    case 8: return unAgent(env, i.agent, async (ag) => {
      const jour = i.date ?? env.jour
      const [libres, jokers] = await Promise.all([
        supabase.rpc('agents_libres', { p_employee: ag.id, p_jour: jour }),
        supabase.rpc('remplacants_disponibles'),
      ])
      const l = ((libres.data ?? []) as { nom_prenom: string; site: string; telephone: string | null; etat: string; proximite: number }[]).slice(0, 8)
      const j = ((jokers.data ?? []) as { nom_prenom: string }[]).slice(0, 5)
      if (l.length === 0 && j.length === 0) return { texte: `Je ne trouve personne de libre le ${jourLisible(jour)} pour remplacer ${ag.nom_prenom}.` }
      return {
        texte: `Pour remplacer ${ag.nom_prenom} le ${jourLisible(jour)}, les plus proches d’abord :`,
        tableau: l.length ? { colonnes: ['Agent', 'Site', 'Téléphone', 'État'], lignes: l.map((x) => [x.nom_prenom, x.site ?? '', x.telephone ?? '', x.etat ?? '']) } : undefined,
        lignes: j.length ? [`Remplaçants disponibles : ${j.map((x) => x.nom_prenom).join(', ')}`] : undefined,
        source: { libelle: 'Agents libres et remplaçants', lien: 'remplacants' },
      }
    })

    /* ── 9. Contrats et C.I.N. du mois ── */
    case 9: {
      const [du, au] = bornes(annee, mois)
      const [c, cin] = await Promise.all([
        supabase.from('contrats_courants').select('employee_id, date_fin, type_contrat').eq('company_id', env.companyId).gte('date_fin', du).lte('date_fin', au),
        supabase.from('employees').select('id, nom_prenom, cin_valide_jusqu_au').eq('company_id', env.companyId).is('date_sortie', null).is('archive_le', null).gte('cin_valide_jusqu_au', du).lte('cin_valide_jusqu_au', au),
      ])
      const nc = await nomsAgents(((c.data ?? []) as { employee_id: string }[]).map((x) => x.employee_id))
      const lignes: (string | number)[][] = [
        ...((c.data ?? []) as { employee_id: string; date_fin: string; type_contrat: string }[]).map((x) => [nc.get(x.employee_id)?.nom ?? '?', `Fin de ${x.type_contrat ?? 'contrat'}`, formatDateFr(x.date_fin)]),
        ...((cin.data ?? []) as { nom_prenom: string; cin_valide_jusqu_au: string }[]).map((x) => [x.nom_prenom, 'C.I.N. expire', formatDateFr(x.cin_valide_jusqu_au)]),
      ].sort((x, y) => String(x[2]).split('/').reverse().join('').localeCompare(String(y[2]).split('/').reverse().join('')))
      if (lignes.length === 0) return { texte: `Aucun contrat ni C.I.N. n’arrive à échéance en ${moisLisible(annee, mois)}.` }
      return { texte: `${pl(lignes.length, 'échéance')} en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Agent', 'Quoi', 'Date'], lignes, titre: 'Échéances' }, source: { libelle: 'Contrats et fiches des employés', lien: 'employes' } }
    }

    /* ── 11 et 61 : les sites sans pointage aujourd'hui ── */
    case 11: case 61: {
      const { data } = await supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour })
      const l = ((data ?? []) as { nom: string; agents: number; pointes: number; superviseur_nom: string | null; site_principal_nom: string | null }[])
        .filter((s) => s.agents > 0 && s.pointes === 0)
      if (l.length === 0) return { texte: 'Tous les sites avec des agents ont un pointage aujourd’hui.' }
      return {
        texte: `${pl(l.length, 'site')} sans aucun pointage aujourd’hui :`,
        tableau: { colonnes: ['Site', 'Agents', 'Superviseur'], lignes: l.map((s) => [s.site_principal_nom && !s.nom.startsWith(s.site_principal_nom) ? `${s.site_principal_nom} · ${s.nom}` : s.nom, s.agents, s.superviseur_nom ?? '—']) },
        source: { libelle: 'Pointage du jour', lien: 'validation' },
      }
    }

    /* ── 12. Graphique des absences (ou d'une autre lettre) par site ── */
    case 12: {
      const [du, au] = bornes(annee, mois)
      const l = await pointages(env, du, au, { lettres: [i.lettre ?? 'AJ'] })
      const sites = new Map((await sitesDeLaSociete(env)).map((s) => [s.id, s.name]))
      const par = new Map<string, number>()
      for (const p of l) { const n = sites.get(p.site_id ?? '') ?? 'Sans site'; par.set(n, (par.get(n) ?? 0) + 1) }
      const barres = [...par.entries()].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([libelle, valeur]) => ({ libelle: libelle.length > 15 ? `${libelle.slice(0, 14)}…` : libelle, valeur }))
      if (barres.length === 0) return { texte: `Aucune case ${i.lettre ?? 'AJ'} en ${moisLisible(annee, mois)}.` }
      return { texte: `${LIBELLE_LETTRE[i.lettre ?? 'AJ']} par site, ${moisLisible(annee, mois)} (${l.length} au total) :`, graphique: barres, source: { libelle: 'Pointage du mois', lien: 'validation' } }
    }

    /* ── 13. Imprimer le bulletin d'un agent ── */
    case 13: {
      if (!salaires) return pasSalaires
      return unAgent(env, i.agent, async (ag) => {
        env.aller(`bulletins?q=${encodeURIComponent(ag.nom_prenom)}`)
        return { texte: `J’ouvre les bulletins sur ${ag.nom_prenom} : cliquez sur son bulletin, puis « Imprimer ».`, source: { libelle: 'Les bulletins', lien: `bulletins?q=${encodeURIComponent(ag.nom_prenom)}` } }
      })
    }

    /* ── 16. Rapports programmés ── */
    case 16: case 88: {
      if (i.quoi === 'liste') {
        const l = env.prefs.recurrents ?? []
        if (l.length === 0) return { texte: 'Aucun rapport programmé ni tâche récurrente.' }
        return {
          texte: `${pl(l.length, 'répétition')} :`,
          choix: l.map((x) => ({
            libelle: `✕ ${regleLisible(x.regle)} — ${x.texte}`,
            faire: async () => { env.majPrefs({ recurrents: (env.prefs.recurrents ?? []).filter((y) => y.id !== x.id) }); return { texte: `Retiré : ${x.texte}.` } },
          })),
        }
      }
      const genre = i.n === 16 ? 'rapport' : 'rappel'
      const texte = genre === 'rappel' ? i.texte!.replace(/^(rappelle[- ]?moi|rappel|fakkarni|remind me)\s*(de |d['’]\s*|to )?/i, '') : i.texte!
      const x = { id: `${Date.now()}`, regle: i.regle!, texte, genre: genre as 'rapport' | 'rappel' }
      env.majPrefs({ recurrents: [...(env.prefs.recurrents ?? []), x].slice(-20) })
      return { texte: genre === 'rapport'
        ? `C’est noté : ${regleLisible(x.regle)}, je vous donnerai « ${texte} » à l’ouverture de l’assistant.`
        : `C’est noté : ${regleLisible(x.regle)}, je vous rappellerai « ${texte} ».` }
    }

    /* ── 17. La carte d'un agent ── */
    case 17: return unAgent(env, i.agent, async (ag) => {
      const [du] = bornes(Number(env.jour.slice(0, 4)), 1)
      const [{ data: fiche }, { data: contrat }, abs] = await Promise.all([
        supabase.from('employees').select('*').eq('id', ag.id).maybeSingle(),
        supabase.from('contrats_courants').select('type_contrat, date_fin').eq('employee_id', ag.id).maybeSingle(),
        pointages(env, du, env.jour, { employes: [ag.id] }),
      ])
      const f = (fiche ?? {}) as Record<string, string | number | null>
      const anc = f.date_embauche ? Math.floor((Date.parse(env.jour) - Date.parse(String(f.date_embauche))) / (365.25 * 864e5)) : null
      const compte = (l: string[]) => abs.filter((p) => l.includes(p.type_garde ?? '')).length
      const lignes = [
        `Site : ${ag.site?.name ?? '—'}${f.qualification ? ` · ${f.qualification}` : ''}${f.horaire ? ` · ${String(f.horaire).toLowerCase()}` : ''}`,
        `Embauche : ${f.date_embauche ? formatDateFr(String(f.date_embauche)) : '—'}${anc != null ? ` (${pl(anc, 'an')})` : ''}`,
        `Contrat : ${(contrat as { type_contrat?: string } | null)?.type_contrat ?? '—'}${(contrat as { date_fin?: string } | null)?.date_fin ? ` jusqu’au ${formatDateFr((contrat as { date_fin: string }).date_fin)}` : ''}`,
        `Cette année : ${compte(TRAVAIL)} jours travaillés, ${compte(['AJ'])} absences, ${compte(['M'])} maladie, ${compte(['C'])} congé`,
        `Téléphone : ${f.telephone ?? '—'} · C.I.N. : ${ag.cin ?? '—'}`,
      ]
      let montant = false
      if (salaires) {
        const [y, m] = env.jour.split('-').map(Number)
        const prec = new Date(Date.UTC(y, m - 2, 1))
        const [l] = await lignesPaie(env, prec.getUTCFullYear(), prec.getUTCMonth() + 1, ag.id)
        if (l) { lignes.push(`Dernière paie (${moisLisible(prec.getUTCFullYear(), prec.getUTCMonth() + 1)}) : ${formatDH(nombre(l.net_a_payer))} net`); montant = true }
      }
      return { texte: `${ag.nom_prenom}${ag.date_sortie ? ` (sorti le ${formatDateFr(ag.date_sortie)})` : ''}`, lignes, montant, agentLien: { id: ag.id, nom: ag.nom_prenom }, source: { libelle: 'Fiche, contrat, pointage', lien: `employes?agent=${ag.id}` } }
    })

    /* ── 18. Classements ── */
    case 18: {
      const lettre = i.lettre ?? 'AJ'
      const [du, au] = i.mois === 0 ? [`${annee}-01-01`, env.jour] : bornes(annee, mois)
      const l = await pointages(env, du, au, { lettres: lettre === 'X' ? TRAVAIL : [lettre] })
      const par = new Map<string, number>()
      for (const p of l) par.set(p.employee_id, (par.get(p.employee_id) ?? 0) + 1)
      const top = [...par.entries()].sort((x, y) => y[1] - x[1]).slice(0, i.nombre ?? 10)
      if (top.length === 0) return { texte: `Aucune case ${lettre} sur la période.` }
      const noms = await nomsAgents(top.map(([id]) => id))
      return {
        texte: `Top ${top.length} — ${LIBELLE_LETTRE[lettre].toLowerCase()}, ${i.mois === 0 ? `depuis le 1er janvier ${annee}` : moisLisible(annee, mois)} :`,
        tableau: { colonnes: ['Agent', 'Site', 'Jours'], lignes: top.map(([id, n], k) => [`${k + 1}. ${noms.get(id)?.nom ?? '?'}`, noms.get(id)?.site ?? '', n]), ids: top.map(([id]) => id), titre: 'Classement' },
        groupe: { ids: top.map(([id]) => id), libelle: 'le classement' },
        source: { libelle: 'Pointage', lien: 'validation' },
      }
    }

    /* ── 19. Deux sites côte à côte ── */
    case 19: {
      const [s1, s2] = await Promise.all([leSite(env, i.site), leSite(env, i.site2)])
      if (typeof s1 === 'string') return { texte: s1 }
      if (typeof s2 === 'string') return { texte: s2 }
      const [du, au] = bornes(annee, mois)
      const mesure = async (ids: string[]) => {
        const [l, { count }] = await Promise.all([
          pointages(env, du, au, { sites: ids }),
          supabase.from('employees').select('id', { count: 'exact', head: true }).in('site_id', ids).is('date_sortie', null).is('archive_le', null),
        ])
        const c = (x: string[]) => l.filter((p) => x.includes(p.type_garde ?? '')).length
        return [count ?? 0, c(TRAVAIL), c(['AJ']), c(['M']), c(['C'])]
      }
      const [m1, m2] = await Promise.all([mesure(s1.ids), mesure(s2.ids)])
      const lignes = ['Agents en poste', 'Jours travaillés', 'Absences', 'Maladie', 'Congé'].map((n, k) => [n, m1[k], m2[k]])
      if (salaires) {
        const lp = await lignesPaie(env, annee, mois)
        const somme = (ids: string[]) => lp.filter((x) => ids.includes(x.site_id ?? '')).reduce((t, x) => t + nombre(x.net_a_payer), 0)
        lignes.push(['Net à payer', formatDH(somme(s1.ids)), formatDH(somme(s2.ids))])
      }
      return { texte: `${s1.nom} et ${s2.nom}, ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['', s1.nom, s2.nom], lignes, titre: 'Comparaison' }, montant: salaires, source: { libelle: 'Pointage et paie du mois', lien: 'validation' } }
    }

    /* ── 23 et 116 : surnoms et raccourcis ── */
    case 23: case 116: {
      const sens = i.quoi!.replace(/^site\s+/i, '')
      env.majPrefs({ surnoms: { ...(env.prefs.surnoms ?? {}), [i.texte!]: sens } })
      return { texte: `C’est noté : « ${i.texte} » veut dire « ${sens} » pour vous.` }
    }

    /* ── 25. Expliquer une colonne ou un bouton ── */
    case 25: {
      const e = expliquerTerme(i.texte ?? '')
      return e ? { texte: e } : { texte: `Je ne connais pas « ${i.texte} ». Les lettres (X, XX, RT, R, M, C, AJ) et les colonnes de la paie (jours payés, brut, CNSS, AMO, I.R., net) sont expliquées.` }
    }

    /* ── 29. Le journal de l'assistant ── */
    case 29: {
      const { data, error } = await supabase.from('assistant_partage').select('cree_le, contenu, de_user')
        .eq('company_id', env.companyId).eq('genre', 'journal').order('cree_le', { ascending: false }).limit(60)
      if (error) return { texte: 'Le journal de l’assistant n’est pas encore en place sur la base.' }
      const l = (data ?? []) as { cree_le: string; contenu: { action?: string; par?: string } }[]
      if (l.length === 0) return { texte: 'L’assistant n’a encore rien fait.' }
      return { texte: `Les ${l.length} dernières actions de l’assistant :`, tableau: { colonnes: ['Quand', 'Pour', 'Quoi'], lignes: l.map((x) => [new Date(x.cree_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Casablanca' }), x.contenu.par ?? '', x.contenu.action ?? '']) } }
    }

    /* ── 30 et 53 : les droits ── */
    case 30: case 53: {
      if (!env.admin) return { texte: 'Seul un administrateur règle les droits de l’assistant.' }
      const [us, { data }] = await Promise.all([
        utilisateurs(),
        supabase.from('assistant_partage').select('pour_user, contenu').eq('company_id', env.companyId).eq('genre', 'droits'),
      ])
      const lecture = new Set(((data ?? []) as { pour_user: string; contenu: { mode?: string } }[]).filter((d) => d.contenu?.mode === 'lecture').map((d) => d.pour_user))
      const regler = (u: { user_id: string; username: string }, mode: 'lecture' | 'actions') => async (): Promise<ReponseP> => {
        await supabase.from('assistant_partage').delete().eq('company_id', env.companyId).eq('genre', 'droits').eq('pour_user', u.user_id)
        const e = await partageEcrire(env, 'droits', { mode }, u.user_id)
        return { texte: e ? `Refusé : ${e.message}` : `${u.username} : ${mode === 'lecture' ? 'lecture seule (questions seulement)' : 'peut laisser l’assistant agir'}.` }
      }
      return {
        texte: 'Qui peut laisser l’assistant agir (poser des cases, supprimer, restaurer) ? Cliquez pour changer :',
        choix: us.slice(0, 20).map((u) => ({
          libelle: `${u.full_name || u.username} — ${lecture.has(u.user_id) ? 'lecture seule' : 'peut agir'}`,
          faire: regler(u, lecture.has(u.user_id) ? 'actions' : 'lecture'),
        })),
      }
    }

    /* ── 31. Contrôle de la paie ── */
    case 31: {
      if (!salaires) return pasSalaires
      const prec = new Date(Date.UTC(annee, mois - 2, 1))
      const [cur, av] = await Promise.all([lignesPaie(env, annee, mois), lignesPaie(env, prec.getUTCFullYear(), prec.getUTCMonth() + 1)])
      if (cur.length === 0) return { texte: `Pas encore de lignes de paie en ${moisLisible(annee, mois)}.` }
      const avant = new Map(av.map((x) => [x.employee_id, x]))
      const lignes: (string | number)[][] = []
      const ids: string[] = []
      for (const x of cur) {
        const y = avant.get(x.employee_id)
        if (nombre(x.net_a_payer) < 0) { lignes.push([x.nom_prenom, 'net négatif', formatDH(nombre(x.net_a_payer))]); ids.push(x.employee_id); continue }
        if (!y) continue
        const e = ecartAnormal({ net: nombre(y.net_a_payer), jours: nombre(y.jours_payes) }, { net: nombre(x.net_a_payer), jours: nombre(x.jours_payes) })
        if (e) { lignes.push([x.nom_prenom, e, `${formatDH(nombre(y.net_a_payer))} → ${formatDH(nombre(x.net_a_payer))}`]); ids.push(x.employee_id) }
      }
      if (lignes.length === 0) return { texte: `Aucune ligne anormale en ${moisLisible(annee, mois)} par rapport au mois d’avant (${cur.length} lignes lues).` }
      return { texte: `${pl(lignes.length, 'ligne')} à regarder avant de valider ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Agent', 'Écart', 'Net'], lignes, ids, titre: 'Contrôle paie' }, montant: true, groupe: { ids, libelle: 'les lignes à regarder' }, source: { libelle: 'La Paie, deux mois', lien: `paie?m=${annee}-${p2(mois)}` } }
    }

    /* ── 32 et 33 : pourquoi c'est orange, et le corriger ── */
    case 32: case 33: return unAgent(env, i.agent, async (ag) => {
      const { data } = await supabase.from('employees').select('*').eq('id', ag.id).maybeSingle()
      const f = (data ?? {}) as Record<string, string | null>
      const pbs: string[] = []
      for (const [nom, refus] of [['CNSS', refusCnss(f.cnss)], ['RIB', f.mode_reglement === 'VIREMENT' || f.rib ? refusRib(f.rib) : null],
                                  ['C.I.N.', refusCin(f.cin)], ['Téléphone', f.telephone ? refusTelephone(f.telephone) : null]] as [string, string | null][]) {
        if (refus) pbs.push(`${nom} : ${refus}`)
      }
      if (!f.cnss) pbs.push('CNSS : vide')
      if (!f.telephone) pbs.push('Téléphone : vide')
      if (f.cin_valide_jusqu_au && f.cin_valide_jusqu_au < env.jour) pbs.push(`C.I.N. expirée depuis le ${formatDateFr(f.cin_valide_jusqu_au)}`)
      // Ce qui se corrige sans rien inventer : espaces, majuscules.
      const corr: Record<string, string> = {}
      if (f.nom_prenom && nomNettoye(f.nom_prenom) !== f.nom_prenom) corr.nom_prenom = nomNettoye(f.nom_prenom)
      if (f.cin && cinRangee(f.cin) !== f.cin) corr.cin = cinRangee(f.cin)
      if (f.telephone && telephoneEspace(f.telephone) !== f.telephone && !refusTelephone(telephoneEspace(f.telephone))) corr.telephone = telephoneEspace(f.telephone)
      const r: ReponseP = pbs.length
        ? { texte: `La fiche de ${ag.nom_prenom} est à corriger :`, lignes: pbs, agentLien: { id: ag.id, nom: ag.nom_prenom } }
        : { texte: `Rien à corriger sur la fiche de ${ag.nom_prenom}.`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      if (a(33) && Object.keys(corr).length) {
        if (!env.peutAgir) return { ...r, lignes: [...(r.lignes ?? []), lectureSeule.texte] }
        r.action = {
          genre: 'plus', libelle: `Corriger la forme de la fiche de ${ag.nom_prenom}`,
          details: Object.entries(corr).map(([k, v]) => `${k.replace('_', ' ')} : « ${f[k]} » → « ${v} »`),
          executer: async () => {
            const { error } = await supabase.from('employees').update(corr).eq('id', ag.id)
            return error ? `La base a refusé : ${error.message}` : 'C’est fait : la fiche est corrigée.'
          },
        }
      } else if (a(33) && pbs.length) {
        r.lignes = [...(r.lignes ?? []), 'Ces informations doivent venir de l’agent : je ne peux pas les inventer. Ouvrez la fiche pour les saisir.']
      }
      return r
    })

    /* ── 34. Le motif d'une absence ── */
    case 34: return unAgent(env, i.agent, async (ag) => {
      const d = i.date ?? env.jour
      const [{ data: pt }, { data: cg }, { data: docs }, notes] = await Promise.all([
        supabase.from('pointages').select('type_garde').eq('employee_id', ag.id).eq('pointed_on', d),
        supabase.from('conges').select('type, motif, date_debut, date_fin').eq('employee_id', ag.id).lte('date_debut', d).gte('date_fin', d),
        supabase.from('documents').select('libelle, nom_fichier, type, created_at').eq('employee_id', ag.id).order('created_at', { ascending: false }).limit(5),
        supabase.rpc('lire_notes', { p_recherche: ag.nom_prenom.split(' ')[0], p_company: env.companyId }),
      ])
      const lettre = ((pt ?? []) as { type_garde: string }[])[0]?.type_garde
      const lignes: string[] = [`Case du ${jourLisible(d)} : ${lettre ?? 'vide'}`]
      for (const c of (cg ?? []) as { type: string; motif: string | null; date_debut: string; date_fin: string }[]) {
        lignes.push(`Congé ${c.type} du ${formatDateFr(c.date_debut)} au ${formatDateFr(c.date_fin)}${c.motif ? ` — « ${c.motif} »` : ''}`)
      }
      const n = ((notes.data ?? []) as { titre: string | null; texte: string; cree_le: string }[])
        .filter((x) => normaliser(x.texte).includes(normaliser(ag.nom_prenom.split(' ')[0]))).slice(0, 3)
      for (const x of n) lignes.push(`Note du ${formatDateFr(x.cree_le.slice(0, 10))} : ${x.titre ?? x.texte.slice(0, 80)}`)
      for (const x of ((docs ?? []) as { libelle: string | null; nom_fichier: string; created_at: string }[]).filter((x) => x.created_at.slice(0, 10) >= decaler(d, -3) && x.created_at.slice(0, 10) <= decaler(d, 10))) {
        lignes.push(`Document : ${x.libelle ?? x.nom_fichier}`)
      }
      return { texte: lignes.length > 1 ? `Ce que Pointage sait de ${ag.nom_prenom} ce jour-là :` : `Aucun motif enregistré pour ${ag.nom_prenom} ce jour-là.`, lignes, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })

    /* ── 35. Les plafonds d'heures ── */
    case 35: {
      const { data } = await supabase.from('employees').select('id, nom_prenom, heures_par_jour, plafond_heures, site:sites(name)')
        .eq('company_id', env.companyId).is('date_sortie', null).is('archive_le', null).not('plafond_heures', 'is', null)
      const ag = (data ?? []) as unknown as { id: string; nom_prenom: string; heures_par_jour: number | null; plafond_heures: number }[]
      if (ag.length === 0) return { texte: 'Aucun agent n’a de plafond d’heures réglé.' }
      const [du, au] = bornes(Number(env.jour.slice(0, 4)), Number(env.jour.slice(5, 7)))
      const l = await pointages(env, du, au, { employes: ag.map((x) => x.id), lettres: TRAVAIL })
      const lignes: (string | number)[][] = []
      for (const x of ag) {
        const gardes = l.filter((p) => p.employee_id === x.id).reduce((t, p) => t + (p.type_garde === 'XX' ? 2 : p.type_garde === 'X05' ? 0.5 : 1), 0)
        const h = gardes * nombre(x.heures_par_jour ?? 8)
        if (x.plafond_heures > 0 && h >= x.plafond_heures * 0.9) lignes.push([x.nom_prenom, `${h} h`, `${x.plafond_heures} h`, `${Math.round((h / x.plafond_heures) * 100)} %`])
      }
      return lignes.length
        ? { texte: `${pl(lignes.length, 'agent')} à 90 % ou plus de son plafond ce mois :`, tableau: { colonnes: ['Agent', 'Heures', 'Plafond', '%'], lignes } }
        : { texte: 'Personne n’approche son plafond d’heures ce mois.' }
    }

    /* ── 36. Manque d'effectif ── */
    case 36: {
      const d = i.date ?? env.jour
      const { data } = await supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: d })
      const sites = (data ?? []) as { site_id: string; nom: string; agents: number; pointes: number }[]
      const l = await pointages(env, d, d, { lettres: TRAVAIL })
      const presents = new Map<string, number>()
      for (const p of l) presents.set(p.site_id ?? '', (presents.get(p.site_id ?? '') ?? 0) + 1)
      const manque = sites.filter((s) => s.agents > 0 && s.pointes > 0 && (presents.get(s.site_id) ?? 0) < s.agents)
        .map((s) => [s.nom, s.agents, presents.get(s.site_id) ?? 0, s.agents - (presents.get(s.site_id) ?? 0)] as (string | number)[])
        .sort((x, y) => Number(y[3]) - Number(x[3]))
      return manque.length
        ? { texte: `${pl(manque.length, 'site')} avec moins de présents que d’agents le ${jourLisible(d)} (sites déjà pointés) :`, tableau: { colonnes: ['Site', 'Effectif', 'Présents', 'Manque'], lignes: manque.slice(0, 40) }, source: { libelle: 'Pointage du jour', lien: 'validation' } }
        : { texte: `Aucun site pointé n’est en sous-effectif le ${jourLisible(d)}.` }
    }

    /* ── 37. Les fiches des superviseurs ── */
    case 37: {
      const { data, error } = await supabase.rpc('fiches_manquantes', { p_company: env.companyId, p_jour: i.date ?? env.jour })
      if (error) return { texte: `Pas de réponse : ${error.message}` }
      const l = (data ?? []) as { site: string; superviseur_nom: string | null; agents: number; heure_limite_passee: boolean }[]
      if (l.length === 0) return { texte: `Toutes les fiches du ${jourLisible(i.date ?? env.jour)} sont arrivées.` }
      return { texte: `${pl(l.length, 'fiche manquante', 'fiches manquantes')} le ${jourLisible(i.date ?? env.jour)} :`, tableau: { colonnes: ['Superviseur', 'Site', 'Agents', 'Heure limite'], lignes: l.map((x) => [x.superviseur_nom ?? '—', x.site, x.agents, x.heure_limite_passee ? 'passée' : 'pas encore']) }, source: { libelle: 'Fiches superviseurs', lien: 'fiches' } }
    }

    /* ── 38. Mes tâches ── */
    case 38: {
      const { data } = await supabase.from('assistant_partage').select('id, genre, contenu, quand, de_user').eq('company_id', env.companyId)
        .eq('pour_user', env.userId).in('genre', ['note', 'rappel', 'partage']).is('lu_le', null).limit(20)
      const recus = (data ?? []) as { contenu: { texte?: string; de?: string } }[]
      const lignes = recus.map((x) => `De ${x.contenu.de ?? 'un collègue'} : ${x.contenu.texte ?? '(tableau partagé)'}`)
      return { texte: lignes.length ? 'Pour vous seul :' : 'Rien ne vous attend personnellement. Demandez « Qu’est-ce que je dois faire aujourd’hui ? » pour les tâches de tous.', lignes: lignes.length ? lignes : undefined, choix: [{ libelle: 'Tâches du jour pour tous', question: 'Qu’est-ce que je dois faire aujourd’hui ?' }, { libelle: 'Mes rappels', question: 'Mes rappels' }] }
    }

    /* ── 39. Rappel dans une heure ── */
    case 39: {
      const quand = new Date(Date.now() + (i.nombre ?? 60) * 60000)
      const texte = i.texte || 'Regarder l’alerte reportée'
      try {
        const l = JSON.parse(localStorage.getItem(`pointage-assistant:${env.userId}:reportes`) ?? '[]') as { texte: string; quand: string }[]
        localStorage.setItem(`pointage-assistant:${env.userId}:reportes`, JSON.stringify([...l, { texte, quand: quand.toISOString() }].slice(-20)))
      } catch { /* rien */ }
      return { texte: `C’est noté : je vous le redis vers ${quand.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (assistant ouvert ou non, tant que Pointage est ouvert) — « ${texte} ».` }
    }

    /* ── 40. Un brouillon de message ── */
    case 40: {
      const objet = (i.texte ?? '').replace(/^(lui dire|dire)\s+/i, '')
      const brouillon = `Salam ${i.pour},\n${objet ? `${objet.charAt(0).toUpperCase()}${objet.slice(1)}.` : '…'}\nMerci.`
      return { texte: 'Voici un brouillon, à copier dans WhatsApp. Je n’envoie rien moi-même.', brouillon }
    }

    /* ── 41. Trouver un document ── */
    case 41: return unAgent(env, i.agent, async (ag) => {
      let q = supabase.from('documents').select('chemin, nom_fichier, libelle, type, created_at').eq('employee_id', ag.id)
      if (i.quoi) q = q.eq('type', i.quoi)
      const { data } = await q.order('created_at', { ascending: false }).limit(10)
      const l = (data ?? []) as { chemin: string; nom_fichier: string; libelle: string | null; type: string; created_at: string }[]
      if (l.length === 0) return { texte: `Aucun ${i.quoi ?? 'document'} enregistré pour ${ag.nom_prenom}.`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      return {
        texte: `${pl(l.length, 'document')} pour ${ag.nom_prenom} :`,
        choix: l.map((d) => ({ libelle: `📄 ${d.libelle ?? d.nom_fichier} (${d.type}, ${formatDateFr(d.created_at.slice(0, 10))})`,
          faire: async () => { const { ouvrirDocument } = await import('./documents'); await ouvrirDocument(d.chemin); return { texte: `Ouvert : ${d.nom_fichier}.` } } })),
      }
    })

    /* ── 42. Documents manquants ── */
    case 42: {
      const [{ data: ag }, { data: docs }] = await Promise.all([
        supabase.from('employees').select('id, nom_prenom, photo_path, site:sites(name)').eq('company_id', env.companyId).is('date_sortie', null).is('archive_le', null).order('nom_prenom').limit(3000),
        supabase.from('documents').select('employee_id, type').eq('company_id', env.companyId).in('type', ['contrat']).limit(10000),
      ])
      const contrats = new Set(((docs ?? []) as { employee_id: string }[]).map((d) => d.employee_id))
      const { data: cs } = await supabase.from('contrats').select('employee_id').eq('company_id', env.companyId).eq('archive', false).limit(10000)
      for (const c of (cs ?? []) as { employee_id: string }[]) contrats.add(c.employee_id)
      const l = ((ag ?? []) as unknown as { id: string; nom_prenom: string; photo_path: string | null; site: { name: string } | null }[])
        .filter((x) => !contrats.has(x.id) || !x.photo_path)
      if (l.length === 0) return { texte: 'Tous les agents en poste ont un contrat et une photo.' }
      return { texte: `${pl(l.length, 'agent')} en poste sans contrat ou sans photo :`, tableau: { colonnes: ['Agent', 'Site', 'Contrat', 'Photo'], lignes: l.map((x) => [x.nom_prenom, x.site?.name ?? '', contrats.has(x.id) ? 'oui' : '✗', x.photo_path ? 'oui' : '✗']), ids: l.map((x) => x.id), titre: 'Documents manquants' }, groupe: { ids: l.map((x) => x.id), libelle: 'les agents sans document' } }
    }

    /* ── 43. Anniversaires ── */
    case 43: {
      const { data } = await supabase.from('employees').select('id, nom_prenom, date_naissance, date_embauche, site:sites(name)')
        .eq('company_id', env.companyId).is('date_sortie', null).is('archive_le', null).limit(3000)
      const mm = p2(mois)
      const l: (string | number)[][] = []
      for (const x of (data ?? []) as unknown as { nom_prenom: string; date_naissance: string | null; date_embauche: string | null; site: { name: string } | null }[]) {
        if (x.date_naissance?.slice(5, 7) === mm) l.push([x.nom_prenom, 'Naissance', x.date_naissance.slice(8, 10), `${annee - Number(x.date_naissance.slice(0, 4))} ans`])
        if (x.date_embauche?.slice(5, 7) === mm && Number(x.date_embauche.slice(0, 4)) < annee) l.push([x.nom_prenom, 'Ancienneté', x.date_embauche.slice(8, 10), pl(annee - Number(x.date_embauche.slice(0, 4)), 'an')])
      }
      l.sort((x, y) => Number(x[2]) - Number(y[2]))
      return l.length ? { texte: `${pl(l.length, 'anniversaire')} en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Agent', 'Quoi', 'Jour', ''], lignes: l } } : { texte: `Aucun anniversaire en ${moisLisible(annee, mois)}.` }
    }

    /* ── 44. Jours fériés ── */
    case 44: {
      const { data } = await supabase.from('jours_feries').select('nom, date_debut, date_fin').gte('date_fin', i.date ?? env.jour).order('date_debut').limit(10)
      const l = (data ?? []) as { nom: string; date_debut: string; date_fin: string }[]
      if (i.quoi === 'jour') {
        const f = l.find((x) => x.date_debut <= i.date! && x.date_fin >= i.date!)
        return { texte: f ? `Oui, le ${jourLisible(i.date!)} est férié : ${f.nom}.` : `Non, le ${jourLisible(i.date!)} n’est pas férié dans Pointage.`, source: { libelle: 'Jours fériés', lien: 'feries' } }
      }
      const f = l[0]
      return f ? { texte: `Prochain jour férié : ${f.nom}, le ${jourLisible(f.date_debut)}${f.date_fin !== f.date_debut ? ` au ${jourLisible(f.date_fin)}` : ''}.`, lignes: l.slice(1, 4).map((x) => `${x.nom} : ${formatDateFr(x.date_debut)}`), source: { libelle: 'Jours fériés', lien: 'feries' } } : { texte: 'Aucun jour férié à venir dans Pointage.' }
    }

    /* ── 45. Et si ── */
    case 45: {
      if (!salaires) return pasSalaires
      return unAgent(env, i.agent, async (ag) => {
        const [l] = await lignesPaie(env, annee, mois, ag.id)
        if (!l || nombre(l.jours_payes) === 0) return { texte: `${ag.nom_prenom} n’a pas de ligne de paie avec des jours ce mois : je ne peux pas estimer.` }
        const parJour = nombre(l.net_a_payer) / nombre(l.jours_payes)
        const n = i.nombre ?? 1
        return {
          texte: `Si ${ag.nom_prenom} travaille ${Math.abs(n)} jour${Math.abs(n) > 1 ? 's' : ''} de ${n > 0 ? 'plus' : 'moins'} : environ ${n > 0 ? '+' : '−'}${formatDH(Math.abs(parJour * n))} net.`,
          lignes: [`Aujourd’hui : ${l.jours_payes} jours payés, ${formatDH(nombre(l.net_a_payer))} net (≈ ${formatDH(parJour)} par jour).`, `Estimation : ${formatDH(nombre(l.net_a_payer) + parJour * n)}. Rien n’est enregistré ; la paie fera le vrai calcul (CNSS, I.R. à leur taux).`],
          montant: true,
        }
      })
    }

    /* ── 46. Tendances sur six mois ── */
    case 46: {
      const lettre = i.lettre ?? 'AJ'
      const [y, m] = env.jour.split('-').map(Number)
      const debut = new Date(Date.UTC(y, m - 6, 1))
      const l = await pointages(env, `${debut.getUTCFullYear()}-${p2(debut.getUTCMonth() + 1)}-01`, env.jour, { lettres: [lettre] })
      const barres: { libelle: string; valeur: number }[] = []
      for (let k = 0; k < 6; k++) {
        const d = new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth() + k, 1))
        const cle = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}`
        barres.push({ libelle: `${MOIS_FR[d.getUTCMonth()].slice(0, 4)}.`, valeur: l.filter((p) => p.pointed_on.startsWith(cle)).length })
      }
      const [a5, a4] = [barres[5].valeur, barres[4].valeur]
      const jourMois = Number(env.jour.slice(8, 10))
      const projete = Math.round(a5 * (new Date(Date.UTC(y, m, 0)).getUTCDate() / Math.max(1, jourMois)))
      const sens = projete > a4 * 1.1 ? 'en hausse' : projete < a4 * 0.9 ? 'en baisse' : 'stables'
      return { texte: `${LIBELLE_LETTRE[lettre]} : ${sens} (ce mois, à ce rythme : ≈ ${projete}, contre ${a4} le mois dernier).`, graphique: barres, source: { libelle: 'Pointage, six mois', lien: 'validation' } }
    }

    /* ── 47. Le grand chiffre du jour ── */
    case 47: {
      const l = await pointages(env, env.jour, env.jour, { lettres: TRAVAIL })
      const n = new Set(l.map((p) => p.employee_id)).size
      return { texte: `${n} agents pointés présents aujourd’hui.`, chiffre: { valeur: String(n), legende: `présents le ${jourLisible(env.jour)}` }, source: { libelle: 'Pointage du jour', lien: 'validation' } }
    }

    /* ── 48. Filtrer en parlant ── */
    case 48: {
      if (i.texte === 'genre') return { texte: 'Pointage n’enregistre pas le sexe des agents : je ne peux pas filtrer les femmes ou les hommes. Je peux filtrer par site, poste ou horaire.' }
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s.startsWith('Le nom') ? `Il me manque : ${s}` : s }
      const enPaie = env.ctx && typeof window !== 'undefined' && /\/paie/.test(window.location.pathname)
      if (enPaie) { env.aller(`paie?annexe=${encodeURIComponent(s.nom)}`); return { texte: `La Paie est filtrée sur ${s.nom}.` } }
      const { data } = await supabase.from('employees').select('id, nom_prenom, qualification, telephone').in('site_id', s.ids).is('date_sortie', null).is('archive_le', null).order('nom_prenom')
      const l = (data ?? []) as { id: string; nom_prenom: string; qualification: string | null; telephone: string | null }[]
      return { texte: `${s.note ? `${s.note}\n` : ''}${pl(l.length, 'agent')} en poste sur ${s.nom} :`, tableau: { colonnes: ['Agent', 'Poste', 'Téléphone'], lignes: l.map((x) => [x.nom_prenom, x.qualification ?? '', x.telephone ?? '']), ids: l.map((x) => x.id), titre: s.nom }, groupe: { ids: l.map((x) => x.id), libelle: s.nom } }
    }

    /* ── 49. Trier en parlant ── */
    case 49: {
      if (i.quoi === 'net' && !salaires) return pasSalaires
      const lp = await lignesPaie(env, annee, mois)
      if (lp.length === 0) return { texte: `Pas de lignes de paie en ${moisLisible(annee, mois)} à trier.` }
      const val = (x: LignePaie) => i.quoi === 'jours' ? nombre(x.jours_payes) : i.quoi === 'absences' ? nombre(x.jours_absent) : nombre(x.net_a_payer)
      const triees = [...lp].sort((x, y) => i.quoi === 'nom' ? x.nom_prenom.localeCompare(y.nom_prenom, 'fr') : (val(x) - val(y)) * (i.nombre ?? -1))
      const titre = i.quoi === 'jours' ? 'Jours payés' : i.quoi === 'absences' ? 'Absences' : 'Net'
      return { texte: `La paie de ${moisLisible(annee, mois)}, triée par ${titre.toLowerCase()}${i.nombre === 1 ? ' (croissant)' : ''} :`, tableau: { colonnes: ['Agent', 'Site', titre], lignes: triees.slice(0, 100).map((x) => [x.nom_prenom, x.site_nom ?? '', i.quoi === 'net' || i.quoi === 'nom' ? formatDH(nombre(x.net_a_payer)) : val(x)]), ids: triees.slice(0, 100).map((x) => x.employee_id), titre: 'Paie triée' }, montant: i.quoi === 'net' || i.quoi === 'nom', source: { libelle: 'La Paie', lien: `paie?m=${annee}-${p2(mois)}` } }
    }

    /* ── 50. Aller à une date ── */
    case 50: {
      const d = i.date!
      const l = await pointages(env, d, d)
      const c = (x: string[]) => l.filter((p) => x.includes(p.type_garde ?? '')).length
      return {
        texte: `Le ${jourLisible(d)} : ${c(TRAVAIL)} présents, ${c(['AJ'])} absents, ${c(['M'])} malades, ${c(['C'])} en congé, ${c(['R'])} en repos.`,
        choix: [{ libelle: 'Ouvrir la grille du pointage →', lien: 'validation' }, { libelle: `Qui était absent le ${jourLisible(d)} ?`, question: `Qui est absent le ${d.slice(8, 10)}/${d.slice(5, 7)} ?` }],
      }
    }

    /* ── 51. Plusieurs étapes, une confirmation ── */
    case 51: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        const s = await leSite(env, i.site)
        if (typeof s === 'string') return { texte: s }
        const cible = s.ids[0]
        const details = [`1. ${ag.nom_prenom} : ${ag.site?.name ?? '—'} → ${s.nom}`]
        let avert: string[] = []
        if (i.lettre) {
          const p = await preparerCases(env, [{ agent: ag, date: i.date ?? env.jour, lettre: i.lettre }], a(24))
          details.push(`2. ${p.details[0]}`); avert = p.avert
        }
        return {
          texte: `${s.note ? `${s.note}\n` : ''}${i.lettre ? 'Deux étapes' : 'Une étape'}, une seule confirmation :`,
          action: {
            genre: 'plus', libelle: `Transférer ${ag.nom_prenom}${i.lettre ? ` et le marquer ${i.lettre}` : ''}`, details, avertissements: avert,
            cases: i.lettre ? [{ employee_id: ag.id, nom: ag.nom_prenom, date: i.date ?? env.jour, lettre: i.lettre }] : undefined,
            executer: async () => {
              const t = await supabase.rpc('affecter_employe_annexe', { p_employee: ag.id, p_site: cible })
              if (t.error) return `La base a refusé le transfert : ${t.error.message}`
              if (!i.lettre) return `C’est fait : ${ag.nom_prenom} est sur ${s.nom}.`
              const m = await supabase.rpc('marquer_present', { p_employee_id: ag.id, p_date: i.date ?? env.jour, p_type: i.lettre })
              return m.error ? `Transfert fait, mais la case est refusée : ${m.error.message}` : `C’est fait : ${ag.nom_prenom} est sur ${s.nom} et en ${i.lettre} le ${jourLisible(i.date ?? env.jour)}.`
            },
          },
        }
      })
    }

    /* ── 54/55 sont dans le panneau. 56 et 57 : le ton et la longueur ── */
    case 56: env.majPrefs({ ton: i.quoi as Ton }); return { texte: i.quoi === 'darija' ? 'Safi, ghadi njawbek b darija mn daba.' : i.quoi === 'simple' ? 'D’accord, je réponds plus simplement.' : i.quoi === 'formel' ? 'Entendu, je vous répondrai sur un ton formel.' : 'D’accord, ton normal.' }
    case 57: env.majPrefs({ longueur: i.quoi as 'court' | 'long' }); return { texte: i.quoi === 'court' ? 'D’accord : réponses courtes, 5 lignes au plus (« voir tout » pour le reste).' : 'D’accord : réponses détaillées, tout en entier.' }

    /* ── 62, 63 : la routine et le bilan de la semaine ── */
    case 63: {
      const [y, m, j] = env.jour.split('-').map(Number)
      const lundi = decaler(env.jour, -((new Date(Date.UTC(y, m - 1, j)).getUTCDay() + 6) % 7) - 7)
      const dimanche = decaler(lundi, 6)
      const l = await pointages(env, lundi, dimanche)
      const sites = new Map((await sitesDeLaSociete(env)).map((s) => [s.id, s.name]))
      const par = new Map<string, number[]>()
      for (const p of l) {
        const n = sites.get(p.site_id ?? '') ?? 'Sans site'
        const v = par.get(n) ?? [0, 0, 0, 0]
        const k = TRAVAIL.includes(p.type_garde ?? '') ? 0 : p.type_garde === 'AJ' ? 1 : p.type_garde === 'M' ? 2 : p.type_garde === 'C' ? 3 : -1
        if (k >= 0) v[k]++
        par.set(n, v)
      }
      const lignes = [...par.entries()].sort((x, y2) => y2[1][1] - x[1][1]).map(([n, v]) => [n, ...v])
      const tot = lignes.reduce((t, x) => [t[0], Number(t[1]) + Number(x[1]), Number(t[2]) + Number(x[2]), Number(t[3]) + Number(x[3]), Number(t[4]) + Number(x[4])], ['Total', 0, 0, 0, 0])
      return { texte: `Bilan de la semaine du ${jourLisible(lundi)} au ${jourLisible(dimanche)} :`, tableau: { colonnes: ['Site', 'Travaillés', 'Absences', 'Maladie', 'Congé'], lignes: [...lignes, tot], total: true, titre: 'Bilan semaine' }, source: { libelle: 'Pointage de la semaine', lien: 'validation' } }
    }

    /* ── 64. La validation de la paie, guidée ── */
    case 64: {
      const p = await periode(env, annee, mois)
      const lp = p ? await lignesPaie(env, annee, mois) : []
      const negatifs = lp.filter((x) => nombre(x.net_a_payer) < 0).length
      const st = p?.statut ?? 'absente'
      return {
        texte: `Valider la paie de ${moisLisible(annee, mois)}, étape par étape (statut : ${st}) :`,
        etapes: [
          { texte: 'Tous les jours du mois sont pointés (« Le mois est prêt à clôturer ? »)', lien: 'validation' },
          { texte: 'Valider le pointage du mois (Pointage > Valider le mois)', fait: st !== 'ouvert' && st !== 'absente', lien: 'validation' },
          { texte: `Contrôler la paie : ${lp.length} lignes, ${negatifs} net négatif`, fait: lp.length > 0 && negatifs === 0, lien: `paie?m=${annee}-${p2(mois)}` },
          { texte: 'Valider la paie (La Paie > Valider)', fait: ['paie_validee', 'valide', 'clos', 'cloture'].includes(st), lien: `paie?m=${annee}-${p2(mois)}` },
          { texte: 'Préparer l’ordre de virement et cocher les paiements', lien: 'paie?vue=paiements' },
        ],
        choix: [{ libelle: 'Le mois est prêt à clôturer ?', question: 'Le mois est prêt à clôturer ?' }, { libelle: 'Contrôle la paie', question: 'Contrôle la paie' }],
      }
    }

    /* ── 65. Doublons ── */
    case 65: {
      const { data } = await supabase.from('employees').select('id, nom_prenom, cin, site:sites(name)').eq('company_id', env.companyId).is('archive_le', null).is('date_sortie', null).limit(5000)
      const l = (data ?? []) as unknown as { id: string; nom_prenom: string; cin: string | null; site: { name: string } | null }[]
      const groupes = new Map<string, typeof l>()
      for (const x of l) {
        for (const cle of [`n:${normaliser(x.nom_prenom).split(' ').sort().join(' ')}`, x.cin ? `c:${cinRangee(x.cin)}` : '']) {
          if (cle) groupes.set(cle, [...(groupes.get(cle) ?? []), x])
        }
      }
      // Un même groupe trouvé par le nom et par la C.I.N. : une seule fois, avec les deux raisons.
      const parGroupe = new Map<string, { v: typeof l; raisons: string[] }>()
      for (const [k, v] of groupes) {
        if (v.length < 2) continue
        const cle = v.map((x) => x.id).sort().join('|')
        const g = parGroupe.get(cle) ?? { v, raisons: [] }
        g.raisons.push(k.startsWith('c:') ? 'même C.I.N.' : 'même nom')
        parGroupe.set(cle, g)
      }
      const doubles = [...parGroupe.values()]
      if (doubles.length === 0) return { texte: `Aucun doublon parmi les ${l.length} agents en poste.` }
      const lignes = doubles.flatMap((g) => g.v.map((x) => [x.nom_prenom, x.cin ?? '', x.site?.name ?? '', g.raisons.join(' et ')]))
      return { texte: `${pl(doubles.length, 'doublon possible', 'doublons possibles')} :`, tableau: { colonnes: ['Agent', 'C.I.N.', 'Site', 'Pourquoi'], lignes, ids: doubles.flatMap((g) => g.v.map((x) => x.id)), titre: 'Doublons' } }
    }

    /* ── 66. Nettoyage ── */
    case 66: {
      const { data } = await supabase.from('employees').select('id, nom_prenom, telephone, rib, cnss, mode_reglement, site:sites(name)').eq('company_id', env.companyId).is('archive_le', null).is('date_sortie', null).order('nom_prenom').limit(5000)
      const l = ((data ?? []) as unknown as { id: string; nom_prenom: string; telephone: string | null; rib: string | null; cnss: string | null; mode_reglement: string | null; site: { name: string } | null }[])
        .map((x) => ({ x, manque: [!x.telephone && 'téléphone', !x.rib && x.mode_reglement === 'VIREMENT' && 'RIB', !x.cnss && 'CNSS'].filter(Boolean) as string[] }))
        .filter((y) => y.manque.length)
      if (l.length === 0) return { texte: 'Toutes les fiches en poste ont téléphone, CNSS et RIB (pour les virements).' }
      return { texte: `${pl(l.length, 'fiche')} à compléter :`, tableau: { colonnes: ['Agent', 'Site', 'Manque'], lignes: l.map((y) => [y.x.nom_prenom, y.x.site?.name ?? '', y.manque.join(', ')]), ids: l.map((y) => y.x.id), titre: 'Fiches à compléter' }, groupe: { ids: l.map((y) => y.x.id), libelle: 'les fiches à compléter' }, source: { libelle: 'Employés', lien: 'employes' } }
    }

    /* ── 67. Note de santé des sites ── */
    case 67: {
      const [du, au] = bornes(annee, mois)
      const fin = au < env.jour ? au : env.jour
      const [l, sites, fiches] = await Promise.all([
        pointages(env, du, fin),
        supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: fin }),
        supabase.from('fiches_presence').select('site_id, jour, soumise_le').eq('company_id', env.companyId).gte('jour', du).lte('jour', fin).limit(10000),
      ])
      const jours = Number(fin.slice(8, 10))
      const retards = new Map<string, number>()
      for (const f of (fiches.data ?? []) as { site_id: string; jour: string; soumise_le: string | null }[]) {
        if (!f.soumise_le || f.soumise_le.slice(0, 10) > f.jour) retards.set(f.site_id, (retards.get(f.site_id) ?? 0) + 1)
      }
      const lignes = ((sites.data ?? []) as { site_id: string; nom: string; agents: number }[]).filter((s) => s.agents > 0).map((s) => {
        const ps = l.filter((p) => p.site_id === s.site_id)
        const abs = ps.filter((p) => p.type_garde === 'AJ').length
        const joursPointes = new Set(ps.map((p) => p.pointed_on)).size
        const note = noteSante({ tauxAbsence: ps.length ? abs / ps.length : 0, fichesRetard: retards.get(s.site_id) ?? 0, joursVides: Math.max(0, jours - joursPointes) })
        return [s.nom, note, abs, retards.get(s.site_id) ?? 0, Math.max(0, jours - joursPointes)] as (string | number)[]
      }).sort((x, y) => Number(x[1]) - Number(y[1]))
      return { texte: `Note de santé des sites, ${moisLisible(annee, mois)} (sur 100, les plus faibles d’abord) :`, tableau: { colonnes: ['Site', 'Note', 'Absences', 'Fiches en retard', 'Jours vides'], lignes: lignes.slice(0, 50), titre: 'Santé des sites' }, lignes: ['Note : 100, moins les absences (×2 par point de %), 4 par fiche en retard, 3 par jour sans pointage.'] }
    }

    /* ── 68. Fiabilité d'un agent (ou les moins fiables) ── */
    case 68: {
      const du = decaler(env.jour, -90)
      if (i.agent) {
        return unAgent(env, i.agent, async (ag) => {
          const l = await pointages(env, du, env.jour, { employes: [ag.id] })
          const t = l.filter((p) => TRAVAIL.includes(p.type_garde ?? '')).length
          const ab = l.filter((p) => p.type_garde === 'AJ').length
          const note = noteFiabilite(t, ab)
          return { texte: `Fiabilité de ${ag.nom_prenom} sur 90 jours : ${note}/100.`, chiffre: { valeur: `${note}`, legende: 'sur 100' }, lignes: [`${t} jours travaillés, ${ab} absences non justifiées (maladie et congé ne comptent pas contre lui).`], agentLien: { id: ag.id, nom: ag.nom_prenom } }
        })
      }
      const l = await pointages(env, du, env.jour, { lettres: [...TRAVAIL, 'AJ'] })
      const par = new Map<string, [number, number]>()
      for (const p of l) { const v = par.get(p.employee_id) ?? [0, 0]; if (p.type_garde === 'AJ') v[1]++; else v[0]++; par.set(p.employee_id, v) }
      const bas = [...par.entries()].map(([id, [t, ab]]) => [id, noteFiabilite(t, ab), ab] as const).filter((x) => x[2] >= 3).sort((x, y) => x[1] - y[1]).slice(0, 15)
      const noms = await nomsAgents(bas.map((x) => x[0]))
      return bas.length ? { texte: 'Les agents les moins fiables sur 90 jours :', tableau: { colonnes: ['Agent', 'Site', 'Note', 'Absences'], lignes: bas.map(([id, n, ab]) => [noms.get(id)?.nom ?? '?', noms.get(id)?.site ?? '', n, ab]), ids: bas.map((x) => x[0]) }, groupe: { ids: bas.map((x) => x[0]), libelle: 'les moins fiables' } } : { texte: 'Aucun agent n’a 3 absences ou plus sur 90 jours.' }
    }

    /* ── 69. Prévision ── */
    case 69: {
      const cible = { a: annee, m: mois }
      const [y, m] = env.jour.split('-').map(Number)
      const debut = new Date(Date.UTC(y - 1, m - 1, 1))
      const l = await pointages(env, `${debut.getUTCFullYear()}-${p2(debut.getUTCMonth() + 1)}-01`, env.jour, { lettres: ['AJ'] })
      const parMois = new Map<string, number>()
      for (const p of l) parMois.set(p.pointed_on.slice(0, 7), (parMois.get(p.pointed_on.slice(0, 7)) ?? 0) + 1)
      const derniers = [1, 2, 3].map((k) => { const d = new Date(Date.UTC(y, m - 1 - k, 1)); return parMois.get(`${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}`) ?? 0 })
      const memeAn = parMois.get(`${cible.a - 1}-${p2(cible.m)}`) ?? null
      const anPasse = [...parMois.entries()].filter(([k]) => k.startsWith(String(cible.a - 1))).map(([, v]) => v)
      const moyAn = anPasse.length ? anPasse.reduce((s, v) => s + v, 0) / anPasse.length : null
      const p = prevoir(derniers, memeAn, moyAn)
      return { texte: `Prévision pour ${moisLisible(cible.a, cible.m)} : environ ${p} absences.`, chiffre: { valeur: `≈ ${p}`, legende: 'absences prévues' }, lignes: [`Les 3 derniers mois complets : ${derniers.reverse().join(', ')}.`, memeAn != null ? `Le même mois l’an dernier : ${memeAn} (pris en compte pour la saison).` : 'Pas de données pour le même mois l’an dernier.', 'C’est une estimation, pas une promesse.'] }
    }

    /* ── 70. Coût par site ── */
    case 70: {
      if (!salaires) return pasSalaires
      const lp = await lignesPaie(env, annee, mois)
      if (lp.length === 0) return { texte: `Pas de lignes de paie en ${moisLisible(annee, mois)}.` }
      if (i.site) {
        const s = await leSite(env, i.site)
        if (typeof s === 'string') return { texte: s }
        const l = lp.filter((x) => s.ids.includes(x.site_id ?? ''))
        const brut = l.reduce((t, x) => t + nombre(x.salaire_brut), 0)
        const net = l.reduce((t, x) => t + nombre(x.net_a_payer), 0)
        return { texte: `${s.nom}, ${moisLisible(annee, mois)} : ${formatDH(brut)} brut, ${formatDH(net)} net, pour ${pl(l.length, 'agent')}.`, chiffre: { valeur: formatDH(brut), legende: `brut · ${s.nom}` }, montant: true, lignes: ['D’après les lignes de paie ; les charges patronales n’y sont pas.'], source: { libelle: 'La Paie', lien: `paie?m=${annee}-${p2(mois)}&annexe=${encodeURIComponent(s.nom)}` } }
      }
      const par = new Map<string, [number, number, number]>()
      for (const x of lp) { const v = par.get(x.site_nom ?? '—') ?? [0, 0, 0]; v[0] += nombre(x.salaire_brut); v[1] += nombre(x.net_a_payer); v[2]++; par.set(x.site_nom ?? '—', v) }
      const lignes = [...par.entries()].sort((x, y) => y[1][0] - x[1][0]).map(([n, v]) => [n, v[2], formatDH(v[0]), formatDH(v[1])])
      return { texte: `Coût par site, ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Site', 'Agents', 'Brut', 'Net'], lignes, titre: 'Coût par site' }, montant: true }
    }

    /* ── 71. Renouvellements ── */
    case 71: {
      const [du, au] = bornes(annee, mois)
      const { data } = await supabase.from('contrats_courants').select('employee_id, type_contrat, date_fin').eq('company_id', env.companyId).gte('date_fin', du).lte('date_fin', au).order('date_fin')
      const nc = await nomsAgents(((data ?? []) as { employee_id: string }[]).map((x) => x.employee_id))
      const l = ((data ?? []) as { employee_id: string; type_contrat: string; date_fin: string }[]).map((x) => ({ ...x, nom_prenom: nc.get(x.employee_id)?.nom ?? '?' }))
      return l.length ? { texte: `${pl(l.length, 'contrat')} à renouveler en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Agent', 'Contrat', 'Fin'], lignes: l.map((x) => [x.nom_prenom, x.type_contrat, formatDateFr(x.date_fin)]), ids: l.map((x) => x.employee_id), titre: 'Renouvellements' }, groupe: { ids: l.map((x) => x.employee_id), libelle: 'les contrats à renouveler' }, source: { libelle: 'Contrats', lien: 'employes' } } : { texte: `Aucun contrat ne finit en ${moisLisible(annee, mois)}.` }
    }

    /* ── 72. Solde de congés ── */
    case 72: return unAgent(env, i.agent, async (ag) => {
      const { data, error } = await supabase.rpc('soldes_conges', { p_company: env.companyId, p_annee: Number(env.jour.slice(0, 4)) })
      if (error) return { texte: `Pas de réponse : ${error.message}` }
      const s = ((data ?? []) as { employee_id: string; acquis: number; pris: number; prevus: number; reste: number }[]).find((x) => x.employee_id === ag.id)
      if (!s) return { texte: `Pas de solde de congés pour ${ag.nom_prenom}.` }
      return { texte: `${ag.nom_prenom} : il reste ${s.reste} jour(s) de congé.`, chiffre: { valeur: `${s.reste}`, legende: 'jours restants' }, lignes: [`Acquis ${s.acquis}, pris ${s.pris}, prévus ${s.prevus}.`], source: { libelle: 'Suivi des congés', lien: 'conges' }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })

    /* ── 73. Planning des congés ── */
    case 73: {
      const { data } = await supabase.from('conges').select('employee_id, type, date_debut, date_fin').eq('company_id', env.companyId).lte('date_debut', i.au!).gte('date_fin', i.du!)
      const l = (data ?? []) as { employee_id: string; type: string; date_debut: string; date_fin: string }[]
      if (l.length === 0) return { texte: `Personne en congé du ${jourLisible(i.du!)} au ${jourLisible(i.au!)}.` }
      const noms = await nomsAgents(l.map((x) => x.employee_id))
      const jours = [0, 1, 2, 3, 4, 5, 6].map((k) => decaler(i.du!, k))
      return { texte: `${pl(new Set(l.map((x) => x.employee_id)).size, 'agent')} en congé du ${jourLisible(i.du!)} au ${jourLisible(i.au!)} :`, tableau: { colonnes: ['Agent', ...jours.map((d) => ['L', 'M', 'M', 'J', 'V', 'S', 'D'][jours.indexOf(d)] + d.slice(8))], lignes: l.map((x) => [noms.get(x.employee_id)?.nom ?? '?', ...jours.map((d) => (x.date_debut <= d && x.date_fin >= d ? x.type : ''))]), ids: l.map((x) => x.employee_id), titre: 'Congés' }, source: { libelle: 'Congés', lien: 'conges' } }
    }

    /* ── 74. Conflits de congés ── */
    case 74: {
      const { data } = await supabase.from('conges').select('employee_id, date_debut, date_fin').eq('company_id', env.companyId).gte('date_fin', env.jour).lte('date_debut', decaler(env.jour, 60))
      const l = (data ?? []) as { employee_id: string; date_debut: string; date_fin: string }[]
      const { data: ag } = await supabase.from('employees').select('id, nom_prenom, qualification, site_id').in('id', [...new Set(l.map((x) => x.employee_id))].slice(0, 300))
      const f = new Map(((ag ?? []) as { id: string; nom_prenom: string; qualification: string | null; site_id: string }[]).map((x) => [x.id, x]))
      const conflits: string[] = []
      for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) {
        const A = f.get(l[x].employee_id), B = f.get(l[y].employee_id)
        if (!A || !B || A.id === B.id || A.site_id !== B.site_id || (A.qualification ?? '') !== (B.qualification ?? '')) continue
        const debut = l[x].date_debut > l[y].date_debut ? l[x].date_debut : l[y].date_debut
        const fin = l[x].date_fin < l[y].date_fin ? l[x].date_fin : l[y].date_fin
        if (debut <= fin) conflits.push(`${A.nom_prenom} et ${B.nom_prenom} (${A.qualification ?? 'même poste'}) : du ${formatDateFr(debut)} au ${formatDateFr(fin)}`)
      }
      return conflits.length ? { texte: `${pl(conflits.length, 'conflit')} de congés dans les 60 prochains jours (même site, même poste) :`, lignes: conflits, source: { libelle: 'Congés', lien: 'conges' } } : { texte: 'Aucun conflit de congés dans les 60 prochains jours.' }
    }

    /* ── 80. Plusieurs cases d'un coup (tapées ou dictées) ── */
    case 80: {
      if (!env.peutAgir) return lectureSeule
      const d = i.date ?? env.jour
      const trouves: { agent: AgentP; date: string; lettre: Lettre }[] = []
      const doutes: string[] = []
      for (const c of i.cases ?? []) {
        const l = await env.chercherAgents(c.agent)
        const enPoste = l.filter((x) => !x.date_sortie)
        if (enPoste.length === 1 || (enPoste.length === 0 && l.length === 1)) trouves.push({ agent: enPoste[0] ?? l[0], date: d, lettre: c.lettre })
        else doutes.push(l.length === 0 ? `« ${c.agent} » : personne de ce nom` : `« ${c.agent} » : ${l.length} agents, précisez (${l.slice(0, 3).map((x) => x.nom_prenom).join(', ')})`)
      }
      if (trouves.length === 0) return { texte: 'Je n’ai reconnu aucun agent dans la liste.', lignes: doutes }
      const p = await preparerCases(env, trouves, a(24))
      const c = trouves.map((x) => ({ employee_id: x.agent.id, nom: x.agent.nom_prenom, date: x.date, lettre: x.lettre }))
      return {
        texte: `${pl(trouves.length, 'case')} le ${jourLisible(d)}, à confirmer :`,
        lignes: doutes.length ? doutes.map((x) => `Pas posé — ${x}`) : undefined,
        action: { genre: 'plus', libelle: `${pl(trouves.length, 'case')} le ${jourLisible(d)}`, details: p.details, avertissements: p.avert, cases: c, executer: executerCases(c) },
      }
    }

    /* ── 85, 106 : une note ou un rappel pour un autre compte ── */
    case 85: case 106: {
      const l = await unUtilisateur(i.pour ?? '')
      if (l.length === 0) return { texte: `Je ne trouve pas d’utilisateur « ${i.pour} ».` }
      const envoyer = (u: { user_id: string; username: string; full_name: string | null }) => async (): Promise<ReponseP> => {
        const e = await partageEcrire(env, i.n === 85 ? 'note' : 'rappel', { texte: i.texte, de: await moi() }, u.user_id, i.n === 106 ? i.date : undefined)
        return { texte: e ? `Refusé : ${e.message}` : `C’est fait : ${u.full_name || u.username} le verra à l’ouverture de son assistant${i.n === 106 && i.date ? `, le ${jourLisible(i.date)}` : ''}.` }
      }
      if (l.length > 1) return { texte: 'Pour qui ?', choix: l.map((u) => ({ libelle: u.full_name || u.username, faire: envoyer(u) })) }
      return envoyer(l[0])()
    }

    /* ── 86. Pendant mon absence ── */
    case 86: {
      const depuis = env.prefs.derniereVisite ?? decaler(env.jour, -1)
      const [j, d] = await Promise.all([
        supabase.rpc('journal_rechercher', { p_company: env.companyId, p_du: depuis.slice(0, 10), p_au: env.jour, p_limite: 500 }),
        supabase.from('demandes_conge').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).eq('statut', 'en_attente'),
      ])
      const l = ((j.data ?? []) as { fait_le: string; auteur: string; action: string }[]).filter((x) => x.fait_le > depuis)
      const parAuteur = new Map<string, number>()
      for (const x of l) parAuteur.set(x.auteur, (parAuteur.get(x.auteur) ?? 0) + 1)
      return { texte: `Depuis votre dernière visite (${new Date(depuis).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Casablanca' })}) : ${pl(l.length, 'modification')}.`, lignes: [...[...parAuteur.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([n, k]) => `${n} : ${k}`), `Demandes de congé en attente : ${d.count ?? 0}`], choix: [{ libelle: 'Alertes du jour', question: 'Alertes du jour' }] }
    }

    /* ── 87. Une période ── */
    case 87: {
      let sites: string[] | undefined
      if (i.site) { const s = await leSite(env, i.site); if (typeof s === 'string') return { texte: s }; sites = s.ids }
      const l = await pointages(env, i.du!, i.au!, { lettres: [i.lettre ?? 'AJ'], sites })
      const par = new Map<string, number>()
      for (const p of l) par.set(p.employee_id, (par.get(p.employee_id) ?? 0) + 1)
      const noms = await nomsAgents([...par.keys()])
      const lignes = [...par.entries()].sort((x, y) => y[1] - x[1]).map(([id, n]) => [noms.get(id)?.nom ?? '?', noms.get(id)?.site ?? '', n])
      return lignes.length ? { texte: `${LIBELLE_LETTRE[i.lettre ?? 'AJ']} du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)} : ${l.length} cases, ${pl(lignes.length, 'agent')}.`, tableau: { colonnes: ['Agent', 'Site', 'Jours'], lignes, ids: [...par.keys()], titre: 'Période' }, groupe: { ids: [...par.keys()], libelle: 'ces agents' } } : { texte: `Aucune case ${i.lettre ?? 'AJ'} du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)}.` }
    }

    /* ── 89. Mini tutoriels ── */
    case 89: {
      const p = trouverProcedure(i.texte ?? '')
      if (!p || !env.peut(p.roles)) return { texte: 'Je ne connais pas encore ce geste. Essayez « comment sortir un agent », « comment clôturer un mois », « comment ajouter un agent ».' }
      return { texte: `${p.titre}, pas à pas :`, etapes: p.etapes.map((e, k) => ({ texte: e, lien: k === 0 ? p.route : undefined })), choix: [{ libelle: `${p.bouton} →`, lien: p.route }] }
    }

    /* ── 91. Contrôle CNSS ── */
    case 91: {
      if (!salaires) return pasSalaires
      const [du, au] = bornes(annee, mois)
      const [lp, c] = await Promise.all([lignesPaie(env, annee, mois), supabase.rpc('compte_pointage_mois', { p_company: env.companyId, p_debut: du, p_fin: au })])
      const g = new Map(((c.data ?? []) as { employee_id: string; gardes_travaillees: number; jours_conge: number; jours_maladie: number }[]).map((x) => [x.employee_id, x]))
      const l = lp.filter((x) => { const y = g.get(x.employee_id); return y && Math.abs(nombre(y.gardes_travaillees) - nombre(x.gardes_travaillees)) >= 1 })
        .map((x) => [x.nom_prenom, nombre(x.gardes_travaillees), nombre(g.get(x.employee_id)!.gardes_travaillees), nombre(x.jours_payes)])
      return l.length ? { texte: `${pl(l.length, 'agent')} dont les jours de la paie (déclarés à la CNSS) ne collent pas au pointage de ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Agent', 'Gardes paie', 'Gardes pointage', 'Jours payés'], lignes: l, titre: 'Contrôle CNSS' }, lignes: ['La paie se recalcule à l’ouverture d’un mois ouvert : un écart vient souvent d’une case changée depuis, ou d’une ligne saisie à la main.'], montant: true } : { texte: `La paie et le pointage de ${moisLisible(annee, mois)} disent les mêmes jours (${lp.length} lignes).` }
    }

    /* ── 92. L'ordre de virement ── */
    case 92: {
      if (!salaires) return pasSalaires
      env.aller(`paie?vue=paiements&m=${annee}-${p2(mois)}`)
      return { texte: `J’ouvre les paiements de ${moisLisible(annee, mois)} : vérifiez les agents cochés, puis « Ordre de virement ». Rien n’est envoyé à la banque d’ici.`, source: { libelle: 'Les paiements', lien: `paie?vue=paiements&m=${annee}-${p2(mois)}` } }
    }

    /* ── 93. Les avances ── */
    case 93: {
      if (!salaires) return pasSalaires
      const [du, au] = bornes(annee, mois)
      const lire = async (ag?: AgentP) => {
        let q = supabase.from('demandes_avance').select('employee_id, montant, date_avance, statut, deduction').eq('company_id', env.companyId).gte('date_avance', du).lte('date_avance', au).eq('statut', 'approuvee')
        if (ag) q = q.eq('employee_id', ag.id)
        const { data } = await q
        return (data ?? []) as { employee_id: string; montant: number; date_avance: string; deduction: string | null }[]
      }
      if (!i.agent) {
        const l = await lire()
        const noms = await nomsAgents(l.map((x) => x.employee_id))
        return l.length ? { texte: `${pl(l.length, 'avance')} accordée${l.length > 1 ? 's' : ''} en ${moisLisible(annee, mois)}, ${formatDH(l.reduce((t, x) => t + nombre(x.montant), 0))} :`, tableau: { colonnes: ['Agent', 'Date', 'Montant', 'Déduction'], lignes: l.map((x) => [noms.get(x.employee_id)?.nom ?? '?', formatDateFr(x.date_avance), formatDH(nombre(x.montant)), x.deduction === 'deduite' ? 'déduite' : 'à déduire']) }, montant: true } : { texte: `Aucune avance accordée en ${moisLisible(annee, mois)}.` }
      }
      return unAgent(env, i.agent, async (ag) => {
        const l = await lire(ag)
        const total = l.reduce((t, x) => t + nombre(x.montant), 0)
        const [lp] = await lignesPaie(env, annee, mois, ag.id)
        return { texte: l.length ? `${ag.nom_prenom} : ${pl(l.length, 'avance')} en ${moisLisible(annee, mois)}, ${formatDH(total)}.` : `${ag.nom_prenom} n’a pas pris d’avance en ${moisLisible(annee, mois)}.`, lignes: [...l.map((x) => `${formatDateFr(x.date_avance)} : ${formatDH(nombre(x.montant))} (${x.deduction === 'deduite' ? 'déjà déduite' : 'à déduire'})`), ...(lp && l.length ? [`Net de la ligne de paie : ${formatDH(nombre(lp.net_a_payer))} (autres retenues ${formatDH(nombre(lp.autres_retenues))}).`] : [])], montant: true, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
    }

    /* ── 94. S'il part ── */
    case 94: {
      if (!salaires) return pasSalaires
      return unAgent(env, i.agent, async (ag) => {
        const [y, m] = env.jour.split('-').map(Number)
        const [[l], sol] = await Promise.all([lignesPaie(env, y, m, ag.id), supabase.rpc('soldes_conges', { p_company: env.companyId, p_annee: y })])
        const s = ((sol.data ?? []) as { employee_id: string; reste: number }[]).find((x) => x.employee_id === ag.id)
        if (!l) return { texte: `${ag.nom_prenom} n’a pas de ligne de paie ce mois : je ne peux pas estimer son solde.` }
        const parJour = nombre(l.jours_payes) ? nombre(l.salaire_brut) / nombre(l.jours_payes) : 0
        const conges = Math.max(0, nombre(s?.reste)) * parJour
        return { texte: `Si ${ag.nom_prenom} part aujourd’hui, son solde de tout compte serait d’environ ${formatDH(nombre(l.net_a_payer) + conges)} (estimation).`, lignes: [`Salaire du mois jusqu’ici : ${formatDH(nombre(l.net_a_payer))} net (${l.jours_payes} jours).`, `Congés restants : ${s?.reste ?? 0} jour(s), ≈ ${formatDH(conges)} brut.`, 'Les avances, dettes et l’indemnité éventuelle se règlent dans Sortie, qui fait le vrai reçu.'], montant: true, choix: [{ libelle: 'Ouvrir Sortie →', lien: 'sortie?vue=sorties' }], agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
    }

    /* ── 95. Fiche du superviseur et pointage ── */
    case 95: {
      const d = i.date ?? decaler(env.jour, -1)
      const { data: fiches } = await supabase.from('fiches_presence').select('id, site_id').eq('company_id', env.companyId).eq('jour', d)
      const f = (fiches ?? []) as { id: string; site_id: string }[]
      if (f.length === 0) return { texte: `Aucune fiche de superviseur le ${jourLisible(d)}.` }
      const { data: lf } = await supabase.from('fiches_presence_lignes').select('*').in('fiche_id', f.map((x) => x.id))
      const lignes = (lf ?? []) as Record<string, string | null>[]
      const pts = await pointages(env, d, d, { sites: f.map((x) => x.site_id) })
      const grille = new Map(pts.map((p) => [p.employee_id, p.type_garde]))
      const ecarts = lignes.filter((x) => x.employee_id && (x.type_garde ?? x.lettre ?? x.statut) && grille.get(x.employee_id) !== (x.type_garde ?? x.lettre))
      const noms = await nomsAgents(ecarts.map((x) => x.employee_id!))
      return ecarts.length ? { texte: `${pl(ecarts.length, 'écart')} entre les fiches et la grille le ${jourLisible(d)} :`, tableau: { colonnes: ['Agent', 'Fiche', 'Grille'], lignes: ecarts.map((x) => [noms.get(x.employee_id!)?.nom ?? '?', String(x.type_garde ?? x.lettre ?? x.statut ?? ''), grille.get(x.employee_id!) ?? 'vide']) }, source: { libelle: 'Fiches superviseurs', lien: `fiches?j=${d}` } } : { texte: `Les fiches et la grille disent la même chose le ${jourLisible(d)} (${lignes.length} lignes).` }
    }

    /* ── 96. Superviseurs souvent en retard ── */
    case 96: {
      const du = decaler(env.jour, -30)
      const { data } = await supabase.from('fiches_presence').select('jour, soumise_le, soumise_par, statut').eq('company_id', env.companyId).gte('jour', du).limit(10000)
      const { data: sup } = await supabase.rpc('liste_superviseurs')
      const noms = new Map(((sup ?? []) as { superviseur: string; nom: string | null; username: string }[]).map((s) => [s.superviseur, s.nom || s.username]))
      const par = new Map<string, [number, number]>()
      for (const f of (data ?? []) as { jour: string; soumise_le: string | null; soumise_par: string | null }[]) {
        if (!f.soumise_par) continue
        const v = par.get(f.soumise_par) ?? [0, 0]
        v[0]++
        const h = f.soumise_le ? Number(new Date(f.soumise_le).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Casablanca' })) : 99
        if (!f.soumise_le || f.soumise_le.slice(0, 10) > f.jour || h >= 12) v[1]++
        par.set(f.soumise_par, v)
      }
      const l = [...par.entries()].filter(([u]) => noms.has(u)).map(([u, [n, r]]) => [noms.get(u)!, n, r, `${Math.round((r / n) * 100)} %`]).filter((x) => Number(x[2]) > 0).sort((x, y) => Number(y[2]) - Number(x[2]))
      return l.length ? { texte: 'Fiches envoyées après midi ou le lendemain, sur 30 jours :', tableau: { colonnes: ['Superviseur', 'Fiches', 'En retard', '%'], lignes: l } } : { texte: 'Aucun superviseur n’a envoyé de fiche en retard sur 30 jours.' }
    }

    /* ── 97. Sites sans superviseur ── */
    case 97: {
      const { data } = await supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour })
      const l = ((data ?? []) as { nom: string; agents: number; superviseur_nom: string | null; site_principal_nom: string | null }[]).filter((s) => s.agents > 0 && !s.superviseur_nom)
      return l.length ? { texte: `${pl(l.length, 'site')} avec des agents et sans superviseur :`, tableau: { colonnes: ['Site', 'Agents'], lignes: l.map((s) => [s.site_principal_nom && !s.nom.startsWith(s.site_principal_nom) ? `${s.site_principal_nom} · ${s.nom}` : s.nom, s.agents]) }, source: { libelle: 'Sites', lien: 'sites' } } : { texte: 'Tous les sites avec des agents ont un superviseur.' }
    }

    /* ── 98. Agents sans site ── */
    case 98: {
      const [sites, { data: pr }] = await Promise.all([sitesDeLaSociete(env), supabase.from('sites_principaux').select('id, name').eq('company_id', env.companyId)])
      const principaux = new Map(((pr ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]))
      const tous = sites.filter((s) => !s.site_principal_id || normaliser(s.name) === normaliser(principaux.get(s.site_principal_id) ?? '') || normaliser(s.name) === 'tous').map((s) => s.id)
      if (tous.length === 0) return { texte: 'Aucun agent sans annexe précise.' }
      const { data } = await supabase.from('employees').select('id, nom_prenom, site:sites(name)').in('site_id', tous).is('date_sortie', null).is('archive_le', null).order('nom_prenom')
      const l = (data ?? []) as unknown as { id: string; nom_prenom: string; site: { name: string } | null }[]
      return l.length ? { texte: `${pl(l.length, 'agent')} sans annexe précise (annexe « Tous » ou site sans annexes) :`, tableau: { colonnes: ['Agent', 'Rattaché à'], lignes: l.map((x) => [x.nom_prenom, x.site?.name ?? '—']), ids: l.map((x) => x.id) }, groupe: { ids: l.map((x) => x.id), libelle: 'les agents sans annexe' } } : { texte: 'Tous les agents en poste ont une annexe précise.' }
    }

    /* ── 99. Annexes vides ── */
    case 99: {
      const [sites, { data }] = await Promise.all([sitesDeLaSociete(env), supabase.rpc('effectifs_annexes', { p_company: env.companyId })])
      const eff = new Map(((data ?? []) as { site_id: string; en_poste: number }[]).map((x) => [x.site_id, x.en_poste]))
      const vides = sites.filter((s) => (eff.get(s.id) ?? 0) === 0)
      if (vides.length === 0) return { texte: 'Aucune annexe vide.' }
      const r: ReponseP = { texte: `${pl(vides.length, 'annexe vide', 'annexes vides')} :`, lignes: vides.map((s) => s.name) }
      if (env.peutAgir && env.admin) {
        r.action = {
          genre: 'plus', libelle: `Supprimer ${pl(vides.length, 'annexe vide', 'annexes vides')}`, details: vides.map((s) => `${s.name} → corbeille (30 jours)`),
          executer: async () => {
            let n = 0
            for (const s of vides) {
              const { error } = await supabase.rpc('supprimer_annexe_vers_tous', { p_site: s.id })
              if (error) return `${n} supprimée(s). Arrêt : ${s.name} — ${error.message}`
              n++
            }
            return `C’est fait : ${pl(n, 'annexe supprimée', 'annexes supprimées')}, restaurables depuis la corbeille.`
          },
        }
      }
      return r
    }

    /* ── 100. La corbeille ── */
    case 100: {
      const { data, error } = await supabase.rpc('corbeille_liste', { p_company: env.companyId })
      if (error) return { texte: `La corbeille n’a pas répondu : ${error.message}` }
      const debut = `${env.jour.slice(0, 7)}-01`
      const l = ((data ?? []) as { lot: number; genre: string; libelle: string | null; supprime_le: string; restaure_le: string | null }[])
        .filter((x) => !x.restaure_le && (i.quoi === 'restaurer' || x.supprime_le >= debut))
      if (i.quoi === 'restaurer') {
        const cible = l.filter((x) => normaliser(x.libelle ?? '').includes(normaliser(i.texte ?? '')))
        if (!i.texte || cible.length === 0) return { texte: i.texte ? `Rien dans la corbeille ne s’appelle « ${i.texte} ».` : 'Il me manque : ce qu’il faut restaurer.' }
        if (!env.peutAgir) return lectureSeule
        const x = cible[0]
        return { texte: cible.length > 1 ? `${cible.length} éléments correspondent ; je prends le plus récent.` : 'Je peux le restaurer :', action: { genre: 'plus', libelle: `Restaurer « ${x.libelle} »`, details: [`${x.genre} supprimé le ${formatDateFr(x.supprime_le.slice(0, 10))}`], executer: async () => { const { error: e } = await supabase.rpc('restaurer_corbeille', { p_lot: x.lot }); return e ? `La base a refusé : ${e.message}` : `C’est fait : « ${x.libelle} » est restauré.` } } }
      }
      return l.length ? { texte: `${pl(l.length, 'élément supprimé', 'éléments supprimés')} ce mois :`, tableau: { colonnes: ['Quoi', 'Genre', 'Supprimé le'], lignes: l.map((x) => [x.libelle ?? '—', x.genre, formatDateFr(x.supprime_le.slice(0, 10))]) }, lignes: ['Dites « restaure … » pour en remettre un.'], source: { libelle: 'Corbeille', lien: 'gestion?vue=corbeille' } } : { texte: 'Rien n’a été supprimé ce mois.' }
    }

    /* ── 101. Sauvegarde ── */
    case 101: {
      if (!env.admin) return { texte: 'La sauvegarde à la demande est réservée aux administrateurs.' }
      const { data: co } = await supabase.from('companies').select('name').eq('id', env.companyId).maybeSingle()
      const { sauvegarderMoisExcel } = await import('./sauvegardeMois')
      const r = await sauvegarderMoisExcel({ companyId: env.companyId, entreprise: (co as { name?: string } | null)?.name ?? 'Société', annee, mois })
      return { texte: `C’est fait : le classeur de ${moisLisible(annee, mois)} est téléchargé (${r.lignes} lignes de paie, ${pl(r.agents, 'agent')}). Rangez-le dans le dossier du mois.` }
    }

    /* ── 102. État du logiciel ── */
    case 102: {
      const t0 = performance.now()
      const { error } = await supabase.from('companies').select('id').eq('id', env.companyId).maybeSingle()
      const ms = Math.round(performance.now() - t0)
      const { data } = await supabase.rpc('admin_postes')
      const postes = ((data ?? []) as { derniere_fois: string; compte: string }[]).filter((p) => Date.now() - Date.parse(p.derniere_fois) < 864e5)
      return {
        texte: error ? `La base ne répond pas : ${error.message}` : `Tout répond : la base a mis ${ms} ms${ms < 400 ? ' (rapide)' : ms < 1500 ? ' (correct)' : ' (lent)'}.`,
        lignes: [`Connexion : ${navigator.onLine ? 'en ligne' : 'hors ligne'}${(navigator as unknown as { connection?: { effectiveType?: string } }).connection?.effectiveType ? ` (${(navigator as unknown as { connection: { effectiveType: string } }).connection.effectiveType})` : ''}`,
                 `Version de ce poste : ${env.versionApp}`, `Postes vus ces dernières 24 h : ${postes.length}`],
        choix: actives.has(103) ? [{ libelle: 'Quels postes ne sont pas à jour ?', question: 'Quels postes n’ont pas la dernière version ?' }] : undefined,
      }
    }

    /* ── 103. Postes pas à jour ── */
    case 103: {
      const { data, error } = await supabase.rpc('versions_des_postes')
      if (error) return { texte: 'Les postes ne disent pas encore leur version : ce sera le cas après la mise en ligne de cette mise à jour.' }
      const l = (data ?? []) as { compte: string; nom: string | null; navigateur: string | null; derniere_fois: string; version_app: string | null }[]
      const recents = l.filter((p) => Date.now() - Date.parse(p.derniere_fois) < 7 * 864e5)
      const vieux = recents.filter((p) => p.version_app !== env.versionApp)
      return vieux.length ? { texte: `${pl(vieux.length, 'poste')} vu${vieux.length > 1 ? 's' : ''} cette semaine sans la version ${env.versionApp} :`, tableau: { colonnes: ['Compte', 'Poste', 'Version', 'Vu le'], lignes: vieux.map((p) => [p.compte, p.nom ?? p.navigateur ?? '', p.version_app ?? 'pas encore dite', new Date(p.derniere_fois).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })]) }, lignes: ['Un poste dit sa version à l’ouverture de Pointage ; « Mettre à jour » en bas à gauche, ou fermer et rouvrir, le met à jour.'] } : { texte: `Les ${recents.length} postes vus cette semaine sont sur la version ${env.versionApp}.` }
    }

    /* ── 104. Qui est connecté ── */
    case 104: {
      const { data, error } = await supabase.rpc('liste_connexions', { p_jours: 1 })
      if (error) return { texte: `Pas de réponse : ${error.message}` }
      const l = ((data ?? []) as { nom_complet: string | null; username: string; poste_nom: string | null; derniere_activite: string }[])
        .filter((c) => Date.now() - Date.parse(c.derniere_activite) < 15 * 60000)
      const uniques = [...new Map(l.map((c) => [c.username, c])).values()]
      return uniques.length ? { texte: `${pl(uniques.length, 'personne')} sur Pointage en ce moment (actives ces 15 dernières minutes) :`, lignes: uniques.map((c) => `${c.nom_complet || c.username}${c.poste_nom ? ` — ${c.poste_nom}` : ''}`) } : { texte: 'Personne d’autre n’a été actif ces 15 dernières minutes.' }
    }

    /* ── 105. Ce qu'a fait un utilisateur ── */
    case 105: {
      const d = i.date ?? env.jour
      const { data, error } = await supabase.rpc('journal_rechercher', { p_company: env.companyId, p_du: d, p_au: d, p_limite: 500 })
      if (error) return { texte: `Pas de réponse : ${error.message}` }
      const n = normaliser(i.pour ?? '')
      const l = ((data ?? []) as { fait_le: string; auteur: string; resume: string }[]).filter((x) => normaliser(x.auteur ?? '').includes(n))
      return l.length ? { texte: `${l[0].auteur}, le ${jourLisible(d)} : ${pl(l.length, 'action')}.`, tableau: { colonnes: ['Heure', 'Quoi'], lignes: l.slice(0, 60).map((x) => [new Date(x.fait_le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }), x.resume]) }, source: { libelle: 'Le journal', lien: 'journal' } } : { texte: `Le journal ne montre rien pour « ${i.pour} » le ${jourLisible(d)}.` }
    }

    /* ── 107. Les objectifs ── */
    case 107: {
      if (i.quoi === 'incompris') return { texte: 'Je sais suivre trois objectifs : « Objectif : zéro fiche en retard », « Objectif : moins de 20 absences », « Objectif : zéro site sans pointage ».' }
      if (i.quoi && i.quoi !== 'suivi') {
        if (!env.admin) return { texte: 'Seul un administrateur fixe les objectifs.' }
        const e = await partageEcrire(env, 'objectif', { mesure: i.quoi, cible: i.nombre ?? 0, mois: env.jour.slice(0, 7) })
        return { texte: e ? `Refusé : ${e.message}` : `Objectif du mois noté. Demandez « Où en sont les objectifs ? » pour le suivi.` }
      }
      const { data } = await supabase.from('assistant_partage').select('contenu').eq('company_id', env.companyId).eq('genre', 'objectif')
      const objs = ((data ?? []) as { contenu: { mesure: string; cible: number; mois: string } }[]).map((x) => x.contenu).filter((x) => x.mois === env.jour.slice(0, 7))
      if (objs.length === 0) return { texte: 'Aucun objectif fixé ce mois. Exemple : « Objectif : zéro fiche en retard ».' }
      const du = `${env.jour.slice(0, 7)}-01`
      const lignes: string[] = []
      for (const o of objs) {
        let v = 0
        if (o.mesure === 'absences') v = (await pointages(env, du, env.jour, { lettres: ['AJ'] })).length
        if (o.mesure === 'fiches_retard') {
          const { data: f } = await supabase.from('fiches_presence').select('jour, soumise_le').eq('company_id', env.companyId).gte('jour', du).limit(10000)
          v = ((f ?? []) as { jour: string; soumise_le: string | null }[]).filter((x) => !x.soumise_le || x.soumise_le.slice(0, 10) > x.jour).length
        }
        if (o.mesure === 'sites_sans_pointage') {
          const { data: s } = await supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour })
          v = ((s ?? []) as { agents: number; pointes: number }[]).filter((x) => x.agents > 0 && x.pointes === 0).length
        }
        const nom = o.mesure === 'absences' ? 'Absences du mois' : o.mesure === 'fiches_retard' ? 'Fiches en retard' : 'Sites sans pointage aujourd’hui'
        lignes.push(`${v <= o.cible ? '✓' : '✗'} ${nom} : ${v} (objectif ${o.cible === 0 ? 'zéro' : `au plus ${o.cible}`})`)
      }
      return { texte: 'Les objectifs du mois :', lignes }
    }

    /* ── 109. Mode réunion ── */
    case 109: {
      const [du] = bornes(annee, mois)
      const [l, s, d] = await Promise.all([
        pointages(env, du, env.jour),
        supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour }),
        supabase.from('demandes_conge').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).eq('statut', 'en_attente'),
      ])
      const c = (x: string[]) => l.filter((p) => x.includes(p.type_garde ?? '')).length
      const sites = (s.data ?? []) as { nom: string; agents: number; pointes: number }[]
      const lignes: (string | number)[][] = [
        ['Agents sur les sites', sites.reduce((t, x) => t + x.agents, 0)], ['Jours travaillés ce mois', c(TRAVAIL)],
        ['Absences ce mois', c(['AJ'])], ['Maladie', c(['M'])], ['Congés', c(['C'])],
        ['Sites sans pointage aujourd’hui', sites.filter((x) => x.agents > 0 && x.pointes === 0).length], ['Demandes de congé en attente', d.count ?? 0],
      ]
      return { texte: `Résumé pour la réunion — ${jourLisible(env.jour)} (${moisLisible(annee, mois)}). Le bouton « Imprimer » sort cette page.`, tableau: { colonnes: ['Point', 'Chiffre'], lignes, titre: 'Réunion' } }
    }

    /* ── 110. Agenda de la semaine ── */
    case 110: {
      const fin = decaler(env.jour, 6)
      const [c, cg, f] = await Promise.all([
        supabase.from('contrats_courants').select('employee_id, date_fin').eq('company_id', env.companyId).gte('date_fin', env.jour).lte('date_fin', fin),
        supabase.from('conges').select('employee_id, date_debut, date_fin').eq('company_id', env.companyId).gte('date_debut', env.jour).lte('date_debut', fin),
        supabase.from('jours_feries').select('nom, date_debut').gte('date_debut', env.jour).lte('date_debut', fin),
      ])
      const noms = await nomsAgents([...((cg.data ?? []) as { employee_id: string }[]), ...((c.data ?? []) as { employee_id: string }[])].map((x) => x.employee_id))
      const ev: [string, string][] = [
        ...((c.data ?? []) as { employee_id: string; date_fin: string }[]).map((x) => [x.date_fin, `Fin de contrat : ${noms.get(x.employee_id)?.nom ?? '?'}`] as [string, string]),
        ...((cg.data ?? []) as { employee_id: string; date_debut: string; date_fin: string }[]).map((x) => [x.date_debut, `Début de congé : ${noms.get(x.employee_id)?.nom ?? '?'} (jusqu’au ${formatDateFr(x.date_fin)})`] as [string, string]),
        ...((f.data ?? []) as { nom: string; date_debut: string }[]).map((x) => [x.date_debut, `Férié : ${x.nom}`] as [string, string]),
      ]
      const [y, m] = env.jour.split('-').map(Number)
      const dernier = `${y}-${p2(m)}-${p2(new Date(Date.UTC(y, m, 0)).getUTCDate())}`
      if (dernier <= fin) ev.push([dernier, 'Fin du mois : pointage à valider, paie à préparer'])
      ev.sort((x, y2) => x[0].localeCompare(y2[0]))
      return ev.length ? { texte: `Agenda du ${jourLisible(env.jour)} au ${jourLisible(fin)} :`, tableau: { colonnes: ['Jour', 'Quoi'], lignes: ev.map(([d, t]) => [jourLisible(d), t]), titre: 'Agenda' } } : { texte: 'Rien de prévu cette semaine.' }
    }

    /* ── 111. Chercher dans les notes ── */
    case 111: {
      if (!i.texte) return { texte: 'Il me manque : les mots à chercher dans les notes.' }
      const { data, error } = await supabase.rpc('lire_notes', { p_recherche: i.texte, p_company: env.companyId })
      if (error) return { texte: `Pas de réponse : ${error.message}` }
      const l = (data ?? []) as { titre: string | null; texte: string; auteur_nom: string | null; cree_le: string }[]
      return l.length ? { texte: `${pl(l.length, 'note')} avec « ${i.texte} » :`, lignes: l.slice(0, 10).map((x) => `${formatDateFr(x.cree_le.slice(0, 10))} · ${x.auteur_nom ?? ''} — ${x.titre ? `${x.titre} : ` : ''}${x.texte.slice(0, 120)}`), source: { libelle: 'Notes', lien: 'notes' } } : { texte: `Aucune note avec « ${i.texte} ».` }
    }

    /* ── 112. Le parcours d'un agent ── */
    case 112: return unAgent(env, i.agent, async (ag) => {
      const { data: h, error } = await supabase.rpc('historique_agent', { p_employee: ag.id })
      if (error) return { texte: `Pas de réponse : ${error.message}` }
      const x = (h ?? {}) as {
        depuis?: string; agent?: { date_embauche?: string | null; date_sortie?: string | null; qualification?: string | null }
        sites?: { site: string; du: string; au: string; jours: number }[]
        absences?: { mois: string; absent: number; malade: number; conge: number }[]
        avances?: { date: string; montant: number; statut: string }[]; dette?: number
        conges?: { type: string; du: string; au: string; jours: number }[]
      }
      const lignes: string[] = []
      if (x.agent?.date_embauche) lignes.push(`Embauche le ${formatDateFr(x.agent.date_embauche)}${x.agent.qualification ? ` comme ${x.agent.qualification}` : ''}.`)
      for (const s of x.sites ?? []) lignes.push(`${s.site} : du ${formatDateFr(s.du)} au ${formatDateFr(s.au)} (${pl(s.jours, 'jour')})`)
      const abs = (x.absences ?? []).reduce((t, m) => [t[0] + m.absent, t[1] + m.malade, t[2] + m.conge], [0, 0, 0])
      if (x.absences?.length) lignes.push(`Absences : ${abs[0]}, maladie : ${abs[1]}, congé : ${abs[2]} jours${x.depuis ? ` depuis le ${formatDateFr(x.depuis)}` : ''}.`)
      for (const c of (x.conges ?? []).slice(0, 4)) lignes.push(`Congé ${c.type} du ${formatDateFr(c.du)} au ${formatDateFr(c.au)}`)
      if (env.peut(ROLES_PAIE)) {
        for (const v of (x.avances ?? []).slice(0, 4)) lignes.push(`Avance de ${formatDH(nombre(v.montant))} le ${formatDateFr(v.date)} (${v.statut})`)
        if (nombre(x.dette)) lignes.push(`Dette en cours : ${formatDH(nombre(x.dette))}`)
      }
      if (x.agent?.date_sortie) lignes.push(`Sortie le ${formatDateFr(x.agent.date_sortie)}.`)
      return { texte: `Le parcours de ${ag.nom_prenom} :`, lignes: lignes.length ? lignes : ['Rien d’enregistré.'], montant: env.peut(ROLES_PAIE), agentLien: { id: ag.id, nom: ag.nom_prenom }, source: { libelle: 'Historique de la fiche', lien: `employes?agent=${ag.id}` } }
    })

    /* ── 113. Le bulletin expliqué ── */
    case 113: {
      if (!salaires) return pasSalaires
      return unAgent(env, i.agent, async (ag) => {
        const [l] = await lignesPaie(env, annee, mois, ag.id)
        if (!l) return { texte: `${ag.nom_prenom} n’a pas de ligne de paie en ${moisLisible(annee, mois)}.` }
        const lignes = [
          `Salaire de base : ${formatDH(nombre(l.salaire_base))} pour ${l.jours_payes} jours payés sur la base du mois.`,
          `Gardes travaillées : ${l.gardes_travaillees}. Les absences (${l.jours_absent}) ne sont pas payées${nombre(l.jours_maladie) ? `, la maladie (${l.jours_maladie}) selon le réglage du mois` : ''}${nombre(l.jours_conge) ? `, le congé (${l.jours_conge}) est payé` : ''}.`,
          `Brut : ${formatDH(nombre(l.salaire_brut))} — c’est le salaire avant toute retenue${nombre(l.montant_heures_sup) ? `, avec ${formatDH(nombre(l.montant_heures_sup))} d’heures supplémentaires` : ''}.`,
          ...(nombre(l.prime) ? [`Primes : + ${formatDH(nombre(l.prime))}.`] : []),
          `CNSS : − ${formatDH(nombre(l.retenue_cnss))} (sécurité sociale) ; AMO : − ${formatDH(nombre(l.retenue_amo))} (assurance maladie).`,
          ...(nombre(l.ir) ? [`I.R. : − ${formatDH(nombre(l.ir))} (impôt sur le revenu).`] : []),
          ...(nombre(l.retenue_dette) ? [`Dette remboursée : − ${formatDH(nombre(l.retenue_dette))}.`] : []),
          ...(nombre(l.autres_retenues) ? [`Autres retenues (avances…) : − ${formatDH(nombre(l.autres_retenues))}.`] : []),
          `Net à payer : ${formatDH(nombre(l.net_a_payer))} — ce que l’agent reçoit.`,
        ]
        return { texte: `Le bulletin de ${ag.nom_prenom}, ${moisLisible(annee, mois)}, ligne par ligne :`, lignes, montant: true, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
    }

    /* ── 114. Parmi eux ── */
    case 114: {
      const g = env.dernierGroupe
      if (!g || g.ids.length === 0) return { texte: 'Je n’ai pas de liste d’agents en mémoire : posez d’abord une question qui en donne une.' }
      let ids = g.ids
      let quoi = ''
      if (i.site) {
        const s = await leSite(env, i.site)
        if (typeof s === 'string') return { texte: s }
        const noms = await nomsAgents(ids)
        ids = ids.filter((id) => s.ids.includes(noms.get(id)?.site_id ?? ''))
        quoi = ` sur ${s.nom}`
      }
      if (i.lettre) {
        const l = await pointages(env, env.jour, env.jour, { employes: ids, lettres: [i.lettre] })
        ids = ids.filter((id) => l.some((p) => p.employee_id === id))
        quoi += ` ${LIBELLE_LETTRE[i.lettre].toLowerCase()} aujourd’hui`
      }
      const noms = await nomsAgents(ids)
      return { texte: `Parmi ${g.libelle}, ${pl(ids.length, 'agent')}${quoi} :`, tableau: { colonnes: ['Agent', 'Site'], lignes: ids.map((id) => [noms.get(id)?.nom ?? '?', noms.get(id)?.site ?? '']), ids, liste: true }, groupe: { ids, libelle: `ces ${ids.length}` } }
    }

    /* ── 115. Ce que j'ai demandé aujourd'hui ── */
    case 115: {
      const l = env.questionsDuJour
      return l.length ? { texte: `Vos ${pl(l.length, 'question')} d’aujourd’hui :`, choix: l.slice(-10).map((q) => ({ libelle: `${new Date(q.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} — ${q.texte}`, question: q.texte })) } : { texte: 'Vous ne m’avez encore rien demandé aujourd’hui.' }
    }

    /* ── 120. Le tableau de bord ── */
    case 120: {
      if (!env.admin) return { texte: 'Le tableau de bord de l’assistant est réservé aux administrateurs.' }
      const { data, error } = await supabase.rpc('assistant_tableau_de_bord', { p_company: env.companyId })
      if (error) return { texte: 'Le tableau de bord n’est pas encore en place sur la base.' }
      const d = (data ?? {}) as { genres?: Record<string, number>; questions?: Record<string, number>; actions?: number; avis_plus?: number; avis_moins?: number; signalements?: number; comptes?: number }
      // Les clés internes dites en mots : « plus:18 » → « Classements ».
      const nomGenre = (k: string) => k.startsWith('plus:') ? IDEES.find((x) => x.n === Number(k.slice(5)))?.libelle ?? k
        : ({ absents: 'Qui est absent…', tableau: 'Tableaux du mois', salaire: 'Salaires', jours: 'Jours travaillés', pointer: 'Cases posées', ouvrir: 'Ouvrir un écran', alertes: 'Alertes', resume_site: 'Résumé du site', taches: 'Tâches du jour', comparer: 'Comparaisons' } as Record<string, string>)[k] ?? k.replace(/_/g, ' ')
      const g = Object.entries(d.genres ?? {}).map(([k, v]) => [nomGenre(k), v] as [string, number]).sort((x, y) => y[1] - x[1]).slice(0, 8)
      const q = Object.entries(d.questions ?? {}).sort((x, y) => y[1] - x[1]).slice(0, 8)
      return {
        texte: `L’assistant, tous comptes : ${d.comptes ?? 0} utilisateur(s), ${d.actions ?? 0} action(s) faites, ${d.avis_plus ?? 0} 👍 / ${d.avis_moins ?? 0} 👎, ${d.signalements ?? 0} signalement(s).`,
        tableau: { colonnes: ['Questions les plus posées', 'Fois'], lignes: q.length ? q : g.map(([k, v]) => [k, v]) },
        graphique: g.map(([libelle, valeur]) => ({ libelle: libelle.length > 15 ? `${libelle.slice(0, 14)}…` : libelle, valeur })),
      }
    }

    default:
      return { texte: 'Cette idée est en place, mais je n’ai pas compris la question. Tapez « aide ».' }
  }
}

/** Le nom de ce compte, pour signer une note. */
async function moi(): Promise<string> {
  const { data } = await supabase.auth.getUser()
  const id = data.user?.id
  if (!id) return ''
  const { data: p } = await supabase.from('profiles').select('full_name, username').eq('user_id', id).maybeSingle()
  const x = (p ?? {}) as { full_name?: string | null; username?: string }
  return x.full_name || x.username || ''
}

/* ═══════ LES MESSAGES QUI ARRIVENT TOUT SEULS ═══════ */

/** Les notes, rappels et tableaux partagés reçus par ce compte, pas encore lus (85, 106, 84). Marqués lus. */
export async function recus(env: EnvPlus): Promise<ReponseP[]> {
  const { data, error } = await supabase.from('assistant_partage').select('id, genre, contenu, quand')
    .eq('company_id', env.companyId).eq('pour_user', env.userId).in('genre', ['note', 'rappel', 'partage']).is('lu_le', null)
    .order('cree_le').limit(20)
  if (error) return []
  const l = ((data ?? []) as { id: string; genre: string; contenu: { texte?: string; de?: string; tableau?: TableauP; titre?: string }; quand: string | null }[])
    .filter((x) => !x.quand || x.quand <= env.jour)
  if (l.length) void supabase.from('assistant_partage').update({ lu_le: new Date().toISOString() }).in('id', l.map((x) => x.id))
  return l.map((x) => ({
    texte: x.genre === 'partage' ? `${x.contenu.de ?? 'Un collègue'} vous a partagé : ${x.contenu.titre ?? 'un tableau'}`
      : `${x.genre === 'rappel' ? 'Rappel' : 'Note'} de ${x.contenu.de || 'un collègue'} : ${x.contenu.texte ?? ''}`,
    tableau: x.contenu.tableau,
  }))
}

/** Ce compte est-il en lecture seule (30, 53) ? */
export async function enLectureSeule(env: Pick<EnvPlus, 'companyId' | 'userId'>): Promise<boolean> {
  const { data, error } = await supabase.from('assistant_partage').select('contenu').eq('company_id', env.companyId)
    .eq('genre', 'droits').eq('pour_user', env.userId).limit(1)
  if (error) return false
  return ((data ?? []) as { contenu: { mode?: string } }[])[0]?.contenu?.mode === 'lecture'
}

/** Les trois questions du jour (108), selon ce qui se passe. */
export function questionsDuJour(jour: string, alertes: { genre: string }[], actives: Set<number>): string[] {
  const [y, m, j] = jour.split('-').map(Number)
  const dernier = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const lundi = new Date(Date.UTC(y, m - 1, j)).getUTCDay() === 1
  const q: string[] = []
  if (alertes.some((a) => a.genre === 'site_sans_pointage') && actives.has(37)) q.push('Quel superviseur n’a pas envoyé la fiche du jour ?')
  if (dernier - j <= 3 && actives.has(1)) q.push('Le mois est prêt à clôturer ?')
  if (lundi && actives.has(63)) q.push('Bilan de la semaine')
  if (alertes.some((a) => /contrat|cin/i.test(a.genre)) && actives.has(9)) q.push('Échéances du mois')
  if (actives.has(36)) q.push('Quels sites manquent d’agents aujourd’hui ?')
  if (actives.has(110)) q.push('Agenda de la semaine')
  if (actives.has(47)) q.push('Combien d’agents aujourd’hui ?')
  return [...new Set(q)].slice(0, 3)
}
