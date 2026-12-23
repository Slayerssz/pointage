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
  comprendreAvecSuite, noterQuestion, questionsHabituelles, apprendreAlias, aliasDe, prochesQuestions, tachesDuJour,
  dansCombien, EXEMPLES_QUESTIONS,
} = await import('../../src/lib/assistant.ts')
const { LEXIQUE, elargir, squelette } = await import('../../src/lib/assistantLexique.ts')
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


// ═══════ LISTE 2, point 4 — l'assistant plus fort ═══════

/** Toutes les options de l'assistant, plus celles de la liste 2, et le grand dictionnaire. */
const L2 = { ...TOUT, tout: true, lexique: LEXIQUE, resumeEcran: true, taches: true, suite: true }

// ── Le dictionnaire : la darija en lettres latines, ses chiffres, ses variantes ──
egal('squelette : ch7al = chhal = shhal', [squelette('ch7al'), squelette('shhal')], [squelette('chhal'), squelette('chhal')])
egal('squelette : liouma = lyouma', squelette('liouma'), squelette('lyouma'))
egal('élargir mot à mot', elargir(['chkoun', 'ghayeb', 'liouma']), ['qui', 'absent', 'aujourdhui'])
egal('élargir : 3tini, werrini, 7el', elargir(['3tini', 'werrini', '7el']), ['donne', 'montre', 'ouvre'])
egal('élargir : une phrase en plusieurs mots', elargir(['chhar', 'li', 'fat']), ['mois', 'dernier'])
egal('élargir : une lettre répétée', elargir(['ghaaayb']), ['absent'])
// Un nom d'agent n'est jamais pris pour un mot du dictionnaire.
const NOMS = ('ahmed mohamed mohammed karim fatima khadija hicham youssef said rachid hassan nadia samira zineb amine '
  + 'omar aicha malika mustapha abdellah brahim hamid jamal khalid latifa naima driss hakim soufiane yassine hamza mehdi '
  + 'ayoub imane houda salma laila mina benali amrani alaoui idrissi tazi bennani berrada chraibi souissi agdal maarif '
  + 'nour wahid majid adil anas ilyas reda bilal tarik nabil karima saida hafida zahra meryem hanane loubna siham sanae '
  + 'hajar ikram yousra mouad zakaria oussama ismail lahcen mbarek larbi miloud jilali bouchaib allal kaddour').split(' ')
egal('les noms restent des noms', NOMS.filter((n) => elargir([n])[0] !== n), [])
egal('les mots français restent', elargir(['ouvre', 'les', 'employes', 'sorties', 'fin', 'contrat']),
  ['ouvre', 'les', 'employes', 'sorties', 'fin', 'contrat'])

// ── Comprendre : darija (Arabizi), arabe, fautes ──
comprend('chkoun ghayeb liouma', { genre: 'absents', lettre: 'AJ', date: '2026-12-23' }, L2)
comprend('chkoun ghayb lyouma ?', { genre: 'absents', lettre: 'AJ', date: '2026-12-23' }, L2)
comprend('chkon mrid lbare7', { genre: 'absents', lettre: 'M', date: '2026-12-22' }, L2)
comprend('3tini chkoun mrid lbare7', { genre: 'absents', lettre: 'M', date: '2026-12-22' }, L2)
comprend('chkoun f konji ghedda', { genre: 'absents', lettre: 'C', date: '2026-12-24' }, L2)
comprend('chkoun ma jach lyoum', { genre: 'absents', lettre: 'AJ', date: '2026-12-23' }, L2)
comprend('chkoun khddam lyoum', { genre: 'absents', lettre: 'X', date: '2026-12-23' }, L2)
comprend('qui travaille aujourd’hui ?', { genre: 'absents', lettre: 'X', date: '2026-12-23' }, L2)
comprend('chhal mn wa7ed khddam', { genre: 'actifs' }, L2)
comprend('sh7al mn agent', { genre: 'actifs' }, L2)
comprend('chhal mn wa7ed khddam lyoum', { genre: 'absents', lettre: 'X', compter: true }, L2)
comprend('شكون مريض اليوم', { genre: 'absents', lettre: 'M' }, L2)
comprend('fin khdam Karim', { genre: 'site', agent: 'karim' }, L2)
comprend('khlass dial Benali', { genre: 'salaire', agent: 'benali' }, L2)
comprend('chhal mn nhar khdem Karim had chhar', { genre: 'jours', agent: 'karim', mois: 12, moisPar: 'ce' }, L2)
comprend('imta tsala contra dial Karim', { genre: 'contrat', agent: 'karim' }, L2)
comprend('nemra dial Karim', { genre: 'telephone', agent: 'karim' }, L2)
comprend('werrini l3ommal dial site Souissi', { genre: 'agents_site', site: 'souissi' }, L2)
comprend('montre les agents du site Souissi', { genre: 'agents_site', site: 'souissi' }, L2)
comprend('7el lpaie', { genre: 'ouvrir', ecran: 'paie' }, L2)
comprend('fte7 les employés', { genre: 'ouvrir', ecran: 'employes' }, L2)
comprend('qui est absnet aujourdui', { genre: 'absents', lettre: 'AJ', date: '2026-12-23' }, L2)
comprend('ki est malad ojourdui', { genre: 'absents', lettre: 'M' }, L2)
comprend('combine d’agents actifs', { genre: 'actifs' }, L2)
comprend('slm', { genre: 'aide' }, L2)
comprend('3awni', { genre: 'aide' }, L2)
comprend('merci', { genre: 'merci' }, L2)
comprend('choukran bzaf', { genre: 'merci' }, L2)
comprend('quelle date on est ?', { genre: 'date_du_jour' }, L2)
comprend('C.I.N. qui expirent', { genre: 'cin_expirent' }, L2)
comprend('C.I.N. de Karim', { genre: 'cin', agent: 'karim' }, L2)
// Les anciennes phrases ne bougent pas avec la liste 2.
comprend('ouvre les sorties', { genre: 'ouvrir', ecran: 'sorties' }, L2)
comprend('ouvre les employés', { genre: 'ouvrir', ecran: 'employes' }, L2)
comprend('fin de contrat de Karim', { genre: 'contrat', agent: 'karim' }, L2)
comprend('Ahmed est-il absent hier', { genre: 'inconnu' }, L2)
comprend('mets tout le site Souissi en repos dimanche', { genre: 'groupe', site: 'souissi', lettre: 'R' }, L2)
// Sans l'option, la darija de la liste 2 n'est pas devinée.
comprend('chkoun ma jach lyoum', { genre: 'inconnu' })

// ── Hors de Pointage : refusé poliment ──
comprend('quel temps fait-il à Tanger', { genre: 'hors_sujet' }, L2)
comprend('raconte-moi une blague', { genre: 'hors_sujet' }, L2)
comprend('raconte-moi le match du Raja', { genre: 'hors_sujet' }, L2)
comprend('quel temps fait-il à Tanger', { genre: 'inconnu' })

// ── Le résumé de l'écran ──
comprend('Donne-moi un résumé de ce que tu vois', { genre: 'resume_ecran' }, L2)
comprend('résume ce que tu vois', { genre: 'resume_ecran' }, L2)
comprend('qu’est-ce que tu vois ?', { genre: 'resume_ecran' }, L2)
comprend('c’est quoi cet écran ?', { genre: 'resume_ecran' }, L2)
comprend('explique-moi cette page', { genre: 'resume_ecran' }, L2)
comprend('fais-moi le point', { genre: 'resume_ecran' }, L2)
comprend('chno katchouf', { genre: 'resume_ecran' }, L2)
comprend('3tini mol5as dial had lpage', { genre: 'resume_ecran' }, L2)
comprend('chno kayn hna', { genre: 'resume_ecran' }, L2)
// Un site nommé reste le résumé du site ; sans l'option, rien de neuf.
comprend('résume ce site', { genre: 'resume_site', site: ICI }, L2)
comprend('résumé du site Souissi', { genre: 'resume_site', site: 'souissi' }, L2)
comprend('pointe Ahmed présent aujourd’hui', { genre: 'pointer', agent: 'ahmed', lettre: 'X' }, L2)
comprend('Donne-moi un résumé de ce que tu vois', { genre: 'inconnu' }, TOUT)

// ── Les tâches proposées ──
comprend('qu’est-ce que je dois faire aujourd’hui ?', { genre: 'taches' }, L2)
comprend('propose-moi des tâches', { genre: 'taches' }, L2)
comprend('il me reste quoi à faire ?', { genre: 'taches' }, L2)
comprend('chno khassni ndir', { genre: 'taches' }, L2)
const ALERTES = [
  { genre: 'site_sans_pointage', titre: 'Site sans pointage', detail: 'SOUISSI', lien: 'validation?site=s1' },
  { genre: 'site_sans_pointage', titre: 'Site sans pointage', detail: 'AGDAL', lien: 'validation?site=s2' },
  { genre: 'cin', titre: 'C.I.N.', detail: 'BENALI', lien: 'employes?agent=e1' },
  { genre: 'demande', titre: 'Demande', detail: 'Congé', lien: 'demandes' },
]
const TACHES = tachesDuJour(ALERTES, [{ texte: 'payer la CNSS', date: '2026-12-23', fait: false },
                                      { texte: 'plus tard', date: '2026-12-30', fait: false }], '2026-12-27', 'ouvert')
egal('tâches du jour', TACHES.map((t) => t.texte), [
  'Pointer 2 sites restés sans pointage', 'Traiter 1 demande en attente', 'Renouveler 1 C.I.N. qui expire',
  'Rappel : payer la CNSS', 'Fin du mois : vérifier et valider le pointage'])
egal('tâche : l’écran où agir', TACHES[0].lien, 'validation')
egal('tâches : rien à faire', tachesDuJour([], [], '2026-12-10', 'ouvert'), [])
egal('mois déjà validé : pas de tâche de fin de mois', tachesDuJour([], [], AUJ, 'pointage_valide'), [])

// ── La suite de conversation ──
{
  const prec = comprendre('chkoun ghayb lyoum', AUJ, L2)
  const s1 = comprendreAvecSuite(prec, 'w chhar li fat?', AUJ, L2)
  egal('w chhar li fat ? → le tableau du mois dernier', [s1.genre, s1.lettres, s1.mois], ['tableau', ['AJ'], 11])
  const s2 = comprendreAvecSuite(s1, 'et hier ?', AUJ, L2)
  egal('puis « et hier ? » → les absents d’hier', [s2.genre, s2.date], ['absents', '2026-12-22'])
  const s3 = comprendreAvecSuite(prec, 'et à Souissi ?', AUJ, L2)
  egal('et à Souissi ?', [s3.genre, s3.site], ['absents', 'souissi'])
  const s4 = comprendreAvecSuite(prec, 'w lbare7?', AUJ, L2)
  egal('w lbare7 ?', s4.date, '2026-12-22')
  const jours = comprendre('combien de jours a travaillé Ahmed ce mois', AUJ, L2)
  egal('« le mois dernier » tout court', comprendreAvecSuite(jours, 'le mois dernier', AUJ, L2).mois, 11)
  egal('« chhar li fat » tout court', comprendreAvecSuite(jours, 'chhar li fat', AUJ, L2).mois, 11)
  egal('et inversement : « et ce mois ? »', comprendreAvecSuite(comprendreAvecSuite(jours, 'le mois dernier', AUJ, L2), 'et ce mois ?', AUJ, L2).moisPar, 'ce')
  egal('« novembre ? » tout court', comprendreAvecSuite(jours, 'novembre ?', AUJ, L2).mois, 11)
  egal('« et pour Karim ? »', comprendreAvecSuite(jours, 'et pour Karim ?', AUJ, L2).agent, 'karim')
  egal('une vraie question n’est pas une suite', comprendreAvecSuite(jours, 'qui est malade hier', AUJ, L2).genre, 'absents')
  // Sans la liste 2 : seulement « et … ».
  egal('sans l’option : « le mois dernier » seul n’est pas une suite',
    comprendreAvecSuite(jours, 'le mois dernier', AUJ, { suite: true }).genre, 'inconnu')
  egal('sans l’option : « et le mois dernier ? » reste une suite',
    comprendreAvecSuite(jours, 'et le mois dernier ?', AUJ, { suite: true }).mois, 11)
}

// ── Les rappels, plus de façons de les demander ──
comprend('fakkarni nkhalles CNSS ghedda', { genre: 'rappel', texte: 'nkhalles CNSS', date: '2026-12-24' }, L2)
comprend('peux-tu me rappeler d’appeler Karim dans 3 jours', { genre: 'rappel', texte: 'appeler Karim', date: '2026-12-26' }, L2)
comprend('ajoute un rappel : valider la paie lundi', { genre: 'rappel', texte: 'valider la paie', date: '2026-12-28' }, L2)
comprend('n’oublie pas de me rappeler les bulletins la semaine prochaine', { genre: 'rappel', texte: 'les bulletins', date: '2026-12-30' }, L2)
comprend('affiche mes rappels', { genre: 'rappels' }, L2)
comprend('peux-tu me rappeler d’appeler Karim', { genre: 'telephone' }, TOUT)
egal('dans une semaine', dansCombien(['dans', 'une', 'semaine'], AUJ), '2026-12-30')
egal('pas de délai', dansCombien(['demain'], AUJ), null)

// ── Cocher le pointage (la carte de confirmation reste au panneau) ──
comprend('marque Ahmed présent aujourd’hui', { genre: 'pointer', agent: 'ahmed', lettre: 'X', date: '2026-12-23' }, L2)
comprend('7ot P l Ahmed lyoum', { genre: 'pointer', agent: 'ahmed', lettre: 'X', date: '2026-12-23' }, L2)
comprend('sjel Karim ghayb lbare7', { genre: 'pointer', agent: 'karim', lettre: 'AJ', date: '2026-12-22' }, L2)
comprend('dir Said f ra7a ghedda', { genre: 'pointer', agent: 'said', lettre: 'R', date: '2026-12-24' }, L2)
comprend('mets Benali malade le 12', { genre: 'pointer', agent: 'benali', lettre: 'M', date: '2026-12-12' }, L2)
comprend('7ayed pointage dial Ahmed lbare7', { genre: 'effacer', agent: 'ahmed', date: '2026-12-22' }, L2)
comprend('7ot P l Ahmed lyoum', { genre: 'inconnu' })

// ── Les habitudes de chaque compte ──
{
  let h = {}
  h = noterQuestion(h, 'Qui est absent aujourd’hui ?', 'absents')
  h = noterQuestion(h, 'qui est absent aujourd’hui ?', 'absents')
  h = noterQuestion(h, 'Fériés du mois', 'feries')
  h = noterQuestion(h, 'mettre Ahmed absent', 'pointer')
  egal('questions habituelles (deux fois au moins)', questionsHabituelles(h), ['Qui est absent aujourd’hui ?'])
  egal('les actions ne deviennent pas des habitudes', Object.keys(h).some((k) => k.includes('mettre')), false)
  for (let k = 0; k < 40; k++) h = noterQuestion(h, `question numéro ${k}`, 'jours')
  egal('trente questions gardées au plus', Object.keys(h).filter((k) => k.startsWith('q:')).length, 30)
  egal('la plus fréquente reste', questionsHabituelles(h)[0], 'Qui est absent aujourd’hui ?')
  h = apprendreAlias(h, 'kifach dayra lkhedma', 'Qui travaille aujourd’hui ?')
  egal('une phrase apprise', aliasDe(h, 'Kifach dayra lkhedma ?'), 'Qui travaille aujourd’hui ?')
  egal('une phrase inconnue', aliasDe(h, 'autre chose'), null)
}
egal('vouliez-vous dire', prochesQuestions('les contras qui finissnt', EXEMPLES_QUESTIONS, L2)[0], 'Contrats qui finissent ce mois')
egal('rien de proche', prochesQuestions('zzz', EXEMPLES_QUESTIONS, L2), [])

console.log(`Assistant : ${ok}/${ok + ko}`)
if (ko) process.exit(1)
