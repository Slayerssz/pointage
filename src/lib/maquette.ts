/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * MAQUETTE POUR LES CAPTURES D'ÉCRAN — branche de captures seulement.
 *
 * Un faux client Supabase, avec des données inventées, pour photographier
 * les écrans de la liste 8 sans toucher à la vraie base. Ce fichier ne va
 * jamais en production.
 */
import parametres from './maquette-parametres.json'

type Row = Record<string, any>

const AUJ = '2026-12-26'
const opts: Record<string, string> = Object.fromEntries(
  (parametres as Row[]).filter((p) => p.cle.startsWith('opt_')).map((p) => [p.cle, p.valeur ?? 'non']))
// Pas d'assistant ni de visite guidée par-dessus les captures.
for (const k of Object.keys(opts)) if (k.startsWith('opt_asst') || k === 'opt_assistant') opts[k] = 'non'
opts.opt_visite_guidee = 'non'; opts.opt_nouveautes = 'non'

const base = {
  jour_de_repos: null, jours_travailles: 0, jours_travail: null, actif: true, salaire: 3192.03, heures_par_jour: 8,
  dette: 0, horaire: 'MATIN', situation_familiale: 'Marié(e)', nombre_enfants: 2, photo_path: null, date_sortie: null,
  mode_paiement: 'mois', salaire_net: 2900, jours_par_semaine: null, heures_mensuelles_agent: null,
  cin_valide_jusqu_au: null, salaire_brut_mois: null, personnes_a_charge: 0, archive_le: null, departement: 'SÉCURITÉ',
  mode_reglement: 'Virement', banque: 'ATTIJARIWAFA BANK', ville: 'TANGER', adresse: 'RUE 12 N° 4 BENI MAKADA',
  nom_arabe: null, company_id: 'c1', site_id: 's1', qualification: 'AGENT DE SECURITE', date_naissance: '1988-04-12',
}
const DB: Record<string, Row[]> = {
  profiles: [{ user_id: 'u1', username: 'ayoub', full_name: 'AYOUB', role: 'admin', actif: true, langue: 'fr' }],
  companies: [
    { id: 'c1', name: 'GROUPE TRIPLE AAA', modele_document: null },
    { id: 'c2', name: 'EDEN VERT', modele_document: null },
    { id: 'c3', name: 'VIGILMA SÉCURITÉ', modele_document: null },
  ],
  sites_principaux: [{ id: 'p1', company_id: 'c1', name: 'AGENCE NATIONALE DES PORTS' }],
  sites: [
    { id: 's1', company_id: 'c1', name: 'PORT TANGER VILLE', site_principal_id: 'p1', pointage: true, actif: true },
    { id: 's2', company_id: 'c1', name: 'RÉSIDENCE AL MANAR', site_principal_id: null, pointage: true, actif: true },
  ],
  employees: [
    { ...base, id: 'e1', matricule: 12, nom_prenom: 'AHMED BENALI', cin: 'K123456', cnss: '123456789',
      rib: '007640123456789012345620', telephone: '+212 6 61 23 45 67', date_embauche: '2023-03-01',
      nom_arabe: 'أحمد بنعلي', cin_valide_jusqu_au: '2027-01-15' },
    { ...base, id: 'e2', matricule: 7, nom_prenom: 'YOUSSEF EL AMRANI', cin: 'KB654321', cnss: '222333444',
      rib: '230640111122223333444417', telephone: '+212 6 70 11 22 33', date_embauche: '2021-06-01',
      date_sortie: '2025-08-31', actif: false },
    { ...base, id: 'e3', matricule: 31, nom_prenom: 'FATIMA ZAHRA OUAZZANI', cin: 'K998877', cnss: null, rib: null,
      telephone: '+212 6 55 44 33 22', date_embauche: '2026-11-15', site_id: 's2', qualification: 'AGENT DE NETTOYAGE',
      departement: 'NETTOYAGE', adresse: null, mode_reglement: 'Virement', banque: null },
    { ...base, id: 'e4', matricule: 18, nom_prenom: 'KARIM TAZI', cin: 'K445566', cnss: '555666777',
      rib: '181780000012345678901259', telephone: '+212 6 12 34 56 78', date_embauche: '2024-02-10', banque: 'BANQUE POPULAIRE' },
    { ...base, id: 'e5', company_id: 'c2', site_id: 's9', matricule: 3, nom_prenom: 'HASSAN IDRISSI', cin: 'L112233',
      cnss: '987654321', rib: null, telephone: '+212 6 99 88 77 66', date_embauche: '2022-09-01', qualification: 'AGENT DE JARDINAGE' },
  ],
  remplacants: [
    { id: 'r1', nom_prenom: 'NABIL JOKER', cin: 'K777777', cnss: null, date_naissance: null, telephone: '0611223344',
      adresse: null, ville: 'TANGER', qualification: 'AGENT DE SECURITE', tarif_journalier: 100, actif: true, archive_le: null, photo_path: null },
  ],
  notes: [
    { id: 'n1', auteur: 'u1', auteur_nom: 'AYOUB', company_id: 'c1', societe: 'GROUPE TRIPLE AAA', titre: 'Certificat médical',
      texte: 'Malade du 20 au 23 décembre, certificat déposé au bureau.', cree_le: '2026-12-20T09:12:00Z', modifie_le: null,
      est_la_mienne: true, type: 'malade', date_effet: '2026-12-20', solde_legalise: false, demission_legalisee: false,
      employee_id: 'e1', agent_nom: 'AHMED BENALI', agent_site: 'PORT TANGER VILLE', remplacant_nom: null, remplacant_site: null },
    { id: 'n2', auteur: 'u1', auteur_nom: 'AYOUB', company_id: 'c1', societe: 'GROUPE TRIPLE AAA', titre: 'Badge d’accès',
      texte: '#AHMED BENALI doit rendre son ancien badge au port avant le 31. @HASNAE peux-tu le relancer ?',
      cree_le: '2026-12-24T15:40:00Z', modifie_le: null, est_la_mienne: true, type: null, date_effet: null,
      solde_legalise: false, demission_legalisee: false, employee_id: 'e1', agent_nom: 'AHMED BENALI',
      agent_site: 'PORT TANGER VILLE', remplacant_nom: null, remplacant_site: null },
    { id: 'n3', auteur: 'u1', auteur_nom: 'AYOUB', company_id: 'c1', societe: 'GROUPE TRIPLE AAA',
      titre: 'AGENCE NATIONALE DES PORTS : cadenas', texte: 'Changer le cadenas du portail nord, le client a donné la clé.',
      cree_le: '2026-12-22T10:05:00Z', modifie_le: null, est_la_mienne: true, type: null, date_effet: null,
      solde_legalise: false, demission_legalisee: false, employee_id: null, agent_nom: null, agent_site: null,
      remplacant_nom: null, remplacant_site: null },
  ],
  sorties: [{ employee_id: 'e2', motif: 'Démission', date_sortie: '2025-08-31' }],
  demandes_conge: [{ employee_id: 'e1', statut: 'approuvee', date_debut: '2027-01-04', date_fin: '2027-01-15' }],
  pointages: [],
}

const RPC: Record<string, (a: Row) => any> = {
  options_programme: () => opts,
  parametres_programme_tableau: () => parametres,
  parametre_programme: () => null,
  mes_sections: () => [],
  peut_pointer: () => true,
  jour_de_casablanca: () => AUJ,
  champs_obligatoires_actifs: () => false,
  lire_notes: (a) => DB.notes.filter((n) => !a.p_recherche || `${n.titre} ${n.texte} ${n.agent_nom ?? ''}`
    .toLowerCase().includes(String(a.p_recherche).toLowerCase())),
  etat_des_notes: () => [
    { id: 'n2', a_faire: true, fait_le: null, fait_par_nom: null },
    { id: 'n3', a_faire: true, fait_le: '2026-12-23T08:00:00Z', fait_par_nom: 'HASNAE' },
  ],
  collegues_mentionnables: () => [
    { user_id: 'u2', nom: 'HASNAE' }, { user_id: 'u3', nom: 'HAMZA (paie)' }, { user_id: 'u4', nom: 'MOHAMED RH' }],
  mes_mentions: () => [{ id: 'm1', note_id: 'n9', auteur_nom: 'HASNAE', titre: 'Planning du 1er janvier',
    texte: '@AYOUB peux-tu valider les remplaçants du port pour le jour de l’an ?', le: '2026-12-26T11:20:00Z' }],
  candidats_societe: () => [{ id: 'k1', nom_prenom: 'YOUSSEF EL AMRANI', telephone: '0670112233', cin: 'KB654321',
    note: 'Disponible tout de suite, connaît le site', photo_path: null, site_id: 's1', site: 'PORT TANGER VILLE',
    propose_par_nom: 'KARIM (superviseur)', propose_le: '2026-12-26T08:30:00Z', statut: 'en_attente', motif_refus: null }],
  superviseurs_du_site: () => ['KARIM SUPERVISEUR'],
  impressions_deja_faites: (a) => (a.p_cles as string[]).filter((c) => c.startsWith('attestation_travail:')),
  noter_impressions: () => 1,
  documents_importes_liste: () => [],
  documents_rh_rangement_liste: () => [],
  filtres_employes: () => null,
  sites_du_pointage: () => DB.sites,
  alertes_du_jour: () => [],
  feries_du_mois: () => [],
  agents_automatises: () => [],
}

/* ═══════ Le constructeur de requêtes, en mémoire ═══════ */
function motif(p: string) {
  return new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i')
}
function coupe(t: string): string[] {
  const out: string[] = []; let d = 0; let cur = ''
  for (const ch of t) {
    if (ch === '(') d++
    if (ch === ')') d--
    if (ch === ',' && d === 0) { out.push(cur); cur = '' } else cur += ch
  }
  if (cur) out.push(cur)
  return out
}
function clause(c: string): (r: Row) => boolean {
  const m = /^([a-z_]+)\.(eq|ilike|in|is)\.(.*)$/s.exec(c.trim())
  if (!m) return () => false
  const [, col, op, brut] = m
  const v = brut.replace(/^"(.*)"$/, '$1')
  if (op === 'eq') return (r) => String(r[col] ?? '') === v
  if (op === 'ilike') return (r) => motif(v).test(String(r[col] ?? ''))
  if (op === 'is') return (r) => (v === 'null' ? r[col] == null : String(r[col]) === v)
  const l = v.replace(/^\(|\)$/g, '').split(',')
  return (r) => l.includes(String(r[col]))
}

class Requete {
  private f: ((r: Row) => boolean)[] = []
  private lim = 1000
  private ord: [string, boolean] | null = null
  private mode: 'liste' | 'un' | 'peutetre' = 'liste'
  private cols = '*'
  private ecriture = false
  private table: string
  constructor(table: string) { this.table = table }
  select(c = '*') { this.cols = c; return this }
  eq(c: string, v: any) { this.f.push((r) => String(r[c]) === String(v)); return this }
  neq(c: string, v: any) { this.f.push((r) => String(r[c]) !== String(v)); return this }
  gt() { return this } gte() { return this } lt() { return this } lte() { return this }
  ilike(c: string, p: string) { this.f.push((r) => motif(p).test(String(r[c] ?? ''))); return this }
  like(c: string, p: string) { return this.ilike(c, p) }
  in(c: string, l: any[]) { this.f.push((r) => l.map(String).includes(String(r[c]))); return this }
  is(c: string, v: any) { this.f.push((r) => (v === null ? r[c] == null : r[c] === v)); return this }
  not() { return this } filter() { return this } match() { return this } contains() { return this }
  or(t: string) { const cs = coupe(t).map(clause); this.f.push((r) => cs.some((c) => c(r))); return this }
  order(c: string, o?: { ascending?: boolean }) { if (!this.ord) this.ord = [c, o?.ascending !== false]; return this }
  limit(n: number) { this.lim = n; return this }
  range(a: number, b: number) { this.lim = b - a + 1; return this }
  single() { this.mode = 'un'; return this }
  maybeSingle() { this.mode = 'peutetre'; return this }
  returns() { return this } abortSignal() { return this } throwOnError() { return this }
  insert() { this.ecriture = true; return this } update() { this.ecriture = true; return this }
  upsert() { this.ecriture = true; return this } delete() { this.ecriture = true; return this }
  private calcul() {
    if (this.ecriture) return { data: this.mode === 'liste' ? [] : { id: 'nouveau' }, error: null, count: 0 }
    let rows = (DB[this.table] ?? []).filter((r) => this.f.every((g) => g(r)))
    if (this.ord) { const [c, asc] = this.ord; rows = [...rows].sort((a, b) => (String(a[c] ?? '') < String(b[c] ?? '') ? -1 : 1) * (asc ? 1 : -1)) }
    rows = rows.slice(0, this.lim)
    if (this.cols.includes('companies(')) rows = rows.map((r) => ({ ...r, companies: DB.companies.find((c) => c.id === r.company_id) ?? null }))
    if (this.mode !== 'liste') return { data: rows[0] ?? null, error: null }
    return { data: rows, error: null, count: rows.length }
  }
  then(ok: (v: any) => any, ko?: (e: any) => any) { return Promise.resolve(this.calcul()).then(ok, ko) }
}

function rpc(nom: string, args: Row = {}) {
  const r = RPC[nom]
  const v = { data: r ? r(args) : null, error: null }
  const p: any = Promise.resolve(v)
  p.select = () => p; p.single = () => p; p.maybeSingle = () => p; p.returns = () => p
  return p
}

const session = { access_token: 'maquette', refresh_token: 'm', expires_at: Math.floor(Date.now() / 1000) + 3600 * 24,
  user: { id: 'u1', email: 'ayoub@pointage.local' } }
const canal: any = { on: () => canal, subscribe: () => canal, unsubscribe: () => Promise.resolve('ok'), send: () => Promise.resolve('ok') }

export const maquette: any = {
  from: (t: string) => new Requete(t),
  rpc,
  channel: () => canal,
  removeChannel: () => Promise.resolve('ok'),
  realtime: { setAuth: () => Promise.resolve() },
  functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
  storage: { from: () => ({
    createSignedUrl: () => Promise.resolve({ data: { signedUrl: '' }, error: null }),
    createSignedUrls: () => Promise.resolve({ data: [], error: null }),
    getPublicUrl: () => ({ data: { publicUrl: '' } }),
    upload: () => Promise.resolve({ data: null, error: null }),
    remove: () => Promise.resolve({ data: null, error: null }),
    download: () => Promise.resolve({ data: null, error: null }),
  }) },
  auth: {
    getSession: () => Promise.resolve({ data: { session }, error: null }),
    getUser: () => Promise.resolve({ data: { user: session.user }, error: null }),
    refreshSession: () => Promise.resolve({ data: { session }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    signOut: () => Promise.resolve({ error: null }),
    signInWithPassword: () => Promise.resolve({ data: { session }, error: null }),
    updateUser: () => Promise.resolve({ data: {}, error: null }),
  },
}
