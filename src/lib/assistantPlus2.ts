/**
 * L'ASSISTANT — LES RÉPONSES DES 210 IDÉES DE LA LISTE 2 (BLOC 131).
 *
 * La compréhension est dans lib/assistantIdees2.ts ; ici, les lectures et
 * les actions, sur le modèle de lib/assistantPlus.ts dont on reprend les
 * lectures communes. Chargé avec le panneau, jamais avant.
 *
 * Les lectures passent par les droits du compte (la base applique les
 * siens). Une action rend une carte à confirmer : rien n'est écrit sans
 * le clic. La paie n'est jamais recalculée ici : on lit ses lignes.
 */
import { supabase } from './supabase'
import { MOIS_FR, formatDateFr } from './dates'
import { formatDH } from './montants'
import { montantEnLettres } from './montantEnLettres'
import { decaler, normaliser, ICI, LIBELLE_LETTRE, type Lettre } from './assistant'
import { IDEES, noteFiabilite } from './assistantIdees'
import {
  CHAMPS_FICHE, ETAPE_SUIVANTE, IDEES2, age, cleNom, datesReligieuses, expliquerErreur, expliquerRH, orthographeProposee,
  scoreFiche, telephoneMarocain, trouverReglage, variantesDe, type Plus2,
} from './assistantIdees2'
import {
  jourLisible, leSite, lignesPaie, nomsAgents, partageEcrire, periode, pointages, preparerCases, sitesDeLaSociete, toutLire,
  unAgent, unUtilisateur, utilisateurs, executerCasesPubliques,
  type AgentP, type EnvPlus, type ReponseP, type TableauP,
} from './assistantPlus'
import { refusCnss, refusRib } from './verifications'
import { LIEN_WINDOWS } from './versionBureau'

export interface ReponseP2 extends ReponseP {
  /** Une barre d'avancement (217, 218). */
  progres?: { fait: number; total: number; libelle: string }
  /** Comment le chiffre a été compté (211). */
  calcul?: string
  /** Une réponse en arabe : imprimée de droite à gauche (254). */
  rtl?: boolean
  /** Un geste du panneau : fichier à déposer, export, annulation, enregistrement. */
  special?: { genre: 'fichier'; quoi: 'client' | 'pdf' | 'certificat'; site?: { ids: string[]; nom: string }; agent?: { id: string; nom: string }; du?: string; au?: string } | { genre: 'exporter' } | { genre: 'annuler'; n: number }
    | { genre: 'vocal'; agent: { id: string; nom: string } } | { genre: 'societe'; id: string } | { genre: 'relancer'; question: string }
    | { genre: 'excel'; nom: string; colonnes: string[]; lignes: (string | number)[][] }
}

export interface EnvPlus2 extends EnvPlus {
  societes: { id: string; name: string }[]
  echanges: { de: 'moi' | 'assistant'; texte: string; quand: string }[]
  dernierRefus: string | null
  /** Les cases de la dernière action de l'assistant (261). */
  derniereAction: { employee_id: string; nom: string; date: string }[] | null
  habitudes: Record<string, number>
}

const TRAVAIL = ['X', 'XX', 'RT', 'X05']
const p2 = (n: number) => String(n).padStart(2, '0')
const moisLisible = (a: number, m: number) => `${MOIS_FR[m - 1]} ${a}`
const bornes = (a: number, m: number): [string, string] => [`${a}-${p2(m)}-01`, `${a}-${p2(m)}-${p2(new Date(Date.UTC(a, m, 0)).getUTCDate())}`]
const pl = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`
const jourSemaine = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay()
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const heure = (iso: string) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' })
const chiffres = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '')
const virement = (m: string | null | undefined) => (m ?? '').toLowerCase().includes('vir')

export interface Fiche {
  id: string; nom_prenom: string; cin: string | null; cnss: string | null; telephone: string | null; rib: string | null; banque: string | null
  date_naissance: string | null; date_embauche: string | null; date_sortie: string | null; adresse: string | null; ville: string | null
  photo_path: string | null; site_id: string | null; mode_reglement: string | null; qualification: string | null; matricule: number | null
  cin_valide_jusqu_au: string | null; jour_de_repos: number | null; created_at: string; site: { name: string } | null
}
export const COLONNES_FICHE = 'id, nom_prenom, cin, cnss, telephone, rib, banque, date_naissance, date_embauche, date_sortie, adresse, ville, photo_path, site_id, mode_reglement, qualification, matricule, cin_valide_jusqu_au, jour_de_repos, created_at, site:sites(name)'

/** Les fiches en poste de la société (ou toutes, sorties comprises). */
export async function fiches(env: EnvPlus, o: { sorties?: boolean; sites?: string[] } = {}): Promise<Fiche[]> {
  return toutLire<Fiche>((de, fin) => {
    let q = supabase.from('employees').select(COLONNES_FICHE).eq('company_id', env.companyId).is('archive_le', null)
    if (!o.sorties) q = q.is('date_sortie', null)
    if (o.sites) q = q.in('site_id', o.sites)
    return q.order('nom_prenom').range(de, fin)
  })
}

/** Un tableau d'agents, avec la liste retenue pour « et parmi eux » (114). */
export function listeAgents(titre: string, l: Fiche[], colonnes: string[], ligne: (f: Fiche) => (string | number)[], vide: string, n?: number): ReponseP2 {
  if (l.length === 0) return { texte: vide }
  const r: ReponseP2 = {
    texte: `${titre} : ${pl(l.length, 'agent')}.`,
    tableau: { colonnes: ['Agent', ...colonnes], lignes: l.map((f) => [f.nom_prenom, ...ligne(f)]), ids: l.map((f) => f.id), titre },
    groupe: { ids: l.map((f) => f.id), libelle: titre.toLowerCase() },
    source: { libelle: 'Employés', lien: 'employes' },
  }
  if (n && ETAPE_SUIVANTE[n]) r.choix = [{ libelle: ETAPE_SUIVANTE[n], question: ETAPE_SUIVANTE[n] }]
  return r
}

/** La fiche de l'assistant pour un site (contact client, places prévues, seuil), gardée dans assistant_partage. */
export async function infosSites(env: EnvPlus): Promise<Map<string, { contact?: string; places?: number; seuil?: number }>> {
  const { data } = await supabase.from('assistant_partage').select('contenu, cree_le').eq('company_id', env.companyId).eq('genre', 'site').order('cree_le')
  const m = new Map<string, { contact?: string; places?: number; seuil?: number }>()
  for (const r of (data ?? []) as { contenu: { site_id: string; contact?: string; places?: number; seuil?: number } }[]) {
    const x = m.get(r.contenu.site_id) ?? {}
    m.set(r.contenu.site_id, { ...x, ...Object.fromEntries(Object.entries(r.contenu).filter(([k, v]) => k !== 'site_id' && v != null)) })
  }
  return m
}

/** Les affectations de superviseurs en cours un jour donné, avec les noms. */
async function superviseursDuJour(env: EnvPlus, jour: string) {
  const [{ data }, users] = await Promise.all([
    supabase.from('superviseur_sites').select('superviseur, site_id, site_principal_id, depuis, jusqu_au').eq('company_id', env.companyId).lte('depuis', jour),
    utilisateurs(),
  ])
  const noms = new Map(users.map((u) => [u.user_id, u.full_name || u.username]))
  return ((data ?? []) as { superviseur: string; site_id: string | null; site_principal_id: string | null; jusqu_au: string | null }[])
    .filter((x) => !x.jusqu_au || x.jusqu_au >= jour)
    .map((x) => ({ ...x, nom: noms.get(x.superviseur) ?? 'superviseur' }))
}

/** Les sites (annexes) et leur site principal. */
async function sitesComplets(env: EnvPlus) {
  const { data } = await supabase.from('sites').select('id, name, site_principal_id, adresse, latitude, longitude, fin_marche').eq('company_id', env.companyId)
  return (data ?? []) as { id: string; name: string; site_principal_id: string | null; adresse: string | null; latitude: number | null; longitude: number | null; fin_marche: string | null }[]
}

/** Les lignes du journal sur une période (avec un filtre). */
export async function journal(env: EnvPlus, du: string, au: string, o: { objet?: string; objets?: string[]; action?: string; user?: string; objetId?: string } = {}) {
  return toutLire<{ fait_le: string; user_id: string | null; auteur: string | null; action: string; objet: string; objet_id: string | null; resume: string | null; details: unknown }>((de, fin) => {
    let q = supabase.from('journal').select('fait_le, user_id, auteur, action, objet, objet_id, resume, details').eq('company_id', env.companyId)
      .gte('fait_le', `${du}T00:00:00`).lte('fait_le', `${au}T23:59:59`)
    if (o.objet) q = q.eq('objet', o.objet)
    if (o.objets) q = q.in('objet', o.objets)
    if (o.action) q = q.eq('action', o.action)
    if (o.user) q = q.eq('user_id', o.user)
    if (o.objetId) q = q.eq('objet_id', o.objetId)
    return q.order('fait_le', { ascending: false }).range(de, fin)
  }, 10000)
}
const changements = (d: unknown) => (Array.isArray(d) ? d : []) as { champ: string; avant: unknown; apres: unknown }[]

/** Compte les lettres d'un groupe de pointages. */
function compter(l: { type_garde: string | null }[]) {
  const c = { travail: 0, absence: 0, maladie: 0, conge: 0, repos: 0 }
  for (const p of l) {
    const t = p.type_garde ?? ''
    if (TRAVAIL.includes(t) || t === 'XF') c.travail++
    else if (t === 'AJ') c.absence++
    else if (t === 'M') c.maladie++
    else if (t === 'C') c.conge++
    else if (t === 'R' || t === 'F') c.repos++
  }
  return c
}

/** Le site d'une intention : l'écran, le nom tapé, ou la phrase qui le demande. */
async function siteOuTous(env: EnvPlus, nom: string | undefined): Promise<{ ids: string[] | null; nom: string } | string> {
  if (!nom) return { ids: null, nom: 'tous les sites' }
  const s = await leSite(env, nom)
  return typeof s === 'string' ? s : s
}

/* ═══════ LE TRAITEMENT ═══════ */

export async function traiterPlus2(i: Plus2, env: EnvPlus2, actives: Set<number>): Promise<ReponseP2> {
  const r = await traiter(i, env, actives)
  // 151 : la question suivante la plus utile.
  if (actives.has(151) && ETAPE_SUIVANTE[i.n] && !r.choix?.length && !r.action) r.choix = [{ libelle: `Ensuite : ${ETAPE_SUIVANTE[i.n]}`, question: ETAPE_SUIVANTE[i.n] }]
  return r
}

async function traiter(i: Plus2, env: EnvPlus2, actives: Set<number>): Promise<ReponseP2> {
  const a = (n: number) => actives.has(n)
  const annee = i.annee ?? Number(env.jour.slice(0, 4))
  const mois = i.mois ?? Number(env.jour.slice(5, 7))
  const salaires = env.peut(['paie', 'admin', 'validator'])
  const lectureSeule: ReponseP2 = { texte: 'Ce compte est en lecture seule pour l’assistant : je peux répondre, pas agir.' }
  const adminSeul: ReponseP2 = { texte: 'Réservé aux administrateurs.' }
  const [du, au] = bornes(annee, mois)
  const finEcoulee = au < env.jour ? au : env.jour

  switch (i.n) {
    /* ── 121. Ce qui ne va pas ici (clic droit dans la grille) ── */
    case 121: {
      const cases = (i.liste ?? []).map((x) => { const [id, date] = x.split('|'); return { id, date } }).slice(0, 40)
      if (!cases.length) return { texte: 'Sélectionnez une ou plusieurs cases de la grille, puis clic droit « Demander à l’assistant ».' }
      const ids = [...new Set(cases.map((c) => c.id))]
      const dates = [...new Set(cases.map((c) => c.date))].sort()
      const [{ data: f }, pts, hist] = await Promise.all([
        supabase.from('employees').select('id, nom_prenom, jour_de_repos, date_sortie, date_embauche').in('id', ids),
        pointages(env, dates[0], dates[dates.length - 1], { employes: ids }),
        pointages(env, decaler(dates[0], -56), decaler(dates[0], -1), { employes: ids }),
      ])
      const parId = new Map(((f ?? []) as { id: string; nom_prenom: string; jour_de_repos: number | null; date_sortie: string | null; date_embauche: string | null }[]).map((x) => [x.id, x]))
      const { data: feries } = await supabase.from('jours_feries').select('nom, date_debut, date_fin')
      const lignes: string[] = []
      for (const c of cases) {
        const e = parId.get(c.id)
        if (!e) continue
        const p = pts.find((x) => x.employee_id === c.id && x.pointed_on === c.date)
        const l = p?.type_garde ?? null
        const iso = ((jourSemaine(c.date) + 6) % 7) + 1
        const dit = (s: string) => lignes.push(`${e.nom_prenom} · ${jourLisible(c.date)} : ${s}`)
        if (!l && c.date <= env.jour) dit('case vide.')
        if (l && e.jour_de_repos === iso && TRAVAIL.includes(l) && l !== 'RT') dit(`${l} sur son jour de repos (RT plutôt ?).`)
        if (e.date_sortie && c.date > e.date_sortie && l) dit(`pointé après sa sortie (${formatDateFr(e.date_sortie)}).`)
        if (e.date_embauche && c.date < e.date_embauche && l) dit(`pointé avant son embauche (${formatDateFr(e.date_embauche)}).`)
        if (l && c.date > env.jour) dit('date pas encore arrivée.')
        const fe = ((feries ?? []) as { nom: string; date_debut: string; date_fin: string }[]).find((x) => x.date_debut <= c.date && x.date_fin >= c.date)
        if (fe && l === 'X') dit(`jour férié (${fe.nom}) : XF si travaillé.`)
        const habitude = hist.filter((x) => x.employee_id === c.id && jourSemaine(x.pointed_on) === jourSemaine(c.date)).map((x) => x.type_garde)
        const plus = habitude.length >= 4 ? Object.entries(habitude.reduce<Record<string, number>>((m, x) => ({ ...m, [x ?? '']: (m[x ?? ''] ?? 0) + 1 }), {})).sort((x, y) => y[1] - x[1])[0] : null
        if (l && plus && plus[0] !== l && plus[1] >= habitude.length * 0.75) dit(`inhabituel : d’habitude ${plus[0]} ce jour-là.`)
      }
      return lignes.length
        ? { texte: `Sur ${pl(cases.length, 'case')} sélectionnée${cases.length > 1 ? 's' : ''}, ${pl(lignes.length, 'point')} à regarder :`, lignes }
        : { texte: `Rien d’anormal sur ${pl(cases.length, 'case')} : pas de jour de repos travaillé, pas de date après sortie, pas de férié en X.` }
    }

    /* ── 122 / 129. Expliquer un champ, un bouton, un interrupteur ── */
    case 122: case 129: {
      const sujet = (i.texte ?? '').trim()
      if (!sujet) return { texte: 'Dites le nom de l’interrupteur (« à quoi sert l’interrupteur Corbeille ? »), ou faites un clic droit dessus.' }
      const n = normaliser(sujet)
      const toutes = [...IDEES, ...IDEES2]
      const idee = toutes.find((x) => normaliser(`Assistant ${x.n} : ${x.libelle}`) === n || normaliser(x.libelle) === n)
        ?? toutes.find((x) => n.length >= 4 && normaliser(x.libelle).includes(n))
      if (idee) return { texte: `« ${idee.libelle} » (Assistant ${idee.n}) : ${idee.aide}`, source: { libelle: 'Paramètres de programme', lien: 'parametres?vue=programme' } }
      const { data } = await supabase.rpc('parametres_programme_connus')
      const opts = ((data ?? []) as { cle: string; libelle: string; aide: string | null }[])
      const o = opts.find((x) => normaliser(x.libelle) === n) ?? opts.find((x) => n.length >= 4 && normaliser(x.libelle).includes(n))
      if (o) return { texte: `« ${o.libelle} » : ${o.aide ?? 'pas d’explication enregistrée.'}`, source: { libelle: 'Paramètres de programme', lien: 'parametres?vue=programme' } }
      const g = expliquerRH(sujet)
      if (g) return { texte: g }
      const reg = trouverReglage(sujet)
      if (reg) return { texte: reg[0], choix: [{ libelle: 'Ouvrir', lien: reg[1] }] }
      return { texte: `« ${sujet} » : je n’ai pas d’explication enregistrée pour ce champ. Survolez-le : beaucoup de champs ont une aide au survol (option « explications sous les champs »).` }
    }

    /* ── 123 / 273. Deux mois comparés (société ou site) ── */
    case 123: case 273: {
      const y2 = i.annee2 ?? annee, m2 = i.mois2 ?? mois
      const s = await siteOuTous(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const [d1, f1] = bornes(annee, mois), [d2, f2] = bornes(y2, m2)
      const [l1, l2] = await Promise.all([pointages(env, d1, f1, s.ids ? { sites: s.ids } : {}), pointages(env, d2, f2 < env.jour ? f2 : env.jour, s.ids ? { sites: s.ids } : {})])
      const c1 = compter(l1), c2 = compter(l2)
      const agents = (l: { employee_id: string }[]) => new Set(l.map((x) => x.employee_id)).size
      const lignes: (string | number)[][] = [
        ['Agents pointés', agents(l1), agents(l2)], ['Jours travaillés', c1.travail, c2.travail], ['Absences', c1.absence, c2.absence],
        ['Maladie', c1.maladie, c2.maladie], ['Congés', c1.conge, c2.conge],
      ]
      if (salaires && !s.ids) {
        const [p1, p2_] = await Promise.all([lignesPaie(env, annee, mois), lignesPaie(env, y2, m2)])
        if (p1.length || p2_.length) lignes.push(['Net payé', formatDH(p1.reduce((t, x) => t + Number(x.net_a_payer), 0)), formatDH(p2_.reduce((t, x) => t + Number(x.net_a_payer), 0))])
      }
      const ecart = c1.absence ? Math.round(((c2.absence - c1.absence) / c1.absence) * 100) : null
      return {
        texte: `${s.nom === 'tous les sites' ? 'Toute la société' : s.nom} : ${moisLisible(annee, mois)} et ${moisLisible(y2, m2)}${f2 > env.jour ? ' (en cours)' : ''}.`,
        lignes: ecart != null ? [`Absences : ${ecart > 0 ? '+' : ''}${ecart} %.`] : undefined,
        tableau: { colonnes: ['', moisLisible(annee, mois), moisLisible(y2, m2)], lignes, titre: 'Deux mois' },
        montant: lignes.some((x) => x[0] === 'Net payé'),
        calcul: 'Cases de pointage de chaque mois : X, XX, RT et XF comptent comme travaillés ; AJ absences ; M maladie ; C congés.',
      }
    }

    /* ── 124. Le rapport de fin de mois, rédigé ── */
    case 124: {
      const s = await siteOuTous(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const [l, rj, sites] = await Promise.all([
        pointages(env, du, finEcoulee, s.ids ? { sites: s.ids } : {}),
        supabase.from('remplacant_journees').select('site_id').eq('company_id', env.companyId).gte('date_jour', du).lte('date_jour', finEcoulee),
        sitesDeLaSociete(env),
      ])
      const nomSite = new Map(sites.map((x) => [x.id, x.name]))
      const par = new Map<string, typeof l>()
      for (const p of l) par.set(p.site_id ?? '', [...(par.get(p.site_id ?? '') ?? []), p])
      const rempl = new Map<string, number>()
      for (const r of (rj.data ?? []) as { site_id: string | null }[]) rempl.set(r.site_id ?? '', (rempl.get(r.site_id ?? '') ?? 0) + 1)
      const textes = [...par.entries()].filter(([id]) => nomSite.has(id)).sort((x, y) => (nomSite.get(x[0]) ?? '').localeCompare(nomSite.get(y[0]) ?? '')).map(([id, ps]) => {
        const c = compter(ps)
        return `${nomSite.get(id)} — ${moisLisible(annee, mois)} : effectif de ${new Set(ps.map((x) => x.employee_id)).size} agents, ${c.travail} journées assurées, ${pl(c.absence, 'absence')}, ${c.maladie} jour(s) de maladie, ${c.conge} jour(s) de congé, ${pl(rempl.get(id) ?? 0, 'remplacement')}.`
      })
      if (!textes.length) return { texte: `Aucun pointage en ${moisLisible(annee, mois)} pour ${s.nom}.` }
      return { texte: `Rapport de fin de mois (${moisLisible(annee, mois)}) — un paragraphe par site, à copier pour le client :`, brouillon: textes.join('\n\n') }
    }

    /* ── 125. Contrôle avant impression des bulletins ── */
    case 125: {
      const l = await lignesPaie(env, annee, mois)
      const ids = l.length ? l.map((x) => x.employee_id) : null
      const f = (await fiches(env, { sorties: true })).filter((x) => (ids ? ids.includes(x.id) : !x.date_sortie))
      const pb = f.map((x) => ({ x, m: [!x.cin && 'C.I.N.', !x.adresse && 'adresse', virement(x.mode_reglement) && refusRib(x.rib) && 'RIB', !x.cnss && 'CNSS'].filter(Boolean) as string[] })).filter((y) => y.m.length)
      if (!pb.length) return { texte: `Tout est prêt pour imprimer les bulletins de ${moisLisible(annee, mois)} : C.I.N., adresse, CNSS et RIB (virements) présents.` }
      return listeAgents(`À compléter avant d’imprimer (${moisLisible(annee, mois)})`, pb.map((y) => y.x), ['Site', 'Manque'], (x) => [x.site?.name ?? '', pb.find((y) => y.x === x)!.m.join(', ')], '', 125)
    }

    /* ── 126. Recherche floue ── */
    case 126: {
      const lettre = normaliser(i.texte ?? '').slice(0, 3)
      if (!lettre) return { texte: 'La première lettre du nom.' }
      let sites: string[] | undefined
      let nomSite = ''
      if (i.site) { const s = await leSite(env, i.site); if (typeof s === 'string') return { texte: s }; sites = s.ids; nomSite = s.nom }
      const f = (await fiches(env, { sites })).filter((x) => normaliser(x.nom_prenom).split(' ').some((m) => m.startsWith(lettre)))
      return listeAgents(`Agents${nomSite ? ` de ${nomSite}` : ''} dont un nom commence par « ${lettre.toUpperCase()} »`, f, ['Site', 'C.I.N.'], (x) => [x.site?.name ?? '', x.cin ?? ''], `Aucun agent${nomSite ? ` à ${nomSite}` : ''} dont un nom commence par « ${lettre.toUpperCase()} ».`)
    }

    /* ── 127. Calculatrice ── */
    case 127: return { texte: `${i.texte ?? ''} =`, chiffre: { valeur: (i.nombre ?? 0).toLocaleString('fr-FR'), legende: i.texte ?? '' } }

    /* ── 128. Les dates religieuses ── */
    case 128: {
      const d = datesReligieuses(env.jour)
      if (!d) return { texte: 'Cet ordinateur ne connaît pas le calendrier hégirien : je ne peux pas dater le Ramadan ni l’Aïd.' }
      return { texte: 'D’après le calendrier hégirien (Umm al-Qura) de cet ordinateur — l’observation de la lune au Maroc peut décaler d’un jour :', lignes: [
        `Ramadan : du ${formatDateFr(d.ramadan.du)} au ${formatDateFr(d.ramadan.au)}.`, `Aïd al-Fitr : ${formatDateFr(d.fitr)}.`, `Aïd al-Adha : ${formatDateFr(d.adha)}.`,
        'Les fériés officiels de Pointage restent ceux de Pointage > Jours fériés.'] }
    }

    /* ── 132. Prévenir quand un site est rempli ── */
    case 132: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      env.majPrefs({ attentes: [...(env.prefs.attentes ?? []).filter((x) => x.site !== s.nom), { site: s.nom, ids: s.ids, jour: env.jour }] })
      return { texte: `D’accord : je vous préviens dès que toutes les cases d’aujourd’hui sont posées à ${s.nom} (je regarde toutes les 5 minutes tant que Pointage est ouvert).` }
    }

    /* ── 133. La checklist personnelle ── */
    case 133: {
      if (i.quoi === 'ecrire') {
        env.majPrefs({ checklist: i.liste ?? [] })
        return { texte: `Votre checklist est notée (${pl(i.liste?.length ?? 0, 'point')}). Je la montre chaque matin ; les points que je sais vérifier se cochent tout seuls.` }
      }
      const l = env.prefs.checklist ?? []
      if (!l.length) return { texte: 'Pas encore de checklist. Écrivez par exemple « Ma checklist : fiches des superviseurs ; sites sans pointage ; demandes en attente ».' }
      return { texte: 'Votre checklist du jour :', etapes: await verifierChecklist(env, l) }
    }

    /* ── 135. À qui est ce numéro ── */
    case 135: {
      const brut = (i.texte ?? '').toUpperCase()
      const num = chiffres(brut)
      const [e, rp] = await Promise.all([
        supabase.from('employees').select('id, nom_prenom, telephone, cin, cnss, date_sortie, site:sites(name)').eq('company_id', env.companyId).limit(5000),
        supabase.from('remplacants').select('id, nom_prenom, telephone, cin, cnss').limit(3000),
      ])
      const ok = (x: { telephone: string | null; cin: string | null; cnss: string | null }) => {
        const t = chiffres(x.telephone).replace(/^212/, '0')
        const n = num.replace(/^212/, '0')
        return (n.length >= 8 && t.endsWith(n.slice(-9))) || (x.cin && x.cin.replace(/\s/g, '').toUpperCase() === brut.replace(/\s/g, '')) || (x.cnss && n.length >= 6 && chiffres(x.cnss) === n)
      }
      const l = [...((e.data ?? []) as unknown as { id: string; nom_prenom: string; telephone: string | null; cin: string | null; cnss: string | null; date_sortie: string | null; site: { name: string } | null }[]).filter(ok).map((x) => [x.nom_prenom, `agent${x.date_sortie ? ' (sorti)' : ''}`, x.site?.name ?? '']),
        ...((rp.data ?? []) as { nom_prenom: string; telephone: string | null; cin: string | null; cnss: string | null }[]).filter(ok).map((x) => [x.nom_prenom, 'remplaçant', ''])]
      if (!l.length) return { texte: `Aucun agent ni remplaçant avec le numéro ${brut}.` }
      return { texte: `${brut} : ${l.length > 1 ? `${l.length} fiches` : 'une fiche'}.`, tableau: { colonnes: ['Nom', 'Fiche', 'Site'], lignes: l } }
    }

    /* ── 136. Les réponses épinglées ── */
    case 136: {
      const l = env.prefs.epingles ?? []
      if (!l.length) return { texte: 'Aucune réponse épinglée. Le bouton 📌 sous une réponse la garde en haut de l’accueil.' }
      return { texte: `${pl(l.length, 'réponse épinglée', 'réponses épinglées')} :`, lignes: l.map((x) => `${x.texte} (${heure(x.quand)})`),
        choix: [{ libelle: 'Tout désépingler', faire: async () => { env.majPrefs({ epingles: [] }); return { texte: 'Plus rien d’épinglé.' } } }] }
    }

    /* ── 138. La mémoire d'équipe ── */
    case 138: {
      if (!env.admin) return adminSeul
      const s = env.prefs.surnoms ?? {}
      if (!Object.keys(s).length) return { texte: 'Vous n’avez encore appris aucun surnom ni raccourci (« Karim c’est Abdelkarim Benali »).' }
      const err = await partageEcrire(env, 'apprentissage', { surnoms: s, par: env.userId })
      return err ? { texte: `Je n’ai pas pu partager : ${err.message}` } : { texte: `${pl(Object.keys(s).length, 'surnom')} partagé${Object.keys(s).length > 1 ? 's' : ''} avec les autres administrateurs (compris chez eux à la prochaine ouverture ; les leurs passent avant).` }
    }

    /* ── 139. Le mode débutant ── */
    case 139: env.majPrefs({ debutant: i.quoi === 'oui' }); return { texte: i.quoi === 'oui' ? 'Mode débutant : je donne les étapes et où cliquer, et je propose la suite après chaque réponse.' : 'Mode normal : réponses directes.' }

    /* ── 140. L'orthographe des noms ── */
    case 140: {
      const nom = (i.texte ?? '').trim()
      if (!nom) return { texte: 'Le nom à vérifier.' }
      const f = await fiches(env, { sorties: true })
      const prop = orthographeProposee(nom, f.map((x) => x.nom_prenom))
      const formes = new Map<string, number>()
      const c = cleNom(nom).split(' ')[0]
      for (const x of f) for (const m of x.nom_prenom.toUpperCase().split(/\s+/)) if (cleNom(m) === c) formes.set(m, (formes.get(m) ?? 0) + 1)
      const lignes = [...formes.entries()].sort((x, y) => y[1] - x[1]).map(([m, n]) => `${m} : ${pl(n, 'fiche')}`)
      return { texte: prop ? `Dans Pointage, on écrit le plus souvent « ${prop} ». Vérifiez toujours sur la C.I.N.` : `« ${nom.toUpperCase()} » est déjà l’écriture la plus utilisée${lignes.length ? '' : ' (aucune autre écriture trouvée)'}. Vérifiez toujours sur la C.I.N.`, lignes }
    }

    /* ── 141. La liste du client : on attend le fichier ── */
    case 141: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      return { texte: `Déposez la liste du client pour ${s.nom} (Excel, CSV ou PDF), ou collez les noms : je la compare aux agents affectés.`, special: { genre: 'fichier', quoi: 'client', site: { ids: s.ids, nom: s.nom } } }
    }

    /* ── 142. Deux agents comparés ── */
    case 142: return unAgent(env, i.agent, (x) => unAgent(env, i.agent2, async (y) => {
      const d = i.du ?? du, f = i.au ?? finEcoulee
      const [l, rj] = await Promise.all([
        pointages(env, d, f, { employes: [x.id, y.id] }),
        supabase.from('remplacant_journees').select('employee_id').in('employee_id', [x.id, y.id]).gte('date_jour', d).lte('date_jour', f),
      ])
      const c = (id: string) => compter(l.filter((p) => p.employee_id === id))
      const r = (id: string) => ((rj.data ?? []) as { employee_id: string }[]).filter((z) => z.employee_id === id).length
      const cx = c(x.id), cy = c(y.id)
      return {
        texte: `${x.nom_prenom} et ${y.nom_prenom}, ${i.libelle ?? `du ${formatDateFr(d)} au ${formatDateFr(f)}`} :`,
        tableau: { colonnes: ['', x.nom_prenom, y.nom_prenom], lignes: [['Site', x.site?.name ?? '', y.site?.name ?? ''], ['Jours travaillés', cx.travail, cy.travail], ['Absences', cx.absence, cy.absence], ['Maladie', cx.maladie, cy.maladie], ['Congés', cx.conge, cy.conge], ['Remplacé(e)', r(x.id), r(y.id)], ['Fiabilité', `${noteFiabilite(cx.travail, cx.absence)}/100`, `${noteFiabilite(cy.travail, cy.absence)}/100`]], titre: 'Deux agents' },
      }
    }))

    /* ── 143. Le calendrier d'un agent ── */
    case 143: return unAgent(env, i.agent, async (ag) => {
      const l = await pointages(env, du, au, { employes: [ag.id] })
      const parJour = new Map(l.map((p) => [p.pointed_on, p.type_garde ?? '']))
      const premier = (jourSemaine(du) + 6) % 7
      const nbJours = Number(au.slice(8))
      const lignes: string[][] = []
      let semaine: string[] = Array(premier).fill('')
      for (let j = 1; j <= nbJours; j++) {
        const iso = `${annee}-${p2(mois)}-${p2(j)}`
        semaine.push(`${j} ${parJour.get(iso) ?? (iso <= env.jour ? '·' : '')}`.trim())
        if (semaine.length === 7) { lignes.push(semaine); semaine = [] }
      }
      if (semaine.length) lignes.push([...semaine, ...Array(7 - semaine.length).fill('')])
      const c = compter(l)
      return { texte: `${ag.nom_prenom} — ${moisLisible(annee, mois)} : ${c.travail} travaillés, ${c.absence} absences, ${c.maladie} maladie, ${c.conge} congés (« · » : case vide).`,
        tableau: { colonnes: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'], lignes, titre: `Calendrier ${ag.nom_prenom}` }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })

    /* ── 144. Pourquoi le net a changé ── */
    case 144: {
      if (!salaires) return { texte: 'Les salaires ne sont pas ouverts pour ce compte.' }
      return unAgent(env, i.agent, async (ag) => {
        const { data } = await supabase.from('lignes_paie').select('*, periode:periodes_paie(annee, mois)').eq('employee_id', ag.id).limit(24)
        const l = ((data ?? []) as (Record<string, number | string | null> & { periode: { annee: number; mois: number } })[])
          .sort((x, y) => (y.periode.annee * 12 + y.periode.mois) - (x.periode.annee * 12 + x.periode.mois))
        if (l.length < 2) return { texte: `${ag.nom_prenom} n’a pas deux mois de paie à comparer.` }
        const [n, p] = l
        const champs: [string, string][] = [['jours_payes', 'Jours payés'], ['jours_absent', 'Absences'], ['jours_maladie', 'Maladie'], ['jours_conge', 'Congés'], ['heures_sup', 'Heures sup'], ['salaire_brut', 'Brut'], ['prime', 'Prime'], ['retenue_cnss', 'CNSS'], ['retenue_amo', 'AMO'], ['ir', 'I.R.'], ['retenue_dette', 'Dette retenue'], ['autres_retenues', 'Autres retenues'], ['net_a_payer', 'Net']]
        const argent = ['salaire_brut', 'prime', 'retenue_cnss', 'retenue_amo', 'ir', 'retenue_dette', 'autres_retenues', 'net_a_payer']
        const lignes = champs.filter(([c]) => Number(n[c] ?? 0) !== Number(p[c] ?? 0)).map(([c, lib]) => {
          const v = (x: unknown) => argent.includes(c) ? formatDH(Number(x ?? 0)) : String(Number(x ?? 0))
          return [lib, v(p[c]), v(n[c])]
        })
        const ecart = Number(n.net_a_payer ?? 0) - Number(p.net_a_payer ?? 0)
        const raisons = lignes.filter((x) => x[0] !== 'Net' && x[0] !== 'Brut').map((x) => x[0].toLowerCase())
        return {
          texte: `Net de ${ag.nom_prenom} : ${ecart >= 0 ? '+' : ''}${formatDH(ecart)} entre ${moisLisible(p.periode.annee, p.periode.mois)} et ${moisLisible(n.periode.annee, n.periode.mois)}${raisons.length ? `, surtout à cause de : ${raisons.slice(0, 3).join(', ')}` : ''}.`,
          tableau: { colonnes: ['', moisLisible(p.periode.annee, p.periode.mois), moisLisible(n.periode.annee, n.periode.mois)], lignes, titre: 'Écart de paie' },
          montant: true, agentLien: { id: ag.id, nom: ag.nom_prenom },
        }
      })
    }

    /* ── 149. Annuler plusieurs (fait par le panneau) ── */
    case 149: return { texte: '', special: { genre: 'annuler', n: i.nombre ?? 1 } }

    /* ── 150. Le temps gagné ── */
    case 150: {
      const { data } = await supabase.from('assistant_partage').select('contenu').eq('company_id', env.companyId).eq('genre', 'journal').eq('de_user', env.userId).gte('cree_le', `${du}T00:00:00`)
      const l = (data ?? []) as { contenu: { action?: string } }[]
      const cases = l.reduce((t, x) => t + Number(/(\d+) case/.exec(x.contenu.action ?? '')?.[1] ?? 1), 0)
      const questions = env.echanges.filter((x) => x.de === 'moi' && x.quand >= du).length
      return { texte: `En ${moisLisible(annee, mois)} : ${pl(l.length, 'action')} faite${l.length > 1 ? 's' : ''} pour vous (${pl(cases, 'case')}), et ${pl(questions, 'question')} répondue${questions > 1 ? 's' : ''}.`,
        lignes: [`Environ ${Math.max(1, Math.round((cases * 10 + questions * 30) / 60))} minutes de clics et de recherche, à 10 secondes la case et 30 secondes la question (une estimation).`] }
    }

    /* ── 152. Résumé d'un PDF : on attend le fichier ── */
    case 152: return { texte: 'Déposez le PDF (contrat, convention, lettre) : j’en sors les dates importantes. Rien ne part ailleurs : la lecture se fait sur cet ordinateur.', special: { genre: 'fichier', quoi: 'pdf' } }

    /* ── 153. Un rappel accroché à une fiche ── */
    case 153: return unAgent(env, i.agent, async (ag) => {
      const err = await partageEcrire(env, 'rappel', { texte: i.texte, employee_id: ag.id, nom: ag.nom_prenom, fiche: true }, null, i.date)
      if (err) return { texte: `Je n’ai pas pu noter le rappel : ${err.message}` }
      env.ajouterRappel(i.texte ?? '', i.date ?? env.jour)
      return { texte: `C’est noté pour le ${formatDateFr(i.date ?? env.jour)} : ${i.texte}. Le rappel paraît aussi sur la fiche de ${ag.nom_prenom}.`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    }, 'Le nom de l’agent')

    /* ── 154. Sites oubliés ── */
    case 154: {
      const debut = decaler(env.jour, -2)
      const [t, l] = await Promise.all([supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour }), pointages(env, debut, env.jour)])
      const avec = new Set(l.map((p) => p.site_id))
      const s = ((t.data ?? []) as { site_id: string; nom: string; agents: number; superviseur_nom: string | null }[]).filter((x) => x.agents > 0 && !avec.has(x.site_id))
      if (!s.length) return { texte: 'Aucun site oublié : chaque site avec des agents a au moins une case ces 3 derniers jours.' }
      return { texte: `${pl(s.length, 'site')} sans aucune case depuis le ${formatDateFr(debut)} :`, tableau: { colonnes: ['Site', 'Agents', 'Superviseur'], lignes: s.map((x) => [x.nom, x.agents, x.superviseur_nom ?? '—']), titre: 'Sites oubliés' }, source: { libelle: 'Pointage', lien: 'validation' } }
    }

    /* ── 155. Agents qui reviennent ── */
    case 155: {
      const l = await pointages(env, decaler(env.jour, -45), env.jour)
      const par = new Map<string, { d: string; t: string }[]>()
      for (const p of l) par.set(p.employee_id, [...(par.get(p.employee_id) ?? []), { d: p.pointed_on, t: p.type_garde ?? '' }])
      const retours: { id: string; depuis: string; jours: number; retour: string }[] = []
      for (const [id, ps] of par) {
        ps.sort((x, y) => x.d.localeCompare(y.d))
        let serie = 0, debut = ''
        for (const p of ps) {
          if (['AJ', 'M'].includes(p.t)) { if (!serie) debut = p.d; serie++ }
          else if (TRAVAIL.includes(p.t)) {
            if (serie >= 7 && p.d >= decaler(env.jour, -7)) retours.push({ id, depuis: debut, jours: serie, retour: p.d })
            serie = 0
          }
        }
      }
      if (!retours.length) return { texte: 'Aucun agent revenu cette semaine après 7 jours ou plus d’absence ou de maladie.' }
      const noms = await nomsAgents(retours.map((x) => x.id))
      return { texte: `${pl(retours.length, 'agent')} revenu${retours.length > 1 ? 's' : ''} après une longue absence — vérifiez le motif et les papiers :`,
        tableau: { colonnes: ['Agent', 'Site', 'Absent depuis', 'Jours', 'De retour le'], lignes: retours.map((x) => [noms.get(x.id)?.nom ?? '', noms.get(x.id)?.site ?? '', formatDateFr(x.depuis), x.jours, formatDateFr(x.retour)]), ids: retours.map((x) => x.id), titre: 'Retours' } }
    }

    /* ── 156. Remplacements sans reçu imprimé ── */
    case 156: {
      const [rj, imp] = await Promise.all([
        supabase.from('remplacant_journees').select('remplacant_id, date_jour').eq('company_id', env.companyId).gte('date_jour', du).lte('date_jour', au),
        supabase.from('assistant_partage').select('contenu, cree_le').eq('company_id', env.companyId).eq('genre', 'impression').gte('cree_le', `${du}T00:00:00`),
      ])
      const imprimes = new Set<string>()
      for (const x of (imp.data ?? []) as { contenu: { quoi?: string; remplacants?: string[] } }[]) if (x.contenu.quoi === 'recus_remplacants') for (const id of x.contenu.remplacants ?? []) imprimes.add(id)
      const parR = new Map<string, number>()
      for (const x of (rj.data ?? []) as { remplacant_id: string }[]) if (!imprimes.has(x.remplacant_id)) parR.set(x.remplacant_id, (parR.get(x.remplacant_id) ?? 0) + 1)
      if (!parR.size) return { texte: `Tous les remplaçants de ${moisLisible(annee, mois)} ont un reçu imprimé${imprimes.size ? '' : ' — ou aucun remplacement ce mois'}.`, lignes: ['Les impressions sont enregistrées à partir de cette version : avant, Pointage ne gardait pas trace des reçus imprimés.'] }
      const { data: noms } = await supabase.from('remplacants').select('id, nom_prenom').in('id', [...parR.keys()])
      const nom = new Map(((noms ?? []) as { id: string; nom_prenom: string }[]).map((x) => [x.id, x.nom_prenom]))
      return { texte: `${pl(parR.size, 'remplaçant')} sans reçu imprimé ce mois (d’après les impressions enregistrées depuis cette version) :`, tableau: { colonnes: ['Remplaçant', 'Journées'], lignes: [...parR.entries()].map(([id, n]) => [nom.get(id) ?? '', n]), titre: 'Sans reçu' }, source: { libelle: 'Remplaçants', lien: 'remplacants' } }
    }

    /* ── 157. Documents RH imprimés ── */
    case 157: {
      const { data } = await supabase.from('assistant_partage').select('contenu, cree_le, de_user').eq('company_id', env.companyId).eq('genre', 'impression').gte('cree_le', `${du}T00:00:00`).lte('cree_le', `${au}T23:59:59`).order('cree_le', { ascending: false })
      const l = ((data ?? []) as { contenu: { quoi?: string; modele?: string; nom?: string }; cree_le: string }[]).filter((x) => x.contenu.quoi === 'document_rh')
      if (!l.length) return { texte: `Aucun document RH imprimé enregistré en ${moisLisible(annee, mois)}.`, lignes: ['Les impressions sont enregistrées à partir de cette version.'] }
      return { texte: `${pl(l.length, 'document RH imprimé', 'documents RH imprimés')} en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Document', 'Agent', 'Le'], lignes: l.map((x) => [x.contenu.modele ?? '', x.contenu.nom ?? '', heure(x.cree_le)]), titre: 'Documents RH imprimés' } }
    }

    /* ── 158. Contrôle des transferts ── */
    case 158: {
      const l = await pointages(env, du, finEcoulee)
      const par = new Map<string, typeof l>()
      for (const p of l) par.set(p.employee_id, [...(par.get(p.employee_id) ?? []), p])
      const sites = new Map((await sitesDeLaSociete(env)).map((s) => [s.id, s.name]))
      const lignes: (string | number)[][] = []
      const ids: string[] = []
      for (const [id, ps] of par) {
        const s = [...new Set(ps.map((p) => p.site_id))]
        if (s.length < 2) continue
        ps.sort((x, y) => x.pointed_on.localeCompare(y.pointed_on))
        const parSite = s.map((x) => `${sites.get(x ?? '') ?? '?'} : ${ps.filter((p) => p.site_id === x).length} j`).join(' · ')
        const jours = new Set(ps.map((p) => p.pointed_on))
        let trous = 0
        for (let d = ps[0].pointed_on; d <= ps[ps.length - 1].pointed_on; d = decaler(d, 1)) if (!jours.has(d)) trous++
        lignes.push([id, parSite, trous]); ids.push(id)
      }
      if (!lignes.length) return { texte: `Aucun agent pointé sur deux sites en ${moisLisible(annee, mois)}.` }
      const noms = await nomsAgents(ids)
      return { texte: `${pl(lignes.length, 'agent transféré', 'agents transférés')} en cours de mois — les jours vides entre les deux sites sont à vérifier :`,
        tableau: { colonnes: ['Agent', 'Jours par site', 'Jours vides au milieu'], lignes: lignes.map((x) => [noms.get(String(x[0]))?.nom ?? '', x[1], x[2]]), ids, titre: 'Transferts' } }
    }

    /* ── 159. Le statut du mois ── */
    case 159: {
      const { data } = await supabase.from('periodes_paie').select('id, statut, pointage_valide_par, pointage_valide_le, paie_validee_par, paie_validee_le').eq('company_id', env.companyId).eq('annee', annee).eq('mois', mois).maybeSingle()
      const p = data as { id: string; statut: string; pointage_valide_par: string | null; pointage_valide_le: string | null; paie_validee_par: string | null; paie_validee_le: string | null } | null
      if (!p) return { texte: `${moisLisible(annee, mois)} n’est pas encore ouvert dans La Paie.` }
      const [users, vp] = await Promise.all([utilisateurs(), supabase.from('validations_paiement').select('statut, validee_par, validee_le').eq('periode_id', p.id).maybeSingle()])
      const nom = (id: string | null) => users.find((u) => u.user_id === id)?.full_name || users.find((u) => u.user_id === id)?.username || '—'
      const v = vp.data as { statut: string; validee_par: string | null; validee_le: string | null } | null
      const lignes = [
        p.pointage_valide_le ? `Pointage validé le ${heure(p.pointage_valide_le)} par ${nom(p.pointage_valide_par)}.` : 'Pointage pas encore validé.',
        p.paie_validee_le ? `Paie validée le ${heure(p.paie_validee_le)} par ${nom(p.paie_validee_par)}.` : 'Paie pas encore validée.',
        v?.validee_le ? `Paiements validés (clôture) le ${heure(v.validee_le)} par ${nom(v.validee_par)}.` : 'Paiements pas encore validés : le mois n’est pas clôturé.',
      ]
      const etat: Record<string, string> = { ouvert: 'ouvert, pas encore clôturé', pointage_valide: 'pointage validé, pas encore clôturé', paie_validee: 'paie validée, pas encore clôturé', validation_demandee: 'validation demandée, pas encore clôturé' }
      return { texte: `${moisLisible(annee, mois)} : ${v?.validee_le ? 'clôturé' : etat[p.statut] ?? p.statut.replace(/_/g, ' ')}.`, lignes, source: { libelle: 'La Paie', lien: `paie?m=${annee}-${p2(mois)}` } }
    }

    /* ── 160. Trouver un réglage ── */
    case 160: {
      const r = trouverReglage(i.texte ?? '')
      if (r) return { texte: r[0], choix: [{ libelle: 'Ouvrir', lien: r[1] }] }
      const { data } = await supabase.rpc('parametres_programme_connus')
      const n = normaliser(i.texte ?? '').split(' ').filter((m) => m.length > 3 && !['change', 'changer', 'modifie', 'modifier', 'trouve', 'regle'].includes(m))
      const o = ((data ?? []) as { libelle: string; aide: string | null }[]).filter((x) => n.some((m) => normaliser(x.libelle).includes(m))).slice(0, 5)
      if (o.length) return { texte: 'Dans Paramètres > Paramètres de programme :', lignes: o.map((x) => x.libelle), choix: [{ libelle: 'Ouvrir', lien: 'parametres?vue=programme' }] }
      return { texte: 'Je ne trouve pas ce réglage. Les réglages sont dans Paramètres (paie et programme), Réglages (votre compte) et Gestion (utilisateurs, sociétés).' }
    }

    /* ── 161. Naviguer : la Paie ou le pointage d'un site ── */
    case 161: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      if (i.quoi === 'paie') { env.aller(`paie?m=${annee}-${p2(mois)}&annexe=${encodeURIComponent(s.nom)}`); return { texte: `J’ouvre la Paie de ${s.nom}.` } }
      env.aller('validation'); return { texte: `J’ouvre le pointage. Choisissez ${s.nom} dans la liste des sites.` }
    }

    /* ── 162 / 269 / 288 / 289. L'apparence ── */
    case 162: {
      const c = normaliser(i.quoi ?? '')
      env.majPrefs({ couleur: c })
      return { texte: `D’accord, l’assistant passe en ${c}.` }
    }
    case 269: env.majPrefs({ grandTexte: i.quoi !== 'normal' }); return { texte: i.quoi !== 'normal' ? 'Texte agrandi dans l’assistant.' : 'Texte normal.' }
    case 288: env.majPrefs({ sombre: i.quoi !== 'clair' }); return { texte: i.quoi !== 'clair' ? 'Mode sombre.' : 'Mode clair.' }
    case 289: env.majPrefs({ flottant: !env.prefs.flottant }); return { texte: env.prefs.flottant ? 'Fenêtre normale.' : 'Petite fenêtre flottante : tirez la barre du haut pour la déplacer.' }

    /* ── 165. Exporter la conversation ── */
    case 165: return { texte: '', special: { genre: 'exporter' } }

    /* ── 166. Jamais absents ── */
    case 166: {
      const d = i.du ?? `${annee}-01-01`, f = i.au ?? env.jour
      const [fi, l] = await Promise.all([fiches(env), pointages(env, d, f, { lettres: ['AJ'] })])
      const absents = new Set(l.map((p) => p.employee_id))
      const ok = fi.filter((x) => !absents.has(x.id) && (!x.date_embauche || x.date_embauche <= decaler(f, -30)))
      return listeAgents(`Aucune absence ${i.libelle ?? `du ${formatDateFr(d)} au ${formatDateFr(f)}`}`, ok, ['Site', 'Depuis'], (x) => [x.site?.name ?? '', x.date_embauche ? formatDateFr(x.date_embauche) : ''], 'Chaque agent a eu au moins une absence sur la période.', 166)
    }

    /* ── 167. Agents à remercier ── */
    case 167: {
      const d = decaler(env.jour, -90)
      const [fi, l] = await Promise.all([fiches(env), pointages(env, d, env.jour)])
      const par = new Map<string, { t: number; a: number }>()
      for (const p of l) { const c = par.get(p.employee_id) ?? { t: 0, a: 0 }; if (TRAVAIL.includes(p.type_garde ?? '')) c.t++; if (p.type_garde === 'AJ') c.a++; par.set(p.employee_id, c) }
      const top = fi.map((x) => ({ x, c: par.get(x.id) ?? { t: 0, a: 0 } })).filter((y) => y.c.t >= 40 && y.c.a === 0).sort((p, q) => q.c.t - p.c.t).slice(0, 10)
      if (!top.length) return { texte: 'Pas d’agent sans aucune absence avec au moins 40 jours travaillés sur 3 mois.' }
      return { ...listeAgents('Les plus fiables (3 derniers mois, aucune absence)', top.map((y) => y.x), ['Site', 'Jours travaillés'], (x) => [x.site?.name ?? '', par.get(x.id)?.t ?? 0], ''),
        brouillon: 'Bonjour, merci pour votre sérieux et votre présence ces trois derniers mois. Votre travail est remarqué et apprécié. Continuez ainsi !\nLa direction' }
    }

    /* ── 168 / 169. Superviseur du jour, contacts ── */
    case 168: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const { data: sp } = await supabase.from('sites').select('id, site_principal_id').in('id', s.ids)
      const princ = new Set(((sp ?? []) as { site_principal_id: string | null }[]).map((x) => x.site_principal_id).filter(Boolean))
      const l = (await superviseursDuJour(env, i.date ?? env.jour)).filter((x) => (x.site_id && s.ids.includes(x.site_id)) || (x.site_principal_id && princ.has(x.site_principal_id)))
      if (!l.length) return { texte: `Personne ne supervise ${s.nom} le ${formatDateFr(i.date ?? env.jour)} : le bureau pointe ce site.`, source: { libelle: 'Superviseurs', lien: 'espace-superviseur' } }
      return { texte: `${s.nom}, le ${formatDateFr(i.date ?? env.jour)} : ${[...new Set(l.map((x) => x.nom))].join(', ')}.`, source: { libelle: 'Superviseurs', lien: 'espace-superviseur' } }
    }
    case 169: {
      if (i.quoi === 'agent') return unAgent(env, i.agent, async (ag) => {
        const { data } = await supabase.from('employees').select('telephone').eq('id', ag.id).maybeSingle()
        const t = (data as { telephone: string | null } | null)?.telephone
        return { texte: t ? `${ag.nom_prenom} : ${t}` : `${ag.nom_prenom} n’a pas de téléphone sur sa fiche.`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const { data: sp } = await supabase.from('sites').select('site_principal_id').in('id', s.ids)
      const princ = new Set(((sp ?? []) as { site_principal_id: string | null }[]).map((x) => x.site_principal_id))
      const l = (await superviseursDuJour(env, env.jour)).filter((x) => (x.site_id && s.ids.includes(x.site_id)) || princ.has(x.site_principal_id))
      if (!l.length) return { texte: `Aucun superviseur affecté à ${s.nom} aujourd’hui.` }
      const lignes: string[] = []
      for (const sup of l) {
        const e = await env.chercherAgents(sup.nom)
        const tel = e.length === 1 ? (await supabase.from('employees').select('telephone').eq('id', e[0].id).maybeSingle()).data as { telephone: string | null } | null : null
        lignes.push(`${sup.nom} : ${tel?.telephone ?? 'pas de téléphone enregistré (les comptes n’ont pas de numéro ; aucune fiche agent à ce nom)'}`)
      }
      return { texte: `Superviseur de ${s.nom} :`, lignes }
    }

    /* ── 170. Fins de contrat sans remplaçant ── */
    case 170: {
      const fin = decaler(env.jour, 30)
      const [{ data: c }, { data: jp }, fi] = await Promise.all([
        supabase.from('contrats').select('employee_id, date_fin').eq('company_id', env.companyId).eq('archive', false).gte('date_fin', env.jour).lte('date_fin', fin),
        supabase.from('jours_planifies').select('site_id, jour').eq('company_id', env.companyId).gte('jour', env.jour),
        fiches(env),
      ])
      const planifies = new Set(((jp ?? []) as { site_id: string | null }[]).map((x) => x.site_id))
      const arrivants = new Set(fi.filter((x) => x.date_embauche && x.date_embauche >= decaler(env.jour, -15)).map((x) => x.site_id))
      const parId = new Map(fi.map((x) => [x.id, x]))
      const l = ((c ?? []) as { employee_id: string; date_fin: string }[]).filter((x) => parId.has(x.employee_id))
        .filter((x) => !planifies.has(parId.get(x.employee_id)!.site_id) && !arrivants.has(parId.get(x.employee_id)!.site_id))
      if (!l.length) return { texte: 'Aucune fin de contrat dans les 30 jours sans remplacement prévu (jours planifiés ou arrivée récente sur le site).' }
      return { texte: `${pl(l.length, 'contrat')} finissant d’ici le ${formatDateFr(fin)} sans personne de prévu sur le site :`, tableau: { colonnes: ['Agent', 'Site', 'Fin'], lignes: l.map((x) => [parId.get(x.employee_id)!.nom_prenom, parId.get(x.employee_id)!.site?.name ?? '', formatDateFr(x.date_fin)]), ids: l.map((x) => x.employee_id), titre: 'Sans remplaçant' } }
    }

    /* ── 171. Résumé pour le patron ── */
    case 171: {
      const [l, fi, rj, dep] = await Promise.all([
        pointages(env, du, finEcoulee), fiches(env),
        supabase.from('remplacant_journees').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).gte('date_jour', du).lte('date_jour', finEcoulee),
        supabase.from('employees').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).gte('date_sortie', du).lte('date_sortie', au),
      ])
      const c = compter(l)
      const taux = c.travail + c.absence ? Math.round((c.absence / (c.travail + c.absence)) * 1000) / 10 : 0
      const arrives = fi.filter((x) => x.date_embauche && x.date_embauche >= du).length
      let paie = ''
      if (salaires) { const lp = await lignesPaie(env, annee, mois); if (lp.length) paie = ` La masse nette du mois est de ${formatDH(lp.reduce((t, x) => t + Number(x.net_a_payer), 0))}.` }
      const texte = `${moisLisible(annee, mois)}${au > env.jour ? ` (au ${formatDateFr(env.jour)})` : ''} : ${fi.length} agents en poste, ${arrives} arrivée(s) et ${dep.count ?? 0} départ(s). ${c.travail} journées assurées pour ${c.absence} absences (${taux} %), ${c.maladie} jours de maladie et ${c.conge} de congé ; ${rj.count ?? 0} journées couvertes par des remplaçants.${paie}`
      return { texte: 'Résumé pour le patron, à copier :', brouillon: texte, montant: Boolean(paie) }
    }

    /* ── 172 / 199 / 227. Les sociétés ── */
    case 172: case 199: case 227: {
      const ss = i.n === 227 ? env.societes : env.societes.filter((x) => normaliser(x.name) === normaliser(i.texte ?? ''))
      if (!ss.length) return { texte: `Je ne trouve pas la société « ${i.texte} » parmi celles ouvertes à votre compte.` }
      const lignes: (string | number)[][] = []
      for (const s of ss) {
        const [e, si, ab] = await Promise.all([
          supabase.from('employees').select('id', { count: 'exact', head: true }).eq('company_id', s.id).is('date_sortie', null).is('archive_le', null),
          supabase.from('sites').select('id', { count: 'exact', head: true }).eq('company_id', s.id),
          supabase.from('pointages').select('id', { count: 'exact', head: true }).eq('company_id', s.id).eq('pointed_on', env.jour).eq('type_garde', 'AJ'),
        ])
        lignes.push([s.name, e.count ?? 0, si.count ?? 0, ab.count ?? 0])
      }
      if (i.n === 227) {
        const tot = lignes.reduce((t, x) => t + Number(x[1]), 0)
        return { texte: `${tot} agents en poste dans ${pl(ss.length, 'société')}.`, chiffre: { valeur: String(tot), legende: 'agents, toutes sociétés' }, tableau: { colonnes: ['Société', 'Agents', 'Sites', 'Absents aujourd’hui'], lignes: [...lignes, ['Total', tot, lignes.reduce((t, x) => t + Number(x[2]), 0), lignes.reduce((t, x) => t + Number(x[3]), 0)]], total: true, titre: 'Toutes sociétés' }, calcul: 'Agents sans date de sortie et non archivés, société par société (celles ouvertes à votre compte).' }
      }
      const [n, e, si, ab] = lignes[0]
      return i.n === 172
        ? { texte: `${n} : ${e} agents en poste.`, chiffre: { valeur: String(e), legende: `agents chez ${n}` } }
        : { texte: `${n} : ${e} agents en poste sur ${si} sites, ${ab} absent(s) aujourd’hui.`, choix: [{ libelle: `Passer à ${n}`, question: `passe à la société ${n}` }] }
    }
    case 173: {
      const s = env.societes.find((x) => normaliser(x.name) === normaliser(i.texte ?? '')) ?? env.societes.find((x) => normaliser(x.name).startsWith(normaliser(i.texte ?? '')))
      if (!s) return { texte: `La société « ${i.texte} » n’est pas ouverte à votre compte.` }
      if (s.id === env.companyId) return { texte: `Vous êtes déjà sur ${s.name}.` }
      return { texte: `Je passe à ${s.name}.`, special: { genre: 'societe', id: s.id } }
    }

    /* ── 175. Le suivi des corrections ── */
    case 175: {
      const l = env.prefs.suivis ?? []
      if (!l.length) return { texte: 'Aucune correction à revérifier. Après une correction faite avec l’assistant, je regarde le lendemain si le problème est revenu.' }
      return { texte: 'Corrections suivies :', lignes: l.map((x) => `${x.question} — corrigé le ${formatDateFr(x.jour)} (${x.avant} avant)`) }
    }

    /* ── 176. Remplacements par site ── */
    case 176: {
      const { data } = await supabase.from('remplacant_journees').select('site_id').eq('company_id', env.companyId).gte('date_jour', du).lte('date_jour', au)
      const sites = new Map((await sitesDeLaSociete(env)).map((s) => [s.id, s.name]))
      const par = new Map<string, number>()
      for (const x of (data ?? []) as { site_id: string | null }[]) par.set(sites.get(x.site_id ?? '') ?? 'Sans site', (par.get(sites.get(x.site_id ?? '') ?? 'Sans site') ?? 0) + 1)
      if (!par.size) return { texte: `Aucun remplacement en ${moisLisible(annee, mois)}.` }
      const lignes = [...par.entries()].sort((x, y) => y[1] - x[1])
      return { texte: `Remplacements par site en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Site', 'Journées'], lignes: [...lignes, ['Total', lignes.reduce((t, x) => t + x[1], 0)]], total: true, titre: 'Remplacements par site' }, graphique: lignes.slice(0, 12).map(([libelle, valeur]) => ({ libelle, valeur })) }
    }

    /* ── 177. Après un import ── */
    case 177: {
      const fi = (await fiches(env)).filter((x) => x.created_at >= `${decaler(env.jour, -7)}T00:00:00`)
      const l = fi.filter((x) => scoreFiche(x as unknown as Record<string, unknown>).score < 100)
      return listeAgents('Ajoutés ces 7 jours, fiche à compléter', l, ['Ajouté le', 'Manque'], (x) => [heure(x.created_at), scoreFiche(x as unknown as Record<string, unknown>).manque.join(', ')], fi.length ? 'Les agents ajoutés ces 7 jours ont une fiche complète.' : 'Aucun agent ajouté ces 7 derniers jours.')
    }

    /* ── 179 / 300. Les questions passées ── */
    case 179: case 300: {
      const miennes = env.echanges.filter((x) => x.de === 'moi')
      if (i.n === 300) {
        const hier = decaler(env.jour, -1)
        const q = [...miennes].reverse().find((x) => x.quand.slice(0, 10) === hier) ?? [...miennes].reverse().find((x) => x.quand.slice(0, 10) < env.jour)
        if (!q) return { texte: 'Je ne trouve pas de question d’hier.' }
        return { texte: `Je relance : « ${q.texte} »`, special: { genre: 'relancer', question: q.texte } }
      }
      const vues = new Set<string>()
      const l = [...miennes].reverse().filter((x) => { const k = normaliser(x.texte); if (vues.has(k)) return false; vues.add(k); return true }).slice(0, 15)
      if (!l.length) return { texte: 'Aucune question passée ce mois.' }
      return { texte: 'Vos dernières questions — un clic pour relancer :', choix: l.map((x) => ({ libelle: x.texte.slice(0, 60), question: x.texte })) }
    }

    /* ── 180. Les heures chargées ── */
    case 180: {
      const l = await journal(env, decaler(env.jour, -30), env.jour)
      const h = Array(24).fill(0) as number[]
      for (const x of l) h[Number(new Date(x.fait_le).toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', hour12: false }).slice(0, 2)) % 24]++
      const ouvrables = h.map((v, k) => ({ k, v })).filter((x) => x.k >= 7 && x.k <= 21)
      const calmes = [...ouvrables].sort((x, y) => x.v - y.v).slice(0, 3).map((x) => `${x.k} h`)
      const chargees = [...ouvrables].sort((x, y) => y.v - x.v).slice(0, 3).map((x) => `${x.k} h`)
      return { texte: `Sur 30 jours (${pl(l.length, 'geste')} au journal) : le plus chargé vers ${chargees.join(', ')} ; le plus calme vers ${calmes.join(', ')} — de bonnes heures pour publier une mise à jour.`,
        graphique: ouvrables.map((x) => ({ libelle: `${x.k} h`, valeur: x.v })), calcul: 'Chaque ligne du journal (pointage, fiche, paie) comptée à son heure, à Casablanca.' }
    }

    /* ── 183. La plus longue série de présence ── */
    case 183: {
      const d = i.du ?? `${annee}-01-01`, f = i.au ?? env.jour
      const l = await pointages(env, d, f)
      const par = new Map<string, Map<string, string>>()
      for (const p of l) { const m = par.get(p.employee_id) ?? new Map<string, string>(); m.set(p.pointed_on, p.type_garde ?? ''); par.set(p.employee_id, m) }
      const series: { id: string; n: number; fin: string }[] = []
      for (const [id, m] of par) {
        let n = 0, best = 0, fin = ''
        for (let x = d; x <= f; x = decaler(x, 1)) { if (TRAVAIL.includes(m.get(x) ?? '')) { n++; if (n > best) { best = n; fin = x } } else n = 0 }
        if (best > 0) series.push({ id, n: best, fin })
      }
      const top = series.sort((x, y) => y.n - x.n).slice(0, 10)
      if (!top.length) return { texte: 'Aucun jour travaillé sur la période.' }
      const noms = await nomsAgents(top.map((x) => x.id))
      return { texte: `Plus longues séries de jours travaillés d’affilée (${i.libelle ?? `du ${formatDateFr(d)} au ${formatDateFr(f)}`}) :`,
        tableau: { colonnes: ['Agent', 'Site', 'Jours d’affilée', 'Jusqu’au'], lignes: top.map((x) => [noms.get(x.id)?.nom ?? '', noms.get(x.id)?.site ?? '', x.n, formatDateFr(x.fin)]), ids: top.map((x) => x.id), titre: 'Séries' } }
    }

    /* ── 187. Ce qu'il a appris ── */
    case 187: {
      const s = Object.entries(env.prefs.surnoms ?? {})
      const appris = Object.keys(env.habitudes).filter((k) => k.startsWith('alias:')).map((k) => k.slice(6))
      const { data } = await supabase.from('assistant_partage').select('contenu').eq('company_id', env.companyId).eq('genre', 'apprentissage')
      const equipe = ((data ?? []) as { contenu: { surnoms?: Record<string, string> } }[]).flatMap((x) => Object.entries(x.contenu.surnoms ?? {}))
      if (!s.length && !appris.length && !equipe.length) return { texte: 'Je n’ai encore rien appris de particulier pour vous.' }
      const choix = env.admin ? s.slice(0, 8).map(([k]) => ({ libelle: `Oublier « ${k} »`, faire: async () => { const x = { ...(env.prefs.surnoms ?? {}) }; delete x[k]; env.majPrefs({ surnoms: x }); return { texte: `J’ai oublié « ${k} ».` } } })) : undefined
      return { texte: 'Ce que j’ai appris :', lignes: [...s.map(([k, v]) => `« ${k} » = ${v}`), ...equipe.map(([k, v]) => `« ${k} » = ${v} (équipe)`), ...appris.map((x) => `Phrase comprise : « ${x} »`)], choix }
    }

    /* ── 188. Ce qu'il sait faire ── */
    case 188: {
      const groupes: [string, number[]][] = [
        ['Pointage', [6, 50, 80, 121, 132, 192, 194, 195, 217, 277, 278, 279, 261, 243]], ['Agents', [17, 112, 126, 135, 142, 143, 166, 183, 197, 213, 280, 281, 315]],
        ['Sites', [19, 67, 154, 198, 252, 256, 310, 320]], ['Paie', [3, 31, 64, 144, 125, 159, 317, 298]], ['Superviseurs', [37, 96, 168, 218, 271, 323]],
        ['Remplaçants', [8, 176, 215, 274, 301, 302]], ['Documents', [41, 152, 157, 229, 303, 314]], ['Équipe', [85, 106, 210, 223, 238, 319, 326]],
      ]
      const toutes = new Map([...IDEES, ...IDEES2].map((x) => [x.n, x]))
      return { texte: 'Ce que je sais faire, par module (exemples) :', lignes: groupes.map(([g, ns]) => `${g} : ${ns.map((n) => toutes.get(n)?.libelle).filter(Boolean).slice(0, 6).join(' · ')}`),
        choix: [{ libelle: 'Commandes rapides /', question: '/aide' }] }
    }

    /* ── 190. Pourquoi il refuse ── */
    case 190: {
      if (!env.dernierRefus) return { texte: 'Je n’ai rien refusé récemment.' }
      return { texte: `Le dernier refus : « ${env.dernierRefus} ».`, lignes: [expliquerErreur(env.dernierRefus) ?? 'La base a refusé selon ses règles (droits du compte, mois validé, site tenu par un superviseur, agent sorti).'] }
    }

    /* ── 192. Des cases à l'avance ── */
    case 192: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        const cases: { agent: AgentP; date: string; lettre: Lettre }[] = []
        for (let d = i.du!; d <= i.au! && cases.length < 62; d = decaler(d, 1)) cases.push({ agent: ag, date: d, lettre: i.lettre! })
        const p = await preparerCases(env, cases, a(24) || true)
        return {
          texte: `${ag.nom_prenom} en ${LIBELLE_LETTRE[i.lettre!] ?? i.lettre} du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)} : ${pl(cases.length, 'case')}.`,
          action: { genre: 'plus', libelle: `Poser ${cases.length} × ${i.lettre} pour ${ag.nom_prenom}`, details: p.details, avertissements: p.avert.filter((x) => !/pas encore arrivé/.test(x)),
            cases: cases.map((c) => ({ employee_id: ag.id, nom: ag.nom_prenom, date: c.date, lettre: c.lettre })),
            executer: executerCasesPubliques(cases.map((c) => ({ employee_id: ag.id, nom: ag.nom_prenom, date: c.date, lettre: c.lettre }))) },
        }
      })
    }

    /* ── 193. Déplacer toute une annexe ── */
    case 193: {
      if (!env.peutAgir) return lectureSeule
      const [s1, s2] = await Promise.all([leSite(env, i.site), leSite(env, i.site2)])
      if (typeof s1 === 'string') return { texte: s1 }
      if (typeof s2 === 'string') return { texte: s2 }
      const ag = await fiches(env, { sites: s1.ids })
      if (!ag.length) return { texte: `Aucun agent à ${s1.nom}.` }
      return {
        texte: `Déplacer ${pl(ag.length, 'agent')} de ${s1.nom} vers ${s2.nom} (le pointage déjà fait ne bouge pas) :`,
        action: { genre: 'plus', libelle: `Déplacer ${ag.length} agents vers ${s2.nom}`, details: ag.map((x) => `${x.nom_prenom} : ${s1.nom} → ${s2.nom}`),
          executer: async () => {
            let n = 0
            for (const x of ag) { const r = await supabase.rpc('affecter_employe_annexe', { p_employee: x.id, p_site: s2.ids[0] }); if (r.error) return `${n} agent(s) déplacé(s) sur ${ag.length}. Arrêt — ${x.nom_prenom} : ${r.error.message}`; n++ }
            return `C’est fait : ${pl(n, 'agent')} sur ${s2.nom}.`
          } },
      }
    }

    /* ── 194. Combler les trous ── */
    case 194: {
      if (!env.peutAgir) return lectureSeule
      let agents: AgentP[]
      let titre: string
      if (i.site) {
        const s = await leSite(env, i.site)
        if (typeof s === 'string') return { texte: s }
        agents = (await fiches(env, { sites: s.ids })) as unknown as AgentP[]
        titre = s.nom
      } else {
        const r = await unAgent(env, i.agent, async (x) => ({ texte: '', agentLien: { id: x.id, nom: x.nom_prenom } }))
        if (!r.agentLien) return r
        agents = (await fiches(env)).filter((x) => x.id === r.agentLien!.id) as unknown as AgentP[]
        titre = r.agentLien.nom
      }
      const ids = agents.map((x) => x.id)
      const [mois_, hist] = await Promise.all([pointages(env, du, finEcoulee, { employes: ids }), pointages(env, decaler(du, -56), decaler(du, -1), { employes: ids })])
      const pris = new Set(mois_.map((p) => `${p.employee_id}|${p.pointed_on}`))
      const cases: { agent: AgentP; date: string; lettre: Lettre }[] = []
      for (const ag of agents) {
        const h = [...hist, ...mois_].filter((p) => p.employee_id === ag.id)
        if (h.length < 7) continue
        for (let d = du; d <= finEcoulee; d = decaler(d, 1)) {
          if (pris.has(`${ag.id}|${d}`)) continue
          const memeJour = h.filter((p) => jourSemaine(p.pointed_on) === jourSemaine(d)).map((p) => p.type_garde ?? '')
          const best = Object.entries(memeJour.reduce<Record<string, number>>((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {})).sort((x, y) => y[1] - x[1])[0]
          if (best && ['X', 'R'].includes(best[0]) && best[1] >= Math.max(2, memeJour.length * 0.6)) cases.push({ agent: ag, date: d, lettre: best[0] as Lettre })
        }
      }
      if (!cases.length) return { texte: `Aucun jour vide à combler à ${titre} avec une habitude claire (même lettre au moins 6 fois sur 10 le même jour de la semaine).` }
      const p = await preparerCases(env, cases.slice(0, 300), a(24))
      return {
        texte: `${pl(cases.length, 'case vide')} à combler à ${titre}, d’après l’habitude de chaque agent (X ou R seulement) :`,
        action: { genre: 'plus', libelle: `Combler ${cases.length} case(s)`, details: p.details, avertissements: p.avert,
          cases: cases.slice(0, 300).map((c) => ({ employee_id: c.agent.id, nom: c.agent.nom_prenom, date: c.date, lettre: c.lettre })),
          executer: executerCasesPubliques(cases.slice(0, 300).map((c) => ({ employee_id: c.agent.id, nom: c.agent.nom_prenom, date: c.date, lettre: c.lettre }))) },
      }
    }

    /* ── 195. Le rythme de la semaine ── */
    case 195: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        const [j1, j2] = (i.texte ?? 'lundi-vendredi').split('-').map((x) => JOURS.indexOf(x))
        const travaille = (n: number) => (j1 <= j2 ? n >= j1 && n <= j2 : n >= j1 || n <= j2)
        const l = await pointages(env, du, au, { employes: [ag.id] })
        const pris = new Set(l.map((p) => p.pointed_on))
        const cases: { agent: AgentP; date: string; lettre: Lettre }[] = []
        for (let d = du; d <= au; d = decaler(d, 1)) if (!pris.has(d)) cases.push({ agent: ag, date: d, lettre: travaille(jourSemaine(d)) ? 'X' : 'R' })
        if (!cases.length) return { texte: `Toutes les cases de ${ag.nom_prenom} sont déjà posées en ${moisLisible(annee, mois)}.` }
        const p = await preparerCases(env, cases, a(24))
        return { texte: `${ag.nom_prenom} : X du ${JOURS[j1]} au ${JOURS[j2]}, R les autres jours, sur ${pl(cases.length, 'case vide')} de ${moisLisible(annee, mois)} :`,
          action: { genre: 'plus', libelle: `Appliquer le rythme à ${ag.nom_prenom}`, details: p.details, avertissements: p.avert.filter((x) => !/pas encore arrivé/.test(x)),
            cases: cases.map((c) => ({ employee_id: ag.id, nom: ag.nom_prenom, date: c.date, lettre: c.lettre })),
            executer: executerCasesPubliques(cases.map((c) => ({ employee_id: ag.id, nom: ag.nom_prenom, date: c.date, lettre: c.lettre }))) } }
      })
    }

    /* ── 197. Les fiches complètes ── */
    case 197: {
      if (i.agent) return unAgent(env, i.agent, async (ag) => {
        const { data } = await supabase.from('employees').select(COLONNES_FICHE).eq('id', ag.id).maybeSingle()
        const s = scoreFiche((data ?? {}) as Record<string, unknown>)
        return { texte: s.score === 100 ? `La fiche de ${ag.nom_prenom} est complète.` : `Fiche de ${ag.nom_prenom} : ${s.score} %. Manque : ${s.manque.join(', ')}.`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
      const fi = await fiches(env)
      const l = fi.map((x) => ({ x, s: scoreFiche(x as unknown as Record<string, unknown>) })).filter((y) => y.s.score < 100).sort((p, q) => p.s.score - q.s.score)
      const moyenne = fi.length ? Math.round(fi.reduce((t, x) => t + scoreFiche(x as unknown as Record<string, unknown>).score, 0) / fi.length) : 100
      const r = listeAgents('Fiches incomplètes (les moins complètes d’abord)', l.map((y) => y.x), ['Score', 'Manque'], (x) => [`${l.find((y) => y.x === x)!.s.score} %`, l.find((y) => y.x === x)!.s.manque.join(', ')], 'Toutes les fiches en poste sont complètes.')
      return { ...r, texte: `${r.texte} Moyenne de la société : ${moyenne} %.`, calcul: `Champs comptés : ${CHAMPS_FICHE.map((x) => x[1]).join(', ')} (RIB et banque seulement pour les virements).` }
    }

    /* ── 198. La carte du site ── */
    case 198: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const [fi, l, sites, infos, sup] = await Promise.all([fiches(env, { sites: s.ids }), pointages(env, du, finEcoulee, { sites: s.ids }), sitesComplets(env), infosSites(env), superviseursDuJour(env, env.jour)])
      const site = sites.find((x) => x.id === s.ids[0])
      const aujourd = l.filter((p) => p.pointed_on === env.jour)
      const c = compter(l)
      const info = infos.get(s.ids[0]) ?? {}
      const princ = new Set(sites.filter((x) => s.ids.includes(x.id)).map((x) => x.site_principal_id))
      const sv = [...new Set(sup.filter((x) => (x.site_id && s.ids.includes(x.site_id)) || princ.has(x.site_principal_id)).map((x) => x.nom))]
      return {
        texte: `${s.nom} : ${pl(fi.length, 'agent')} en poste.`,
        lignes: [
          `Superviseur : ${sv.join(', ') || 'aucun (le bureau pointe)'}.`,
          `Aujourd’hui : ${compter(aujourd).travail} présent(s), ${compter(aujourd).absence} absent(s), ${fi.length - new Set(aujourd.map((p) => p.employee_id)).size} case(s) vide(s).`,
          `Ce mois : ${c.travail} jours travaillés, ${c.absence} absences, ${c.maladie} maladie, ${c.conge} congés.`,
          site?.fin_marche ? `Fin du marché : ${formatDateFr(site.fin_marche)}.` : 'Pas de date de fin de marché.',
          ...(site?.adresse ? [`Adresse : ${site.adresse}.`] : []),
          ...(info.contact ? [`Contact client : ${info.contact}.`] : []),
          ...(info.places != null ? [`Places prévues : ${info.places} (${fi.length >= info.places ? 'complet' : `${info.places - fi.length} vacante(s)`}).`] : []),
        ],
        groupe: { ids: fi.map((x) => x.id), libelle: `les agents de ${s.nom}` },
        source: { libelle: 'Sites', lien: 'sites' },
      }
    }

    /* ── 200. Pas de repos depuis 7 jours ── */
    case 200: {
      const d = decaler(env.jour, -6)
      const l = await pointages(env, d, env.jour)
      const par = new Map<string, string[]>()
      for (const p of l) par.set(p.employee_id, [...(par.get(p.employee_id) ?? []), p.type_garde ?? ''])
      const ids = [...par.entries()].filter(([, v]) => v.length >= 7 && v.every((x) => TRAVAIL.includes(x))).map(([k]) => k)
      if (!ids.length) return { texte: 'Aucun agent n’a travaillé 7 jours de suite sans repos.' }
      const noms = await nomsAgents(ids)
      return { texte: `${pl(ids.length, 'agent')} sans aucun repos depuis le ${formatDateFr(d)} :`, tableau: { colonnes: ['Agent', 'Site'], lignes: ids.map((x) => [noms.get(x)?.nom ?? '', noms.get(x)?.site ?? '']), ids, titre: 'Sans repos' }, groupe: { ids, libelle: 'les agents sans repos' } }
    }

    /* ── 201 / 202. Arrivées et départs du mois ── */
    case 201: {
      const fi = (await fiches(env, { sorties: true })).filter((x) => x.date_embauche && x.date_embauche >= du && x.date_embauche <= au)
      return listeAgents(`Arrivés en ${moisLisible(annee, mois)}`, fi, ['Site', 'Embauche'], (x) => [x.site?.name ?? '', formatDateFr(x.date_embauche!)], `Aucune arrivée en ${moisLisible(annee, mois)}.`, 201)
    }
    case 202: {
      const fi = (await fiches(env, { sorties: true })).filter((x) => x.date_sortie && x.date_sortie >= du && x.date_sortie <= au)
      return listeAgents(`Partis en ${moisLisible(annee, mois)}`, fi, ['Site', 'Sortie'], (x) => [x.site?.name ?? '', formatDateFr(x.date_sortie!)], `Aucun départ en ${moisLisible(annee, mois)}.`, 202)
    }

    /* ── 203. L'effectif sur l'année ── */
    case 203: {
      const fi = await fiches(env, { sorties: true })
      const g: { libelle: string; valeur: number }[] = []
      for (let m = 1; m <= 12; m++) {
        const [d, f] = bornes(annee, m)
        if (d > env.jour) break
        g.push({ libelle: MOIS_FR[m - 1].slice(0, 4), valeur: fi.filter((x) => (!x.date_embauche || x.date_embauche <= f) && (!x.date_sortie || x.date_sortie >= d)).length })
      }
      return { texte: `Effectif mois par mois en ${annee} (agents en poste à un moment du mois) :`, graphique: g, tableau: { colonnes: ['Mois', 'Agents'], lignes: g.map((x) => [x.libelle, x.valeur]), titre: `Effectif ${annee}` }, calcul: 'Un agent compte dans un mois s’il est embauché avant la fin du mois et pas sorti avant son début.' }
    }

    /* ── 208. Astuce ── */
    case 208: { const { astuceDuJour } = await import('./assistantIdees2'); return { texte: `Astuce : ${astuceDuJour(env.jour)}` } }

    /* ── 210. La FAQ de l'équipe ── */
    case 210: {
      if (i.quoi === 'ecrire') {
        if (!env.admin) return adminSeul
        const err = await partageEcrire(env, 'faq', { question: i.texte, reponse: i.pour })
        return err ? { texte: `Je n’ai pas pu l’enregistrer : ${err.message}` } : { texte: `Ajouté à la FAQ : « ${i.texte} ? » → ${i.pour}` }
      }
      const { data } = await supabase.from('assistant_partage').select('contenu').eq('company_id', env.companyId).eq('genre', 'faq').order('cree_le')
      const l = ((data ?? []) as { contenu: { question: string; reponse: string } }[])
      if (!l.length) return { texte: 'La FAQ est vide. Un administrateur écrit « FAQ : question ? réponse ».' }
      return { texte: `FAQ de l’équipe (${l.length}) :`, lignes: l.map((x) => `${x.contenu.question} ? → ${x.contenu.reponse}`) }
    }

    /* ── 319. Les mémos de l'équipe ── */
    case 319: {
      if (i.quoi !== 'voir') {
        if (!env.admin) return adminSeul
        const err = await partageEcrire(env, 'memo', { texte: i.texte })
        return err ? { texte: `Je n’ai pas pu l’épingler : ${err.message}` } : { texte: `Mémo épinglé en haut de l’assistant pour toute l’équipe : « ${i.texte} »` }
      }
      const { data } = await supabase.from('assistant_partage').select('contenu, cree_le').eq('company_id', env.companyId).eq('genre', 'memo').order('cree_le', { ascending: false }).limit(10)
      const l = (data ?? []) as { contenu: { texte?: string }; cree_le: string }[]
      if (!l.length) return { texte: 'Aucun mémo. Un administrateur écrit « Mémo : … ».' }
      return { texte: `Mémos de l’équipe (${l.length}) :`, lignes: l.map((x) => `${formatDateFr(x.cree_le.slice(0, 10))} : ${x.contenu.texte ?? ''}`) }
    }

    /* ── 213 / 245. Surveiller un agent ── */
    case 213: return unAgent(env, i.agent, async (ag) => {
      const l = (env.prefs.surveilles ?? []).filter((x) => x.id !== ag.id)
      if (i.quoi === 'arreter') { env.majPrefs({ surveilles: l }); return { texte: `Je ne surveille plus ${ag.nom_prenom}.` } }
      const pts = await pointages(env, du, au, { employes: [ag.id] })
      env.majPrefs({ surveilles: [...l, { id: ag.id, nom: ag.nom_prenom, empreinte: pts.map((p) => `${p.pointed_on}${p.type_garde}`).join(',') }] })
      return { texte: `Je surveille ${ag.nom_prenom} : un message à chaque changement de son pointage (je regarde toutes les 5 minutes tant que Pointage est ouvert).`, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })
    case 245: {
      const l = env.prefs.surveilles ?? []
      if (!l.length) return { texte: 'Vous ne suivez aucun agent. « Surveille Karim » pour commencer.' }
      const p = await pointages(env, env.jour, env.jour, { employes: l.map((x) => x.id) })
      return { texte: `${pl(l.length, 'agent suivi', 'agents suivis')} :`, tableau: { colonnes: ['Agent', 'Aujourd’hui'], lignes: l.map((x) => [x.nom, p.find((y) => y.employee_id === x.id)?.type_garde ?? 'vide']), ids: l.map((x) => x.id), titre: 'Agents suivis' } }
    }

    /* ── 214 / 271 / 323. Les superviseurs ── */
    case 214: case 271: {
      const us = await unUtilisateur(i.texte ?? '')
      if (!us.length) return { texte: `Je ne trouve pas de compte « ${i.texte} ».` }
      const u = us[0]
      const aff = (await superviseursDuJour(env, env.jour)).filter((x) => x.superviseur === u.user_id)
      const sites = await sitesComplets(env)
      const ids = [...new Set(aff.flatMap((x) => x.site_id ? [x.site_id] : sites.filter((s) => s.site_principal_id === x.site_principal_id).map((s) => s.id)))]
      if (!ids.length) return { texte: `${u.full_name || u.username} n’a aucun site aujourd’hui.` }
      const [l, fp] = await Promise.all([pointages(env, du, finEcoulee, { sites: ids }), supabase.from('fiches_presence').select('site_id, jour, soumise_le').in('site_id', ids).gte('jour', du).lte('jour', finEcoulee)])
      const lignes = ids.map((id) => {
        const c = compter(l.filter((p) => p.site_id === id))
        const fs = ((fp.data ?? []) as { site_id: string; jour: string; soumise_le: string | null }[]).filter((f) => f.site_id === id)
        const retard = fs.filter((f) => !f.soumise_le || f.soumise_le.slice(0, 10) > f.jour).length
        return [sites.find((s) => s.id === id)?.name ?? '', c.travail, c.absence, retard]
      })
      return { texte: `${u.full_name || u.username} : ${pl(ids.length, 'site')} (${moisLisible(annee, mois)}).`, tableau: { colonnes: ['Site', 'Travaillés', 'Absences', 'Fiches en retard'], lignes, titre: 'Sites du superviseur' } }
    }
    case 323: {
      const d = i.du ?? du, f = i.au ?? finEcoulee
      const [aff, sites, fp, l] = await Promise.all([superviseursDuJour(env, f), sitesComplets(env), supabase.from('fiches_presence').select('site_id, jour, soumise_le').eq('company_id', env.companyId).gte('jour', d).lte('jour', f), pointages(env, d, f)])
      const par = new Map<string, Set<string>>()
      for (const x of aff) { const s = par.get(x.nom) ?? new Set<string>(); (x.site_id ? [x.site_id] : sites.filter((y) => y.site_principal_id === x.site_principal_id).map((y) => y.id)).forEach((id) => s.add(id)); par.set(x.nom, s) }
      if (!par.size) return { texte: 'Aucun superviseur affecté.' }
      const fiches_ = (fp.data ?? []) as { site_id: string; jour: string; soumise_le: string | null }[]
      const lignes = [...par.entries()].map(([nom, ids]) => {
        const fs = fiches_.filter((x) => ids.has(x.site_id))
        const alheure = fs.filter((x) => x.soumise_le && x.soumise_le.slice(0, 10) <= x.jour).length
        const c = compter(l.filter((p) => ids.has(p.site_id ?? '')))
        return [nom, ids.size, fs.length ? `${Math.round((alheure / fs.length) * 100)} %` : '—', c.absence, c.travail + c.absence ? `${Math.round((c.absence / (c.travail + c.absence)) * 100)} %` : '—']
      })
      return { texte: `Superviseurs comparés (${formatDateFr(d)} → ${formatDateFr(f)}) :`, tableau: { colonnes: ['Superviseur', 'Sites', 'Fiches à l’heure', 'Absences', 'Taux d’absence'], lignes, titre: 'Superviseurs' } }
    }

    /* ── 215. Agents les plus remplacés ── */
    case 215: {
      const { data } = await supabase.from('remplacant_journees').select('employee_id').eq('company_id', env.companyId).gte('date_jour', du).lte('date_jour', au)
      const par = new Map<string, number>()
      for (const x of (data ?? []) as { employee_id: string | null }[]) if (x.employee_id) par.set(x.employee_id, (par.get(x.employee_id) ?? 0) + 1)
      if (!par.size) return { texte: `Aucun remplacement en ${moisLisible(annee, mois)}.` }
      const top = [...par.entries()].sort((x, y) => y[1] - x[1]).slice(0, 15)
      const noms = await nomsAgents(top.map((x) => x[0]))
      return { texte: `Agents les plus remplacés en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Agent', 'Site', 'Journées remplacées'], lignes: top.map(([id, n]) => [noms.get(id)?.nom ?? '', noms.get(id)?.site ?? '', n]), ids: top.map((x) => x[0]), titre: 'Plus remplacés' } }
    }

    /* ── 216. Absences par jour de la semaine ── */
    case 216: {
      const s = await siteOuTous(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const d = i.du ?? decaler(env.jour, -90), f = i.au ?? env.jour
      const l = await pointages(env, d, f, { lettres: ['AJ'], ...(s.ids ? { sites: s.ids } : {}) })
      const n = Array(7).fill(0) as number[]
      for (const p of l) n[jourSemaine(p.pointed_on)]++
      const ordre = [1, 2, 3, 4, 5, 6, 0]
      const max = ordre.reduce((m, k) => (n[k] > n[m] ? k : m), 1)
      if (!l.length) return { texte: `Aucune absence à ${s.nom} sur la période.` }
      return { texte: `${s.nom} : le ${JOURS[max]} a le plus d’absences (${n[max]} sur ${l.length}, depuis le ${formatDateFr(d)}).`, graphique: ordre.map((k) => ({ libelle: JOURS[k].slice(0, 3), valeur: n[k] })) }
    }

    /* ── 217 / 218. L'avancement du jour ── */
    case 217: {
      const s = await siteOuTous(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const [fi, l] = await Promise.all([fiches(env, s.ids ? { sites: s.ids } : {}), pointages(env, env.jour, env.jour, s.ids ? { sites: s.ids } : {})])
      const enPoste = fi.filter((x) => x.site_id)
      const faits = new Set(l.map((p) => p.employee_id))
      const fait = enPoste.filter((x) => faits.has(x.id)).length
      return { texte: `${enPoste.length - fait} case(s) restent à remplir aujourd’hui${s.ids ? ` à ${s.nom}` : ''} (${fait} sur ${enPoste.length}).`, progres: { fait, total: enPoste.length, libelle: 'cases du jour' },
        calcul: 'Agents en poste ayant un site, comparés aux cases posées aujourd’hui.', choix: [{ libelle: 'Avancement par superviseur', question: 'Avancement par superviseur' }] }
    }
    case 218: {
      const [aff, sites, fi, l] = await Promise.all([superviseursDuJour(env, env.jour), sitesComplets(env), fiches(env), pointages(env, env.jour, env.jour)])
      const faits = new Set(l.map((p) => p.employee_id))
      const par = new Map<string, Set<string>>()
      for (const x of aff) { const s = par.get(x.nom) ?? new Set<string>(); (x.site_id ? [x.site_id] : sites.filter((y) => y.site_principal_id === x.site_principal_id).map((y) => y.id)).forEach((id) => s.add(id)); par.set(x.nom, s) }
      if (!par.size) return { texte: 'Aucun superviseur affecté aujourd’hui.' }
      const lignes = [...par.entries()].map(([nom, ids]) => {
        const ag = fi.filter((x) => ids.has(x.site_id ?? ''))
        const f = ag.filter((x) => faits.has(x.id)).length
        return [nom, `${f} / ${ag.length}`, ag.length ? `${Math.round((f / ag.length) * 100)} %` : '—']
      }).sort((x, y) => parseInt(String(x[2])) - parseInt(String(y[2])))
      return { texte: 'Avancement du pointage du jour par superviseur :', tableau: { colonnes: ['Superviseur', 'Cases', 'Avancement'], lignes, titre: 'Avancement' } }
    }

    /* ── 220 / 237. Aide sur le compte, installation ── */
    case 220: return { texte: 'Changer votre mot de passe :', etapes: [
      { texte: 'Cliquez sur votre nom en haut à droite, puis « Réglages ».', lien: 'parametres?vue=reglages' },
      { texte: 'Section « Mon compte » : tapez l’ancien mot de passe, puis le nouveau deux fois.' },
      { texte: 'Enregistrez. Vous resterez connecté sur ce poste.' },
      { texte: 'Mot de passe oublié : un administrateur le remet à zéro dans Gestion > Utilisateurs.' },
    ] }
    case 237: return { texte: 'Installer Pointage sur un nouvel ordinateur Windows :', etapes: [
      { texte: `Téléchargez l’installateur : ${LIEN_WINDOWS}` }, { texte: 'Ouvrez le fichier et acceptez (Windows peut demander « Oui »).' },
      { texte: 'Connectez-vous : un administrateur doit accepter ce nouveau poste (Gestion > Connexions).' },
      { texte: 'Les mises à jour se font ensuite toutes seules.' }, { texte: 'Sans installer : ouvrez Pointage dans le navigateur (Chrome ou Edge).' },
    ] }

    /* ── 221. Qui peut faire quoi ── */
    case 221: {
      const t = normaliser(i.texte ?? '')
      const regles: [RegExp, string[], string][] = [
        [/valider la paie|valider le mois|cloturer/, ['admin'], 'valider la paie et clôturer'], [/paie|salaire|bulletin|virement/, ['admin', 'paie', 'validator'], 'voir la paie et les salaires'],
        [/pointer|pointage|grille/, ['admin', 'validator', 'superviseur'], 'pointer'], [/employe|fiche|agent|embauche/, ['admin', 'rh', 'validator'], 'modifier les fiches'],
        [/document|attestation|contrat/, ['admin', 'rh'], 'préparer les documents RH'], [/utilisateur|compte|droit|permission/, ['admin'], 'gérer les comptes'],
        [/conge|avance/, ['admin'], 'accepter les congés et avances'],
      ]
      const r = regles.find(([re]) => re.test(t))
      if (!r) return { texte: 'Dites l’action : « qui peut valider la paie ? », « qui peut pointer ? ».' }
      const us = (await utilisateurs()).filter((u) => r[1].includes(u.role))
      return { texte: `Peuvent ${r[2]} : les rôles ${r[1].join(', ')}${us.length ? ` — ${us.map((u) => u.full_name || u.username).join(', ')}` : ''}.`, lignes: ['Les permissions par section (Gestion > Utilisateurs) peuvent ouvrir ou fermer un écran pour un compte.'] }
    }

    /* ── 222. Changements de réglages ── */
    case 222: {
      const l = await journal(env, decaler(env.jour, -7), env.jour, { objets: ['parametres_programme', 'parametres_paie', 'regles_paie_generales'] })
      if (!l.length) return { texte: 'Aucun réglage changé ces 7 derniers jours.' }
      return { texte: `${pl(l.length, 'réglage changé', 'réglages changés')} cette semaine :`, tableau: { colonnes: ['Quand', 'Qui', 'Quoi'], lignes: l.map((x) => [heure(x.fait_le), x.auteur ?? '', x.resume ?? x.objet]), titre: 'Réglages changés' } }
    }

    /* ── 223. Les bugs ── */
    case 223: {
      if (i.quoi === 'liste') {
        if (!env.admin) return adminSeul
        const { data } = await supabase.from('assistant_partage').select('contenu, cree_le').eq('company_id', env.companyId).eq('genre', 'bug').order('cree_le', { ascending: false }).limit(50)
        const l = (data ?? []) as { contenu: { texte: string; par?: string; page?: string; image?: string }; cree_le: string }[]
        if (!l.length) return { texte: 'Aucun bug signalé.' }
        return { texte: `${pl(l.length, 'bug signalé', 'bugs signalés')} :`, tableau: { colonnes: ['Quand', 'Par', 'Écran', 'Bug', 'Image'], lignes: l.map((x) => [heure(x.cree_le), x.contenu.par ?? '', x.contenu.page ?? '', x.contenu.texte, x.contenu.image ? 'oui' : '']), titre: 'Bugs' } }
      }
      return { texte: `Je note le bug : « ${i.texte} ».`, choix: [
        { libelle: 'Envoyer', faire: async () => { const e = await partageEcrire(env, 'bug', { texte: i.texte, par: env.role, page: location.pathname }); return { texte: e ? `Pas envoyé : ${e.message}` : 'Bug enregistré pour l’administrateur.' } } },
        ...(a(224) ? [{ libelle: 'Envoyer avec une image de l’écran', faire: async () => {
          const image = await captureEcran()
          const e = await partageEcrire(env, 'bug', { texte: i.texte, par: env.role, page: location.pathname, image })
          return { texte: e ? `Pas envoyé : ${e.message}` : `Bug enregistré${image ? ' avec l’image de l’écran' : ' (l’image n’a pas pu être prise)'}.` }
        } }] : []),
      ] }
    }

    /* ── 225 / 226. Les jours fériés ── */
    case 225: case 226: {
      let jours: { nom: string; date: string }[]
      if (i.n === 225) {
        const d = i.date ?? env.jour
        const { data } = await supabase.from('jours_feries').select('nom, date_debut, date_fin').lte('date_debut', d).gte('date_fin', d)
        jours = [{ nom: ((data ?? []) as { nom: string }[])[0]?.nom ?? '', date: d }]
      } else {
        const { data } = await supabase.from('jours_feries').select('nom, date_debut, date_fin').lte('date_debut', au).gte('date_fin', du)
        jours = ((data ?? []) as { nom: string; date_debut: string; date_fin: string }[]).flatMap((f) => { const r: { nom: string; date: string }[] = []; for (let d = f.date_debut; d <= f.date_fin; d = decaler(d, 1)) if (d >= du && d <= au) r.push({ nom: f.nom, date: d }); return r })
        if (!jours.length) return { texte: `Aucun jour férié en ${moisLisible(annee, mois)}.` }
      }
      const lignes: (string | number)[][] = []
      for (const j of jours) {
        const [l, jp] = await Promise.all([pointages(env, j.date, j.date), supabase.from('jours_planifies').select('employee_id').eq('company_id', env.companyId).eq('jour', j.date)])
        const ids = [...new Set([...l.filter((p) => TRAVAIL.includes(p.type_garde ?? '') || p.type_garde === 'XF').map((p) => p.employee_id), ...((jp.data ?? []) as { employee_id: string | null }[]).map((x) => x.employee_id).filter(Boolean) as string[]])]
        const noms = await nomsAgents(ids)
        lignes.push([`${formatDateFr(j.date)}${j.nom ? ` (${j.nom})` : ''}`, ids.length, ids.slice(0, 12).map((x) => noms.get(x)?.nom).join(', ') + (ids.length > 12 ? '…' : '')])
      }
      if (i.n === 225 && !jours[0].nom) lignes.push(['', '', 'Ce jour n’est pas férié dans Pointage.'])
      return { texte: i.n === 225 ? `Le ${formatDateFr(jours[0].date)} : ${lignes[0][1]} agent(s) pointés ou planifiés au travail.` : `Fériés de ${moisLisible(annee, mois)} et agents prévus :`, tableau: { colonnes: ['Jour', 'Agents', 'Qui'], lignes, titre: 'Fériés' }, lignes: ['Un jour à venir n’a de cases que si l’automatisation ou un planning les a posées.'] }
    }

    /* ── 228. L'export en une phrase ── */
    case 228: {
      let sites: string[] | undefined, nom = 'société'
      if (i.site) { const s = await leSite(env, i.site); if (typeof s === 'string') return { texte: s }; sites = s.ids; nom = s.nom }
      const t = normaliser(i.texte ?? '')
      const possibles: [RegExp, string, (f: Fiche) => string | number][] = [
        [/telephone|tel|numero/, 'Téléphone', (f) => f.telephone ?? ''], [/cin|carte/, 'C.I.N.', (f) => f.cin ?? ''], [/cnss/, 'CNSS', (f) => f.cnss ?? ''],
        [/rib|banque|compte/, 'RIB', (f) => f.rib ?? ''], [/matricule/, 'Matricule', (f) => f.matricule ?? ''], [/adresse/, 'Adresse', (f) => f.adresse ?? ''],
        [/ville|quartier/, 'Ville', (f) => f.ville ?? ''], [/naissance|age/, 'Naissance', (f) => f.date_naissance ?? ''], [/embauche|anciennete/, 'Embauche', (f) => f.date_embauche ?? ''],
      ]
      const cols = possibles.filter(([re]) => re.test(t))
      const fi = await fiches(env, { sites })
      const colonnes = ['Nom', 'Site', ...cols.map((c) => c[1])]
      return { texte: `${pl(fi.length, 'agent')} de ${nom}, colonnes : ${colonnes.join(', ')}. Le fichier Excel se télécharge.`, special: { genre: 'excel', nom: `agents-${normaliser(nom).replace(/ /g, '-')}`, colonnes, lignes: fi.map((f) => [f.nom_prenom, f.site?.name ?? '', ...cols.map((c) => c[2](f))]) } }
    }

    /* ── 229. La feuille de présence vierge ── */
    case 229: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const fi = await fiches(env, { sites: s.ids })
      return { texte: `Feuille de présence — ${s.nom} — ${jourLisible(i.date ?? env.jour)} (${pl(fi.length, 'agent')}). Le bouton « Imprimer » la sort.`,
        tableau: { colonnes: ['Agent', 'C.I.N.', 'Présence', 'Signature'], lignes: fi.map((f) => [f.nom_prenom, f.cin ?? '', '', '']), titre: `Feuille ${s.nom} ${i.date ?? env.jour}` } }
    }

    /* ── 230 / 231 / 306 / 307 / 281. Les contrôles des fiches ── */
    case 230: case 307: {
      const fi = await fiches(env)
      const cle = (f: Fiche) => i.n === 230 ? chiffres(f.telephone).replace(/^212/, '0').slice(-9) : chiffres(f.rib)
      const par = new Map<string, Fiche[]>()
      for (const f of fi) { const k = cle(f); if (k.length >= 9) par.set(k, [...(par.get(k) ?? []), f]) }
      const doubles = [...par.values()].filter((g) => g.length > 1)
      if (!doubles.length) return { texte: i.n === 230 ? 'Aucun téléphone partagé par deux agents en poste.' : 'Aucun RIB partagé par deux agents en poste.' }
      const l = doubles.flat()
      return listeAgents(i.n === 230 ? 'Téléphones en double' : 'RIB en double', l, ['Site', i.n === 230 ? 'Téléphone' : 'RIB'], (f) => [f.site?.name ?? '', i.n === 230 ? f.telephone ?? '' : f.rib ?? ''], '', i.n)
    }
    case 231: {
      const fi = await fiches(env)
      const l = fi.map((f) => ({ f, m: [f.rib && refusRib(f.rib) ? 'RIB' : null, f.cnss && refusCnss(f.cnss) ? 'CNSS' : null].filter(Boolean) as string[] })).filter((x) => x.m.length)
      return listeAgents('RIB ou CNSS au mauvais format', l.map((x) => x.f), ['Site', 'Faux', 'RIB', 'CNSS'], (f) => { const x = l.find((y) => y.f === f)!; return [f.site?.name ?? '', x.m.join(', '), f.rib ?? '', f.cnss ?? ''] }, 'Tous les RIB (24 chiffres) et CNSS (9 chiffres) remplis ont la bonne longueur.', 231)
    }
    case 306: {
      const l = (await fiches(env)).filter((f) => f.telephone && !telephoneMarocain(f.telephone))
      return listeAgents('Téléphones pas au format marocain', l, ['Site', 'Téléphone'], (f) => [f.site?.name ?? '', f.telephone ?? ''], 'Tous les téléphones remplis sont au format marocain (05, 06, 07 ou 08 et 8 chiffres).', 306)
    }
    case 281: {
      const l = (await fiches(env)).filter((f) => !f.cnss || !chiffres(f.cnss))
      return listeAgents('Sans numéro CNSS', l, ['Site', 'Embauche'], (f) => [f.site?.name ?? '', f.date_embauche ? formatDateFr(f.date_embauche) : ''], 'Tous les agents en poste ont un numéro CNSS.', 281)
    }
    case 232: case 233: {
      const fi = await fiches(env)
      const l = fi.filter((f) => { const x = age(f.date_naissance, env.jour); return x != null && (i.n === 232 ? x >= 63 : x < 18) })
      return listeAgents(i.n === 232 ? 'Proches de la retraite (63 ans ou plus)' : 'Moins de 18 ans', l, ['Site', 'Âge', 'Naissance'], (f) => [f.site?.name ?? '', age(f.date_naissance, env.jour) ?? '', formatDateFr(f.date_naissance!)], i.n === 232 ? 'Aucun agent de 63 ans ou plus.' : 'Aucun agent de moins de 18 ans.')
    }
    case 280: {
      const n = i.nombre ?? 5
      const lim = `${Number(env.jour.slice(0, 4)) - n}${env.jour.slice(4)}`
      const l = (await fiches(env)).filter((f) => f.date_embauche && f.date_embauche <= lim).sort((x, y) => x.date_embauche!.localeCompare(y.date_embauche!))
      return listeAgents(`Plus de ${n} ans dans la société`, l, ['Site', 'Embauche', 'Années'], (f) => [f.site?.name ?? '', formatDateFr(f.date_embauche!), age(f.date_embauche, env.jour) ?? ''], `Aucun agent avec plus de ${n} ans d’ancienneté (date d’embauche).`)
    }
    case 282: {
      const fi = await fiches(env)
      const par = new Map<string, number>()
      for (const f of fi) { const v = (f.ville || 'Ville non renseignée').trim().toUpperCase(); par.set(v, (par.get(v) ?? 0) + 1) }
      const l = [...par.entries()].sort((x, y) => y[1] - x[1])
      return { texte: `Agents par ville (${pl(par.size, 'ville')}) — le quartier n’est pas un champ à part, il se lit dans l’adresse :`, tableau: { colonnes: ['Ville', 'Agents'], lignes: l, titre: 'Par ville' }, graphique: l.slice(0, 10).map(([libelle, valeur]) => ({ libelle, valeur })) }
    }

    /* ── 236. La sauvegarde ── */
    case 236: {
      const d = localStorage.getItem('pointage:derniere-sauvegarde')
      return { texte: d ? `Dernière sauvegarde Excel faite sur ce poste : ${heure(d)}.` : 'Aucune sauvegarde Excel du mois faite sur ce poste.', lignes: ['La sauvegarde de nuit de la base est faite par l’hébergeur (Supabase) : Pointage ne peut pas la lire, je ne peux donc pas la confirmer.'], choix: [{ libelle: 'Faire une sauvegarde maintenant', question: 'Fais une sauvegarde maintenant' }] }
    }

    /* ── 238. Envoyer un écran ── */
    case 238: {
      const us = await unUtilisateur(i.pour ?? '')
      if (us.length !== 1) return { texte: us.length ? `Plusieurs comptes correspondent à « ${i.pour} » : ${us.map((u) => u.full_name || u.username).join(', ')}.` : `Je ne trouve pas de compte « ${i.pour} ».` }
      const route = location.pathname.replace(/^\/c\/[^/]+\//, '') + location.search
      const e = await partageEcrire(env, 'ecran', { route, titre: document.title }, us[0].user_id)
      return e ? { texte: `Pas envoyé : ${e.message}` } : { texte: `Envoyé à ${us[0].full_name || us[0].username} : un bouton « Ouvrir » l’attend à l’ouverture de son assistant.` }
    }

    /* ── 239. Bilan du vendredi (aussi à la demande) ── */
    case 239: case 255: {
      const [y, m, j] = env.jour.split('-').map(Number)
      const lundi = decaler(env.jour, -((new Date(Date.UTC(y, m - 1, j)).getUTCDay() + 6) % 7))
      const [l, rj, sites] = await Promise.all([pointages(env, lundi, env.jour), supabase.from('remplacant_journees').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).gte('date_jour', lundi).lte('date_jour', env.jour), sitesDeLaSociete(env)])
      const nom = new Map(sites.map((s) => [s.id, s.name]))
      const par = new Map<string, typeof l>()
      for (const p of l) par.set(nom.get(p.site_id ?? '') ?? 'Sans site', [...(par.get(nom.get(p.site_id ?? '') ?? 'Sans site') ?? []), p])
      const c = compter(l)
      return { texte: `${i.n === 239 ? 'Bilan du vendredi' : 'Rapport de la semaine'} — du ${jourLisible(lundi)} au ${jourLisible(env.jour)} : ${c.travail} journées, ${c.absence} absences, ${c.maladie} maladie, ${rj.count ?? 0} remplacements.${i.n === 255 ? ' Le bouton « Imprimer » sort cette page.' : ''}`,
        tableau: { colonnes: ['Site', 'Travaillés', 'Absences', 'Maladie', 'Congés'], lignes: [...par.entries()].sort((x, z) => compter(z[1]).absence - compter(x[1]).absence).map(([n, ps]) => { const k = compter(ps); return [n, k.travail, k.absence, k.maladie, k.conge] }), titre: `Semaine du ${lundi}` } }
    }

    /* ── 240 / 318. Un numéro imprimé, un matricule ── */
    case 240: case 318: {
      if (i.n === 318 || i.quoi === 'matricule') {
        const { data } = await supabase.from('employees').select('id, nom_prenom, cin, matricule, company_id, site_id, date_sortie, site:sites(name)').eq('company_id', env.companyId).eq('matricule', i.nombre ?? Number(i.texte)).limit(3)
        const l = (data ?? []) as unknown as AgentP[]
        if (!l.length) return { texte: `Aucun agent avec le matricule ${i.nombre ?? i.texte}.` }
        return { texte: `Matricule ${i.nombre ?? i.texte} : ${l[0].nom_prenom}${l[0].site ? ` (${l[0].site.name})` : ''}${l[0].date_sortie ? ', sorti' : ''}.`, agentLien: { id: l[0].id, nom: l[0].nom_prenom }, choix: [{ libelle: 'Ouvrir sa fiche', lien: `employes?agent=${l[0].id}` }] }
      }
      if (/contrat/.test(i.quoi ?? '')) {
        const { data } = await supabase.from('contrats').select('employee_id, numero, date_debut, date_fin').eq('company_id', env.companyId).ilike('numero', `%${i.texte}%`).limit(5)
        const l = (data ?? []) as { employee_id: string; numero: string; date_debut: string; date_fin: string | null }[]
        if (!l.length) return { texte: `Aucun contrat numéro « ${i.texte} ».` }
        const noms = await nomsAgents(l.map((x) => x.employee_id))
        return { texte: `Contrat ${l[0].numero} : ${noms.get(l[0].employee_id)?.nom ?? ''}, du ${formatDateFr(l[0].date_debut)}${l[0].date_fin ? ` au ${formatDateFr(l[0].date_fin)}` : ''}.`, agentLien: { id: l[0].employee_id, nom: noms.get(l[0].employee_id)?.nom ?? '' }, choix: [{ libelle: 'Ouvrir sa fiche', lien: `employes?agent=${l[0].employee_id}` }] }
      }
      return { texte: `Les ${i.quoi}s imprimés n’ont pas de numéro enregistré dans Pointage : cherchez par le nom de l’agent, ou par « matricule … » ou « contrat … ».` }
    }

    /* ── 243. L'histoire d'une journée ── */
    case 243: {
      const d = i.date ?? decaler(env.jour, -1)
      const [l, jr, rj] = await Promise.all([
        pointages(env, d, d), journal(env, d, d),
        supabase.from('remplacant_journees').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).eq('date_jour', d),
      ])
      const c = compter(l)
      const par = new Map<string, number>()
      for (const x of jr) par.set(`${x.action} ${x.objet}`, (par.get(`${x.action} ${x.objet}`) ?? 0) + 1)
      const lib: Record<string, string> = { 'ajout pointages': 'cases posées', 'suppression pointages': 'cases effacées', 'modification pointages': 'cases changées', 'modification employees': 'fiches modifiées', 'ajout employees': 'agents ajoutés', 'sortie employees': 'sorties', 'retour employees': 'retours', 'fiche fiches_presence': 'fiches de superviseur', 'paie periodes_paie': 'gestes de paie' }
      const auteurs = [...new Set(jr.map((x) => x.auteur).filter(Boolean))]
      return { texte: `Le ${jourLisible(d)} : ${c.travail} présents, ${c.absence} absents, ${c.maladie} malades, ${c.conge} en congé, ${rj.count ?? 0} remplacements.`,
        lignes: [...[...par.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `${n} ${lib[k] ?? k}`), ...(auteurs.length ? [`Ont travaillé sur Pointage : ${auteurs.slice(0, 8).join(', ')}.`] : [])] }
    }

    /* ── 246. Personnes à appeler ── */
    case 246: {
      const [l, cg] = await Promise.all([pointages(env, env.jour, env.jour, { lettres: ['AJ'] }), supabase.from('notes').select('employee_id').eq('company_id', env.companyId).gte('cree_le', `${decaler(env.jour, -3)}T00:00:00`)])
      const avecNote = new Set(((cg.data ?? []) as { employee_id: string | null }[]).map((x) => x.employee_id))
      const ids = l.map((p) => p.employee_id).filter((x) => !avecNote.has(x))
      if (!ids.length) return { texte: 'Personne à appeler : aucun absent sans motif aujourd’hui.' }
      const { data } = await supabase.from('employees').select('id, nom_prenom, telephone, site:sites(name)').in('id', ids)
      const f = (data ?? []) as unknown as { id: string; nom_prenom: string; telephone: string | null; site: { name: string } | null }[]
      return { texte: `${pl(f.length, 'absent')} sans motif aujourd’hui, à appeler. Après l’appel, écrivez par exemple « ${f[0].nom_prenom.split(' ')[0]} malade, revient lundi ».`,
        tableau: { colonnes: ['Agent', 'Site', 'Téléphone'], lignes: f.map((x) => [x.nom_prenom, x.site?.name ?? '', x.telephone ?? '—']), ids: f.map((x) => x.id), titre: 'À appeler' } }
    }

    /* ── 247 / 248. Note après un appel, date de retour ── */
    case 247: return unAgent(env, i.agent, async (ag) => {
      const texte = `${i.quoi}${i.date ? `, retour prévu le ${formatDateFr(i.date)}` : ''} (noté après un appel).`
      return {
        texte: `Noter sur la fiche de ${ag.nom_prenom} : ${texte}`,
        action: { genre: 'plus', libelle: `Noter le motif${i.lettre ? ` et poser ${i.lettre} aujourd’hui` : ''}`, details: [`Note « ${i.quoi === 'malade' ? 'Malade' : 'Absence'} » : ${texte}`, ...(i.lettre ? [`${ag.nom_prenom} · ${jourLisible(env.jour)} → ${i.lettre}`] : [])],
          cases: i.lettre ? [{ employee_id: ag.id, nom: ag.nom_prenom, date: env.jour, lettre: i.lettre }] : undefined,
          executer: async () => {
            const n = await supabase.from('notes').insert({ company_id: env.companyId, auteur: env.userId, titre: `Motif d’absence : ${i.quoi}`, texte, type: i.quoi === 'malade' ? 'malade' : null, employee_id: ag.id, date_effet: i.date ?? null })
            if (n.error) return `La note n’a pas pu être enregistrée : ${n.error.message}`
            if (i.date) await partageEcrire(env, 'retour', { employee_id: ag.id, nom: ag.nom_prenom, retour: i.date, motif: i.quoi }, env.userId, decaler(i.date, 1))
            if (!i.lettre) return `C’est noté sur la fiche de ${ag.nom_prenom}.`
            const m = await supabase.rpc('marquer_present', { p_employee_id: ag.id, p_date: env.jour, p_type: i.lettre })
            return m.error ? `Note enregistrée, mais la case est refusée : ${m.error.message}` : `C’est noté, et ${ag.nom_prenom} est en ${i.lettre} aujourd’hui.${i.date ? ` Je préviens si il ou elle n’est pas revenu(e) le ${formatDateFr(i.date)}.` : ''}`
          } },
      }
    })
    case 248: {
      const { data } = await supabase.from('assistant_partage').select('contenu, quand').eq('company_id', env.companyId).eq('genre', 'retour').gte('quand', decaler(env.jour, -30)).order('quand')
      const l = (data ?? []) as { contenu: { employee_id: string; nom: string; retour: string; motif: string } }[]
      if (!l.length) return { texte: 'Aucune date de retour notée. Après un appel : « Karim malade, revient lundi ».' }
      const p = await pointages(env, decaler(env.jour, -30), env.jour, { employes: l.map((x) => x.contenu.employee_id) })
      const lignes = l.map((x) => {
        const revenu = p.some((y) => y.employee_id === x.contenu.employee_id && y.pointed_on >= x.contenu.retour && TRAVAIL.includes(y.type_garde ?? ''))
        return [x.contenu.nom, x.contenu.motif, formatDateFr(x.contenu.retour), x.contenu.retour > env.jour ? 'à venir' : revenu ? 'revenu' : 'PAS REVENU']
      })
      return { texte: `${pl(lignes.length, 'retour suivi', 'retours suivis')} :`, tableau: { colonnes: ['Agent', 'Motif', 'Retour prévu', 'État'], lignes, ids: l.map((x) => x.contenu.employee_id), titre: 'Retours' } }
    }

    /* ── 249. Le certificat médical ── */
    case 249: {
      const d = decaler(env.jour, -60)
      const traiterUn = async (ids: string[]) => {
        const [p, docs] = await Promise.all([pointages(env, d, env.jour, { employes: ids, lettres: ['M'] }), supabase.from('documents').select('employee_id, type, libelle, nom_fichier, created_at').in('employee_id', ids).gte('created_at', `${d}T00:00:00`)])
        const certif = new Set(((docs.data ?? []) as { employee_id: string; type: string | null; libelle: string | null; nom_fichier: string | null }[])
          .filter((x) => /certif|medical|médical|arret|arrêt/i.test(`${x.type} ${x.libelle} ${x.nom_fichier}`)).map((x) => x.employee_id))
        return { malades: [...new Set(p.map((x) => x.employee_id))], certif }
      }
      if (i.agent) return unAgent(env, i.agent, async (ag) => {
        const r = await traiterUn([ag.id])
        return { texte: r.certif.has(ag.id) ? `Oui : un certificat de ${ag.nom_prenom} est déposé (60 derniers jours).` : `Aucun certificat déposé pour ${ag.nom_prenom} ces 60 jours${r.malades.length ? ', alors qu’il ou elle a des jours M' : ''}.`, lignes: ['Le certificat compte s’il est déposé dans ses pièces (nom ou type contenant « certificat », « médical » ou « arrêt »).'], agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
      const p = await pointages(env, d, env.jour, { lettres: ['M'] })
      const ids = [...new Set(p.map((x) => x.employee_id))]
      if (!ids.length) return { texte: 'Aucun jour de maladie ces 60 derniers jours.' }
      const r = await traiterUn(ids)
      const sans = ids.filter((x) => !r.certif.has(x))
      if (!sans.length) return { texte: 'Chaque agent malade ces 60 jours a un certificat déposé.' }
      const noms = await nomsAgents(sans)
      return { texte: `${pl(sans.length, 'agent malade', 'agents malades')} sans certificat déposé (60 derniers jours) :`, tableau: { colonnes: ['Agent', 'Site', 'Jours M'], lignes: sans.map((x) => [noms.get(x)?.nom ?? '', noms.get(x)?.site ?? '', p.filter((y) => y.employee_id === x).length]), ids: sans, titre: 'Sans certificat' } }
    }

    /* ── 250. Les autres échéances ── */
    case 250: {
      if (i.quoi !== 'voir') return unAgent(env, i.agent, async (ag) => {
        const e = await partageEcrire(env, 'echeance', { employee_id: ag.id, nom: ag.nom_prenom, document: i.quoi, expire: i.date }, null, i.date)
        return e ? { texte: `Pas noté : ${e.message}` } : { texte: `Noté : ${i.quoi} de ${ag.nom_prenom} jusqu’au ${formatDateFr(i.date!)}. Il paraîtra dans « documents qui expirent » le mois venu.` }
      })
      const [{ data }, cin] = await Promise.all([
        supabase.from('assistant_partage').select('contenu, quand').eq('company_id', env.companyId).eq('genre', 'echeance').lte('quand', decaler(env.jour, 60)).order('quand'),
        supabase.from('employees').select('nom_prenom, cin_valide_jusqu_au').eq('company_id', env.companyId).is('date_sortie', null).lte('cin_valide_jusqu_au', decaler(env.jour, 60)).gte('cin_valide_jusqu_au', env.jour),
      ])
      const lignes = [
        ...((data ?? []) as { contenu: { nom: string; document: string; expire: string } }[]).map((x) => [x.contenu.nom, x.contenu.document, formatDateFr(x.contenu.expire)]),
        ...((cin.data ?? []) as { nom_prenom: string; cin_valide_jusqu_au: string }[]).map((x) => [x.nom_prenom, 'C.I.N.', formatDateFr(x.cin_valide_jusqu_au)]),
      ]
      if (!lignes.length) return { texte: 'Rien n’expire dans les 60 jours (C.I.N. et documents notés).' }
      return { texte: `${pl(lignes.length, 'document')} qui expire(nt) d’ici 60 jours :`, tableau: { colonnes: ['Agent', 'Document', 'Expire le'], lignes, titre: 'Échéances' }, lignes: ['Permis, certificats médicaux et autres papiers : notés avec « le permis de Karim expire le 3 mars ».'] }
    }

    /* ── 251 / 257 / 310. La fiche du site de l'assistant ── */
    case 251: case 257: case 310: {
      if (i.n === 310 && i.quoi !== 'ecrire') {
        const [infos, t] = await Promise.all([infosSites(env), supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour })])
        const l = ((t.data ?? []) as { site_id: string; nom: string; agents: number }[]).filter((x) => infos.get(x.site_id)?.places != null)
        if (!l.length) return { texte: 'Aucune place prévue n’est notée : Pointage ne connaît pas le nombre de places du marché. Notez-le avec « Souissi a 12 places ».' }
        const lignes = l.map((x) => [x.nom, infos.get(x.site_id)!.places!, x.agents, Math.max(0, infos.get(x.site_id)!.places! - x.agents)]).sort((x, y) => Number(y[3]) - Number(x[3]))
        return { texte: `${lignes.reduce((t2, x) => t2 + Number(x[3]), 0)} poste(s) vacant(s) sur les sites dont les places sont notées :`, tableau: { colonnes: ['Site', 'Places', 'Agents', 'Vacants'], lignes, titre: 'Postes vacants' } }
      }
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      if (i.n === 251 && i.quoi !== 'ecrire') {
        const info = (await infosSites(env)).get(s.ids[0])
        return { texte: info?.contact ? `Contact client de ${s.nom} : ${info.contact}.` : `Aucun contact client noté pour ${s.nom}. Notez-le avec « le contact client de ${s.nom} est … ».` }
      }
      if (!env.admin) return adminSeul
      const contenu = i.n === 251 ? { site_id: s.ids[0], contact: i.texte } : i.n === 257 ? { site_id: s.ids[0], seuil: i.nombre } : { site_id: s.ids[0], places: i.nombre }
      const e = await partageEcrire(env, 'site', contenu)
      return e ? { texte: `Pas noté : ${e.message}` } : { texte: i.n === 251 ? `Noté : contact client de ${s.nom} = ${i.texte}.` : i.n === 257 ? `Noté : seuil d’alerte de ${s.nom} = ${i.nombre} absent(s).` : `Noté : ${s.nom} a ${i.nombre} places prévues.` }
    }

    /* ── 252. L'adresse du site ── */
    case 252: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const site = (await sitesComplets(env)).find((x) => x.id === s.ids[0])
      if (!site?.adresse && site?.latitude == null) return { texte: `Pas d’adresse ni de position pour ${s.nom}. Ajoutez-les dans Sites.`, source: { libelle: 'Sites', lien: 'sites' } }
      const carte = site.latitude != null ? `https://www.google.com/maps?q=${site.latitude},${site.longitude}` : `https://www.google.com/maps/search/${encodeURIComponent(site.adresse ?? '')}`
      return { texte: `${s.nom} : ${site.adresse ?? 'adresse non saisie'}.`, lignes: [`Carte : ${carte}`] }
    }

    /* ── 253. Un message à tout un site ── */
    case 253: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const fi = await fiches(env, { sites: s.ids })
      const tels = fi.map((f) => f.telephone).filter(Boolean)
      return { texte: `Message pour les ${pl(fi.length, 'agent')} de ${s.nom} (${tels.length} numéro(s)) — rien n’est envoyé, à copier :`, brouillon: `Bonjour à toute l’équipe de ${s.nom},\n${(i.texte ?? '').replace(/^./, (c) => c.toUpperCase())}\nMerci.\nLa direction`, lignes: tels.length ? [`Numéros : ${tels.join(', ')}`] : undefined }
    }

    /* ── 254. Le résumé en arabe ── */
    case 254: {
      const s = await siteOuTous(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const l = await pointages(env, du, finEcoulee, s.ids ? { sites: s.ids } : {})
      const c = compter(l)
      const MOIS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر']
      return { texte: `ملخص ${s.ids ? `موقع ${s.nom}` : 'الشركة'} — ${MOIS_AR[mois - 1]} ${annee}`, rtl: true,
        tableau: { colonnes: ['البيان', 'العدد'], lignes: [['عدد العمال', new Set(l.map((p) => p.employee_id)).size], ['أيام العمل', c.travail], ['الغياب', c.absence], ['المرض', c.maladie], ['العطل', c.conge]], titre: 'ملخص' },
        lignes: ['زر « Imprimer » يطبع هذه الصفحة.'] }
    }

    /* ── 256. Les alertes personnelles ── */
    case 256: {
      if (i.quoi === 'voir') {
        const l = env.prefs.alertesPerso ?? []
        return l.length ? { texte: 'Vos alertes :', lignes: l.map((x) => `${x.site} : plus de ${x.seuil} absent(s)`), choix: [{ libelle: 'Tout retirer', faire: async () => { env.majPrefs({ alertesPerso: [] }); return { texte: 'Alertes retirées.' } } }] } : { texte: 'Aucune alerte personnelle. « Préviens-moi si Souissi a plus de 3 absents ».' }
      }
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      env.majPrefs({ alertesPerso: [...(env.prefs.alertesPerso ?? []).filter((x) => x.site !== s.nom), { site: s.nom, seuil: i.nombre ?? 3 }] })
      return { texte: `D’accord : je vous préviens si ${s.nom} a plus de ${i.nombre} absent(s) (je regarde toutes les 30 minutes tant que Pointage est ouvert).` }
    }

    /* ── 258. Simulation de transfert ── */
    case 258: return unAgent(env, i.agent, async (ag) => {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const [infos, t] = await Promise.all([infosSites(env), supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour })])
      const tab = (t.data ?? []) as { site_id: string; nom: string; agents: number }[]
      const de = tab.find((x) => x.site_id === ag.site_id), vers = tab.find((x) => x.site_id === s.ids[0])
      const lig = (x: typeof de, delta: number) => x ? [x.nom, x.agents, x.agents + delta, infos.get(x.site_id)?.places ?? '—'] : ['—', '', '', '']
      return { texte: `Si ${ag.nom_prenom} passe de ${de?.nom ?? 'sans site'} à ${s.nom} (rien n’est fait) :`, tableau: { colonnes: ['Site', 'Avant', 'Après', 'Places prévues'], lignes: [lig(de, -1), lig(vers, 1)], titre: 'Simulation' },
        choix: [{ libelle: 'Faire le transfert', question: `transfère ${ag.nom_prenom} à ${s.nom}` }] }
    })

    /* ── 259 / 274. Manques à venir, remplaçants de demain ── */
    case 259: case 274: {
      const d1 = i.n === 274 ? decaler(env.jour, 1) : (() => { const [y, m, j] = env.jour.split('-').map(Number); return decaler(env.jour, 7 - ((new Date(Date.UTC(y, m - 1, j)).getUTCDay() + 6) % 7)) })()
      const d2 = i.n === 274 ? d1 : decaler(d1, 6)
      const [cg, ret, t, infos] = await Promise.all([
        supabase.from('conges').select('employee_id, date_debut, date_fin').eq('company_id', env.companyId).lte('date_debut', d2).gte('date_fin', d1),
        supabase.from('assistant_partage').select('contenu').eq('company_id', env.companyId).eq('genre', 'retour').gt('quand', d1),
        supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour }), infosSites(env),
      ])
      const absents = [...((cg.data ?? []) as { employee_id: string }[]).map((x) => x.employee_id), ...((ret.data ?? []) as { contenu: { employee_id: string } }[]).map((x) => x.contenu.employee_id)]
      const noms = await nomsAgents(absents)
      const par = new Map<string, Set<string>>()
      for (const id of absents) { const s = noms.get(id)?.site_id ?? ''; const x = par.get(s) ?? new Set<string>(); x.add(id); par.set(s, x) }
      const tab = new Map(((t.data ?? []) as { site_id: string; nom: string; agents: number }[]).map((x) => [x.site_id, x]))
      const lignes = [...par.entries()].map(([sid, ids]) => {
        const x = tab.get(sid)
        const seuil = infos.get(sid)?.seuil
        return [x?.nom ?? 'Sans site', ids.size, x?.agents ?? '', seuil != null ? (ids.size > seuil ? 'au-dessus du seuil' : '') : (x && ids.size / Math.max(1, x.agents) >= 0.2 ? '20 % ou plus' : '')]
      }).sort((x, y) => Number(y[1]) - Number(x[1]))
      if (!lignes.length) return { texte: i.n === 274 ? 'Demain, aucun congé ni retour attendu : pas de remplaçant à prévoir d’après ce que Pointage connaît.' : 'La semaine prochaine, aucun congé enregistré.' }
      return { texte: i.n === 274 ? `Demain (${jourLisible(d1)}) : ${pl(absents.length, 'remplaçant')} à prévoir d’après les congés et les retours attendus.` : `Semaine du ${jourLisible(d1)} : sites touchés par les congés.`,
        tableau: { colonnes: ['Site', 'Absents prévus', 'Agents', 'Risque'], lignes, titre: i.n === 274 ? 'Demain' : 'Semaine prochaine' }, lignes: ['Une absence non prévenue n’est pas connue d’avance : ce compte ne prend que les congés et les retours notés.'] }
    }

    /* ── 260. Un agent, ce mois et le mois dernier ── */
    case 260: return unAgent(env, i.agent, async (ag) => {
      const [y0, m0] = mois === 1 ? [annee - 1, 12] : [annee, mois - 1]
      const [d0, f0] = bornes(y0, m0)
      const [l0, l1] = await Promise.all([pointages(env, d0, f0, { employes: [ag.id] }), pointages(env, du, finEcoulee, { employes: [ag.id] })])
      const c0 = compter(l0), c1 = compter(l1)
      return { texte: `${ag.nom_prenom} : ${c1.travail} jours travaillés en ${moisLisible(annee, mois)}${au > env.jour ? ' (en cours)' : ''}, contre ${c0.travail} en ${moisLisible(y0, m0)}.`,
        tableau: { colonnes: ['', moisLisible(y0, m0), moisLisible(annee, mois)], lignes: [['Travaillés', c0.travail, c1.travail], ['Absences', c0.absence, c1.absence], ['Maladie', c0.maladie, c1.maladie], ['Congés', c0.conge, c1.conge]], titre: 'Mois par mois' }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })

    /* ── 261. Correction rapide ── */
    case 261: {
      if (!env.peutAgir) return lectureSeule
      const cases = env.derniereAction ?? []
      const n = normaliser(i.agent ?? '')
      const c = cases.find((x) => normaliser(x.nom).split(' ').some((m) => m.startsWith(n) || n.startsWith(m)))
      if (!c) return { texte: `Je n’ai pas changé de case de « ${i.agent} » juste avant. Dites la date : « marque ${i.agent} ${LIBELLE_LETTRE[i.lettre!] ?? i.lettre} le … ».` }
      const p = await preparerCases(env, [{ agent: { id: c.employee_id, nom_prenom: c.nom } as AgentP, date: c.date, lettre: i.lettre! }], a(24))
      return { texte: `Je corrige la case que je viens de changer :`, action: { genre: 'plus', libelle: `Corriger ${c.nom}`, details: p.details, avertissements: p.avert, cases: [{ employee_id: c.employee_id, nom: c.nom, date: c.date, lettre: i.lettre! }], executer: executerCasesPubliques([{ employee_id: c.employee_id, nom: c.nom, date: c.date, lettre: i.lettre! }]) } }
    }

    /* ── 262. Une liste de noms collée ── */
    case 262: {
      const lignes: (string | number)[][] = []
      const ids: (string | null)[] = []
      const l = (i.liste ?? []).slice(0, 60)
      const p = await pointages(env, env.jour, env.jour)
      for (const nom of l) {
        const t = await env.chercherAgents(nom)
        if (t.length === 1) { lignes.push([nom, t[0].nom_prenom, t[0].site?.name ?? '', t[0].date_sortie ? `sorti le ${formatDateFr(t[0].date_sortie)}` : p.find((x) => x.employee_id === t[0].id)?.type_garde ?? 'vide aujourd’hui']); ids.push(t[0].id) }
        else { lignes.push([nom, t.length ? `${t.length} agents possibles` : 'introuvable', '', '']); ids.push(null) }
      }
      return { texte: `Situation des ${pl(l.length, 'nom')} collés :`, tableau: { colonnes: ['Nom collé', 'Agent', 'Site', 'Aujourd’hui'], lignes, ids, titre: 'Liste collée' } }
    }

    /* ── 264 / 265. Les agents récents ── */
    case 264: case 265: {
      const l = env.prefs.agentsRecents ?? []
      if (!l.length) return { texte: 'Aucun agent consulté récemment.' }
      if (i.n === 264) {
        const n = normaliser(i.agent ?? '')
        const x = n ? l.find((y) => normaliser(y.nom).includes(n)) : l[1] ?? l[0]
        if (!x) return { texte: `« ${i.agent} » n’est pas parmi les agents consultés récemment.` }
        env.aller(`employes?agent=${x.id}`)
        return { texte: `J’ouvre la fiche de ${x.nom}.`, agentLien: x }
      }
      return { texte: 'Agents consultés récemment :', choix: l.slice(0, 8).map((x) => ({ libelle: x.nom, lien: `employes?agent=${x.id}` })) }
    }

    /* ── 272. Fiches incomplètes ── */
    case 272: {
      const [{ data: fp }, t] = await Promise.all([
        supabase.from('fiches_presence').select('id, site_id, statut, fiches_presence_lignes(id)').eq('company_id', env.companyId).eq('jour', env.jour),
        supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour }),
      ])
      const tab = new Map(((t.data ?? []) as { site_id: string; nom: string; agents: number; superviseur_nom: string | null }[]).map((x) => [x.site_id, x]))
      const l = ((fp ?? []) as { site_id: string; statut: string; fiches_presence_lignes: { id: string }[] }[])
        .map((f) => ({ f, s: tab.get(f.site_id) })).filter((x) => x.s && x.f.fiches_presence_lignes.length < x.s.agents)
      if (!l.length) return { texte: 'Aucune fiche du jour incomplète : chaque fiche reçue a autant de lignes que d’agents sur le site.' }
      return { texte: `${pl(l.length, 'fiche incomplète', 'fiches incomplètes')} aujourd’hui :`, tableau: { colonnes: ['Site', 'Superviseur', 'Lignes', 'Agents', 'Manquent'], lignes: l.map((x) => [x.s!.nom, x.s!.superviseur_nom ?? '', x.f.fiches_presence_lignes.length, x.s!.agents, x.s!.agents - x.f.fiches_presence_lignes.length]), titre: 'Fiches incomplètes' }, source: { libelle: 'Fiches des superviseurs', lien: 'espace-superviseur' } }
    }

    /* ── 275. Agents disponibles ── */
    case 275: {
      const [fi, sites, t] = await Promise.all([fiches(env), sitesComplets(env), supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour })])
      const nomsAnnexesTous = new Set(sites.filter((s) => /^tous$/i.test(s.name.trim()) || sites.some((p) => p.id !== s.id && p.site_principal_id === s.site_principal_id && normaliser(s.name) === 'tous')).map((s) => s.id))
      const dispo = fi.filter((f) => !f.site_id || nomsAnnexesTous.has(f.site_id))
      const manque = ((t.data ?? []) as { nom: string; agents: number; pointes: number }[]).filter((x) => x.agents > 0 && x.pointes < x.agents).map((x) => x.nom).slice(0, 5)
      if (!dispo.length) return { texte: 'Aucun agent sans site en ce moment. Pour un remplacement ponctuel : « Qui peut remplacer … demain ? ».' }
      return { ...listeAgents('Agents disponibles (sans site ou dans une annexe « Tous »)', dispo, ['Ville', 'Téléphone'], (f) => [f.ville ?? '', f.telephone ?? ''], ''),
        lignes: manque.length ? [`Sites où des cases manquent aujourd’hui : ${manque.join(', ')}.`] : undefined }
    }

    /* ── 276. Une lettre inconnue ── */
    case 276: {
      const l = (i.texte ?? '').toUpperCase()
      const proches: Record<string, string> = { A: 'AJ (absence)', P: 'X (présent)', S: 'M (maladie) ?', K: 'C (congé) ?', J: 'AJ (absence) ?', V: 'X (présent) ?', D: 'XX (deux gardes) ?', N: 'R (repos) ?' }
      return { texte: `La lettre « ${l} » n’existe pas dans Pointage. ${proches[l] ? `Vous vouliez peut-être ${proches[l]}.` : ''}`, lignes: ['Les lettres : X présent, XX deux gardes, RT repos travaillé, R repos, F férié, XF férié travaillé, M maladie, C congé, A absent.'] }
    }

    /* ── 277. Saisies bizarres ── */
    case 277: {
      const hist = await pointages(env, decaler(du, -90), finEcoulee)
      const par = new Map<string, Map<string, number>>()
      for (const p of hist.filter((x) => x.pointed_on < du)) { const m = par.get(p.employee_id) ?? new Map<string, number>(); m.set(p.type_garde ?? '', (m.get(p.type_garde ?? '') ?? 0) + 1); par.set(p.employee_id, m) }
      const bizarres = hist.filter((p) => p.pointed_on >= du).filter((p) => {
        const m = par.get(p.employee_id)
        if (!m) return false
        const total = [...m.values()].reduce((t2, v) => t2 + v, 0)
        return total >= 30 && !m.has(p.type_garde ?? '') && ['XX', 'RT', 'XF', 'C'].includes(p.type_garde ?? '')
      })
      if (!bizarres.length) return { texte: `Aucune saisie inhabituelle en ${moisLisible(annee, mois)} (une lettre jamais vue chez l’agent sur 3 mois).` }
      const noms = await nomsAgents(bizarres.map((x) => x.employee_id))
      return { texte: `${pl(bizarres.length, 'case inhabituelle', 'cases inhabituelles')} — lettre jamais posée chez l’agent les 3 mois d’avant :`, tableau: { colonnes: ['Agent', 'Site', 'Jour', 'Lettre'], lignes: bizarres.slice(0, 100).map((p) => [noms.get(p.employee_id)?.nom ?? '', noms.get(p.employee_id)?.site ?? '', formatDateFr(p.pointed_on), p.type_garde ?? '']), ids: bizarres.slice(0, 100).map((p) => p.employee_id), titre: 'Saisies inhabituelles' } }
    }

    /* ── 279. Copier le rythme d'un agent ── */
    case 279: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, (src) => unAgent(env, i.agent2, async (dst) => {
        const l = await pointages(env, du, au, { employes: [src.id, dst.id] })
        const pris = new Set(l.filter((p) => p.employee_id === dst.id).map((p) => p.pointed_on))
        const cases = l.filter((p) => p.employee_id === src.id && !pris.has(p.pointed_on) && ['X', 'R', 'XX', 'RT'].includes(p.type_garde ?? ''))
          .map((p) => ({ agent: dst as AgentP, date: p.pointed_on, lettre: p.type_garde as Lettre }))
        if (!cases.length) return { texte: `Rien à copier : les jours de ${src.nom_prenom} sont déjà remplis chez ${dst.nom_prenom}, ou vides.` }
        const pc = await preparerCases(env, cases, a(24))
        return { texte: `${dst.nom_prenom} reprend le rythme de ${src.nom_prenom} sur ${pl(cases.length, 'jour vide', 'jours vides')} de ${moisLisible(annee, mois)} :`,
          action: { genre: 'plus', libelle: `Copier le rythme sur ${dst.nom_prenom}`, details: pc.details, avertissements: pc.avert.filter((x) => !/pas encore arrivé/.test(x)),
            cases: cases.map((c) => ({ employee_id: dst.id, nom: dst.nom_prenom, date: c.date, lettre: c.lettre })),
            executer: executerCasesPubliques(cases.map((c) => ({ employee_id: dst.id, nom: dst.nom_prenom, date: c.date, lettre: c.lettre }))) } }
      }))
    }

    /* ── 283 / 284 / 285. Les transferts et la rotation ── */
    case 283: case 284: case 285: {
      const d = i.n === 283 ? du : decaler(env.jour, i.n === 284 ? -60 : -90)
      const f = i.n === 283 ? au : env.jour
      const [l, sites] = await Promise.all([journal(env, d, f, { objet: 'employees', action: 'modification' }), sitesDeLaSociete(env)])
      const nom = new Map(sites.map((s) => [s.id, s.name]))
      const tr = l.flatMap((x) => changements(x.details).filter((c) => c.champ === 'site_id' && c.avant).map((c) => ({ id: x.objet_id ?? '', quand: x.fait_le, de: String(c.avant), vers: String(c.apres) })))
      if (i.n === 285) {
        const fi = await fiches(env, { sorties: true })
        const st = new Map<string, { arr: number; dep: number }>()
        const plus = (s: string, k: 'arr' | 'dep') => { const n = nom.get(s); if (!n) return; const x = st.get(n) ?? { arr: 0, dep: 0 }; x[k]++; st.set(n, x) }
        for (const t of tr) { plus(t.vers, 'arr'); plus(t.de, 'dep') }
        for (const e of fi) { if (e.date_embauche && e.date_embauche >= d && e.site_id) plus(e.site_id, 'arr'); if (e.date_sortie && e.date_sortie >= d && e.site_id) plus(e.site_id, 'dep') }
        const lignes = [...st.entries()].map(([n, x]) => [n, x.arr, x.dep, x.arr + x.dep]).sort((x, y) => Number(y[3]) - Number(x[3]))
        if (!lignes.length) return { texte: 'Aucune arrivée ni départ sur 3 mois.' }
        return { texte: `Rotation par site depuis le ${formatDateFr(d)} (embauches, sorties et transferts) :`, tableau: { colonnes: ['Site', 'Arrivées', 'Départs', 'Total'], lignes, titre: 'Rotation' } }
      }
      const parAgent = new Map<string, typeof tr>()
      for (const t of tr) parAgent.set(t.id, [...(parAgent.get(t.id) ?? []), t])
      const garder = [...parAgent.entries()].filter(([, v]) => (i.n === 284 ? v.length >= 2 : v.length >= 1))
      if (!garder.length) return { texte: i.n === 283 ? `Aucun transfert en ${moisLisible(annee, mois)}.` : 'Aucun agent déplacé deux fois ou plus en 60 jours.' }
      const noms = await nomsAgents(garder.map((x) => x[0]))
      return { texte: i.n === 283 ? `${pl(garder.length, 'agent')} a/ont changé de site en ${moisLisible(annee, mois)} :` : `${pl(garder.length, 'agent')} déplacé(s) plusieurs fois en 60 jours :`,
        tableau: { colonnes: ['Agent', 'Transferts'], lignes: garder.map(([id, v]) => [noms.get(id)?.nom ?? '', v.map((t) => `${nom.get(t.de) ?? '?'} → ${nom.get(t.vers) ?? '?'} (${formatDateFr(t.quand.slice(0, 10))})`).join(' ; ')]), ids: garder.map((x) => x[0]), titre: 'Transferts' } }
    }

    /* ── 286. Nouveaux agents sans site ── */
    case 286: {
      const [fi, sites] = await Promise.all([fiches(env), sitesComplets(env)])
      const tous = new Set(sites.filter((s) => normaliser(s.name) === 'tous').map((s) => s.id))
      const l = fi.filter((f) => f.created_at <= `${decaler(env.jour, -2)}T23:59:59` && f.created_at >= `${decaler(env.jour, -30)}T00:00:00` && (!f.site_id || tous.has(f.site_id)))
      return listeAgents('Nouveaux agents sans site après 2 jours', l, ['Ajouté le'], (f) => [heure(f.created_at)], 'Aucun nouvel agent (30 derniers jours) sans site après 2 jours.')
    }

    /* ── 287. Le rappel de clôture ── */
    case 287: return { texte: `Fin du mois dans ${Number(au.slice(8)) - Number(env.jour.slice(8))} jour(s) : ce qui reste à faire.`, choix: [{ libelle: 'Checklist de clôture', question: 'Le mois est prêt à clôturer ?' }, { libelle: 'Avancement du jour', question: 'Combien de cases restent à remplir aujourd’hui ?' }] }

    /* ── 292. Une erreur expliquée ── */
    case 292: {
      const e = expliquerErreur(i.texte ?? '')
      return { texte: e ?? `Je ne connais pas ce message (« ${(i.texte ?? '').trim()} »). Notez ce que vous faisiez et signalez-le : « Signale un bug : … ».` }
    }

    /* ── 293. Ça a enregistré ? ── */
    case 293: {
      const { data } = await supabase.from('journal').select('fait_le, resume, action, objet').eq('company_id', env.companyId).eq('user_id', env.userId).order('fait_le', { ascending: false }).limit(1)
      const x = ((data ?? []) as { fait_le: string; resume: string | null }[])[0]
      const file = (() => { try { return JSON.parse(localStorage.getItem('pointage:file-hors-ligne') ?? '[]').length as number } catch { return 0 } })()
      const lignes = file ? [`${pl(file, 'saisie')} attend(ent) le retour du réseau sur ce poste.`] : []
      if (!navigator.onLine) lignes.push('Ce poste est hors connexion en ce moment.')
      return x ? { texte: `Oui : votre dernière modification enregistrée date de ${heure(x.fait_le)} — ${x.resume ?? ''}.`, lignes } : { texte: 'Je ne vois aucune modification enregistrée à votre nom dans cette société.', lignes }
    }

    /* ── 294 / 295. Les comptes ── */
    case 294: case 295: {
      if (!env.admin) return adminSeul
      const [us, cx] = await Promise.all([utilisateurs(), supabase.from('connexions').select('user_id, derniere_activite').gte('derniere_activite', `${decaler(env.jour, -90)}T00:00:00`).order('derniere_activite', { ascending: false }).limit(5000)])
      const derniere = new Map<string, string>()
      for (const c of (cx.data ?? []) as { user_id: string; derniere_activite: string }[]) if (!derniere.has(c.user_id)) derniere.set(c.user_id, c.derniere_activite)
      const lim = `${decaler(env.jour, i.n === 294 ? -30 : -60)}T00:00:00`
      let l = us.filter((u) => !derniere.get(u.user_id) || derniere.get(u.user_id)! < lim)
      if (i.n === 295) {
        const sortis = (await fiches(env, { sorties: true })).filter((f) => f.date_sortie)
        const sortiNom = new Set(sortis.map((f) => cleNom(f.nom_prenom)))
        l = us.filter((u) => (u.full_name && sortiNom.has(cleNom(u.full_name))) || l.includes(u))
      }
      if (!l.length) return { texte: i.n === 294 ? 'Tous les comptes se sont connectés ces 30 derniers jours.' : 'Aucun compte à désactiver.' }
      return { texte: i.n === 294 ? `${pl(l.length, 'compte')} sans connexion depuis 30 jours :` : `${pl(l.length, 'compte')} à regarder (personne partie, ou pas de connexion depuis 60 jours) :`,
        tableau: { colonnes: ['Compte', 'Rôle', 'Dernière activité'], lignes: l.map((u) => [u.full_name || u.username, u.role, derniere.get(u.user_id) ? heure(derniere.get(u.user_id)!) : 'plus de 90 jours']), titre: 'Comptes' }, source: { libelle: 'Utilisateurs', lien: 'gestion?vue=utilisateurs' } }
    }

    /* ── 296. La note vocale : le panneau enregistre ── */
    case 296: return unAgent(env, i.agent, async (ag) => ({ texte: `Note vocale pour ${ag.nom_prenom} : appuyez sur « Enregistrer » (60 secondes au plus).`, special: { genre: 'vocal', agent: { id: ag.id, nom: ag.nom_prenom } } }))

    /* ── 297. La traduction ── */
    case 297: {
      const { traduire } = await import('./traductionAssistant')
      const r = await traduire(i.texte ?? '', i.quoi === 'ar' ? 'ar' : 'fr')
      return r.complet ? { texte: r.texte, rtl: i.quoi === 'ar' } : { texte: r.texte, rtl: i.quoi === 'ar', lignes: [`Mots non trouvés (laissés tels quels) : ${r.manque.join(', ')}. Je traduis avec le dictionnaire de Pointage seulement, pas comme un traducteur général.`] }
    }

    /* ── 298. Montant en lettres ── */
    case 298: {
      const v = Number((i.texte ?? '').replace(/\s/g, '').replace(',', '.'))
      if (!Number.isFinite(v)) return { texte: 'Le montant en chiffres.' }
      return { texte: montantEnLettres(v), lignes: [`${formatDH(v)}`] }
    }

    /* ── 299. Le glossaire RH ── */
    case 299: return { texte: expliquerRH(i.texte ?? '') ?? `Je ne connais pas « ${i.texte} ».` }

    /* ── 301 / 302. Les remplacements ── */
    case 301: return unAgent(env, i.agent, async (ag) => {
      const { data } = await supabase.from('remplacant_journees').select('remplacant_id, date_jour').eq('employee_id', ag.id).gte('date_jour', du).lte('date_jour', au).order('date_jour')
      const l = (data ?? []) as { remplacant_id: string; date_jour: string }[]
      if (!l.length) return { texte: `Personne n’a remplacé ${ag.nom_prenom} en ${moisLisible(annee, mois)}.` }
      const { data: r } = await supabase.from('remplacants').select('id, nom_prenom').in('id', [...new Set(l.map((x) => x.remplacant_id))])
      const nom = new Map(((r ?? []) as { id: string; nom_prenom: string }[]).map((x) => [x.id, x.nom_prenom]))
      const par = new Map<string, string[]>()
      for (const x of l) par.set(x.remplacant_id, [...(par.get(x.remplacant_id) ?? []), x.date_jour])
      return { texte: `${ag.nom_prenom} a été remplacé(e) ${pl(l.length, 'jour')} en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Remplaçant', 'Jours', 'Dates'], lignes: [...par.entries()].map(([id, ds]) => [nom.get(id) ?? '', ds.length, ds.map((d) => d.slice(8)).join(', ')]), titre: 'Remplacements' } }
    })
    case 302: {
      const { data } = await supabase.from('remplacant_journees').select('remplacant_id, montant').eq('company_id', env.companyId).gte('date_jour', du).lte('date_jour', au)
      const par = new Map<string, { n: number; m: number }>()
      for (const x of (data ?? []) as { remplacant_id: string; montant: number | null }[]) { const v = par.get(x.remplacant_id) ?? { n: 0, m: 0 }; v.n++; v.m += Number(x.montant ?? 0); par.set(x.remplacant_id, v) }
      if (!par.size) return { texte: `Aucun remplacement en ${moisLisible(annee, mois)}.` }
      const { data: r } = await supabase.from('remplacants').select('id, nom_prenom').in('id', [...par.keys()])
      const nom = new Map(((r ?? []) as { id: string; nom_prenom: string }[]).map((x) => [x.id, x.nom_prenom]))
      const lignes = [...par.entries()].sort((x, y) => y[1].n - x[1].n).map(([id, v]) => [nom.get(id) ?? '', v.n, ...(salaires ? [formatDH(v.m)] : [])])
      return { texte: `Jours de remplacement par remplaçant en ${moisLisible(annee, mois)} :`, tableau: { colonnes: ['Remplaçant', 'Jours', ...(salaires ? ['Montant'] : [])], lignes, titre: 'Par remplaçant' }, montant: salaires }
    }

    /* ── 303 / 304 / 305. Les documents à rendre ── */
    case 303: case 304: case 305: {
      const [{ data: c }, { data: d }, imp] = await Promise.all([
        supabase.from('contrats').select('id, employee_id, numero, date_debut, signe_le').eq('company_id', env.companyId).eq('archive', false),
        supabase.from('documents').select('employee_id, contrat_id, type, created_at').eq('company_id', env.companyId).limit(20000),
        supabase.from('assistant_partage').select('contenu, cree_le').eq('company_id', env.companyId).eq('genre', 'impression'),
      ])
      const docs = (d ?? []) as { employee_id: string; contrat_id: string | null; type: string | null; created_at: string }[]
      const signes = new Set(docs.map((x) => x.contrat_id).filter(Boolean))
      const fi = new Map((await fiches(env)).map((f) => [f.id, f]))
      const contrats = ((c ?? []) as { id: string; employee_id: string; numero: string | null; date_debut: string; signe_le: string | null }[]).filter((x) => !signes.has(x.id) && fi.has(x.employee_id))
      const lignes: (string | number)[][] = []
      const ids: string[] = []
      if (i.n !== 305) for (const x of contrats) { lignes.push([fi.get(x.employee_id)!.nom_prenom, `Contrat ${x.numero ?? ''} signé`, formatDateFr(x.date_debut)]); ids.push(x.employee_id) }
      if (i.n !== 304) {
        for (const x of (imp.data ?? []) as { contenu: { quoi?: string; employee_id?: string; nom?: string; modele?: string }; cree_le: string }[]) {
          if (x.contenu.quoi !== 'document_rh' || !x.contenu.employee_id) continue
          if (docs.some((y) => y.employee_id === x.contenu.employee_id && y.created_at > x.cree_le)) continue
          lignes.push([x.contenu.nom ?? '', x.contenu.modele ?? 'Document RH', heure(x.cree_le)]); ids.push(x.contenu.employee_id)
        }
      }
      if (!lignes.length) return { texte: i.n === 304 ? 'Chaque contrat en cours a sa pièce signée déposée.' : 'Rien à rendre d’après les contrats et les impressions enregistrées.' }
      return { texte: `${pl(lignes.length, 'document')} pas revenu(s) signé(s) :`, tableau: { colonnes: ['Agent', 'Document', 'Depuis'], lignes, ids, titre: 'Documents à rendre' }, lignes: ['Un document compte comme rendu quand une pièce est déposée dans ses documents (pour un contrat : la pièce signée attachée au contrat). Les documents RH sont suivis à partir de cette version.'] }
    }

    /* ── 308 / 309. Âge moyen, répartition ── */
    case 308: case 309: {
      const fi = await fiches(env)
      const par = new Map<string, Fiche[]>()
      for (const f of fi) par.set(f.site?.name ?? 'Sans site', [...(par.get(f.site?.name ?? 'Sans site') ?? []), f])
      if (i.n === 308) {
        const lignes = [...par.entries()].map(([n, l]) => { const ages = l.map((f) => age(f.date_naissance, env.jour)).filter((x): x is number => x != null); return [n, l.length, ages.length ? Math.round(ages.reduce((t, x) => t + x, 0) / ages.length) : '—'] }).sort((x, y) => String(x[0]).localeCompare(String(y[0])))
        const tous = fi.map((f) => age(f.date_naissance, env.jour)).filter((x): x is number => x != null)
        return { texte: `Âge moyen : ${tous.length ? Math.round(tous.reduce((t, x) => t + x, 0) / tous.length) : '—'} ans pour la société.`, tableau: { colonnes: ['Site', 'Agents', 'Âge moyen'], lignes, titre: 'Âge moyen' }, calcul: 'Moyenne des âges calculés depuis la date de naissance (fiches sans date non comptées).' }
      }
      const postes = [...new Set(fi.map((f) => (f.qualification || 'Non renseigné').trim().toUpperCase()))].slice(0, 6)
      const lignes = [...par.entries()].map(([n, l]) => [n, ...postes.map((p) => l.filter((f) => (f.qualification || 'Non renseigné').trim().toUpperCase() === p).length)])
      return { texte: `Répartition par poste (qualification de la fiche) sur ${pl(par.size, 'site')} :`, tableau: { colonnes: ['Site', ...postes], lignes, titre: 'Par poste' } }
    }

    /* ── 311. Sites terminés ── */
    case 311: {
      const [sites, fi] = await Promise.all([sitesComplets(env), fiches(env)])
      const l = sites.filter((s) => s.fin_marche && s.fin_marche < env.jour).map((s) => ({ s, n: fi.filter((f) => f.site_id === s.id).length })).filter((x) => x.n > 0)
      if (!l.length) return { texte: 'Aucun agent sur un site dont le marché est fini.' }
      return { texte: `${pl(l.length, 'site')} au marché fini avec encore des agents :`, tableau: { colonnes: ['Site', 'Fin du marché', 'Agents'], lignes: l.map((x) => [x.s.name, formatDateFr(x.s.fin_marche!), x.n]), titre: 'Sites terminés' }, choix: l.slice(0, 3).map((x) => ({ libelle: `Fin du marché de ${x.s.name}`, question: `fin du marché de ${x.s.name}` })) }
    }

    /* ── 312. Nouveau marché ── */
    case 312: {
      if (!env.admin) return adminSeul
      const nom = (i.texte ?? '').trim().toUpperCase()
      const { data: deja } = await supabase.from('sites').select('id').eq('company_id', env.companyId).ilike('name', nom).limit(1)
      if ((deja ?? []).length) return { texte: `Un site « ${nom} » existe déjà.` }
      return { texte: `Préparer le site « ${nom} » :`, action: { genre: 'plus', libelle: `Créer le site ${nom}`, details: [`Nouveau site principal « ${nom} » avec son annexe « Tous »`, `Places prévues : ${i.nombre}`], executer: async () => {
        const sp = await supabase.from('sites_principaux').insert({ company_id: env.companyId, name: nom }).select('id').single()
        if (sp.error) return `La base a refusé : ${sp.error.message}`
        const s = await supabase.from('sites').insert({ company_id: env.companyId, name: 'TOUS', site_principal_id: (sp.data as { id: string }).id }).select('id').single()
        if (s.error) return `Site principal créé, mais l’annexe est refusée : ${s.error.message}`
        await partageEcrire(env, 'site', { site_id: (s.data as { id: string }).id, places: i.nombre })
        return `C’est fait : ${nom} est créé (annexe « Tous », ${i.nombre} places prévues). Ajoutez l’adresse et le superviseur dans Sites.`
      } } }
    }

    /* ── 313. Le guide de fin de marché ── */
    case 313: {
      const s = await leSite(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const fi = await fiches(env, { sites: s.ids })
      return { texte: `Fin du marché de ${s.nom} — ${pl(fi.length, 'agent')} encore affecté(s) :`, etapes: [
        { texte: `Noter la date de fin du marché dans Sites (fiche du site).`, lien: 'sites' },
        { texte: `Déplacer les ${fi.length} agents : « Déplace tous les agents de l’annexe ${s.nom} vers … », ou sortir ceux qui partent.`, fait: fi.length === 0 },
        { texte: 'Vérifier que le pointage du mois est complet jusqu’au dernier jour.' },
        { texte: 'Retirer l’affectation du superviseur (Superviseurs).', lien: 'espace-superviseur' },
        { texte: 'Supprimer l’annexe vide (elle reste 30 jours dans la corbeille) : « Annexes vides ».' },
      ], groupe: { ids: fi.map((f) => f.id), libelle: `les agents de ${s.nom}` } }
    }

    /* ── 314. Le relevé de présence ── */
    case 314: return unAgent(env, i.agent, async (ag) => {
      const l = await pointages(env, i.du!, i.au!, { employes: [ag.id] })
      const parJour = new Map(l.map((p) => [p.pointed_on, p.type_garde ?? '']))
      const lignes: (string | number)[][] = []
      for (let d = i.du!; d <= i.au!; d = decaler(d, 1)) lignes.push([jourLisible(d), parJour.get(d) ?? '', LIBELLE_LETTRE[(parJour.get(d) ?? '') as Lettre] ?? ''])
      const c = compter(l)
      return { texte: `Relevé de présence de ${ag.nom_prenom}${ag.cin ? ` (C.I.N. ${ag.cin})` : ''}, du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)} : ${c.travail} travaillés, ${c.absence} absences, ${c.maladie} maladie, ${c.conge} congés. Le bouton « Imprimer » le sort.`,
        tableau: { colonnes: ['Jour', 'Lettre', 'Signification'], lignes, titre: `Relevé ${ag.nom_prenom}` }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })

    /* ── 315 / 316 / 317. Les changements de fiche ── */
    case 315: return unAgent(env, i.agent, async (ag) => {
      const l = await journal(env, '2020-01-01', env.jour, { objet: 'employees', objetId: ag.id })
      const suivis = ['rib', 'telephone', 'adresse', 'banque', 'cin', 'cnss', 'site_id', 'salaire', 'salaire_brut_mois', 'mode_reglement']
      const lignes = l.flatMap((x) => changements(x.details).filter((c) => suivis.includes(c.champ)).map((c) => [heure(x.fait_le), x.auteur ?? '', c.champ, String(c.avant ?? '—'), String(c.apres ?? '—')]))
      if (!lignes.length) return { texte: `Aucun changement de RIB, téléphone, adresse ou site enregistré pour ${ag.nom_prenom}.` }
      return { texte: `Historique de la fiche de ${ag.nom_prenom} :`, tableau: { colonnes: ['Quand', 'Qui', 'Champ', 'Avant', 'Après'], lignes, titre: `Historique ${ag.nom_prenom}` }, agentLien: { id: ag.id, nom: ag.nom_prenom } }
    })
    case 316: case 317: {
      const d = i.n === 316 ? decaler(env.jour, -30) : decaler(env.jour, -60)
      const l = await journal(env, d, env.jour, { objet: 'employees', action: 'modification' })
      const ch = l.flatMap((x) => changements(x.details).filter((c) => c.champ === 'rib' && chiffres(String(c.avant ?? '')) !== chiffres(String(c.apres ?? ''))).map((c) => ({ id: x.objet_id ?? '', quand: x.fait_le, qui: x.auteur ?? '', avant: String(c.avant ?? '—'), apres: String(c.apres ?? '—') })))
      let garder = ch
      if (i.n === 317) { const lp = await lignesPaie(env, annee, mois); if (lp.length) { const ids = new Set(lp.map((x) => x.employee_id)); garder = ch.filter((x) => ids.has(x.id)) } }
      if (!garder.length) return { texte: i.n === 316 ? 'Aucun RIB changé ces 30 derniers jours (hors simple mise en forme).' : 'Aucun RIB changé ces 60 derniers jours chez les agents payés ce mois : l’ordre de virement peut partir.' }
      const noms = await nomsAgents(garder.map((x) => x.id))
      return { texte: i.n === 316 ? `${pl(garder.length, 'RIB modifié', 'RIB modifiés')} ces 30 jours :` : `Avant le virement, vérifiez ${pl(garder.length, 'RIB modifié', 'RIB modifiés')} ces 60 jours (une fraude passe souvent par là) :`,
        tableau: { colonnes: ['Agent', 'Quand', 'Par', 'Ancien', 'Nouveau'], lignes: garder.map((x) => [noms.get(x.id)?.nom ?? '', heure(x.quand), x.qui, x.avant, x.apres]), ids: garder.map((x) => x.id), titre: 'RIB modifiés' } }
    }

    /* ── 320 / 321 / 322. L'état des sites ── */
    case 320: case 321: {
      const [t, l, infos] = await Promise.all([supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour }), pointages(env, env.jour, env.jour), infosSites(env)])
      const tab = ((t.data ?? []) as { site_id: string; nom: string; agents: number; pointes: number; statut_fiche: string | null; superviseur_nom: string | null }[]).filter((x) => x.agents > 0)
      const etat = (x: (typeof tab)[number]) => {
        const abs = l.filter((p) => p.site_id === x.site_id && p.type_garde === 'AJ').length
        const vides = Math.max(0, x.agents - x.pointes)
        const seuil = infos.get(x.site_id)?.seuil ?? Math.max(1, Math.round(x.agents * 0.2))
        const raisons: string[] = []
        if (abs > seuil) raisons.push(`${abs} absent(s), au-dessus du seuil de ${seuil}`)
        else if (abs > 0) raisons.push(`${abs} absent(s)`)
        if (x.pointes === 0) raisons.push('aucune case posée aujourd’hui')
        else if (vides > 0) raisons.push(`${vides} case(s) vide(s)`)
        if (x.superviseur_nom && x.statut_fiche !== 'soumise' && x.statut_fiche !== 'verifiee' && new Date().getHours() >= 12) raisons.push('fiche du superviseur pas reçue')
        const couleur = abs > seuil || x.pointes === 0 ? 'rouge' : raisons.length ? 'orange' : 'vert'
        return { couleur, raisons }
      }
      if (i.n === 321) {
        const s = await leSite(env, i.site)
        if (typeof s === 'string') return { texte: s }
        const x = tab.find((y) => s.ids.includes(y.site_id))
        if (!x) return { texte: `${s.nom} n’a pas d’agent aujourd’hui.` }
        const e = etat(x)
        return { texte: `${s.nom} est ${e.couleur}${e.raisons.length ? ` : ${e.raisons.join(', ')}` : ' : tout est en ordre'}.`, lignes: [`Seuil d’alerte : ${infos.get(x.site_id)?.seuil ?? '20 % des agents'} (« seuil de ${s.nom} : 3 » pour le changer).`] }
      }
      const pastille: Record<string, string> = { rouge: '🔴', orange: '🟠', vert: '🟢' }
      const lignes = tab.map((x) => ({ x, e: etat(x) })).sort((p, q) => ['rouge', 'orange', 'vert'].indexOf(p.e.couleur) - ['rouge', 'orange', 'vert'].indexOf(q.e.couleur))
      return { texte: `État des sites aujourd’hui : ${lignes.filter((y) => y.e.couleur === 'rouge').length} rouge(s), ${lignes.filter((y) => y.e.couleur === 'orange').length} orange(s), ${lignes.filter((y) => y.e.couleur === 'vert').length} vert(s).`,
        tableau: { colonnes: ['', 'Site', 'Pourquoi'], lignes: lignes.map((y) => [pastille[y.e.couleur], y.x.nom, y.e.raisons.join(', ') || 'en ordre']), titre: 'État des sites' },
        calcul: 'Rouge : absents au-dessus du seuil du site (20 % des agents par défaut) ou aucune case aujourd’hui. Orange : une absence, une case vide ou la fiche du superviseur pas reçue après midi. Vert : rien de tout cela.' }
    }
    case 322: {
      const s = await siteOuTous(env, i.site)
      if (typeof s === 'string') return { texte: s }
      const d = decaler(env.jour, -90)
      const l = await pointages(env, d, env.jour, s.ids ? { sites: s.ids } : {})
      const abs = l.filter((p) => p.type_garde === 'AJ')
      if (!abs.length) return { texte: `Aucune absence à ${s.nom} sur 90 jours : rien à réduire.` }
      const n = Array(7).fill(0) as number[]
      for (const p of abs) n[jourSemaine(p.pointed_on)]++
      const pic = n.indexOf(Math.max(...n))
      const par = new Map<string, number>()
      for (const p of abs) par.set(p.employee_id, (par.get(p.employee_id) ?? 0) + 1)
      const repet = [...par.entries()].filter(([, v]) => v >= 4).sort((x, y) => y[1] - x[1])
      const noms = await nomsAgents(repet.slice(0, 5).map((x) => x[0]))
      const parMois = new Map<string, number>()
      for (const p of abs) parMois.set(p.pointed_on.slice(0, 7), (parMois.get(p.pointed_on.slice(0, 7)) ?? 0) + 1)
      const m = [...parMois.entries()].sort()
      const conseils = [
        `Le ${JOURS[pic]} concentre ${Math.round((n[pic] / abs.length) * 100)} % des absences : prévoyez un remplaçant ce jour-là, ou parlez-en au superviseur.`,
        ...(repet.length ? [`${pl(repet.length, 'agent')} fait/font 4 absences ou plus en 90 jours (${repet.slice(0, 5).map((x) => noms.get(x[0])?.nom).join(', ')}) : un entretien, puis un avertissement écrit (Documents RH) si cela continue.`] : []),
        ...(m.length >= 2 && m[m.length - 1][1] > m[m.length - 2][1] ? ['Les absences montent ce mois : vérifiez avec « Personnes à appeler aujourd’hui » chaque matin.'] : []),
        'Les agents les plus fiables peuvent être remerciés : « Agents à remercier ».',
      ]
      return { texte: `Pistes pour réduire les absences à ${s.nom} (d’après les 90 derniers jours, ${abs.length} absences) :`, lignes: conseils }
    }

    /* ── 324 / 325. Les corrections après clôture ── */
    case 324: case 325: {
      const p = await periode(env, annee, mois)
      const { data } = p ? await supabase.from('periodes_paie').select('pointage_valide_le').eq('id', p.id).maybeSingle() : { data: null }
      const valide = (data as { pointage_valide_le: string | null } | null)?.pointage_valide_le
      if (!valide) return { texte: `${moisLisible(annee, mois)} n’est pas validé : pas de « correction après clôture » à chercher.` }
      const l = (await journal(env, valide.slice(0, 10), env.jour, { objet: 'pointages' })).filter((x) => x.fait_le > valide)
      const dans = l.filter((x) => { const d = JSON.stringify(x.details ?? '') ; return d.includes(`${annee}-${p2(mois)}-`) || (x.resume ?? '').includes(`/${p2(mois)}/${annee}`) })
      if (!dans.length) return { texte: `Aucune case de ${moisLisible(annee, mois)} changée depuis la validation (${heure(valide)}).` }
      return { texte: `${pl(dans.length, 'changement')} sur ${moisLisible(annee, mois)} après sa validation (${heure(valide)}) :`, tableau: { colonnes: ['Quand', 'Qui', 'Quoi'], lignes: dans.slice(0, 200).map((x) => [heure(x.fait_le), x.auteur ?? '', x.resume ?? `${x.action} ${x.objet}`]), titre: 'Après clôture' } }
    }

    /* ── 326 / 327. Congé de l'admin, délégation ── */
    case 326: case 327: {
      if (!env.admin) return adminSeul
      const us = await unUtilisateur(i.pour ?? '')
      if (us.length !== 1) return { texte: us.length ? `Plusieurs comptes correspondent à « ${i.pour} » : ${us.map((u) => u.full_name || u.username).join(', ')}.` : `Je ne trouve pas de compte « ${i.pour} ».` }
      const au_ = i.date ?? decaler(env.jour, 7)
      const e = await partageEcrire(env, 'delegation', { quoi: i.n === 326 ? 'alertes' : 'droits', au: au_, alertes: env.prefs.alertesPerso ?? [], de_nom: env.role }, us[0].user_id, au_)
      if (e) return { texte: `Pas enregistré : ${e.message}` }
      return { texte: i.n === 326 ? `Jusqu’au ${formatDateFr(au_)}, ${us[0].full_name || us[0].username} reçoit aussi vos alertes (et vos alertes personnelles).` : `Jusqu’au ${formatDateFr(au_)}, ${us[0].full_name || us[0].username} peut laisser l’assistant agir comme vous (même si son compte est en lecture seule). Les droits de la base restent ceux de son rôle.` }
    }

    /* ── 328. Le congé en une phrase ── */
    case 328: {
      if (!env.peutAgir) return lectureSeule
      return unAgent(env, i.agent, async (ag) => {
        const type = i.quoi === 'maladie' ? 'M' : 'C'
        const jours = Math.round((Date.parse(i.au!) - Date.parse(i.du!)) / 86400000) + 1
        return { texte: `Congé ${i.quoi} pour ${ag.nom_prenom} du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)} (${pl(jours, 'jour')}) :`,
          action: { genre: 'plus', libelle: `Créer le congé de ${ag.nom_prenom}`, details: [`Congé enregistré dans Suivi des congés, cases ${type} posées par la base du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)}`],
            executer: async () => { const r = await supabase.rpc('creer_conge', { p_employee_id: ag.id, p_date_debut: i.du, p_date_fin: i.au, p_type: type, p_motif: `Congé ${i.quoi} (assistant)` }); return r.error ? `La base a refusé le congé : ${r.error.message}` : `C’est fait : congé de ${ag.nom_prenom} du ${formatDateFr(i.du!)} au ${formatDateFr(i.au!)}.` } },
          agentLien: { id: ag.id, nom: ag.nom_prenom } }
      })
    }

    /* ── 329 / 330. Les congés ── */
    case 329: case 330: {
      const { data } = await supabase.from('conges').select('employee_id, date_debut, date_fin, type').eq('company_id', env.companyId).lte('date_debut', au).gte('date_fin', du)
      const cg = (data ?? []) as { employee_id: string; date_debut: string; date_fin: string; type: string | null }[]
      if (!cg.length) return { texte: `Aucun congé en ${moisLisible(annee, mois)}.` }
      const noms = await nomsAgents(cg.map((x) => x.employee_id))
      if (i.n === 330) {
        const nb = Number(au.slice(8))
        const lignes = cg.map((x) => [noms.get(x.employee_id)?.nom ?? '', noms.get(x.employee_id)?.site ?? '', Array.from({ length: nb }, (_, k) => { const d = `${annee}-${p2(mois)}-${p2(k + 1)}`; return d >= x.date_debut && d <= x.date_fin ? '■' : '·' }).join('')])
        return { texte: `Calendrier des congés — ${moisLisible(annee, mois)} (un carré par jour de congé, du 1 au ${nb}). Le bouton « Imprimer » le sort sur une page.`, tableau: { colonnes: ['Agent', 'Site', `Jours 1 → ${nb}`], lignes, titre: `Congés ${moisLisible(annee, mois)}` } }
      }
      const p = await pointages(env, du, finEcoulee, { employes: [...new Set(cg.map((x) => x.employee_id))] })
      const conflits = p.filter((x) => TRAVAIL.includes(x.type_garde ?? '') && cg.some((c) => c.employee_id === x.employee_id && x.pointed_on >= c.date_debut && x.pointed_on <= c.date_fin))
      if (!conflits.length) return { texte: `Aucun agent en congé marqué présent en ${moisLisible(annee, mois)}.` }
      return { texte: `${pl(conflits.length, 'case')} en conflit : congé enregistré mais travaillé dans la grille.`, tableau: { colonnes: ['Agent', 'Site', 'Jour', 'Lettre'], lignes: conflits.map((x) => [noms.get(x.employee_id)?.nom ?? '', noms.get(x.employee_id)?.site ?? '', formatDateFr(x.pointed_on), x.type_garde ?? '']), ids: conflits.map((x) => x.employee_id), titre: 'Congé et présence' } }
    }
  }
  return { texte: 'Cette idée n’a pas de réponse ici.' }
}

/* ═══════ LA CHECKLIST (133) : CE QUE L'ASSISTANT SAIT VÉRIFIER ═══════ */

export async function verifierChecklist(env: EnvPlus, l: string[]): Promise<{ texte: string; fait?: boolean; lien?: string }[]> {
  const etapes: { texte: string; fait?: boolean; lien?: string }[] = []
  for (const x of l) {
    const n = normaliser(x)
    let fait: boolean | undefined
    let detail = ''
    try {
      if (/fiche|superviseur/.test(n)) { const { data } = await supabase.rpc('fiches_manquantes', { p_company: env.companyId, p_jour: env.jour }); const k = (data ?? []).length; fait = k === 0; detail = k ? ` (${k} manquante(s))` : '' }
      else if (/sans pointage|sites? vides?|pointage/.test(n)) { const { data } = await supabase.rpc('sites_tableau', { p_company: env.companyId, p_jour: env.jour }); const k = ((data ?? []) as { agents: number; pointes: number }[]).filter((s) => s.agents > 0 && s.pointes === 0).length; fait = k === 0; detail = k ? ` (${k} site(s))` : '' }
      else if (/demande|conge|avance/.test(n)) { const { count } = await supabase.from('demandes_conge').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).eq('statut', 'en_attente'); fait = !count; detail = count ? ` (${count} en attente)` : '' }
      else if (/cin|carte/.test(n)) { const { count } = await supabase.from('employees').select('id', { count: 'exact', head: true }).eq('company_id', env.companyId).is('date_sortie', null).lte('cin_valide_jusqu_au', decaler(env.jour, 30)); fait = !count; detail = count ? ` (${count} expire(nt) sous 30 jours)` : '' }
    } catch { /* on laisse à cocher à la main */ }
    etapes.push({ texte: `${x}${detail}`, fait })
  }
  return etapes
}

/* ═══════ 224 — UNE IMAGE DE L'ÉCRAN ═══════ */

export async function captureEcran(): Promise<string | null> {
  try {
    const { default: html2canvas } = await import('html2canvas-pro')
    const c = await html2canvas(document.body, { scale: 0.5, logging: false, ignoreElements: (e) => e.hasAttribute?.('data-assistant-panneau') })
    const url = c.toDataURL('image/jpeg', 0.6)
    return url.length < 600_000 ? url : null
  } catch { return null }
}

/* ═══════ 242 — LES VARIANTES DANS LA RECHERCHE ═══════ */

/** Les noms à essayer quand une recherche ne trouve rien : « mohammed » → « mohamed », « mohamad »… */
export function nomsVariantes(nom: string): string[] {
  const mots = normaliser(nom).split(' ')
  const sortie: string[] = []
  mots.forEach((m, k) => { for (const v of variantesDe(m).slice(0, 4)) sortie.push([...mots.slice(0, k), v, ...mots.slice(k + 1)].join(' ')) })
  return sortie.slice(0, 8)
}

// Pour l'idée 211 : le calcul des chiffres d'une réponse sans explication particulière.
export const CALCUL_PAR_DEFAUT = 'Compté à partir des cases de pointage et des fiches, avec les droits de votre compte.'
export { ICI, type TableauP }
