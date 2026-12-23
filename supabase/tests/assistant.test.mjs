/**
 * L'ASSISTANT INTÉGRÉ — la compréhension du texte (BLOC 121, liste 3).
 *
 * Aucune IA extérieure : des règles. On vérifie qu'une phrase, même mal
 * tapée, devient la bonne intention — et qu'une phrase hors de Pointage
 * n'est pas devinée.
 *
 *   node --experimental-strip-types supabase/tests/assistant.test.mjs
 */
const { comprendre, classerAgents, trouverDocument, ordonnerSuggestions, normaliser, decaler } =
  await import('../../src/lib/assistant.ts')

let ok = 0, ko = 0
function egal(nom, recu, attendu) {
  const r = JSON.stringify(recu), a = JSON.stringify(attendu)
  if (r === a) { ok++; return }
  ko++; console.error(`✗ ${nom}\n   reçu    : ${r}\n   attendu : ${a}`)
}
/** Les champs attendus seulement : le reste de l'intention n'est pas comparé. */
function comprend(phrase, attendu) {
  const i = comprendre(phrase, AUJ)
  const vu = Object.fromEntries(Object.keys(attendu).map((k) => [k, i[k]]))
  egal(`« ${phrase} »`, vu, attendu)
}

// Mardi 23 décembre 2026, à Casablanca.
const AUJ = '2026-12-23'

// ── Le texte ──
egal('normaliser', normaliser('  Où   TRAVAILLE  Aïcha ? '), 'ou travaille aicha')
egal('aujourd’hui en un mot', normaliser('aujourd’hui'), 'aujourdhui')
egal('décaler d’un jour (fin d’année)', decaler('2026-12-31', 1), '2027-01-01')

// ── Les questions ──
comprend('Dans quelle société est Ahmed Benali ?', { genre: 'societe', agent: 'ahmed benali' })
comprend('où travaille Karim', { genre: 'site', agent: 'karim' })
comprend('site de Fatima Zahra', { genre: 'site', agent: 'fatima zahra' })
comprend('combien de jours a travaillé Ahmed ce mois', { genre: 'jours', agent: 'ahmed', annee: 2026, mois: 12 })
comprend('combien de jours a travaillé Ahmed en novembre', { genre: 'jours', agent: 'ahmed', mois: 11 })
comprend('jours travaillés de Ahmed le mois dernier', { genre: 'jours', agent: 'ahmed', mois: 11 })
comprend('combien de jours a fait Benali en decmbre', { genre: 'jours', agent: 'benali', mois: 12 })
comprend('salaire de Benali', { genre: 'salaire', agent: 'benali' })
comprend('combien gagne Benali', { genre: 'salaire', agent: 'benali' })
comprend('jours fériés du mois', { genre: 'feries', annee: 2026, mois: 12 })
comprend('fériés de janvier 2027', { genre: 'feries', annee: 2027, mois: 1 })
comprend('combien d’agents actifs', { genre: 'actifs' })
comprend('qui est absent aujourd’hui', { genre: 'absents', date: '2026-12-23' })
comprend('qui est absent hier', { genre: 'absents', date: '2026-12-22' })
comprend('aide', { genre: 'aide' })
comprend('Alertes du jour', { genre: 'alertes' })

// ── La navigation ──
comprend('ouvre la paie', { genre: 'ouvrir', ecran: 'paie' })
comprend('ouvr la paye', { genre: 'ouvrir', ecran: 'paie' })
comprend('va au pointage', { genre: 'ouvrir', ecran: 'pointage' })
comprend('ouvre les employés', { genre: 'ouvrir', ecran: 'employes' })
comprend('ouvre les documents RH', { genre: 'ouvrir', ecran: 'documents' })
comprend('ouvre les sorties', { genre: 'ouvrir', ecran: 'sorties' })
comprend('ouvre analytics', { genre: 'ouvrir', ecran: 'analytics' })
comprend('ouvre les congés', { genre: 'ouvrir', ecran: 'conges' })
comprend('la paie', { genre: 'ouvrir', ecran: 'paie' })
comprend('open payroll', { genre: 'ouvrir', ecran: 'paie' })
comprend('ouvre la fiche de Ahmed Benali', { genre: 'fiche', agent: 'ahmed benali' })
comprend('ouvre la fiche', { genre: 'incomplet' })
comprend('ouvre le document RH démission pour Ahmed', { genre: 'document', doc: 'demission', agent: 'ahmed' })
comprend('ouvre l’attestation de travail pour Benali', { genre: 'document', agent: 'benali' })

// ── Les actions ──
comprend('mettre benali absnet aujourdhui', { genre: 'pointer', agent: 'benali', date: '2026-12-23', lettre: 'AJ' })
comprend('Karim présent hier', { genre: 'pointer', agent: 'karim', date: '2026-12-22', lettre: 'X' })
comprend('marquer Ahmed malade le 12', { genre: 'pointer', agent: 'ahmed', date: '2026-12-12', lettre: 'M' })
comprend('Ahmed congé demain', { genre: 'pointer', agent: 'ahmed', date: '2026-12-24', lettre: 'C' })
comprend('marquer ahmed x 12/12', { genre: 'pointer', lettre: 'X', date: '2026-12-12' })
comprend('mettre Ahmed RT le 3', { genre: 'pointer', lettre: 'RT', date: '2026-12-03' })
comprend('mettre ahmed xx hier', { genre: 'pointer', lettre: 'XX' })
comprend('mettre hicham repos travaillé demain', { genre: 'pointer', agent: 'hicham', lettre: 'RT' })
comprend('mettre Said repos le 25', { genre: 'pointer', agent: 'said', lettre: 'R', date: '2026-12-25' })
comprend('mettre Amine présent avant-hier', { genre: 'pointer', agent: 'amine', date: '2026-12-21' })
comprend('pointer ahmed malade', { genre: 'pointer', date: '2026-12-23', lettre: 'M' })
comprend('mettre ahmed en a demain', { genre: 'pointer', lettre: 'AJ' })
comprend('efface le pointage de Ahmed hier', { genre: 'effacer', agent: 'ahmed', date: '2026-12-22' })
comprend('suprimer le pointage de ahmed le 12', { genre: 'effacer', date: '2026-12-12' })
comprend('mettre absent aujourd’hui', { genre: 'incomplet' })
comprend('mettre Ahmed', { genre: 'incomplet' })

// ── Ce qui n'est pas de Pointage : pas deviné ──
comprend('quel temps fait-il à Tanger', { genre: 'inconnu' })
comprend('blabla quelque chose', { genre: 'inconnu' })
comprend('', { genre: 'inconnu' })
// Une question n'est pas un ordre.
comprend('Ahmed est-il absent hier', { genre: 'inconnu' })

// ── Les noms des agents ──
const AGENTS = [
  { nom_prenom: 'BENALI AHMED' }, { nom_prenom: 'BENALI KARIM' },
  { nom_prenom: 'EL AMRANI MOHAMMED' }, { nom_prenom: 'ZAHRA FATIMA' },
]
egal('nom dans l’autre ordre', classerAgents('ahmed benali', AGENTS).map((a) => a.nom_prenom), ['BENALI AHMED'])
egal('faute de frappe dans le nom', classerAgents('bnali ahmd', AGENTS).map((a) => a.nom_prenom), ['BENALI AHMED'])
egal('Mouhamed = Mohammed', classerAgents('mouhamed', AGENTS).map((a) => a.nom_prenom), ['EL AMRANI MOHAMMED'])
egal('deux Benali', classerAgents('benali', AGENTS).length, 2)
egal('personne', classerAgents('youssef', AGENTS).length, 0)

// ── Les documents RH ──
const DOCS = [
  { cle: 'demission', libelle: 'Demande de démission — طلب استقالة' },
  { cle: 'attestation', libelle: 'Attestation — اشهاد' },
  { cle: 'attestation_reception', libelle: 'Attestation de réception — اشهاد بالتوصل' },
  { cle: 'avert_absence', libelle: 'Avertissement — absence sans autorisation' },
]
egal('document : démission', trouverDocument('demision', DOCS)?.cle, 'demission')
egal('document : attestation de travail', trouverDocument('attestation de travail', DOCS)?.cle, 'attestation')
egal('document : avertissement absence', trouverDocument('avertissement absence', DOCS)?.cle, 'avert_absence')
egal('document inconnu', trouverDocument('passeport', DOCS), null)

// ── Les habitudes ordonnent les suggestions ──
egal('suggestions ordonnées',
  ordonnerSuggestions(['Ouvre la paie', 'Fériés du mois', 'Aide'], { feries: 5, ouvrir: 1 }, AUJ),
  ['Fériés du mois', 'Ouvre la paie', 'Aide'])

console.log(`Assistant : ${ok}/${ok + ko}`)
if (ko) process.exit(1)
