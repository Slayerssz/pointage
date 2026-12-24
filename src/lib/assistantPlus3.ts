/**
 * L'ASSISTANT — LES RÉPONSES DES 60 IDÉES DE LA LISTE 3 (BLOC 133).
 *
 * La compréhension est dans lib/assistantIdees3.ts ; ici, les lectures et
 * les actions, sur le modèle de lib/assistantPlus2.ts dont on reprend les
 * lectures communes.
 *
 * Les lectures passent par les droits du compte. Une action rend une
 * carte à confirmer : rien n'est écrit sans le clic. La paie n'est jamais
 * recalculée ici : on lit ses lignes. Le pointage ne change que par la
 * carte confirmée (certificat : M sur les jours), comme dans les idées
 * d'avant.
 */
import { supabase } from './supabase'
import { MOIS_FR, formatDateFr } from './dates'
import { formatDH } from './montants'
import { decaler, decouper, lireJour, normaliser, type Lettre } from './assistant'
import {
  AVERTISSEMENT_DROIT, CHAMPS_NOUVEL, DROIT_TRAVAIL, IDEES3, LIBELLES_CHAMPS, QUESTIONS_CLOTURE, QUIZ, ecartJours, joursOuvrables, prefixeNouvelAgent,
  type Plus3,
} from './assistantIdees3'
import {
  jourLisible, leSite, lignesPaie, nomsAgents, partageEcrire, pointages, preparerCases, sitesDeLaSociete, toutLire, unAgent, unUtilisateur, utilisateurs,
  executerCasesPubliques, type AgentP, type EnvPlus, type ReponseP,
} from './assistantPlus'
import { COLONNES_FICHE, fiches, infosSites, listeAgents, type EnvPlus2, type Fiche, type ReponseP2 } from './assistantPlus2'
import { cinRangee, nomNettoye, refusCin, refusCnss, refusRib, refusTelephone, telephoneEspace } from './verifications'

/** Une lecture refusée ou en erreur ne doit pas passer pour « aucun ». */
const lu = <T extends { error: unknown }>(r: T): T => { if (r.error) throw r.error; return r }

export type ReponseP3 = Omit<ReponseP2, 'special'> & {
  special?: ReponseP2['special'] | { genre: 'suite'; prefixe: string }
}

const TRAVAIL = ['X', 'XX', 'RT', 'X05', 'XF']
const p2 = (n: number) => String(n).padStart(2, '0')
const moisLisible = (a: number, m: number) => `${MOIS_FR[m - 1]} ${a}`
const bornes = (a: number, m: number): [string, string] => [`${a}-${p2(m)}-01`, `${a}-${p2(m)}-${p2(new Date(Date.UTC(a, m, 0)).getUTCDate())}`]
const pl = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`
const heure = (iso: string) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' })
const jourCasa = (iso: string) => new Date(iso).toLocaleDateString('fr-CA', { timeZone: 'Africa/Casablanca' })
const minutesCasa = (iso: string) => { const [h, m] = new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' }).split(':').map(Number); return h * 60 + m }
const hhmm = (min: number) => `${p2(Math.floor(min / 60))}h${p2(Math.round(min % 60))}`
const nombre = (v: unknown) => Number(v ?? 0) || 0
const virement = (m: string | null | undefined) => (m ?? '').toLowerCase().startsWith('vir')
const especes = (m: string | null | undefined) => (m ?? '').toLowerCase().startsWith('esp')
const lectureSeule: ReponseP3 = { texte: 'Ce compte est en lecture seule pour l’assistant : je peux répondre, pas agir.' }
const pasSalaires: ReponseP3 = { texte: 'Les montants sont réservés à la paie, au bureau et à l’administrateur.' }

/** Par paquets de 300 (la limite d'un « in »). */
async function parPaquets<T>(ids: string[], lire: (paquet: string[]) => PromiseLike<{ data: unknown }>): Promise<T[]> {
  const tout: T[] = []
  for (let k = 0; k < ids.length; k += 300) tout.push(...(((await lire(ids.slice(k, k + 300))).data ?? []) as T[]))
  return tout
}

/** Les fériés d'une année (calendrier de Pointage, fêtes religieuses comprises). */
async function feriesAnnee(annee: number, mois?: number[]): Promise<{ jour: string; nom: string; calendrier: string }[]> {
  const l = await Promise.all((mois ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map((m) => supabase.rpc('feries_du_mois', { p_annee: annee, p_mois: m })))
  return l.flatMap((r) => (r.data ?? []) as { jour: string; nom: string; calendrier: string }[])
}

/** Le même environnement sur une autre société (pour comparer). */
const surSociete = (env: EnvPlus, id: string): EnvPlus => ({ ...env, companyId: id })

/** Accepter / refuser : un bouton qui montre la carte de confirmation. */
function deuxBoutons(libelle: string, accepter: () => Promise<string>, refuser: () => Promise<string>) {
  return [
    { libelle: `✓ Accepter — ${libelle}`, faire: async (): Promise<ReponseP> => ({ texte: `Accepter : ${libelle} ?`, action: { genre: 'plus', libelle: `Accepter — ${libelle}`, details: [libelle], executer: accepter } }) },
    { libelle: `✗ Refuser — ${libelle}`, faire: async (): Promise<ReponseP> => ({ texte: `Refuser : ${libelle} ?`, action: { genre: 'plus', libelle: `Refuser — ${libelle}`, details: [libelle, 'Motif envoyé : « Refusée par le bureau (assistant). »'], executer: refuser } }) },
  ]
}
const fait = (e: { message: string } | null, ok: string) => (e ? `Refusé par la base : ${e.message}` : ok)
const MOTIF_REFUS = 'Refusée par le bureau (assistant).'

interface DemandeConge { id: string; employee_id: string; agent: string; site_id: string | null; site: string; date_debut: string; date_fin: string; jours: number; statut: string; demande_par: string }
interface DemandeAvance { id: string; employee_id: string; agent: string; montant: number; statut: string; demande_par: string }
interface DemandeMateriel { id: string; site_id: string; site: string; libelle: string; quantite: number; statut: string; demande_par: string; demande_le: string }

/* ═══════ LE TRAITEMENT ═══════ */

export async function traiterPlus3(i: Plus3, env: EnvPlus2): Promise<ReponseP3> {
  const annee = i.annee ?? Number(env.jour.slice(0, 4))
  const mois = i.mois ?? Number(env.jour.slice(5, 7))
  const salaires = env.peut(['paie', 'admin', 'validator'])
  const [du, au] = bornes(annee, mois)
  const finEcoulee = au < env.jour ? au : env.jour

  switch (i.n) {
    /* ── 331. Pointé sur deux sites le même jour (fiches des superviseurs) ── */
    case 331: {
      const { data: fs } = lu(await supabase.from('fiches_presence').select('id, site_id, jour').eq('company_id', env.companyId).gte('jour', du).lte('jour', finEcoulee))
      const f = (fs ?? []) as { id: string; site_id: string; jour: string }[]
      const parFiche = new Map(f.map((x) => [x.id, x]))
      const lignes = await parPaquets<{ fiche_id: string; employee_id: string | null; remplace_par_employee: string | null }>(f.map((x) => x.id),
        (p) => supabase.from('fiches_presence_lignes').select('fiche_id, employee_id, remplace_par_employee').in('fiche_id', p))
      const sites = new Map<string, Set<string>>()
      for (const l of lignes) for (const qui of [l.employee_id, l.remplace_par_employee]) {
        if (!qui) continue
        const fi = parFiche.get(l.fiche_id)!
        const k = `${qui}|${fi.jour}`
        sites.set(k, (sites.get(k) ?? new Set()).add(fi.site_id))
      }
      const doubles = [...sites.entries()].filter(([, s]) => s.size > 1)
      if (!doubles.length) return { texte: `Aucun agent porté sur deux sites le même jour en ${moisLisible(annee, mois)}.`, lignes: ['Lu sur les fiches des superviseurs : la grille n’a qu’une case par agent et par jour.'] }
      const [noms, ss] = await Promise.all([nomsAgents(doubles.map(([k]) => k.split('|')[0])), sitesDeLaSociete(env)])
      const nomSite = new Map(ss.map((s) => [s.id, s.name]))
      return { texte: `${pl(doubles.length, 'journée')} où un agent est porté sur deux sites (${moisLisible(annee, mois)}) :`,
        tableau: { colonnes: ['Agent', 'Jour', 'Sites'], lignes: doubles.map(([k, s]) => [noms.get(k.split('|')[0])?.nom ?? '', jourLisible(k.split('|')[1]), [...s].map((x) => nomSite.get(x) ?? '?').join(' + ')]), ids: doubles.map(([k]) => k.split('|')[0]), titre: 'Deux sites le même jour' },
        source: { libelle: 'Fiches des superviseurs', lien: 'fiches-superviseurs' } }
    }

    /* ── 332 / 333. Pointé après la sortie, avant l'embauche ── */
    case 332: case 333: {
      const apres = i.n === 332
      const depuis = decaler(env.jour, -365)
      const toutes = (await fiches(env, { sorties: true })).filter((x) => (apres ? x.date_sortie && x.date_sortie >= depuis : x.date_embauche && x.date_embauche > depuis))
      const res: { f: Fiche; n: number; premier: string }[] = []
      for (let k = 0; k < toutes.length; k += 300) {
        const paquet = toutes.slice(k, k + 300)
        const pts = await pointages(env, depuis, decaler(env.jour, 62), { employes: paquet.map((x) => x.id) })
        for (const f of paquet) {
          const l = pts.filter((p) => p.employee_id === f.id && p.type_garde && (apres ? p.pointed_on > f.date_sortie! : p.pointed_on < f.date_embauche!))
          if (l.length) res.push({ f, n: l.length, premier: apres ? l[0].pointed_on : l[l.length - 1].pointed_on })
        }
      }
      const quoi = apres ? 'après leur sortie' : 'avant leur embauche'
      if (!res.length) return { texte: `Aucune case remplie ${quoi} (12 derniers mois).` }
      return { ...listeAgents(`Agents pointés ${quoi}`, res.map((x) => x.f), [apres ? 'Sorti le' : 'Embauché le', 'Cases', apres ? 'Première après' : 'Dernière avant'],
        (f) => { const x = res.find((y) => y.f === f)!; return [formatDateFr((apres ? f.date_sortie : f.date_embauche)!), x.n, formatDateFr(x.premier)] }, ''),
        lignes: ['Ces cases comptent dans la paie : corrigez la date sur la fiche, ou retirez les cases dans la grille.'] }
    }

    /* ── 334. Congé au-delà du solde ── */
    case 334: {
      const [{ data, error }, { data: dem }] = await Promise.all([
        supabase.rpc('soldes_conges', { p_company: env.companyId, p_annee: annee }),
        supabase.rpc('demandes_conge_liste', { p_company: env.companyId }),
      ])
      if (error) return { texte: `Je ne peux pas lire les soldes : ${error.message}` }
      const sol = (data ?? []) as { employee_id: string; nom_prenom: string; site_nom: string | null; acquis: number; pris: number; prevus: number; reste: number }[]
      const trop = sol.filter((s) => nombre(s.pris) + nombre(s.prevus) > nombre(s.acquis))
      const attente = ((dem ?? []) as DemandeConge[]).filter((d) => d.statut === 'en_attente').map((d) => ({ d, s: sol.find((x) => x.employee_id === d.employee_id) }))
        .filter((x) => x.s && nombre(x.s.pris) + nombre(x.s.prevus) + x.d.jours > nombre(x.s.acquis))
      if (!trop.length && !attente.length) return { texte: `Aucun congé ne dépasse les jours acquis en ${annee}.` }
      return { texte: `${pl(trop.length, 'agent')} dont les congés posés dépassent les jours acquis en ${annee} :`,
        tableau: { colonnes: ['Agent', 'Site', 'Acquis', 'Pris', 'Prévus', 'Dépassement'], lignes: trop.map((s) => [s.nom_prenom, s.site_nom ?? '', nombre(s.acquis), nombre(s.pris), nombre(s.prevus), nombre(s.pris) + nombre(s.prevus) - nombre(s.acquis)]), ids: trop.map((s) => s.employee_id), titre: 'Congés au-delà du solde' },
        lignes: attente.map((x) => `Demande en attente : ${x.d.agent}, ${x.d.jours} j du ${formatDateFr(x.d.date_debut)} — dépasserait de ${nombre(x.s!.pris) + nombre(x.s!.prevus) + x.d.jours - nombre(x.s!.acquis)} j.`),
        source: { libelle: 'Suivi des congés', lien: 'conges' } }
    }

    /* ── 335. Malades longtemps ── */
    case 335: {
      const seuil = i.nombre ?? 10
      const l = await pointages(env, decaler(env.jour, -90), env.jour)
      const par = new Map<string, Map<string, string>>()
      for (const p of l) { const m = par.get(p.employee_id) ?? new Map<string, string>(); m.set(p.pointed_on, p.type_garde ?? ''); par.set(p.employee_id, m) }
      const res: { id: string; depuis: string; jours: number }[] = []
      for (const [id, m] of par) {
        const dates = [...m.keys()].sort()
        let d = dates[dates.length - 1]
        if (!d || d < decaler(env.jour, -3) || m.get(d) !== 'M') continue
        let n = 0
        while (m.get(d) === 'M') { n++; d = decaler(d, -1) }
        if (n > seuil) res.push({ id, depuis: decaler(d, 1), jours: n })
      }
      if (!res.length) return { texte: `Aucun agent en M depuis plus de ${seuil} jours d’affilée.` }
      res.sort((x, y) => y.jours - x.jours)
      const noms = await nomsAgents(res.map((x) => x.id))
      return { texte: `${pl(res.length, 'agent')} en maladie depuis plus de ${seuil} jours d’affilée :`,
        tableau: { colonnes: ['Agent', 'Site', 'Depuis le', 'Jours de M'], lignes: res.map((x) => [noms.get(x.id)?.nom ?? '', noms.get(x.id)?.site ?? '', formatDateFr(x.depuis), x.jours]), ids: res.map((x) => x.id), titre: 'Malades longtemps' },
        lignes: ['Pensez au certificat et à la déclaration CNSS au-delà de 3 jours.'] }
    }

    /* ── 336. Absences autour des fériés ── */
    case 336: {
      const feries = (await feriesAnnee(annee)).filter((f) => f.jour <= env.jour)
      if (!feries.length) return { texte: `Aucun férié passé en ${annee}.` }
      const autour = new Map<string, string>()
      for (const f of feries) { autour.set(decaler(f.jour, -1), `veille de ${f.nom}`); autour.set(decaler(f.jour, 1), `lendemain de ${f.nom}`) }
      const fj = new Set(feries.map((f) => f.jour))
      const l = (await pointages(env, `${annee}-01-01`, env.jour, { lettres: ['AJ'] })).filter((p) => autour.has(p.pointed_on) && !fj.has(p.pointed_on))
      const par = new Map<string, string[]>()
      for (const p of l) par.set(p.employee_id, [...(par.get(p.employee_id) ?? []), p.pointed_on])
      const souvent = [...par.entries()].filter(([, d]) => d.length >= 2).sort((x, y) => y[1].length - x[1].length)
      if (!souvent.length) return { texte: `Personne n’est absent (AJ) plus d’une fois autour des fériés en ${annee}.`, lignes: [`${pl(l.length, 'absence')} isolée${l.length > 1 ? 's' : ''} autour d’un férié.`] }
      const noms = await nomsAgents(souvent.map(([id]) => id))
      return { texte: `${pl(souvent.length, 'agent')} souvent absent${souvent.length > 1 ? 's' : ''} (AJ) la veille ou le lendemain d’un férié en ${annee} :`,
        tableau: { colonnes: ['Agent', 'Site', 'Fois', 'Jours'], lignes: souvent.map(([id, d]) => [noms.get(id)?.nom ?? '', noms.get(id)?.site ?? '', d.length, d.map((x) => `${jourLisible(x)} (${autour.get(x)})`).join(' · ')]), ids: souvent.map(([id]) => id), titre: 'Absences autour des fériés' } }
    }

    /* ── 337. Remplaçant sur deux sites le même jour ── */
    case 337: {
      const { data } = lu(await supabase.from('remplacant_journees').select('remplacant_id, site_id, date_jour').eq('company_id', env.companyId).gte('date_jour', du).lte('date_jour', au))
      const par = new Map<string, Set<string>>()
      for (const x of (data ?? []) as { remplacant_id: string; site_id: string | null; date_jour: string }[]) {
        const k = `${x.remplacant_id}|${x.date_jour}`
        par.set(k, (par.get(k) ?? new Set()).add(x.site_id ?? '?'))
      }
      const doubles = [...par.entries()].filter(([, s]) => s.size > 1)
      if (!doubles.length) return { texte: `Aucun remplaçant posé à deux endroits le même jour en ${moisLisible(annee, mois)}.` }
      const [{ data: rs }, ss] = await Promise.all([supabase.from('remplacants').select('id, nom_prenom').in('id', doubles.map(([k]) => k.split('|')[0])), sitesDeLaSociete(env)])
      const nom = new Map(((rs ?? []) as { id: string; nom_prenom: string }[]).map((x) => [x.id, x.nom_prenom]))
      const nomSite = new Map(ss.map((s) => [s.id, s.name]))
      return { texte: `${pl(doubles.length, 'journée')} où un remplaçant est posé sur deux sites :`,
        tableau: { colonnes: ['Remplaçant', 'Jour', 'Sites'], lignes: doubles.map(([k, s]) => [nom.get(k.split('|')[0]) ?? '', jourLisible(k.split('|')[1]), [...s].map((x) => nomSite.get(x) ?? '?').join(' + ')]), titre: 'Remplaçant sur deux sites' },
        source: { libelle: 'Remplaçants', lien: 'remplacants' } }
    }

    /* ── 338. Avance plus grande que le net ── */
    case 338: {
      if (!salaires) return pasSalaires
      const { data } = lu(await supabase.rpc('demandes_avance_liste', { p_company: env.companyId }))
      const att = ((data ?? []) as DemandeAvance[]).filter((d) => d.statut === 'en_attente')
      if (!att.length) return { texte: 'Aucune demande d’avance en attente.' }
      const [ce, avant] = await Promise.all([lignesPaie(env, annee, mois), lignesPaie(env, mois === 1 ? annee - 1 : annee, mois === 1 ? 12 : mois - 1)])
      const net = (id: string) => ce.find((l) => l.employee_id === id)?.net_a_payer ?? avant.find((l) => l.employee_id === id)?.net_a_payer
      const lignes = att.map((d) => ({ d, n: net(d.employee_id) }))
      const trop = lignes.filter((x) => x.n != null && nombre(x.d.montant) > nombre(x.n))
      return { texte: trop.length ? `${pl(trop.length, 'demande')} d’avance plus grande${trop.length > 1 ? 's' : ''} que le net :` : `Aucune avance en attente ne dépasse le net (${pl(att.length, 'demande')} regardée${att.length > 1 ? 's' : ''}).`,
        tableau: { colonnes: ['Agent', 'Avance', 'Net (dernière ligne)', 'Écart'], lignes: lignes.map((x) => [x.d.agent, formatDH(nombre(x.d.montant)), x.n == null ? 'pas de ligne' : formatDH(nombre(x.n)), x.n == null ? '' : formatDH(nombre(x.d.montant) - nombre(x.n))]), ids: lignes.map((x) => x.d.employee_id), titre: 'Avances en attente' },
        montant: true, source: { libelle: 'Demandes', lien: 'demandes' } }
    }

    /* ── 339. Pointé mais sans paie ── */
    case 339: {
      const lp = await lignesPaie(env, annee, mois)
      if (!lp.length) return { texte: `La paie de ${moisLisible(annee, mois)} n’est pas encore calculée : la question aura un sens après le calcul.` }
      const payes = new Set(lp.map((l) => l.employee_id))
      const pts = await pointages(env, du, finEcoulee, { lettres: TRAVAIL })
      const par = new Map<string, number>()
      for (const p of pts) if (!payes.has(p.employee_id)) par.set(p.employee_id, (par.get(p.employee_id) ?? 0) + 1)
      if (!par.size) return { texte: `Tous les agents qui ont travaillé en ${moisLisible(annee, mois)} ont une ligne de paie.` }
      const noms = await nomsAgents([...par.keys()])
      return { texte: `${pl(par.size, 'agent')} pointé${par.size > 1 ? 's' : ''} en ${moisLisible(annee, mois)} sans ligne de paie :`,
        tableau: { colonnes: ['Agent', 'Site', 'Jours travaillés'], lignes: [...par.entries()].map(([id, n]) => [noms.get(id)?.nom ?? '', noms.get(id)?.site ?? '', n]), ids: [...par.keys()], titre: 'Pointés sans paie' },
        lignes: ['Recalculez la paie du mois (La Paie) : je ne la calcule pas moi-même.'], source: { libelle: 'La Paie', lien: `paie?m=${annee}-${p2(mois)}` } }
    }

    /* ── 340. Total du virement ── */
    case 340: {
      if (!salaires) return pasSalaires
      const lp = (await lignesPaie(env, annee, mois)) as (Awaited<ReturnType<typeof lignesPaie>>[number] & { mode_reglement?: string | null; rib?: string | null })[]
      const vir = lp.filter((l) => virement(l.mode_reglement))
      if (!vir.length) return { texte: `Aucun agent payé par virement en ${moisLisible(annee, mois)}${lp.length ? '' : ' (paie pas encore calculée)'}.` }
      const avec = vir.filter((l) => String(l.rib ?? '').trim() !== '')
      const sans = vir.filter((l) => !avec.includes(l))
      const somme = (x: typeof vir) => x.reduce((t, l) => t + nombre(l.net_a_payer), 0)
      return { texte: `Virement de ${moisLisible(annee, mois)} : ${formatDH(somme(vir))} de net pour ${pl(vir.length, 'agent')}.`,
        lignes: [`Dans l’ordre de virement (avec R.I.B.) : ${formatDH(somme(avec))} — ${pl(avec.length, 'agent')}.`,
          sans.length ? `Hors de l’ordre (R.I.B. manquant) : ${formatDH(somme(sans))} — ${sans.map((l) => l.nom_prenom).slice(0, 12).join(', ')}.` : 'Tous les virements ont un R.I.B. : le total de l’ordre doit être égal au net des virements.',
          'L’ordre imprimé depuis La Paie part des mêmes lignes : un écart avec ce total vient d’un R.I.B. manquant ou d’un filtre de site.'],
        montant: true, source: { libelle: 'La Paie', lien: `paie?m=${annee}-${p2(mois)}&reg=Virement` } }
    }

    /* ── 341. Espèces sans reçu ── */
    case 341: {
      const [lp, imp] = await Promise.all([lignesPaie(env, annee, mois),
        supabase.from('assistant_partage').select('contenu').eq('company_id', env.companyId).eq('genre', 'impression').gte('cree_le', `${du}T00:00:00`)])
      const esp = (lp as (typeof lp[number] & { mode_reglement?: string | null })[]).filter((l) => especes(l.mode_reglement))
      if (!esp.length) return { texte: `Aucun agent payé en espèces en ${moisLisible(annee, mois)}${lp.length ? '' : ' (paie pas encore calculée)'}.` }
      const imprimes = new Set<string>()
      for (const x of (imp.data ?? []) as { contenu: { quoi?: string; annee?: number; mois?: number; employes?: string[] } }[]) {
        if (x.contenu.quoi === 'recus_especes' && x.contenu.annee === annee && x.contenu.mois === mois) for (const id of x.contenu.employes ?? []) imprimes.add(id)
      }
      const sans = esp.filter((l) => !imprimes.has(l.employee_id))
      const note = 'Les reçus imprimés sont enregistrés à partir de cette version : avant, Pointage n’en gardait pas trace.'
      if (!sans.length) return { texte: `Les ${pl(esp.length, 'agent')} payés en espèces en ${moisLisible(annee, mois)} ont leur reçu imprimé.`, lignes: [note] }
      return { texte: `${pl(sans.length, 'agent')} payé${sans.length > 1 ? 's' : ''} en espèces sans reçu imprimé (${moisLisible(annee, mois)}) :`,
        tableau: { colonnes: ['Agent', 'Site'], lignes: sans.map((l) => [l.nom_prenom, l.site_nom ?? '']), ids: sans.map((l) => l.employee_id), titre: 'Espèces sans reçu' },
        lignes: [note], choix: [{ libelle: 'Préparer les reçus', question: `Prépare les reçus d’espèces de ${MOIS_FR[mois - 1]}` }] }
    }

    /* ── 342. Les reçus en une phrase ── */
    case 342: {
      if (!salaires) return pasSalaires
      const lien = `paie?m=${annee}-${p2(mois)}&reg=${encodeURIComponent('Espèces')}`
      const esp = (await lignesPaie(env, annee, mois) as { mode_reglement?: string | null; net_a_payer: number }[]).filter((l) => especes(l.mode_reglement))
      env.aller(lien)
      return { texte: `J’ouvre La Paie de ${moisLisible(annee, mois)} filtrée sur les espèces (${pl(esp.length, 'agent')}${esp.length ? `, ${formatDH(esp.reduce((t, l) => t + nombre(l.net_a_payer), 0))}` : ''}) : touchez « Imprimer » pour les reçus.`,
        montant: true, source: { libelle: 'La Paie', lien } }
    }

    /* ── 343. Payés sans bulletin ── */
    case 343: {
      const { data: per } = lu(await supabase.from('periodes_paie').select('id').eq('company_id', env.companyId).eq('annee', annee).eq('mois', mois).maybeSingle())
      if (!per) return { texte: `${moisLisible(annee, mois)} n’est pas encore ouvert dans La Paie.` }
      const pid = (per as { id: string }).id
      const [pa, bu, lp] = await Promise.all([
        supabase.from('paiements_agents').select('employee_id').eq('periode_id', pid).eq('paye', true),
        supabase.from('bulletins_emis').select('employee_id').eq('periode_id', pid),
        lignesPaie(env, annee, mois),
      ])
      const coches = ((pa.data ?? []) as { employee_id: string }[]).map((x) => x.employee_id)
      const avec = new Set(((bu.data ?? []) as { employee_id: string }[]).map((x) => x.employee_id))
      const base = coches.length ? coches : lp.filter((l) => nombre(l.net_a_payer) > 0).map((l) => l.employee_id)
      const sans = base.filter((id) => !avec.has(id))
      const de = coches.length ? 'cochés payés' : 'avec une ligne de paie (aucun paiement coché encore)'
      if (!sans.length) return { texte: base.length ? `Tous les agents ${de} en ${moisLisible(annee, mois)} ont leur bulletin.` : `Aucun agent payé en ${moisLisible(annee, mois)}.` }
      const noms = await nomsAgents(sans)
      return { texte: `${pl(sans.length, 'agent')} ${de} sans bulletin établi (${moisLisible(annee, mois)}) :`,
        tableau: { colonnes: ['Agent', 'Site'], lignes: sans.map((id) => [noms.get(id)?.nom ?? '', noms.get(id)?.site ?? '']), ids: sans, titre: 'Payés sans bulletin' },
        source: { libelle: 'Les bulletins', lien: 'bulletins' } }
    }

    /* ── 344. Le dossier de l'agent en PDF ── */
    case 344: return unAgent(env, i.agent, async (ag) => ({
      texte: `Dossier de ${ag.nom_prenom} : fiche, contrats${salaires ? ' et 3 derniers bulletins' : ''} en un PDF, pour l’usage interne. Les pièces scannées restent sur la fiche.`,
      agentLien: { id: ag.id, nom: ag.nom_prenom },
      choix: [{ libelle: '📄 Télécharger le dossier (PDF)', faire: () => dossierPdf(ag, salaires) }],
    }))

    /* ── 345. L'avertissement préparé ── */
    case 345: return unAgent(env, i.agent, async (ag) => {
      const { documentRhDe } = await import('./documentsRh')
      const d = documentRhDe(i.quoi ?? 'avert_absence')
      const lien = `documents?doc=${i.quoi ?? 'avert_absence'}&agent=${ag.id}`
      env.aller(lien)
      return { texte: `J’ouvre « ${d?.libelle ?? 'le document RH'} » rempli pour ${ag.nom_prenom} : vérifiez la date et les faits, puis imprimez.`, source: { libelle: 'Documents RH', lien }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })

    /* ── 346. La sortie préparée ── */
    case 346: return unAgent(env, i.agent, async (ag) => {
      const date = i.date ?? au
      const lien = `sortie?vue=sorties&agent=${ag.id}&date=${date}`
      env.aller(lien)
      return { texte: `J’ouvre la sortie de ${ag.nom_prenom} au ${formatDateFr(date)} : vérifiez le montant et le mode, puis « Enregistrer ». Rien n’est enregistré avant.`, source: { libelle: 'Sortie', lien }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })

    /* ── 347. Tenues non rendues ── */
    case 347: {
      const [{ data, error }, sortis, { data: ctl }] = await Promise.all([
        supabase.rpc('tenues_detenues', { p_company: env.companyId }),
        fiches(env, { sorties: true }),
        supabase.from('sorties_controles').select('employee_id, habits_rendus'),
      ])
      if (error) return { texte: `Je ne peux pas lire les tenues : ${error.message}` }
      const partis = new Map(sortis.filter((f) => f.date_sortie && f.date_sortie <= env.jour).map((f) => [f.id, f]))
      const rendus = new Set(((ctl ?? []) as { employee_id: string; habits_rendus: boolean }[]).filter((x) => x.habits_rendus).map((x) => x.employee_id))
      const par = new Map<string, string[]>()
      for (const t of (data ?? []) as { employee_id: string; article: string; taille: string | null; quantite: number }[]) {
        if (!partis.has(t.employee_id)) continue
        par.set(t.employee_id, [...(par.get(t.employee_id) ?? []), `${t.quantite} × ${t.article}${t.taille ? ` (${t.taille})` : ''}`])
      }
      if (!par.size) return { texte: 'Aucun agent sorti ne détient encore de tenue d’après le stock.' }
      const l = [...par.keys()].map((id) => partis.get(id)!)
      return listeAgents('Agents sortis qui n’ont pas rendu leur tenue', l, ['Sorti le', 'Détient encore', 'Case « habits rapportés »'],
        (f) => [formatDateFr(f.date_sortie!), par.get(f.id)!.join(', '), rendus.has(f.id) ? 'cochée (stock à corriger)' : 'non'], '')
    }

    /* ── 348. Demandes de matériel par site ── */
    case 348: {
      const { data, error } = await supabase.rpc('demandes_materiel_liste', { p_company: env.companyId })
      if (error) return { texte: `Je ne peux pas lire les demandes : ${error.message}` }
      const l = ((data ?? []) as DemandeMateriel[]).filter((d) => d.demande_le.slice(0, 10) >= du && d.demande_le.slice(0, 10) <= au)
      if (!l.length) return { texte: `Aucune demande de tenue ou de matériel en ${moisLisible(annee, mois)}.` }
      const par = new Map<string, DemandeMateriel[]>()
      for (const d of l) par.set(d.site, [...(par.get(d.site) ?? []), d])
      return { texte: `${pl(l.length, 'demande')} de tenue ou de matériel en ${moisLisible(annee, mois)}, sur ${pl(par.size, 'site')} :`,
        tableau: { colonnes: ['Site', 'Demandes', 'Articles', 'En attente'], lignes: [...par.entries()].map(([s, d]) => [s, d.length, d.map((x) => `${x.quantite} × ${x.libelle}`).join(', '), d.filter((x) => x.statut === 'en_attente').length]), titre: 'Matériel par site' },
        source: { libelle: 'Tenues', lien: 'tenues' } }
    }

    /* ── 349. Les demandes à trancher ── */
    case 349: {
      if (!env.peutAgir) return lectureSeule
      const [c, av, ma] = await Promise.all([
        supabase.rpc('demandes_conge_liste', { p_company: env.companyId }), supabase.rpc('demandes_avance_liste', { p_company: env.companyId }),
        supabase.rpc('demandes_materiel_liste', { p_company: env.companyId })])
      const conges = ((c.data ?? []) as DemandeConge[]).filter((d) => d.statut === 'en_attente')
      const avances = salaires ? ((av.data ?? []) as DemandeAvance[]).filter((d) => d.statut === 'en_attente') : []
      const materiel = ((ma.data ?? []) as DemandeMateriel[]).filter((d) => d.statut === 'en_attente')
      const total = conges.length + avances.length + materiel.length
      if (!total) return { texte: 'Aucune demande en attente.', lignes: ['Les départs signalés par les superviseurs se tranchent dans Sortie > Demandes des superviseurs.'] }
      const choix = [
        ...conges.slice(0, 6).flatMap((d) => deuxBoutons(`congé de ${d.agent} du ${formatDateFr(d.date_debut)} au ${formatDateFr(d.date_fin)}`,
          async () => fait((await supabase.rpc('decider_demande_conge', { p_id: d.id, p_approuver: true, p_motif: null })).error, 'Congé accepté.'),
          async () => fait((await supabase.rpc('decider_demande_conge', { p_id: d.id, p_approuver: false, p_motif: MOTIF_REFUS })).error, 'Congé refusé.'))),
        ...avances.slice(0, 6).flatMap((d) => deuxBoutons(`avance de ${formatDH(nombre(d.montant))} pour ${d.agent}`,
          async () => fait((await supabase.rpc('decider_demande_avance', { p_id: d.id, p_approuver: true, p_motif: null })).error, 'Avance acceptée.'),
          async () => fait((await supabase.rpc('decider_demande_avance', { p_id: d.id, p_approuver: false, p_motif: MOTIF_REFUS })).error, 'Avance refusée.'))),
        ...materiel.slice(0, 6).flatMap((d) => deuxBoutons(`${d.quantite} × ${d.libelle} pour ${d.site}`,
          async () => fait((await supabase.rpc('decider_demande_materiel', { p_id: d.id, p_statut: 'acceptee', p_motif: null })).error, 'Demande de matériel acceptée.'),
          async () => fait((await supabase.rpc('decider_demande_materiel', { p_id: d.id, p_statut: 'refusee', p_motif: MOTIF_REFUS })).error, 'Demande de matériel refusée.'))),
      ]
      return { texte: `${pl(total, 'demande')} en attente : ${conges.length} congé(s), ${avances.length} avance(s), ${materiel.length} matériel. Chaque bouton montre d’abord la carte à confirmer.`,
        lignes: total > 18 ? ['Les 6 premières de chaque sorte sont ici ; les autres dans Demandes.'] : undefined,
        choix, montant: avances.length > 0, source: { libelle: 'Demandes', lien: 'demandes' } }
    }

    /* ── 350. L'avis sur une demande de congé ── */
    case 350: return unAgent(env, i.agent, async (ag) => {
      const { data } = lu(await supabase.rpc('demandes_conge_liste', { p_company: env.companyId }))
      const d = ((data ?? []) as DemandeConge[]).find((x) => x.employee_id === ag.id && x.statut === 'en_attente')
      if (!d) return { texte: `${ag.nom_prenom} n’a pas de demande de congé en attente.`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      const [{ data: sol }, pts] = await Promise.all([
        supabase.rpc('soldes_conges', { p_company: env.companyId, p_annee: Number(d.date_debut.slice(0, 4)) }),
        ag.site_id ? pointages(env, d.date_debut, d.date_fin, { sites: [ag.site_id], lettres: ['C', 'M', 'AJ'] }) : Promise.resolve([]),
      ])
      const s = ((sol ?? []) as { employee_id: string; acquis: number; pris: number; prevus: number }[]).find((x) => x.employee_id === ag.id)
      const reste = s ? nombre(s.acquis) - nombre(s.pris) - nombre(s.prevus) : null
      const absents = [...new Set(pts.filter((p) => p.employee_id !== ag.id).map((p) => p.employee_id))]
      const autres = ((data ?? []) as DemandeConge[]).filter((x) => x.employee_id !== ag.id && x.statut === 'approuvee' && x.site_id === ag.site_id && x.date_debut <= d.date_fin && x.date_fin >= d.date_debut)
      const noms = await nomsAgents(absents)
      const lignes = [
        reste == null ? 'Solde : non lu.' : `Solde : ${reste} j restant (acquis ${nombre(s!.acquis)}, pris ${nombre(s!.pris)}, prévus ${nombre(s!.prevus)}) — ${reste >= d.jours ? 'suffisant' : `dépasse de ${d.jours - reste} j`}.`,
        absents.length || autres.length ? `Déjà absents ces jours-là à ${ag.site?.name ?? 'son site'} : ${[...absents.map((id) => noms.get(id)?.nom ?? ''), ...autres.map((x) => `${x.agent} (congé accordé)`)].join(', ')}.` : `Personne d’autre n’est absent ces jours-là à ${ag.site?.name ?? 'son site'}.`,
      ]
      return { texte: `Demande de ${ag.nom_prenom} : congé du ${formatDateFr(d.date_debut)} au ${formatDateFr(d.date_fin)} (${pl(d.jours, 'jour')}).`, lignes, agentLien: { id: ag.id, nom: ag.nom_prenom },
        choix: env.peutAgir ? deuxBoutons(`congé de ${ag.nom_prenom}`,
          async () => fait((await supabase.rpc('decider_demande_conge', { p_id: d.id, p_approuver: true, p_motif: null })).error, 'Congé accepté.'),
          async () => fait((await supabase.rpc('decider_demande_conge', { p_id: d.id, p_approuver: false, p_motif: MOTIF_REFUS })).error, 'Congé refusé.')) : undefined }
    })

    /* ── 351. Le motif de renvoi rédigé ── */
    case 351: {
      if (!env.peutAgir) return lectureSeule
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const jour = i.date ?? env.jour
      const { data: fs } = lu(await supabase.from('fiches_presence').select('id, site_id, statut').in('site_id', s.ids).eq('jour', jour))
      const f = ((fs ?? []) as { id: string; site_id: string; statut: string }[]).find((x) => ['soumise', 'verifiee'].includes(x.statut))
      if (!f) return { texte: `Aucune fiche envoyée à ${s.nom} le ${jourLisible(jour)} : rien à renvoyer.` }
      const [{ data: ls }, ags] = await Promise.all([
        supabase.from('fiches_presence_lignes').select('employee_id, type_garde').eq('fiche_id', f.id),
        fiches(env, { sites: [f.site_id] }),
      ])
      const lignes = (ls ?? []) as { employee_id: string | null; type_garde: string | null }[]
      const sur = new Set(lignes.map((l) => l.employee_id).filter(Boolean))
      const noms = new Map(ags.map((x) => [x.id, x.nom_prenom]))
      const vides = lignes.filter((l) => l.employee_id && !l.type_garde).map((l) => noms.get(l.employee_id!) ?? 'un agent')
      const absents = ags.filter((x) => !sur.has(x.id) && (!x.date_embauche || x.date_embauche <= jour)).map((x) => x.nom_prenom)
      const points = [vides.length ? `${pl(vides.length, 'agent')} sans lettre (${vides.slice(0, 8).join(', ')})` : '', absents.length ? `${pl(absents.length, 'agent')} du site absent${absents.length > 1 ? 's' : ''} de la fiche (${absents.slice(0, 8).join(', ')})` : ''].filter(Boolean)
      if (!points.length && !i.texte) return { texte: `La fiche de ${s.nom} du ${jourLisible(jour)} est complète : je ne vois pas de motif. Écrivez-le : « renvoie la fiche de ${s.nom} : … ».` }
      const motif = i.texte ?? `Fiche du ${jourLisible(jour)} à compléter : ${points.join(' ; ')}. Merci de corriger puis de la renvoyer.`
      return { texte: `Renvoyer la fiche de ${s.nom} du ${jourLisible(jour)} au superviseur, avec ce motif :`, lignes: [`« ${motif} »`],
        action: { genre: 'plus', libelle: `Renvoyer la fiche de ${s.nom}`, details: [`Motif : ${motif}`], executer: async () => fait((await supabase.rpc('fiche_retourner', { p_fiche: f.id, p_motif: motif })).error, 'Fiche renvoyée au superviseur avec le motif.') } }
    }

    /* ── 352. Fiches renvoyées pas corrigées ── */
    case 352: {
      const { data } = lu(await supabase.from('fiches_presence').select('site_id, jour, motif_retour, soumise_par').eq('company_id', env.companyId).eq('statut', 'retournee').order('jour'))
      const l = (data ?? []) as { site_id: string; jour: string; motif_retour: string | null; soumise_par: string | null }[]
      if (!l.length) return { texte: 'Aucune fiche renvoyée en attente de correction.' }
      const [ss, us] = await Promise.all([sitesDeLaSociete(env), utilisateurs()])
      const nomSite = new Map(ss.map((s) => [s.id, s.name]))
      const nomU = (id: string | null) => us.find((u) => u.user_id === id)?.full_name || us.find((u) => u.user_id === id)?.username || '—'
      return { texte: `${pl(l.length, 'fiche renvoyée', 'fiches renvoyées')} qui ne sont pas revenues :`,
        tableau: { colonnes: ['Site', 'Jour', 'Superviseur', 'Motif'], lignes: l.map((x) => [nomSite.get(x.site_id) ?? '', jourLisible(x.jour), nomU(x.soumise_par), x.motif_retour ?? '']), titre: 'Fiches renvoyées' },
        source: { libelle: 'Fiches des superviseurs', lien: 'fiches-superviseurs' } }
    }

    /* ── 353. Heure d'envoi par superviseur ── */
    case 353: {
      const { data } = lu(await supabase.from('fiches_presence').select('jour, soumise_par, soumise_le').eq('company_id', env.companyId).gte('jour', decaler(env.jour, -30)).not('soumise_le', 'is', null))
      const l = (data ?? []) as { jour: string; soumise_par: string | null; soumise_le: string }[]
      if (!l.length) return { texte: 'Aucune fiche envoyée ces 30 derniers jours.' }
      const par = new Map<string, number[]>()
      for (const x of l) if (x.soumise_par && jourCasa(x.soumise_le) === x.jour) par.set(x.soumise_par, [...(par.get(x.soumise_par) ?? []), minutesCasa(x.soumise_le)])
      const tard = new Map<string, number>()
      for (const x of l) if (x.soumise_par && jourCasa(x.soumise_le) > x.jour) tard.set(x.soumise_par, (tard.get(x.soumise_par) ?? 0) + 1)
      const us = await utilisateurs()
      const nomU = (id: string) => us.find((u) => u.user_id === id)?.full_name || us.find((u) => u.user_id === id)?.username || '—'
      const ids = [...new Set([...par.keys(), ...tard.keys()])]
      const moy = (id: string) => { const m = par.get(id) ?? []; return m.length ? m.reduce((t, x) => t + x, 0) / m.length : Infinity }
      ids.sort((x, y) => moy(x) - moy(y))
      return { texte: 'Heure moyenne d’envoi de la fiche, par superviseur (30 derniers jours) :',
        tableau: { colonnes: ['Superviseur', 'Fiches', 'Heure moyenne', 'La plus tardive', 'Envoyées le lendemain ou après'], lignes: ids.map((id) => { const m = par.get(id) ?? []; return [nomU(id), m.length + (tard.get(id) ?? 0), m.length ? hhmm(moy(id)) : '—', m.length ? hhmm(Math.max(...m)) : '—', tard.get(id) ?? 0] }), titre: 'Heure d’envoi' } }
    }

    /* ── 354. Pointages loin du site ── */
    case 354: {
      const d1 = i.du ?? decaler(env.jour, -6), d2 = i.au ?? env.jour
      const { data } = lu(await supabase.from('positions_pointage').select('site_id, jour, user_id, distance_m, loin').eq('company_id', env.companyId).gte('jour', d1).lte('jour', d2))
      const l = (data ?? []) as { site_id: string; jour: string; user_id: string | null; distance_m: number | null; loin: boolean }[]
      if (!l.length) return { texte: `Aucune position enregistrée du ${formatDateFr(d1)} au ${formatDateFr(d2)}.`, lignes: ['La position n’est notée que si l’option « position au pointage » est allumée pour les superviseurs.'] }
      const loin = l.filter((x) => x.loin)
      if (!loin.length) return { texte: `Toutes les fiches du ${formatDateFr(d1)} au ${formatDateFr(d2)} ont été faites près du site (${pl(l.length, 'position')}).` }
      const [ss, us] = await Promise.all([sitesDeLaSociete(env), utilisateurs()])
      const nomSite = new Map(ss.map((s) => [s.id, s.name]))
      return { texte: `${pl(loin.length, 'pointage')} fait${loin.length > 1 ? 's' : ''} loin du site du ${formatDateFr(d1)} au ${formatDateFr(d2)} :`,
        tableau: { colonnes: ['Site', 'Jour', 'Distance', 'Par'], lignes: loin.map((x) => [nomSite.get(x.site_id) ?? '', jourLisible(x.jour), x.distance_m != null ? `${Math.round(nombre(x.distance_m))} m` : '—', us.find((u) => u.user_id === x.user_id)?.full_name || us.find((u) => u.user_id === x.user_id)?.username || '—']), titre: 'Loin du site' } }
    }

    /* ── 355. Fiches arrivées en retard ── */
    case 355: {
      const { data } = lu(await supabase.from('fiches_presence').select('site_id, jour, soumise_le').eq('company_id', env.companyId).gte('jour', decaler(env.jour, -7)).not('soumise_le', 'is', null))
      const l = ((data ?? []) as { site_id: string; jour: string; soumise_le: string }[]).filter((x) => jourCasa(x.soumise_le) > x.jour)
      const note = 'Pointage ne note pas si la fiche était hors ligne : je montre celles envoyées après la fin de leur journée.'
      if (!l.length) return { texte: 'Aucune fiche des 7 derniers jours n’est arrivée après la fin de sa journée.', lignes: [note] }
      const nomSite = new Map((await sitesDeLaSociete(env)).map((s) => [s.id, s.name]))
      const retard = (x: { jour: string; soumise_le: string }) => Math.round((new Date(x.soumise_le).getTime() - new Date(`${decaler(x.jour, 1)}T00:00:00+01:00`).getTime()) / 3600000)
      return { texte: `${pl(l.length, 'fiche')} arrivée${l.length > 1 ? 's' : ''} après la fin de sa journée (7 derniers jours) :`,
        tableau: { colonnes: ['Site', 'Jour', 'Arrivée', 'Retard'], lignes: l.map((x) => [nomSite.get(x.site_id) ?? '', jourLisible(x.jour), heure(x.soumise_le), `${Math.max(0, retard(x))} h`]), titre: 'Fiches en retard' }, lignes: [note] }
    }

    /* ── 356. Le planning de la semaine prochaine ── */
    case 356: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const ags = await fiches(env, { sites: s.ids })
      if (!ags.length) return { texte: `Aucun agent à ${s.nom}.` }
      const { data } = lu(await supabase.from('automatisations_agents').select('employee_id, actif, automatisation:automatisations(nom, jours_repos, lettre_travail, lettre_repos, actif)').in('employee_id', ags.map((x) => x.id)))
      const auto = new Map(((data ?? []) as unknown as { employee_id: string; actif: boolean; automatisation: { jours_repos: number[]; lettre_travail: string; lettre_repos: string; actif: boolean } | null }[])
        .filter((x) => x.actif && x.automatisation?.actif).map((x) => [x.employee_id, x.automatisation!]))
      const jours: string[] = []
      for (let d = i.du!; d <= i.au!; d = decaler(d, 1)) jours.push(d)
      const iso = (d: string) => ((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) + 1
      const lignes = ags.map((x) => { const a0 = auto.get(x.id); return [x.nom_prenom, ...jours.map((d) => (a0 ? (a0.jours_repos.includes(iso(d)) ? a0.lettre_repos : a0.lettre_travail) : '—'))] })
      return { texte: `Planning de ${s.nom} du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)}, d’après l’automatisation (${auto.size} agent(s) automatisé(s) sur ${ags.length}) :`,
        tableau: { colonnes: ['Agent', ...jours.map((d) => `${jourLisible(d).slice(0, 3)} ${d.slice(8)}`)], lignes, ids: ags.map((x) => x.id), titre: `Planning ${s.nom}` },
        lignes: ['« — » : pas d’automatisation, la case sera posée à la main. Les congés et fériés à venir ne sont pas comptés ici.'] }
    }

    /* ── 357. Automatisation à revoir ── */
    case 357: {
      const ags = await fiches(env)
      const auto = await parPaquets<{ employee_id: string; depuis: string }>(ags.map((x) => x.id),
        (p) => supabase.from('automatisations_agents').select('employee_id, depuis').in('employee_id', p).eq('actif', true).lte('depuis', decaler(env.jour, -30)))
      if (!auto.length) return { texte: 'Aucun agent automatisé depuis plus de 30 jours.' }
      const pts = await parPaquets<{ employee_id: string; origine: string | null }>(auto.map((x) => x.employee_id),
        (p) => supabase.from('pointages').select('employee_id, origine').in('employee_id', p).gte('pointed_on', decaler(env.jour, -30)).lte('pointed_on', env.jour))
      const main = new Set(pts.filter((p) => p.origine !== 'auto').map((p) => p.employee_id))
      const nAuto = (id: string) => pts.filter((p) => p.employee_id === id && p.origine === 'auto').length
      const l = auto.filter((x) => !main.has(x.employee_id) && nAuto(x.employee_id) > 0)
      if (!l.length) return { texte: 'Chaque agent automatisé a au moins une case touchée à la main ces 30 derniers jours.' }
      const parId = new Map(ags.map((f) => [f.id, f]))
      return listeAgents('Agents automatisés sans aucune case touchée à la main depuis 30 jours', l.map((x) => parId.get(x.employee_id)!).filter(Boolean), ['Automatisé depuis', 'Cases automatiques (30 j)'],
        (f) => [formatDateFr(l.find((x) => x.employee_id === f.id)!.depuis), nAuto(f.id)], '')
    }

    /* ── 358. Couper l'automatisation ── */
    case 358: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        const { data } = lu(await supabase.from('automatisations_agents').select('actif, automatisation:automatisations(nom)').eq('employee_id', ag.id).maybeSingle())
        const x = data as unknown as { actif: boolean; automatisation: { nom: string } | null } | null
        if (!x?.actif) return { texte: `${ag.nom_prenom} n’a pas d’automatisation en marche.`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
        return { texte: `Arrêter l’automatisation « ${x.automatisation?.nom ?? ''} » de ${ag.nom_prenom} ? Les cases déjà posées restent ; les jours suivants se poseront à la main.`,
          action: { genre: 'plus', libelle: `Arrêter l’automatisation de ${ag.nom_prenom}`, details: [`${ag.nom_prenom} : automatisation « ${x.automatisation?.nom ?? ''} » → arrêtée`],
            executer: async () => fait((await supabase.rpc('arreter_automatisation_agent', { p_employee: ag.id })).error, `Automatisation de ${ag.nom_prenom} arrêtée.`) } }
      })
    }

    /* ── 359. Les fériés d'une année ── */
    case 359: {
      const l = await feriesAnnee(annee)
      if (!l.length) return { texte: `Aucun férié connu pour ${annee}.` }
      return { texte: `${pl(l.length, 'jour férié', 'jours fériés')} en ${annee} :`,
        tableau: { colonnes: ['Date', 'Fête'], lignes: l.map((f) => [`${jourLisible(f.jour)}/${annee}`, `${f.nom}${f.calendrier === 'hijri' ? ' *' : ''}`]), titre: `Fériés ${annee}` },
        lignes: l.some((f) => f.calendrier === 'hijri') ? ['* Fête religieuse : date calculée, à confirmer à l’annonce officielle.'] : undefined, source: { libelle: 'Jours fériés', lien: 'feries' } }
    }

    /* ── 360. Le nouvel agent, une question à la fois ── */
    case 360: {
      if (!env.peutAgir) return lectureSeule
      if (i.quoi === 'annule') return { texte: 'Ajout annulé : rien n’a été créé.' }
      const ch = { ...(i.champs ?? {}) }
      if (ch.site) ch.site = ch.site.replace(/^site\s+/i, '')
      if (ch.cin && refusCin(ch.cin)) { const e = refusCin(ch.cin); delete ch.cin; return { texte: `C.I.N. refusée : ${e} Retapez-la (ou « rien »).`, special: { genre: 'suite', prefixe: prefixeNouvelAgent(ch) } } }
      if (ch.telephone && refusTelephone(ch.telephone)) { const e = refusTelephone(ch.telephone); delete ch.telephone; return { texte: `Téléphone refusé : ${e} Retapez-le (ou « rien »).`, special: { genre: 'suite', prefixe: prefixeNouvelAgent(ch) } } }
      let site: { ids: string[]; nom: string } | null = null
      if (ch.site) {
        const s = await leSite(env, ch.site)
        if (typeof s === 'string') { delete ch.site; return { texte: `${s} Retapez le site.`, special: { genre: 'suite', prefixe: prefixeNouvelAgent(ch) } } }
        site = s
      }
      let embauche: string | null = null
      if (ch.embauche != null) {
        embauche = ch.embauche ? lireJour(decouper(ch.embauche, { darija: true }), env.jour, true).date : env.jour
        if (!embauche) { delete ch.embauche; return { texte: 'Je n’ai pas compris la date. Retapez-la (« 2 janvier », « aujourd’hui »).', special: { genre: 'suite', prefixe: prefixeNouvelAgent(ch) } } }
      }
      const manque = CHAMPS_NOUVEL.find(([c]) => ch[c] == null)
      if (manque) {
        const fait_ = CHAMPS_NOUVEL.filter(([c]) => ch[c] != null).length
        return { texte: `Nouvel agent — question ${fait_ + 1} sur ${CHAMPS_NOUVEL.length} : ${manque[1]} ?`, lignes: ['Tapez la réponse ; « annule » pour arrêter.'], special: { genre: 'suite', prefixe: prefixeNouvelAgent(ch) } }
      }
      const nom = nomNettoye(ch.nom)
      const ligne = { company_id: env.companyId, site_id: site!.ids[0], nom_prenom: nom, cin: ch.cin ? cinRangee(ch.cin) : null, date_embauche: embauche, telephone: ch.telephone ? telephoneEspace(ch.telephone) : null }
      return { texte: 'Créer cette fiche ?',
        action: { genre: 'plus', libelle: `Créer la fiche de ${nom}`, details: [`Nom : ${nom}`, `C.I.N. : ${ligne.cin ?? '—'}`, `Site : ${site!.nom}`, `Embauche : ${embauche ? formatDateFr(embauche) : '—'}`, `Téléphone : ${ligne.telephone ?? '—'}`],
          avertissements: ['CNSS, RIB, salaire et contrat se complètent ensuite sur la fiche (Employés). Le pointage du mois n’est pas posé par l’assistant.'],
          executer: async () => fait((await supabase.from('employees').insert(ligne)).error, `Fiche de ${nom} créée à ${site!.nom}. Complétez-la dans Employés.`) } }
    }

    /* ── 361. Compléter une fiche en parlant ── */
    case 361: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        const c = i.champ!
        let v = (i.valeur ?? '').trim()
        const refus = c === 'telephone' ? refusTelephone(v) : c === 'cin' ? refusCin(v) : c === 'cnss' ? refusCnss(v) : c === 'rib' ? refusRib(v) : null
        if (refus) return { texte: `${LIBELLES_CHAMPS[c]} refusé : ${refus}` }
        if (c === 'telephone') v = telephoneEspace(v)
        if (c === 'cin') v = cinRangee(v)
        if (c === 'rib') v = v.replace(/\D/g, '')
        if (c === 'ville' || c === 'banque') v = v.toUpperCase()
        const { data } = lu(await supabase.from('employees').select(c).eq('id', ag.id).maybeSingle())
        const avant = (data as Record<string, string | null> | null)?.[c] ?? null
        return { texte: `${LIBELLES_CHAMPS[c]} de ${ag.nom_prenom} :`,
          action: { genre: 'plus', libelle: `Enregistrer le ${LIBELLES_CHAMPS[c]} de ${ag.nom_prenom}`, details: [`${LIBELLES_CHAMPS[c]} : ${avant ?? 'vide'} → ${v}`],
            avertissements: avant ? [`Le ${LIBELLES_CHAMPS[c]} actuel sera remplacé.`] : undefined,
            executer: async () => fait((await supabase.from('employees').update({ [c]: v }).eq('id', ag.id)).error, `Fiche de ${ag.nom_prenom} mise à jour.`) },
          agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
    }

    /* ── 362. Le nom corrigé ── */
    case 362: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        const nouveau = nomNettoye(i.valeur ?? '')
        if (nouveau.length < 3) return { texte: 'Le nouveau nom est trop court.' }
        if (nouveau === ag.nom_prenom) return { texte: `La fiche s’écrit déjà « ${nouveau} ».` }
        const { count } = await supabase.from('bulletins_emis').select('id', { count: 'exact', head: true }).eq('employee_id', ag.id)
        return { texte: `Corriger le nom sur la fiche ?`,
          action: { genre: 'plus', libelle: `Renommer ${ag.nom_prenom}`, details: [`${ag.nom_prenom} → ${nouveau}`],
            avertissements: [`Les documents, reçus et bulletins établis à partir de maintenant prennent le nouveau nom.${count ? ` Les ${count} bulletin(s) déjà établi(s) gardent l’ancien.` : ''}`],
            executer: async () => fait((await supabase.from('employees').update({ nom_prenom: nouveau }).eq('id', ag.id)).error, `Nom corrigé : ${nouveau}.`) },
          agentLien: { id: ag.id, nom: nouveau } }
      })
    }

    /* ── 363. Équilibrer les sites ── */
    case 363: {
      const [infos, ss, ags] = await Promise.all([infosSites(env), sitesDeLaSociete(env), fiches(env)])
      const avecPlaces = ss.filter((s) => infos.get(s.id)?.places != null)
      if (!avecPlaces.length) return { texte: 'Je n’ai les places prévues d’aucun site. Notez-les d’abord : « Souissi a 12 places ».' }
      const effectif = (id: string) => ags.filter((a0) => a0.site_id === id).length
      const ecart = avecPlaces.map((s) => ({ s, e: effectif(s.id) - infos.get(s.id)!.places! })).sort((x, y) => x.e - y.e)
      const manque = ecart[0], trop = ecart[ecart.length - 1]
      const lignes = ecart.filter((x) => x.e !== 0).map((x) => `${x.s.name} : ${effectif(x.s.id)} agent(s) pour ${infos.get(x.s.id)!.places} place(s) (${x.e > 0 ? `+${x.e}` : x.e})`)
      if (!manque || manque.e >= 0 || !trop || trop.e <= 0) return { texte: 'Aucun transfert à proposer : pas à la fois un site en manque et un site en trop.', lignes }
      const n = Math.min(-manque.e, trop.e)
      const candidats = ags.filter((a0) => a0.site_id === trop.s.id).sort((x, y) => (y.date_embauche ?? '').localeCompare(x.date_embauche ?? '')).slice(0, n)
      return { texte: `${trop.s.name} a ${trop.e} agent(s) de trop, ${manque.s.name} en manque ${-manque.e}. Proposition : déplacer ${pl(n, 'agent')} (les derniers arrivés) :`, lignes,
        action: env.peutAgir ? { genre: 'plus', libelle: `Déplacer ${n} agent(s) vers ${manque.s.name}`, details: candidats.map((x) => `${x.nom_prenom} : ${trop.s.name} → ${manque.s.name}`),
          avertissements: ['Le pointage déjà fait ne bouge pas. Choisissez d’autres agents dans Employés si ce ne sont pas les bons.'],
          executer: async () => {
            let k = 0
            for (const x of candidats) { const r = await supabase.rpc('affecter_employe_annexe', { p_employee: x.id, p_site: manque.s.id }); if (r.error) return `${k} agent(s) déplacé(s). Arrêt — ${x.nom_prenom} : ${r.error.message}`; k++ }
            return `C’est fait : ${pl(k, 'agent')} à ${manque.s.name}.`
          } } : undefined }
    }

    /* ── 364. Le quiz ── */
    case 364: {
      const k = i.nombre != null && i.nombre >= 0 ? i.nombre % QUIZ.length : Math.floor(Math.random() * QUIZ.length)
      const q = QUIZ[k]
      const suite = { libelle: 'Question suivante', question: `quiz ${(k + 1) % QUIZ.length}` }
      return { texte: `Quiz (${k + 1}/${QUIZ.length}) : ${q.q}`,
        choix: q.choix.map((c, j) => ({ libelle: c, faire: async (): Promise<ReponseP> => ({ texte: j === q.bonne ? `Bonne réponse ! ${q.pourquoi}` : `Pas tout à fait. ${q.pourquoi}`, choix: [suite] }) })) }
    }

    /* ── 365. Le résumé pour un superviseur ── */
    case 365: {
      const us = (await unUtilisateur(i.texte ?? '')).filter((u) => u.role === 'superviseur')
      if (!us.length) return { texte: `Je ne trouve pas de superviseur « ${i.texte} ».` }
      const u = us[0]
      const d1 = i.du ?? decaler(env.jour, -6), d2 = i.au && i.au < env.jour ? i.au : env.jour
      const { data: aff } = lu(await supabase.from('superviseur_sites').select('site_id, jusqu_au').eq('superviseur', u.user_id).eq('company_id', env.companyId))
      const sites = [...new Set(((aff ?? []) as { site_id: string | null; jusqu_au: string | null }[]).filter((x) => x.site_id && (!x.jusqu_au || x.jusqu_au >= d1)).map((x) => x.site_id!))]
      if (!sites.length) return { texte: `${u.full_name || u.username} n’a pas de site dans cette société.` }
      const [{ data: fs }, pts, ss] = await Promise.all([
        supabase.from('fiches_presence').select('site_id, jour, statut').in('site_id', sites).gte('jour', d1).lte('jour', d2),
        pointages(env, d1, d2, { sites, lettres: ['AJ', 'M'] }), sitesDeLaSociete(env)])
      const f = (fs ?? []) as { site_id: string; jour: string; statut: string }[]
      const attendues = sites.length * (ecartJours(d1, d2).inclus)
      const envoyees = f.filter((x) => x.statut !== 'brouillon').length
      const renvoyees = f.filter((x) => x.statut === 'retournee').length
      const noms = ss.filter((s) => sites.includes(s.id)).map((s) => s.name).join(', ')
      const prenom = (u.full_name || u.username).split(' ')[0]
      const texte = `Bonjour ${prenom}, votre semaine du ${formatDateFr(d1)} au ${formatDateFr(d2)} (${noms}) : ${envoyees} fiche(s) envoyée(s) sur ${attendues} attendue(s)${renvoyees ? `, ${renvoyees} renvoyée(s) à corriger` : ''} ; ${pts.filter((p) => p.type_garde === 'AJ').length} absence(s) et ${pts.filter((p) => p.type_garde === 'M').length} jour(s) de maladie. Merci pour votre suivi.`
      return { texte: `Résumé pour ${u.full_name || u.username}, à copier et lui envoyer :`, brouillon: texte }
    }

    /* ── 366. Le droit du travail ── */
    case 366: {
      const d = DROIT_TRAVAIL.find(([k]) => k === i.texte)
      return { texte: d ? d[2] : 'Je ne connais pas ce point du Code du travail.', lignes: [AVERTISSEMENT_DROIT] }
    }

    /* ── 367. Les jours ouvrables d'un mois ── */
    case 367: {
      const f = await feriesAnnee(annee, [mois])
      const j = joursOuvrables(annee, mois, f.map((x) => x.jour))
      return { texte: `${moisLisible(annee, mois)} : ${j.lunSam} jours de travail du lundi au samedi (${j.lunVen} du lundi au vendredi).`,
        lignes: [`${j.jours} jours, ${j.dimanches} dimanche(s)${j.feriesSemaine ? `, ${j.feriesSemaine} férié(s) en semaine retiré(s) : ${f.map((x) => `${x.nom} le ${jourLisible(x.jour)}`).join(', ')}` : ', aucun férié en semaine'}.`],
        chiffre: { valeur: String(j.lunSam), legende: `jours ouvrables en ${moisLisible(annee, mois)}` } }
    }

    /* ── 368. L'écart entre deux dates ── */
    case 368: {
      const e = ecartJours(i.du!, i.au!)
      return { texte: `Du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)} : ${pl(e.ecart, 'jour')} d’écart, soit ${pl(e.inclus, 'jour')} en comptant les deux.`,
        lignes: [`${pl(e.semaines, 'semaine')}${e.reste ? ` et ${pl(e.reste, 'jour')}` : ''}.`], chiffre: { valeur: String(e.ecart), legende: 'jours d’écart' } }
    }

    /* ── 369. Le mode fin de mois ── */
    case 369: return { texte: 'Les questions de clôture du mois :', choix: QUESTIONS_CLOTURE.map((q) => ({ libelle: q, question: q })) }

    /* ── 370 / 371. La clôture de chaque société ── */
    case 370: case 371: {
      const soc = env.societes.length ? env.societes : [{ id: env.companyId, name: 'cette société' }]
      const { data: per } = lu(await supabase.from('periodes_paie').select('id, company_id, statut, pointage_valide_le, paie_validee_le').in('company_id', soc.map((s) => s.id)).eq('annee', annee).eq('mois', mois))
      const ps = (per ?? []) as { id: string; company_id: string; pointage_valide_le: string | null; paie_validee_le: string | null }[]
      const [{ data: vp }, lignes] = await Promise.all([
        ps.length ? supabase.from('validations_paiement').select('periode_id, statut').in('periode_id', ps.map((p) => p.id)) : Promise.resolve({ data: [] }),
        Promise.all(ps.map((p) => supabase.from('lignes_paie').select('id', { count: 'exact', head: true }).eq('periode_id', p.id))),
      ])
      const validee = new Set(((vp ?? []) as { periode_id: string; statut: string }[]).filter((x) => x.statut === 'validee').map((x) => x.periode_id))
      const rang = soc.map((s) => {
        const p = ps.find((x) => x.company_id === s.id)
        const k = p ? ps.indexOf(p) : -1
        const etapes = [p != null && (lignes[k]?.count ?? 0) > 0, !!p?.pointage_valide_le, !!p?.paie_validee_le, p ? validee.has(p.id) : false]
        return { s, pc: Math.round((etapes.filter(Boolean).length / 4) * 100), etapes }
      }).sort((x, y) => y.pc - x.pc)
      const noms = ['Paie calculée', 'Pointage validé', 'Paie validée', 'Paiements validés']
      const premier = rang[0]
      return { texte: i.n === 371 ? (rang.length > 1 ? `${premier.s.name} est la plus avancée en ${moisLisible(annee, mois)} (${premier.pc} %).` : `Une seule société ouverte à votre compte : ${premier.pc} %.`) : `Clôture de ${moisLisible(annee, mois)} par société :`,
        tableau: { colonnes: ['Société', 'Avancement', 'Fait', 'Reste'], lignes: rang.map((x) => [x.s.name, `${x.pc} %`, noms.filter((_, k) => x.etapes[k]).join(', ') || '—', noms.filter((_, k) => !x.etapes[k]).join(', ') || '—']), titre: 'Clôture' },
        graphique: rang.map((x) => ({ libelle: x.s.name, valeur: x.pc })), source: { libelle: 'La Paie', lien: `paie?m=${annee}-${p2(mois)}` } }
    }

    /* ── 372. Le tableau des validations ── */
    case 372: {
      const soc = env.societes.length ? env.societes : [{ id: env.companyId, name: 'cette société' }]
      const [{ data: per }, us] = await Promise.all([
        supabase.from('periodes_paie').select('id, company_id, pointage_valide_par, pointage_valide_le, paie_validee_par, paie_validee_le').in('company_id', soc.map((s) => s.id)).eq('annee', annee).eq('mois', mois),
        utilisateurs()])
      const ps = (per ?? []) as { id: string; company_id: string; pointage_valide_par: string | null; pointage_valide_le: string | null; paie_validee_par: string | null; paie_validee_le: string | null }[]
      const { data: vp } = ps.length ? await supabase.from('validations_paiement').select('periode_id, statut, validee_par, validee_le').in('periode_id', ps.map((p) => p.id)) : { data: [] }
      const v = (vp ?? []) as { periode_id: string; statut: string; validee_par: string | null; validee_le: string | null }[]
      const qui = (id: string | null, le: string | null) => (le ? `${us.find((u) => u.user_id === id)?.full_name || us.find((u) => u.user_id === id)?.username || '—'}, ${heure(le)}` : '—')
      return { texte: `Validations de ${moisLisible(annee, mois)} :`,
        tableau: { colonnes: ['Société', 'Pointage', 'Paie', 'Paiements (clôture)'], lignes: soc.map((s) => {
          const p = ps.find((x) => x.company_id === s.id)
          if (!p) return [s.name, 'mois pas ouvert', '—', '—']
          const w = v.find((x) => x.periode_id === p.id)
          return [s.name, qui(p.pointage_valide_par, p.pointage_valide_le), qui(p.paie_validee_par, p.paie_validee_le), w?.statut === 'validee' ? qui(w.validee_par, w.validee_le) : '—']
        }), titre: 'Validations' } }
    }

    /* ── 373. Les anciens mois encore ouverts ── */
    case 373: {
      const soc = env.societes.length ? env.societes : [{ id: env.companyId, name: 'cette société' }]
      const [a0, m0] = env.jour.split('-').map(Number)
      const { data: per } = lu(await supabase.from('periodes_paie').select('id, company_id, annee, mois, statut').in('company_id', soc.map((s) => s.id)).order('annee').order('mois'))
      const ps = ((per ?? []) as { id: string; company_id: string; annee: number; mois: number; statut: string }[]).filter((p) => p.annee * 12 + p.mois < a0 * 12 + m0)
      const { data: vp } = ps.length ? await supabase.from('validations_paiement').select('periode_id, statut').in('periode_id', ps.map((p) => p.id)) : { data: [] }
      const fermes = new Set(((vp ?? []) as { periode_id: string; statut: string }[]).filter((x) => x.statut === 'validee').map((x) => x.periode_id))
      const ouverts = ps.filter((p) => !fermes.has(p.id))
      if (!ouverts.length) return { texte: 'Tous les mois passés sont clôturés.' }
      const etat: Record<string, string> = { ouvert: 'ouvert', pointage_valide: 'pointage validé', paie_validee: 'paie validée, paiements à valider', validation_demandee: 'validation demandée' }
      return { texte: `${pl(ouverts.length, 'mois passé', 'mois passés')} pas encore clôturé${ouverts.length > 1 ? 's' : ''} :`,
        tableau: { colonnes: ['Société', 'Mois', 'Où il en est'], lignes: ouverts.map((p) => [soc.find((s) => s.id === p.company_id)?.name ?? '', moisLisible(p.annee, p.mois), etat[p.statut] ?? p.statut.replace(/_/g, ' ')]), titre: 'Mois ouverts' } }
    }

    /* ── 374. Les réouvertures ── */
    case 374: {
      const [{ data: per }, us] = await Promise.all([
        supabase.from('periodes_paie').select('id, annee, mois, reouverture_motif, reouverture_demandee_par, reouverture_demandee_le').eq('company_id', env.companyId),
        utilisateurs()])
      const ps = (per ?? []) as { id: string; annee: number; mois: number; reouverture_motif: string | null; reouverture_demandee_par: string | null; reouverture_demandee_le: string | null }[]
      const { data: vp } = ps.length ? await supabase.from('validations_paiement').select('periode_id, statut, motif_reouverture, reouverture_par, reouverture_le').in('periode_id', ps.map((p) => p.id)) : { data: [] }
      const nomU = (id: string | null) => us.find((u) => u.user_id === id)?.full_name || us.find((u) => u.user_id === id)?.username || '—'
      const lignes: (string | number)[][] = []
      for (const p of ps) if (p.reouverture_demandee_le) lignes.push([moisLisible(p.annee, p.mois), 'Pointage et paie', nomU(p.reouverture_demandee_par), heure(p.reouverture_demandee_le), p.reouverture_motif ?? ''])
      for (const w of (vp ?? []) as { periode_id: string; statut: string; motif_reouverture: string | null; reouverture_par: string | null; reouverture_le: string | null }[]) {
        const p = ps.find((x) => x.id === w.periode_id)
        if (p && w.reouverture_le) lignes.push([moisLisible(p.annee, p.mois), `Paiements${w.statut === 'reouverture_demandee' ? ' (en attente)' : ''}`, nomU(w.reouverture_par), heure(w.reouverture_le), w.motif_reouverture ?? ''])
      }
      if (!lignes.length) return { texte: 'Aucune réouverture demandée dans cette société.' }
      return { texte: `${pl(lignes.length, 'réouverture')} demandée${lignes.length > 1 ? 's' : ''} (la dernière connue pour chaque mois) :`, tableau: { colonnes: ['Mois', 'Quoi', 'Demandée par', 'Le', 'Pourquoi'], lignes, titre: 'Réouvertures' } }
    }

    /* ── 375 / 376. Le texte des modèles RH ── */
    case 375: case 376: {
      const { DOCUMENTS_RH } = await import('./documentsRh')
      const texteDe = (d: (typeof DOCUMENTS_RH)[number]) => { const m = d.modele(''); return [m.titre, ...m.blocs.map((b) => ('texte' in b ? b.texte : 'items' in b ? b.items.join(' ') : ''))].join('\n') }
      if (i.n === 375) {
        const AR: Record<string, string[]> = { tabac: ['تدخين', 'التدخين', 'سجائر'], absence: ['غياب', 'الغياب'], tenue: ['الزي', 'اللباس'], vol: ['سرقة', 'السرقة'], retard: ['تأخر', 'التأخر'], conge: ['عطلة', 'العطل'], dette: ['دين'], sommeil: ['نوم', 'النوم'] }
        const cle = normaliser(i.texte ?? '').replace(/^(le|la|les|l|du|de|des)\s+/, '')
        const mots = [cle, ...(AR[cle] ?? AR[cle.replace(/s$/, '')] ?? [])].filter(Boolean)
        const l = DOCUMENTS_RH.filter((d) => { const t = `${normaliser(d.libelle)} ${normaliser(d.aQuoi)} ${normaliser(texteDe(d))} ${texteDe(d)}`; return mots.some((m) => t.includes(m)) })
        if (!l.length) return { texte: `Aucun modèle RH ne parle de « ${i.texte} ».`, lignes: ['Je lis le texte d’origine des modèles ; un texte modifié dans l’écran Documents RH n’est pas lu ici.'] }
        return { texte: `${pl(l.length, 'modèle')} parle${l.length > 1 ? 'nt' : ''} de « ${i.texte} » :`, choix: l.slice(0, 10).map((d) => ({ libelle: `📄 ${d.libelle}`, lien: `documents?doc=${d.cle}` })),
          lignes: ['Texte d’origine des modèles ; un texte modifié dans l’écran Documents RH n’est pas lu ici.'] }
      }
      const cle = normaliser(i.texte ?? '')
      const d = DOCUMENTS_RH.find((x) => normaliser(x.libelle).includes(cle)) ?? DOCUMENTS_RH.find((x) => cle.split(' ').filter((m) => m.length > 3).every((m) => normaliser(`${x.libelle} ${x.aQuoi}`).includes(m)))
      if (!d) return { texte: `Je ne trouve pas le document « ${i.texte} ».` }
      const [fr, ar] = d.libelle.split(' — ')
      const t = texteDe(d).split('\n').filter((x) => x.trim()).slice(0, 8)
      return { texte: `« ${fr} » : ${d.langue === 'ar' ? 'le modèle n’existe qu’en arabe' : 'le modèle n’existe qu’en français'} ; à côté, son titre et son but en français.`,
        tableau: { colonnes: ['Français', 'العربية'], lignes: [[fr, ar ?? ''], [d.aQuoi, t.slice(0, 2).join(' ')], ...t.slice(2).map((x) => ['', x])], titre: fr },
        choix: [{ libelle: 'Ouvrir le document', lien: `documents?doc=${d.cle}` }], rtl: false }
    }

    /* ── 377. Le bulletin d'un mois passé ── */
    case 377: {
      if (!salaires) return pasSalaires
      return unAgent(env, i.agent, async (ag) => {
        const { data } = lu(await supabase.from('bulletins_emis').select('jours, salaire_brut, avance, net_a_payer, cree_le').eq('employee_id', ag.id).eq('annee', annee).eq('mois', mois).maybeSingle())
        const b = data as { jours: number; salaire_brut: number; avance: number; net_a_payer: number; cree_le: string } | null
        const lien = `bulletins?q=${encodeURIComponent(ag.nom_prenom)}`
        if (!b) {
          const [l] = await lignesPaie(env, annee, mois, ag.id)
          return { texte: `Pas de bulletin établi pour ${ag.nom_prenom} en ${moisLisible(annee, mois)}.`, lignes: l ? [`Sa ligne de paie : ${l.jours_payes} jours, net ${formatDH(nombre(l.net_a_payer))}.`] : ['Pas de ligne de paie non plus ce mois-là.'], montant: true, source: { libelle: 'Les bulletins', lien } }
        }
        return { texte: `Bulletin de ${ag.nom_prenom} — ${moisLisible(annee, mois)} (établi le ${formatDateFr(b.cree_le.slice(0, 10))}) :`,
          tableau: { colonnes: ['Jours', 'Brut', 'Avance', 'Net à payer'], lignes: [[nombre(b.jours), formatDH(nombre(b.salaire_brut)), formatDH(nombre(b.avance)), formatDH(nombre(b.net_a_payer))]], titre: 'Bulletin' },
          montant: true, choix: [{ libelle: 'Ouvrir le bulletin', lien }], agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
    }

    /* ── 378. Deux sociétés côte à côte ── */
    case 378: {
      const deux = [i.texte, i.libelle].map((n) => env.societes.find((s) => normaliser(s.name) === normaliser(n ?? '')))
      if (deux.some((x) => !x)) return { texte: 'Ces deux sociétés ne sont pas toutes les deux ouvertes à votre compte.' }
      const lire = async (s: { id: string; name: string }) => {
        const e = surSociete(env, s.id)
        const [{ count }, abs, lp] = await Promise.all([
          supabase.from('employees').select('id', { count: 'exact', head: true }).eq('company_id', s.id).is('date_sortie', null).is('archive_le', null),
          pointages(e, du, finEcoulee, { lettres: ['AJ', 'M'] }), salaires ? lignesPaie(e, annee, mois) : Promise.resolve([])])
        return { effectif: count ?? 0, aj: abs.filter((p) => p.type_garde === 'AJ').length, m: abs.filter((p) => p.type_garde === 'M').length,
          net: lp.reduce((t, l) => t + nombre(l.net_a_payer), 0), brut: lp.reduce((t, l) => t + nombre(l.salaire_brut), 0), lignes: lp.length }
      }
      const [x, y] = await Promise.all([lire(deux[0]!), lire(deux[1]!)])
      const lignes: (string | number)[][] = [['Agents en poste', x.effectif, y.effectif], ['Absences (AJ)', x.aj, y.aj], ['Jours de maladie (M)', x.m, y.m]]
      if (salaires) lignes.push(['Masse salariale brute', x.lignes ? formatDH(x.brut) : 'paie pas calculée', y.lignes ? formatDH(y.brut) : 'paie pas calculée'], ['Net à payer', x.lignes ? formatDH(x.net) : '—', y.lignes ? formatDH(y.net) : '—'])
      return { texte: `${deux[0]!.name} et ${deux[1]!.name} en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['', deux[0]!.name, deux[1]!.name], lignes, titre: 'Deux sociétés' }, montant: salaires }
    }

    /* ── 379. La masse salariale du mois prochain ── */
    case 379: {
      if (!salaires) return pasSalaires
      const [a0, m0] = env.jour.split('-').map(Number)
      let lp = await lignesPaie(env, a0, m0)
      let de = moisLisible(a0, m0)
      if (!lp.length) { lp = await lignesPaie(env, m0 === 1 ? a0 - 1 : a0, m0 === 1 ? 12 : m0 - 1); de = moisLisible(m0 === 1 ? a0 - 1 : a0, m0 === 1 ? 12 : m0 - 1) }
      if (!lp.length) return { texte: 'Aucune paie calculée ce mois ni le mois dernier : pas de base pour estimer.' }
      const actifs = (await fiches(env)).filter((f) => !f.date_sortie)
      const parId = new Map(lp.map((l) => [l.employee_id, l]))
      const connus = actifs.filter((f) => parId.has(f.id))
      const brut = connus.reduce((t, f) => t + nombre(parId.get(f.id)!.salaire_brut), 0)
      const net = connus.reduce((t, f) => t + nombre(parId.get(f.id)!.net_a_payer), 0)
      const sans = actifs.length - connus.length
      const moyBrut = connus.length ? brut / connus.length : 0
      const suivant = m0 === 12 ? moisLisible(a0 + 1, 1) : moisLisible(a0, m0 + 1)
      return { texte: `Estimation pour ${suivant} : environ ${formatDH(brut + sans * moyBrut)} brut (${formatDH(net)} net pour les agents déjà payés).`,
        lignes: [`Base : la paie de ${de} des ${pl(connus.length, 'agent')} encore en poste${sans ? ` ; ${sans} agent(s) sans ligne comptés à la moyenne (${formatDH(moyBrut)} brut)` : ''}.`, 'Une estimation : absences, heures, primes et départs du mois changeront le vrai calcul.'],
        chiffre: { valeur: formatDH(brut + sans * moyBrut), legende: `masse brute estimée — ${suivant}` }, montant: true }
    }

    /* ── 380. Les agents à l'heure ou à la journée ── */
    case 380: {
      const l = await toutLire<{ id: string; nom_prenom: string; mode_paiement: string | null; site: { name: string } | null }>((de, fin) =>
        supabase.from('employees').select('id, nom_prenom, mode_paiement, site:sites(name)').eq('company_id', env.companyId).is('date_sortie', null).is('archive_le', null).order('nom_prenom').range(de, fin))
      const garde = l.filter((x) => (i.quoi === 'heure' ? x.mode_paiement === 'heure' : i.quoi === 'jour' ? x.mode_paiement === 'jour' : x.mode_paiement === 'heure' || x.mode_paiement === 'jour'))
      const mode = (m: string | null) => (m === 'heure' ? 'à l’heure' : m === 'jour' ? 'à la journée' : 'au mois')
      const resume = `${l.filter((x) => x.mode_paiement === 'heure').length} à l’heure, ${l.filter((x) => x.mode_paiement === 'jour').length} à la journée, ${l.filter((x) => !x.mode_paiement || x.mode_paiement === 'mois').length} au mois.`
      if (!garde.length) return { texte: `Aucun agent ${i.quoi === 'heure' ? 'à l’heure' : i.quoi === 'jour' ? 'à la journée' : 'à l’heure ni à la journée'}.`, lignes: [resume] }
      return { texte: `${pl(garde.length, 'agent')} ${i.quoi === 'heure' ? 'payé(s) à l’heure' : i.quoi === 'jour' ? 'payé(s) à la journée' : 'à l’heure ou à la journée'} — ${resume}`,
        tableau: { colonnes: ['Agent', 'Mode de paie', 'Site'], lignes: garde.map((x) => [x.nom_prenom, mode(x.mode_paiement), x.site?.name ?? '']), ids: garde.map((x) => x.id), titre: 'Modes de paie' }, groupe: { ids: garde.map((x) => x.id), libelle: 'ces agents' } }
    }

    /* ── 381 / 382. Les dettes ouvertes, et celles qui partent ── */
    case 381: case 382: {
      if (!salaires) return pasSalaires
      const { data } = lu(await supabase.from('dettes').select('employee_id, libelle, montant_total, montant_rembourse, date_creation').eq('company_id', env.companyId).eq('soldee', false))
      const d = (data ?? []) as { employee_id: string; libelle: string; montant_total: number; montant_rembourse: number; date_creation: string }[]
      const par = new Map<string, { reste: number; depuis: string; libelles: string[] }>()
      for (const x of d) {
        const r = nombre(x.montant_total) - nombre(x.montant_rembourse)
        if (r <= 0) continue
        const y = par.get(x.employee_id) ?? { reste: 0, depuis: x.date_creation, libelles: [] }
        par.set(x.employee_id, { reste: y.reste + r, depuis: x.date_creation < y.depuis ? x.date_creation : y.depuis, libelles: [...y.libelles, x.libelle] })
      }
      if (!par.size) return { texte: 'Aucune dette ouverte.' }
      const noms = await nomsAgents([...par.keys()])
      if (i.n === 381) {
        const l = [...par.entries()].sort((x, y) => y[1].reste - x[1].reste)
        return { texte: `${pl(l.length, 'agent')} doi${l.length > 1 ? 'vent' : 't'} ${formatDH(l.reduce((t, [, x]) => t + x.reste, 0))} au total :`,
          tableau: { colonnes: ['Agent', 'Site', 'Reste dû', 'Depuis', 'Jours', 'Pour'], lignes: l.map(([id, x]) => [noms.get(id)?.nom ?? '', noms.get(id)?.site ?? '', formatDH(x.reste), formatDateFr(x.depuis), ecartJours(x.depuis, env.jour).ecart, x.libelles.join(', ')]), ids: l.map(([id]) => id), titre: 'Dettes ouvertes' },
          montant: true }
      }
      const ids = [...par.keys()]
      const limite = decaler(env.jour, 45)
      const [{ data: es }, { data: cs }, ds, { data: so }] = await Promise.all([
        supabase.from('employees').select('id, date_sortie').in('id', ids),
        supabase.from('contrats').select('employee_id, date_fin, archive').in('employee_id', ids).eq('archive', false).not('date_fin', 'is', null),
        supabase.rpc('demandes_sortie_en_attente', { p_company: env.companyId }),
        supabase.from('sorties').select('employee_id, date_sortie, valide').in('employee_id', ids).eq('valide', false)])
      const pourquoi = new Map<string, string>()
      for (const e of (es ?? []) as { id: string; date_sortie: string | null }[]) if (e.date_sortie && e.date_sortie >= env.jour) pourquoi.set(e.id, `sortie le ${formatDateFr(e.date_sortie)}`)
      for (const s of (so ?? []) as { employee_id: string; date_sortie: string }[]) if (!pourquoi.has(s.employee_id)) pourquoi.set(s.employee_id, `départ préparé au ${formatDateFr(s.date_sortie)}`)
      for (const x of ((ds.data ?? []) as { employee_id: string; date_sortie: string; statut: string }[]).filter((y) => y.statut === 'en_attente')) if (par.has(x.employee_id) && !pourquoi.has(x.employee_id)) pourquoi.set(x.employee_id, `départ signalé au ${formatDateFr(x.date_sortie)}`)
      const finC = new Map<string, string>()
      for (const c of (cs ?? []) as { employee_id: string; date_fin: string }[]) if (!finC.has(c.employee_id) || c.date_fin > finC.get(c.employee_id)!) finC.set(c.employee_id, c.date_fin)
      for (const [id, f] of finC) if (f >= env.jour && f <= limite && !pourquoi.has(id)) pourquoi.set(id, `contrat fini le ${formatDateFr(f)}`)
      const l = [...pourquoi.entries()]
      if (!l.length) return { texte: `Aucun des ${pl(par.size, 'agent')} qui ont une dette ne part dans les 45 jours.` }
      return { texte: `${pl(l.length, 'agent')} avec une dette qui part bientôt — à retenir sur le solde de tout compte :`,
        tableau: { colonnes: ['Agent', 'Reste dû', 'Départ'], lignes: l.map(([id, p]) => [noms.get(id)?.nom ?? '', formatDH(par.get(id)!.reste), p]), ids: l.map(([id]) => id), titre: 'Dette et départ' }, montant: true }
    }

    /* ── 383. Qui manque à mon site (superviseur) ── */
    case 383: {
      const l = await manquesSuperviseur(env.jour, env.companyId)
      if (!l.length) return { texte: 'Je ne trouve aucun site à votre nom aujourd’hui. Cette question sert aux superviseurs ; au bureau : « Qui est absent aujourd’hui ? »' }
      return { texte: 'Qui manque aujourd’hui sur vos sites :', lignes: l.map((x) => `${x.site} : ${x.noms.length ? x.noms.join(', ') : 'personne'}`) }
    }

    /* ── 384. Le remplaçant demandé (côté bureau : on cherche) ── */
    case 384: return { texte: 'La demande de remplaçant part du téléphone du superviseur (Assistant 383). D’ici, je peux chercher qui est libre :',
      choix: [{ libelle: i.agent ? `Qui peut remplacer ${i.agent} ?` : 'Agents disponibles', question: i.agent ? `Qui peut remplacer ${i.agent} ${i.date && i.date !== env.jour ? 'demain' : 'aujourd’hui'} ?` : 'Agents disponibles' }] }

    /* ── 385. Répondre aux superviseurs ── */
    case 385: {
      if (i.pour) {
        if (!env.peutAgir) return lectureSeule
        const us = await unUtilisateur(i.pour)
        if (!us.length) return { texte: `Je ne trouve personne « ${i.pour} ».` }
        const u = us[0]
        const { data } = lu(await supabase.from('assistant_partage').select('id').eq('company_id', env.companyId).eq('genre', 'remplacant').eq('de_user', u.user_id).is('lu_le', null))
        const ouvertes = ((data ?? []) as { id: string }[]).map((x) => x.id)
        return { texte: `Répondre à ${u.full_name || u.username} ? Il le lira sur son téléphone${ouvertes.length ? ` ; ses ${pl(ouvertes.length, 'demande')} de remplaçant passeront en « traitée »` : ''}.`,
          action: { genre: 'plus', libelle: `Répondre à ${u.full_name || u.username}`, details: [`« ${i.texte} »`],
            executer: async () => {
              const e = await partageEcrire(env, 'note', { texte: i.texte, de: 'Le bureau' }, u.user_id)
              if (e) return `Refusé par la base : ${e.message}`
              if (ouvertes.length) await supabase.rpc('assistant_remplacant_traite', { p_ids: ouvertes })
              return `Réponse envoyée à ${u.full_name || u.username}.`
            } } }
      }
      const [{ data }, us, c, ma, so] = await Promise.all([
        supabase.from('assistant_partage').select('de_user, contenu, cree_le').eq('company_id', env.companyId).eq('genre', 'remplacant').is('lu_le', null).order('cree_le'),
        utilisateurs(),
        supabase.rpc('demandes_conge_liste', { p_company: env.companyId }), supabase.rpc('demandes_materiel_liste', { p_company: env.companyId }),
        supabase.rpc('demandes_sortie_en_attente', { p_company: env.companyId })])
      const r = (data ?? []) as { de_user: string; contenu: { site?: string; jour?: string; texte?: string }; cree_le: string }[]
      const nomU = (id: string) => us.find((u) => u.user_id === id)?.full_name || us.find((u) => u.user_id === id)?.username || '—'
      const sup = new Set(us.filter((u) => u.role === 'superviseur').map((u) => u.full_name || u.username))
      const enAttente = (l: { statut: string; demande_par: string }[] | null) => (l ?? []).filter((d) => d.statut === 'en_attente' && sup.has(d.demande_par)).length
      const lignes = [`Congés : ${enAttente(c.data as DemandeConge[])} · matériel : ${enAttente(ma.data as DemandeMateriel[])} · départs : ${enAttente(so.data as { statut: string; demande_par: string }[])} demandés par des superviseurs (à trancher dans Demandes, Tenues et Sortie).`]
      if (!r.length) return { texte: 'Aucune demande de remplaçant en attente.', lignes }
      return { texte: `${pl(r.length, 'demande')} de remplaçant en attente. Répondez : « réponds à <nom> : … ».`,
        tableau: { colonnes: ['Superviseur', 'Site', 'Pour le', 'Demande', 'Reçue'], lignes: r.map((x) => [nomU(x.de_user), x.contenu.site ?? '', x.contenu.jour ? formatDateFr(x.contenu.jour) : '', x.contenu.texte ?? '', heure(x.cree_le)]), titre: 'Demandes des superviseurs' },
        lignes, choix: [...new Set(r.map((x) => nomU(x.de_user)))].slice(0, 4).map((n) => ({ libelle: `Répondre à ${n}`, question: `Réponds à ${n} : …` })) }
    }

    /* ── 386. Le certificat classé ── */
    case 386: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        if (!i.du || !i.au) return { texte: `Les dates du certificat de ${ag.nom_prenom} ? « dépose le certificat de ${ag.nom_prenom} du 2 au 10 ».` }
        return { texte: `Déposez le certificat de ${ag.nom_prenom} (PDF ou photo) : je le range sur sa fiche et je propose M du ${formatDateFr(i.du)} au ${formatDateFr(i.au)}, après confirmation.`,
          special: { genre: 'fichier', quoi: 'certificat', agent: { id: ag.id, nom: ag.nom_prenom }, du: i.du, au: i.au }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
    }

    /* ── 387. Le bilan de l'année ── */
    case 387: {
      const soc = env.societes.length ? env.societes : [{ id: env.companyId, name: 'cette société' }]
      const d1 = `${annee}-01-01`, d2 = annee === Number(env.jour.slice(0, 4)) ? env.jour : `${annee}-12-31`
      const lignes = await Promise.all(soc.map(async (s) => {
        const [es, abs] = await Promise.all([
          toutLire<{ date_embauche: string | null; date_sortie: string | null }>((de, fin) => supabase.from('employees').select('date_embauche, date_sortie').eq('company_id', s.id).is('archive_le', null).range(de, fin)),
          pointages(surSociete(env, s.id), d1, d2, { lettres: ['AJ', 'M'] })])
        const present = (d: string) => es.filter((e) => (!e.date_embauche || e.date_embauche <= d) && (!e.date_sortie || e.date_sortie >= d)).length
        return [s.name, present(d1), present(d2), es.filter((e) => e.date_embauche && e.date_embauche >= d1 && e.date_embauche <= d2).length,
          es.filter((e) => e.date_sortie && e.date_sortie >= d1 && e.date_sortie <= d2).length, abs.filter((p) => p.type_garde === 'AJ').length, abs.filter((p) => p.type_garde === 'M').length]
      }))
      return { texte: `Bilan ${annee} par société (au ${formatDateFr(d2)}) :`,
        tableau: { colonnes: ['Société', 'Agents au 1er janv.', `Agents au ${formatDateFr(d2).slice(0, 5)}`, 'Arrivées', 'Départs', 'Absences (AJ)', 'Jours de maladie'], lignes, titre: `Bilan ${annee}`, total: lignes.length > 1 } }
    }

    /* ── 388. Le mois record ── */
    case 388: {
      const d2 = annee === Number(env.jour.slice(0, 4)) ? env.jour : `${annee}-12-31`
      const l = await pointages(env, `${annee}-01-01`, d2, { lettres: ['AJ'] })
      const dernier = Number(d2.slice(5, 7))
      const par = Array.from({ length: dernier }, (_, k) => l.filter((p) => Number(p.pointed_on.slice(5, 7)) === k + 1).length)
      if (!l.length) return { texte: `Aucune absence (AJ) enregistrée en ${annee}.` }
      const max = par.indexOf(Math.max(...par)), min = par.indexOf(Math.min(...par))
      return { texte: `${annee} : le plus d’absences en ${MOIS_FR[max]} (${par[max]}), le moins en ${MOIS_FR[min]} (${par[min]}).`,
        graphique: par.map((v, k) => ({ libelle: MOIS_FR[k].slice(0, 4), valeur: v })), lignes: ['Absences injustifiées (AJ) ; les maladies (M) ne sont pas comptées.'] }
    }

    /* ── 389. Les sites stables ── */
    case 389: {
      const [ss, ags] = await Promise.all([sitesDeLaSociete(env), fiches(env, { sorties: true })])
      const depuis = decaler(env.jour, -182)
      const departs = new Set(ags.filter((f) => f.date_sortie && f.date_sortie >= depuis && f.date_sortie <= env.jour).map((f) => f.site_id))
      const actifs = (id: string) => ags.filter((f) => f.site_id === id && (!f.date_sortie || f.date_sortie > env.jour)).length
      const stables = ss.filter((s) => actifs(s.id) > 0 && !departs.has(s.id))
      if (!stables.length) return { texte: 'Chaque site a eu au moins un départ ces 6 derniers mois.' }
      return { texte: `${pl(stables.length, 'site stable', 'sites stables')} : aucun départ depuis le ${formatDateFr(depuis)} :`,
        tableau: { colonnes: ['Site', 'Agents'], lignes: stables.map((s) => [s.name, actifs(s.id)]), titre: 'Sites stables' },
        lignes: ['Le site d’un agent parti est celui de sa fiche au moment du départ.'] }
    }

    /* ── 390. Ce qui reste à faire ── */
    case 390: {
      const l = await resteAFaire(env.companyId, env.jour)
      return l.length ? { texte: 'Avant de partir, il reste :', lignes: l } : { texte: 'Rien d’ouvert : bonne soirée !' }
    }
  }
  return { texte: `Idée ${i.n} : ${IDEES3.find((x) => x.n === i.n)?.libelle ?? ''}.` }
}

/* ═══════ CE QUE LE PANNEAU ET LES AUTRES ÉCRANS APPELLENT ═══════ */

/** 344 : le dossier en PDF, tracé sur cet ordinateur (rien ne part ailleurs). */
async function dossierPdf(ag: AgentP, salaires: boolean): Promise<ReponseP> {
  const [{ jsPDF }, { data: f }, { data: cs }, { data: bs }] = await Promise.all([
    import('jspdf'),
    supabase.from('employees').select(COLONNES_FICHE).eq('id', ag.id).maybeSingle(),
    supabase.from('contrats').select('numero, type_contrat, date_debut, date_fin, poste, lieu_travail, archive').eq('employee_id', ag.id).order('date_debut', { ascending: false }),
    salaires ? supabase.from('bulletins_emis').select('annee, mois, jours, salaire_brut, net_a_payer').eq('employee_id', ag.id).order('annee', { ascending: false }).order('mois', { ascending: false }).limit(3) : Promise.resolve({ data: [] }),
  ])
  const e = (f ?? {}) as unknown as Fiche
  const doc = new jsPDF()
  let y = 16
  const ligne = (t: string, taille = 10) => { doc.setFontSize(taille); for (const l of doc.splitTextToSize(t, 180) as string[]) { if (y > 285) { doc.addPage(); y = 16 } doc.text(l, 14, y); y += taille > 11 ? 8 : 5 } }
  ligne(`Dossier de l’agent — ${ag.nom_prenom}`, 14)
  ligne(`Usage interne. Édité le ${formatDateFr(new Date().toISOString().slice(0, 10))}.`, 9)
  y += 3
  ligne('Fiche', 12)
  const d = (v: string | null) => (v ? formatDateFr(v) : '—')
  for (const [k, v] of [['Matricule', e.matricule ?? '—'], ['C.I.N.', e.cin ?? '—'], ['CNSS', e.cnss ?? '—'], ['Naissance', d(e.date_naissance)], ['Embauche', d(e.date_embauche)],
    ['Sortie', d(e.date_sortie)], ['Site', e.site?.name ?? '—'], ['Qualification', e.qualification ?? '—'], ['Téléphone', e.telephone ?? '—'],
    ['Adresse', [e.adresse, e.ville].filter(Boolean).join(', ') || '—'], ['Règlement', e.mode_reglement ?? '—'], ['Banque / RIB', [e.banque, e.rib].filter(Boolean).join(' · ') || '—']] as [string, string | number][]) ligne(`${k} : ${v}`)
  y += 3
  ligne('Contrats', 12)
  const contrats = (cs ?? []) as { numero: string | null; type_contrat: string; date_debut: string; date_fin: string | null; poste: string | null; lieu_travail: string | null; archive: boolean }[]
  if (!contrats.length) ligne('Aucun contrat enregistré.')
  for (const c of contrats) ligne(`${c.type_contrat}${c.numero ? ` n° ${c.numero}` : ''} : du ${formatDateFr(c.date_debut)} ${c.date_fin ? `au ${formatDateFr(c.date_fin)}` : '(durée indéterminée)'}${c.poste ? ` — ${c.poste}` : ''}${c.lieu_travail ? `, ${c.lieu_travail}` : ''}${c.archive ? ' (archivé)' : ''}`)
  if (salaires) {
    y += 3
    ligne('Derniers bulletins', 12)
    const b = (bs ?? []) as { annee: number; mois: number; jours: number; salaire_brut: number; net_a_payer: number }[]
    if (!b.length) ligne('Aucun bulletin établi.')
    for (const x of b) ligne(`${moisLisible(x.annee, x.mois)} : ${nombre(x.jours)} jours, brut ${formatDH(nombre(x.salaire_brut))}, net ${formatDH(nombre(x.net_a_payer))}`)
  }
  doc.save(`dossier-${ag.nom_prenom.replace(/\s+/g, '-').toLowerCase()}.pdf`)
  return { texte: `Le dossier de ${ag.nom_prenom} est téléchargé (PDF).` }
}

/** 386 : le certificat déposé — la carte qui range le fichier et pose M. */
export async function carteCertificat(env: EnvPlus, sp: { agent?: { id: string; nom: string }; du?: string; au?: string }, f: File): Promise<ReponseP> {
  const { TAILLE_MAX_DOCUMENT, TYPES_DOCUMENT_OK, nomSur } = await import('./documents')
  if (!sp.agent || !sp.du || !sp.au) return { texte: 'Il manque l’agent ou les dates du certificat.' }
  if (f.size > TAILLE_MAX_DOCUMENT) return { texte: 'Fichier trop lourd (10 Mo au plus).' }
  if (f.type && !TYPES_DOCUMENT_OK.includes(f.type)) return { texte: 'Formats acceptés : PDF, JPG, PNG.' }
  const agent = sp.agent
  const ag = { id: agent.id, nom_prenom: agent.nom } as AgentP
  const cases: { agent: AgentP; date: string; lettre: Lettre }[] = []
  for (let d = sp.du; d <= sp.au && cases.length < 62; d = decaler(d, 1)) cases.push({ agent: ag, date: d, lettre: 'M' })
  const p = await preparerCases(env, cases, true)
  const libelle = `Certificat médical du ${formatDateFr(sp.du)} au ${formatDateFr(sp.au)}`
  const poser = executerCasesPubliques(cases.map((c) => ({ employee_id: agent.id, nom: agent.nom, date: c.date, lettre: c.lettre })))
  return { texte: `« ${f.name} » pour ${agent.nom} : à confirmer.`,
    action: { genre: 'plus', libelle: `Ranger le certificat et poser ${cases.length} × M`, details: [`Fichier rangé sur la fiche : ${libelle}`, ...p.details], avertissements: p.avert,
      cases: cases.map((c) => ({ employee_id: agent.id, nom: agent.nom, date: c.date, lettre: c.lettre })),
      executer: async () => {
        const chemin = `${env.companyId}/${agent.id}/${nomSur(f.name)}`
        const up = await supabase.storage.from('documents').upload(chemin, f, { contentType: f.type || 'application/octet-stream' })
        if (up.error) return `Refusé — fichier pas envoyé : ${up.error.message}. Rien n’a été posé.`
        const { error } = await supabase.from('documents').insert({ company_id: env.companyId, employee_id: agent.id, type: 'autre', chemin, nom_fichier: f.name, mime: f.type || null, taille: f.size, libelle })
        if (error) return `Refusé — fichier envoyé mais pas rangé : ${error.message}. Rien n’a été posé.`
        return `Certificat rangé sur la fiche. ${await poser()}`
      } } }
}

/** 383 : les agents sans lettre ou absents aujourd'hui, sur les sites du superviseur connecté. */
export async function manquesSuperviseur(jour: string, companyId?: string): Promise<{ site: string; noms: string[] }[]> {
  const { data } = lu(await supabase.rpc('superviseur_mes_sites', { p_company: companyId ?? null }))
  const sites = (data ?? []) as { site_id: string; annexe: string }[]
  return Promise.all(sites.map(async (s) => {
    const { data: l } = lu(await supabase.rpc('fiche_du_jour', { p_site: s.site_id, p_jour: jour }))
    const lignes = (l ?? []) as { nom_prenom: string; type_garde: string | null; est_remplacant: boolean }[]
    return { site: s.annexe, noms: lignes.filter((x) => !x.est_remplacant && (!x.type_garde || x.type_garde === 'AJ')).map((x) => `${x.nom_prenom}${x.type_garde === 'AJ' ? ' (absent)' : ''}`) }
  }))
}

/** 384 : la demande de remplaçant d'un superviseur, envoyée au bureau. */
export async function demanderRemplacant(siteId: string, jour: string, texte: string): Promise<string | null> {
  const { error } = await supabase.rpc('assistant_demander_remplacant', { p_site: siteId, p_jour: jour, p_texte: texte })
  return error ? error.message : null
}

/** 390 : ce qui reste ouvert (fiches à vérifier ou renvoyées, demandes, remplaçants). */
export async function resteAFaire(companyId: string, jour: string): Promise<string[]> {
  const [fs, c, av, ma, so, rp] = await Promise.all([
    supabase.from('fiches_presence').select('statut').eq('company_id', companyId).in('statut', ['soumise', 'retournee']).gte('jour', decaler(jour, -7)),
    supabase.rpc('demandes_conge_liste', { p_company: companyId }), supabase.rpc('demandes_avance_liste', { p_company: companyId }),
    supabase.rpc('demandes_materiel_liste', { p_company: companyId }), supabase.rpc('demandes_sortie_en_attente', { p_company: companyId }),
    supabase.from('assistant_partage').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('genre', 'remplacant').is('lu_le', null)])
  const f = (fs.data ?? []) as { statut: string }[]
  const n = (r: { data: unknown }) => ((r.data ?? []) as { statut: string }[]).filter((x) => x.statut === 'en_attente').length
  return [
    f.filter((x) => x.statut === 'soumise').length ? `${pl(f.filter((x) => x.statut === 'soumise').length, 'fiche')} de superviseur à vérifier (7 derniers jours)` : '',
    f.filter((x) => x.statut === 'retournee').length ? `${pl(f.filter((x) => x.statut === 'retournee').length, 'fiche renvoyée', 'fiches renvoyées')} pas encore revenue(s)` : '',
    n(c) ? `${pl(n(c), 'demande')} de congé en attente` : '', n(av) ? `${pl(n(av), 'demande')} d’avance en attente` : '',
    n(ma) ? `${pl(n(ma), 'demande')} de matériel en attente` : '', n(so) ? `${pl(n(so), 'départ signalé', 'départs signalés')} à confirmer` : '',
    rp.count ? `${pl(rp.count, 'demande')} de remplaçant sans réponse` : '',
  ].filter(Boolean)
}
