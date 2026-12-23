/**
 * L'ASSISTANT INTÉGRÉ — la compréhension du texte (BLOC 121, liste 3).
 *
 * Aucune IA extérieure : des règles. On vérifie qu'une phrase, même mal
 * tapée, devient la bonne intention — et qu'une phrase hors de Pointage
 * n'est pas devinée.
 *
 *   node --experimental-strip-types supabase/tests/assistant.test.mjs
 */
const {
  comprendre, classerAgents, trouverDocument, ordonnerSuggestions, normaliser, decaler, suivre, resoudreContexte,
  echangesDuMois, chercherEchanges, texteDuRappel, classerAgentsFlou, morceauDeCin, pageDeLAdresse, traduireDarija, ICI,
} = await import('../../src/lib/assistant.ts')
const { trouverProcedure, PROCEDURES } = await import('../../src/lib/assistantAide.ts')

let ok = 0, ko = 0
function egal(nom, recu, attendu) {
  const r = JSON.stringify(recu), a = JSON.stringify(attendu)
  if (r === a) { ok++; return }
  ko++; console.error(`✗ ${nom}\n   reçu    : ${r}\n   attendu : ${a}`)
}
/** Les champs attendus seulement : le reste de l'intention n'est pas comparé. */
function comprend(phrase, attendu, options) {
  const i = comprendre(phrase, AUJ, options)
  const vu = Object.fromEntries(Object.keys(attendu).map((k) => [k, i[k]]))
  egal(`« ${phrase} »${options ? ' (options)' : ''}`, vu, attendu)
}
/** Toutes les options de l'assistant allumées. */
const TOUT = { darija: true, documents: true, groupe: true, resume: true, comparer: true, expliquer: true,
               rappels: true, annuler: true, aideLogiciel: true, historique: true }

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

// ═══════ BLOC 123 — l'assistant amélioré ═══════

// ── Plus de questions (toujours ouvertes) ──
comprend('qui est malade aujourd’hui', { genre: 'absents', lettre: 'M', date: '2026-12-23' })
comprend('qui est en congé demain', { genre: 'absents', lettre: 'C', date: '2026-12-24' })
comprend('qui est en repos dimanche', { genre: 'absents', lettre: 'R', date: '2026-12-27' })
comprend('who is sick today', { genre: 'absents', lettre: 'M' })
comprend('combien d’absents hier', { genre: 'absents', lettre: 'AJ', date: '2026-12-22', compter: true })
comprend('qui est absent sur le site Souissi demain', { genre: 'absents', site: 'souissi', date: '2026-12-24' })
comprend('absents de ce site', { genre: 'absents', site: ICI })
comprend('qui travaille sur le site Souissi', { genre: 'agents_site', site: 'souissi', compter: false })
comprend('combien d’agents sur le site Agence Nationale des Ports', { genre: 'agents_site', site: 'agence nationale ports', compter: true })
comprend('qui travaille ici', { genre: 'agents_site', site: ICI })
comprend('fin de contrat de Karim', { genre: 'contrat', agent: 'karim' })
comprend('quand finit le contrat de Benali', { genre: 'contrat', agent: 'benali' })
comprend('contrats qui finissent ce mois', { genre: 'contrats_fin', mois: 12, moisPar: 'ce' })
comprend('quels contrats finissent en janvier', { genre: 'contrats_fin', mois: 1 })
comprend('C.I.N. de Karim', { genre: 'cin', agent: 'karim' })
comprend('quand expire la CIN de Benali', { genre: 'cin', agent: 'benali' })
comprend('téléphone de Karim', { genre: 'telephone', agent: 'karim' })
comprend('numéro de Benali', { genre: 'telephone', agent: 'benali' })
comprend('date d’embauche de Karim', { genre: 'embauche', agent: 'karim' })
comprend('depuis quand travaille Karim', { genre: 'embauche', agent: 'karim' })
comprend('combien de demandes en attente', { genre: 'demandes_attente' })
comprend('pending requests', { genre: 'demandes_attente' })
comprend('qui est sorti ce mois', { genre: 'sortis', mois: 12 })
comprend('les sorties de novembre', { genre: 'sortis', mois: 11 })
comprend('mettre Said repos dimanche', { genre: 'pointer', agent: 'said', lettre: 'R', date: '2026-12-27' })
comprend('où suis-je ?', { genre: 'ou' })
comprend('sur quelle page je suis', { genre: 'ou' })
// Les anciennes questions ne bougent pas.
comprend('combien d’agents actifs', { genre: 'actifs' })
comprend('ouvre les demandes', { genre: 'ouvrir', ecran: 'demandes' })
comprend('ouvre les sorties', { genre: 'ouvrir', ecran: 'sorties' })

// ── Les tableaux du mois ──
comprend('tableau des absents de ce site', { genre: 'tableau', lettres: ['AJ'], site: ICI })
comprend('fais un tableau des malades et congés du site la commune en décembre',
  { genre: 'tableau', lettres: ['M', 'C'], site: 'commune', mois: 12, moisPar: 'nomme' })
comprend('tableau du mois', { genre: 'tableau', lettres: ['AJ', 'M', 'C', 'R'] })

// ── « ici », « cet agent », « ce mois » ──
comprend('ouvre la fiche de cet agent', { genre: 'fiche', agent: ICI })
comprend('salaire de lui', { genre: 'salaire', agent: ICI })
comprend('jours de cet agent ce mois', { genre: 'jours', agent: ICI, moisPar: 'ce' })
comprend('combien de jours ce mois', { genre: 'incomplet' })
comprend('combien de jours ce mois', { genre: 'jours', agent: ICI }, { agentImplicite: true })
const CTX = { sites: [{ id: 's1', nom: 'SOUISSI' }], titreSite: 'SOUISSI', annee: 2026, mois: 11, agent: { id: 'e1', nom: 'BENALI AHMED' } }
egal('ce site → les annexes de la grille',
  resoudreContexte(comprendre('tableau des absents de ce site', AUJ), CTX, false).site, { ids: ['s1'], nom: 'SOUISSI' })
egal('ce mois → le mois de la grille',
  resoudreContexte(comprendre('jours de cet agent ce mois', AUJ), CTX, false).intention.mois, 11)
egal('cet agent → la fiche ouverte',
  resoudreContexte(comprendre('salaire de lui', AUJ), CTX, false).agentId, 'e1')
egal('sans « ici » ni option : tout le monde',
  resoudreContexte(comprendre('qui est absent aujourd’hui', AUJ), CTX, false).site, undefined)
egal('option « ici » : le site ouvert par défaut',
  resoudreContexte(comprendre('qui est absent aujourd’hui', AUJ), CTX, true).site, { ids: ['s1'], nom: 'SOUISSI' })
egal('option « ici » : le mois ouvert par défaut',
  resoudreContexte(comprendre('tableau des absents', AUJ), CTX, true).intention.mois, 11)
egal('ce site sans grille ouverte : il manque le site',
  resoudreContexte(comprendre('absents de ce site', AUJ), {}, false).intention.genre, 'incomplet')
egal('La Paie : le site par son nom',
  resoudreContexte(comprendre('absents de ce site', AUJ), { titreSite: 'LA COMMUNE' }, false).site, { ids: null, nom: 'LA COMMUNE' })
egal('la page ouverte', pageDeLAdresse('/c/abc/validation'), { segment: 'validation', nom: 'Pointage' })
egal('la paie', pageDeLAdresse('/c/abc/paie')?.nom, 'Paie')
egal('hors société', pageDeLAdresse('/login'), null)

// ── Les 22 idées, sous leurs options ──
// Darija
comprend('chkoun ghayb lyoum', { genre: 'absents', lettre: 'AJ', date: '2026-12-23' }, TOUT)
comprend('chkon mrid lbareh', { genre: 'absents', lettre: 'M', date: '2026-12-22' }, TOUT)
comprend('fin khdam Karim', { genre: 'site', agent: 'karim' }, TOUT)
comprend('ch7al mn agent', { genre: 'actifs' }, TOUT)
comprend('شكون غايب اليوم', { genre: 'absents', lettre: 'AJ' }, TOUT)
comprend('slm', { genre: 'aide' }, TOUT)
comprend('fin de contrat de Karim', { genre: 'contrat', agent: 'karim' }, TOUT)
comprend('chkoun ghayb lyoum', { genre: 'inconnu' })
egal('darija mot à mot', traduireDarija(['chkoun', 'ghayb', 'lyoum']), ['qui', 'absent', 'aujourdhui'])
// Documents RH
comprend('prépare une attestation de travail pour Karim', { genre: 'document', doc: 'attestation travail', agent: 'karim' }, TOUT)
comprend('rédige un avertissement absence pour Benali', { genre: 'document', agent: 'benali' }, TOUT)
comprend('prépare une attestation de travail pour Karim', { genre: 'site' })
// Tout un site
comprend('mets tout le site Souissi en repos dimanche', { genre: 'groupe', site: 'souissi', lettre: 'R', date: '2026-12-27' }, TOUT)
comprend('mets tout ce site en repos dimanche', { genre: 'groupe', site: ICI }, TOUT)
comprend('mets tout le site Souissi dimanche', { genre: 'incomplet' }, TOUT)
// Résumé, comparaison, explication
comprend('résume ce site', { genre: 'resume_site', site: ICI }, TOUT)
comprend('résumé du site Souissi', { genre: 'resume_site', site: 'souissi' }, TOUT)
comprend('compare les absences de novembre et décembre',
  { genre: 'comparer', mesure: 'AJ', periodes: [{ annee: 2026, mois: 11 }, { annee: 2026, mois: 12 }] }, TOUT)
comprend('compare les jours travaillés', { genre: 'comparer', mesure: 'travail' }, TOUT)
comprend('pourquoi Karim a 18 jours ?', { genre: 'expliquer', agent: 'karim', mois: 12 }, TOUT)
comprend('explique les jours de Benali en novembre', { genre: 'expliquer', agent: 'benali', mois: 11 }, TOUT)
// Rappels
comprend('rappelle-moi de valider la paie vendredi', { genre: 'rappel', texte: 'valider la paie', date: '2026-12-25' }, TOUT)
comprend('mes rappels', { genre: 'rappels' }, TOUT)
comprend('mes rappels', { genre: 'inconnu' })
egal('texte du rappel', texteDuRappel('rappelle moi d’appeler Karim demain.'), 'appeler Karim')
egal('texte du rappel (date)', texteDuRappel('rappel: payer la CNSS le 28 décembre'), 'payer la CNSS')
// Annuler
comprend('annule', { genre: 'annuler' }, TOUT)
comprend('annule ça', { genre: 'annuler' }, TOUT)
comprend('annule', { genre: 'incomplet' })
comprend('annule le pointage de Ahmed hier', { genre: 'effacer', agent: 'ahmed' }, TOUT)
// Comment faire
comprend('comment on sort un agent ?', { genre: 'comment' }, TOUT)
comprend('comment on sort un agent ?', { genre: 'inconnu' })
egal('procédure : sortir', trouverProcedure('on sort un agent')?.cle, 'sortir')
egal('procédure : remplaçant', trouverProcedure('ajouter un remplaçant')?.cle, 'remplacant')
egal('procédure : reçus', trouverProcedure('imprimer les reçus d’espèces')?.cle, 'recus')
egal('procédure : virement', trouverProcedure('faire l’ordre de virement')?.cle, 'virement')
egal('procédure : changer de site', trouverProcedure('changer un agent de site')?.cle, 'site')
egal('procédure inconnue', trouverProcedure('faire du café'), null)
egal('douze procédures', PROCEDURES.length, 12)
// Chercher dans les échanges
comprend('cherche paie dans mes échanges', { genre: 'chercher', mots: 'paie' }, TOUT)
comprend('cherche paie dans mes échanges', { genre: 'inconnu' })

// ── La suite d'une question ──
const JOURS = comprendre('combien de jours a travaillé Ahmed ce mois', AUJ)
egal('et le mois dernier ?', suivre(JOURS, 'et le mois dernier ?', AUJ)?.mois, 11)
egal('et pour Karim ?', suivre(JOURS, 'et pour Karim ?', AUJ)?.agent, 'karim')
egal('et hier ? (sans jour dans la question)', suivre(JOURS, 'et hier ?', AUJ), null)
const ABS = comprendre('qui est absent aujourd’hui', AUJ)
egal('et hier ?', suivre(ABS, 'et hier ?', AUJ)?.date, '2026-12-22')
egal('et sur le site Souissi ?', suivre(ABS, 'et sur le site Souissi ?', AUJ)?.site, 'souissi')
egal('pas une suite', suivre(ABS, 'qui est malade', AUJ), null)

// ── La recherche floue ──
const AVEC_CIN = [{ nom_prenom: 'BENALI AHMED', cin: 'AB123456' }, { nom_prenom: 'ZAHRA FATIMA', cin: 'K987654' }]
egal('morceau de C.I.N.', morceauDeCin('ab12'), 'AB12')
egal('pas un morceau de C.I.N.', morceauDeCin('benali'), null)
egal('C.I.N. retrouvée', classerAgentsFlou('AB12', AVEC_CIN).map((a) => a.nom_prenom), ['BENALI AHMED'])
egal('une faute de plus', classerAgentsFlou('bonoly', AVEC_CIN).map((a) => a.nom_prenom), ['BENALI AHMED'])
egal('sans l’option : pas trouvé', classerAgents('bonoly', AVEC_CIN).length, 0)

// ── La mémoire ne garde que le mois en cours (heure de Casablanca) ──
const MAINTENANT = new Date('2026-12-23T10:00:00Z')
const ECH = [
  { de: 'moi', texte: 'salaire de Karim', quand: '2026-11-30T12:00:00Z' },
  { de: 'moi', texte: 'ouvre la paie', quand: '2026-12-01T09:00:00Z' },
  { de: 'assistant', texte: 'J’ouvre la paie.', quand: '2026-12-01T09:00:01Z' },
  // Le tout début de décembre, quelle que soit l'heure légale de Casablanca (UTC ou UTC+1).
  { de: 'moi', texte: 'tout juste décembre', quand: '2026-12-01T00:30:00Z' },
]
egal('échanges du mois', echangesDuMois(ECH, MAINTENANT).map((e) => e.texte),
  ['ouvre la paie', 'J’ouvre la paie.', 'tout juste décembre'])
egal('échange mal formé écarté', echangesDuMois([{ de: 'moi', texte: 'x', quand: 'hier' }], MAINTENANT).length, 0)
egal('chercher dans le mois seulement', chercherEchanges(ECH, 'paie', MAINTENANT).length, 2)
egal('rien d’un autre mois', chercherEchanges(ECH, 'karim', MAINTENANT).length, 0)

console.log(`Assistant : ${ok}/${ok + ko}`)
if (ko) process.exit(1)
