/**
 * L'ASSISTANT — LES 119 IDÉES (BLOC 130) : la compréhension, sans base.
 *
 *   node --experimental-strip-types supabase/tests/assistant-idees.test.mjs
 */
const M = await import('../../src/lib/assistantIdees.ts')
const { lireCsv } = await import('../../src/lib/lireTableur.ts')
const { comprendre } = await import('../../src/lib/assistant.ts')

const AUJ = '2026-12-23' // un mercredi
let ok = 0, ko = 0
function egal(nom, recu, attendu) {
  const r = JSON.stringify(recu), a = JSON.stringify(attendu)
  if (r === a) { ok++; return }
  ko++; console.error(`✗ ${nom}\n   reçu    : ${r}\n   attendu : ${a}`)
}
const vrai = (nom, c) => egal(nom, Boolean(c), true)

const TOUTES = new Set(M.IDEES.map((i) => i.n))
/** La phrase donne cette idée, avec ces champs. */
function idee(phrase, n, champs = {}) {
  const r = M.comprendrePlus(phrase, AUJ, TOUTES, { tout: true, darija: true })
  const vu = r ? { n: r.n, ...Object.fromEntries(Object.keys(champs).map((k) => [k, r[k]])) } : null
  egal(`« ${phrase} »`, vu, { n, ...champs })
}

// ── Le catalogue ──
egal('119 idées', M.IDEES.length, 119)
egal('1 à 120 sans la 26', M.IDEES.map((i) => i.n).join(','), Array.from({ length: 120 }, (_, k) => k + 1).filter((n) => n !== 26).join(','))
egal('clés uniques', new Set(M.IDEES.map((i) => i.cle)).size, 119)
egal('112 interrupteurs neufs', M.CLES_NEUVES.length, 112)
egal('les idées déjà faites gardent leur interrupteur', M.IDEES.filter((i) => i.existant).map((i) => i.n).join(','), '7,10,15,21,22,58,118')
vrai('chaque clé neuve commence par opt_asst_', M.CLES_NEUVES.every((c) => /^opt_asst_[a-z_]+$/.test(c)))
egal('ideesActives lit les options', [...M.ideesActives({ opt_asst_doublons: 'oui', opt_asst_annuler: 'oui', opt_asst_tendances: 'non' })].sort((a, b) => a - b), [7, 65])

// ── Éteintes : rien n'est compris par les idées ──
egal('toutes éteintes : null', M.comprendrePlus('Doublons', AUJ, new Set()), null)
egal('une phrase ordinaire : null', M.comprendrePlus('Qui est absent aujourd’hui ?', AUJ, TOUTES, { tout: true }), null)
egal('salaire de X reste aux règles d’avant', M.comprendrePlus('Salaire de Karim', AUJ, TOUTES), null)

// ── Les phrases de chaque idée ──
idee('Le mois est prêt à clôturer ?', 1, { mois: 12 })
idee('Anomalies', 2)
idee('Combien va toucher Karim ce mois ?', 3, { agent: 'karim', mois: 12 })
idee('Qu’est-ce qui a changé aujourd’hui sur Souissi ?', 4, { site: 'souissi', date: AUJ })
idee('Qui a modifié le pointage de Karim le 12 ?', 5, { agent: 'karim', date: '2026-12-12' })
idee('Marque la semaine présente pour ce site', 6, { site: '@ici', lettre: 'X', du: '2026-12-21', au: '2026-12-27' })
idee('Qui peut remplacer Nadia demain ?', 8, { agent: 'nadia', date: '2026-12-24' })
idee('Échéances du mois', 9)
idee('Montre les absences par site en graphique', 12, { lettre: 'AJ' })
idee('Imprime le bulletin de Karim', 13, { agent: 'karim' })
idee('Chaque lundi, donne-moi les absences de la semaine passée', 16, { regle: { jourSemaine: 1 }, texte: 'les absences de la semaine passée' })
idee('Parle-moi de Karim', 17, { agent: 'karim' })
idee('Top 10 des agents avec le plus d’absences cette année', 18, { nombre: 10, lettre: 'AJ', mois: 0 })
idee('Compare Souissi et Agdal ce mois', 19, { site: 'souissi', site2: 'agdal' })
idee('Karim c’est Abdelkarim Benali', 23, { texte: 'Karim', quoi: 'Abdelkarim Benali' })
idee('Que veut dire la colonne RT ?', 25, { texte: 'rt' })
idee('Journal de l’assistant', 29)
idee('Droits de l’assistant', 30)
idee('Contrôle la paie', 31, { mois: 12 })
idee('Pourquoi la fiche de Karim est orange ?', 32, { agent: 'karim' })
idee('Corrige-le', 33, { agent: '@ici' })
idee('Pourquoi Karim était absent le 9 ?', 34, { agent: 'karim', date: '2026-12-09' })
idee('Qui approche son plafond d’heures ?', 35)
idee('Quels sites manquent d’agents aujourd’hui ?', 36, { date: AUJ })
idee('Quel superviseur n’a pas envoyé la fiche du jour ?', 37, { date: AUJ })
idee('Mes tâches', 38)
idee('Rappelle-moi dans une heure', 39, { nombre: 60 })
idee('Rappelle-moi de valider dans 2 heures', 39, { nombre: 120, texte: 'valider' })
idee('Écris un message à Karim pour lui dire de venir demain', 40, { pour: 'Karim', texte: 'lui dire de venir demain' })
idee('Trouve le contrat de Karim', 41, { agent: 'karim', quoi: 'contrat' })
idee('Quels agents n’ont pas de contrat ou de photo ?', 42)
idee('Anniversaires du mois', 43)
idee('Prochain férié', 44, { quoi: 'prochain' })
idee('Et si Karim travaille 3 jours de plus ?', 45, { agent: 'karim', nombre: 3 })
idee('Les absences augmentent ?', 46, { lettre: 'AJ' })
idee('Combien d’agents aujourd’hui ?', 47, { date: AUJ })
idee('Montre seulement les agents de Souissi', 48, { site: 'souissi' })
idee('Trie par salaire le plus haut', 49, { quoi: 'net', nombre: -1 })
idee('Ouvre le pointage de mardi dernier', 50, { date: '2026-12-22' })
idee('Transfère Karim à Agdal et marque-le présent aujourd’hui', 51, { agent: 'Karim', site: 'Agdal', lettre: 'X', date: AUJ })
idee(M.marquerSites('Transfère Karim à Agdal et marque-le présent aujourd’hui', ['AGDAL']), 51, { agent: 'Karim', site: 'AGDAL', lettre: 'X' })
idee('Karim présent, Nadia absente, Youssef X dimanche', 80, { date: '2026-12-27', cases: [{ agent: 'Karim', lettre: 'X' }, { agent: 'Nadia', lettre: 'AJ' }, { agent: 'Youssef', lettre: 'X' }] })
idee('Hier : Karim P, Nadia A', 80, { date: '2026-12-22' })
idee('Parle-moi en darija', 56, { quoi: 'darija' })
idee('Réponses courtes', 57, { quoi: 'court' })
idee('Bilan de la semaine', 63)
idee('Guide-moi pour valider la paie', 64)
idee('Doublons', 65)
idee('Fiches sans téléphone ou sans RIB', 66)
idee('Note des sites', 67)
idee('Fiabilité de Karim', 68, { agent: 'karim' })
idee('Combien d’absences en janvier ?', 69, { mois: 1, annee: 2027 })
idee('Combien coûte Souissi ce mois ?', 70, { site: 'souissi' })
idee('Qui dois-je renouveler le mois prochain ?', 71, { mois: 1, annee: 2027 })
idee('Combien de jours de congé reste-t-il à Karim ?', 72, { agent: 'karim' })
idee('Qui est en congé la semaine prochaine ?', 73, { du: '2026-12-28', au: '2027-01-03' })
idee('Conflits de congés', 74)
idee('Karim présent, Nadia absente, Omar M', 80, { cases: [{ agent: 'Karim', lettre: 'X' }, { agent: 'Nadia', lettre: 'AJ' }, { agent: 'Omar', lettre: 'M' }] })
idee('Note pour Hasnae : vérifier Souissi', 85, { pour: 'Hasnae', texte: 'vérifier Souissi' })
idee('Qu’est-ce qui s’est passé pendant mon absence ?', 86)
idee('Absences entre le 5 et le 15', 87, { du: '2026-12-05', au: '2026-12-15', lettre: 'AJ' })
idee('Chaque 25, rappelle-moi de préparer le virement', 88, { regle: { jourMois: 25 } })
idee('Comment clôturer un mois ?', 89)
idee('Contrôle CNSS', 91)
idee('Prépare l’ordre de virement de décembre', 92, { mois: 12 })
idee('Combien d’avances a pris Karim ce mois ?', 93, { agent: 'karim' })
idee('Que doit-on payer à Karim s’il part ?', 94, { agent: 'karim' })
idee('Écarts entre fiches et pointage hier', 95, { date: '2026-12-22' })
idee('Superviseurs souvent en retard', 96)
idee('Sites sans superviseur', 97)
idee('Agents sans site', 98)
idee('Annexes vides', 99)
idee('Qu’est-ce qui a été supprimé ce mois ?', 100, { quoi: 'liste' })
idee('Restaure Souissi', 100, { quoi: 'restaurer', texte: 'souissi' })
idee('Fais une sauvegarde maintenant', 101)
idee('Tout marche bien ?', 102)
idee('Quels postes n’ont pas la dernière version ?', 103)
idee('Qui est connecté ?', 104)
idee('Qu’a fait Hasnae aujourd’hui ?', 105, { pour: 'hasnae', date: AUJ })
idee('Rappelle à Hasnae de vérifier Souissi demain', 106, { pour: 'Hasnae', date: '2026-12-24' })
idee('Objectif : zéro fiche en retard', 107, { quoi: 'fiches_retard', nombre: 0 })
idee('Où en sont les objectifs ?', 107, { quoi: 'suivi' })
idee('Mode réunion', 109)
idee('Agenda de la semaine', 110)
idee('Cherche clé dans les notes', 111, { texte: 'cle' })
idee('Raconte le parcours de Karim', 112, { agent: 'karim' })
idee('Explique le bulletin de Karim', 113, { agent: 'karim' })
idee('Et parmi eux, lesquels sont à Agdal ?', 114, { site: 'agdal' })
idee('Qu’est-ce que je t’ai demandé aujourd’hui ?', 115)
idee('ARR veut dire Arrondissement Souissi', 116, { texte: 'ARR', quoi: 'Arrondissement Souissi' })
idee('Tableau de bord de l’assistant', 120)

// Avec le grand dictionnaire chargé (comme dans le panneau), les mêmes phrases.
const { LEXIQUE } = await import('../../src/lib/assistantLexique.ts')
for (const [p, n] of [['Qui est en congé la semaine prochaine ?', 73], ['Écris un message à Karim pour lui dire de passer', 40], ['Agenda de la semaine', 110], ['Combien d’absences en janvier ?', 69]]) {
  egal(`« ${p} » avec le dictionnaire`, M.comprendrePlus(p, AUJ, TOUTES, { tout: true, darija: true, lexique: LEXIQUE })?.n, n)
}

// Une idée éteinte : la phrase retombe sur les règles d'avant (ou rien).
egal('« Doublons » sans l’idée 65', M.comprendrePlus('Doublons', AUJ, new Set([1, 2])), null)

// ── 20 : les dates écrites librement ──
egal('lkhmis jay', M.datesLibres('qui est absent lkhmis jay', AUJ), 'qui est absent jeudi prochain')
egal('fin du mois', M.datesLibres('absents fin du mois', AUJ), 'absents le 31')
egal('dans deux jours', M.datesLibres('rappelle-moi dans deux jours', AUJ), 'rappelle-moi le 25/12')
egal('il y a 3 jours', M.datesLibres('qui était absent il y a 3 jours', AUJ), 'qui était absent le 20/12')
egal('« lkhmis jay » compris ensuite', comprendre(M.datesLibres('chkoun ghayb lkhmis jay', AUJ), AUJ, { tout: true, darija: true }).date, '2026-12-24')

// ── 23 / 116 : surnoms ──
egal('lireSurnom : question exclue', M.lireSurnom('qui c’est Karim'), null)
egal('appliquerSurnoms', M.appliquerSurnoms('absents à ARR et salaire de Karim', { ARR: 'Arrondissement Souissi', Karim: 'Abdelkarim Benali' }),
  'absents à Arrondissement Souissi et salaire de Abdelkarim Benali')
egal('appliquerSurnoms : mot entier seulement', M.appliquerSurnoms('KARIMA présente', { Karim: 'Abdelkarim Benali' }), 'KARIMA présente')

// ── 78 : langues mélangées ──
egal('chkoun absent today', M.languesMelangees('chkoun absent today ?'), 'chkoun absent aujourdhui ?')
egal('une phrase française ne bouge pas', M.languesMelangees('peux-tu me rappeler de valider'), 'peux-tu me rappeler de valider')

// ── 80 : une liste ──
egal('une seule case n’est pas une liste', M.lireListePointage('Karim présent'), null)
egal('un morceau sans lettre : null', M.lireListePointage('Karim présent, Nadia demain'), null)
egal('lireUneCase', M.lireUneCase('BENALI KARIM RT'), { agent: 'BENALI KARIM', lettre: 'RT' })

// ── 16 / 88 : répéter ──
egal('chaque 31 tombe le 28 février', M.tombeLe({ jourMois: 31 }, '2027-02-28'), true)
egal('chaque lundi ne tombe pas un mercredi', M.tombeLe({ jourSemaine: 1 }, AUJ), false)
egal('chaque jour', M.lireRepetition('tous les jours : alertes du jour'), { regle: { chaqueJour: true }, reste: 'alertes du jour' })

// ── 56 / 57 : ton et longueur ──
egal('darija', M.appliquerTon('C’est fait : 3 cases posées.', 'darija'), 'Safi, tdar : 3 cases posées.')
egal('normal ne change rien', M.appliquerTon('C’est fait.', 'normal'), 'C’est fait.')
egal('raccourcir', M.raccourcir([1, 2, 3, 4, 5, 6, 7], true), { liste: [1, 2, 3, 4, 5], caches: 2 })
egal('pas court : entier', M.raccourcir([1, 2, 3, 4, 5, 6, 7], false).caches, 0)

// ── Les notes et la prévision ──
egal('santé parfaite', M.noteSante({ tauxAbsence: 0, fichesRetard: 0, joursVides: 0 }), 100)
egal('santé bornée à 0', M.noteSante({ tauxAbsence: 0.6, fichesRetard: 10, joursVides: 10 }), 0)
egal('fiabilité', M.noteFiabilite(18, 2), 90)
egal('fiabilité sans jours', M.noteFiabilite(0, 0), 100)
egal('prévoir : moyenne', M.prevoir([10, 20, 30]), 20)
egal('prévoir : saison', M.prevoir([10, 10, 10], 30, 15), 20)
egal('écart du net', M.ecartAnormal({ net: 3000, jours: 26 }, { net: 1500, jours: 26 }), 'net -50 %')
egal('écart des jours', M.ecartAnormal({ net: 3000, jours: 26 }, { net: 3100, jours: 20 }), '-6 jours')
egal('pas d’écart', M.ecartAnormal({ net: 3000, jours: 26 }, { net: 3100, jours: 25 }), null)

// ── 25 : le glossaire ──
vrai('RT expliqué', /repos travaillé/.test(M.expliquerTerme('rt')))
vrai('net à payer expliqué', /Net à payer/.test(M.expliquerTerme('net a payer')))
egal('inconnu', M.expliquerTerme('licorne'), null)

// ── 82 : un tableau déposé ──
egal('nom ; lettre', M.casesDuTableau([['Nom', 'Lettre'], ['Karim', 'P'], ['Nadia', 'abs'], ['', ''], ['Omar', '?']], 2026, 12, AUJ),
  { cases: [{ agent: 'Karim', date: AUJ, lettre: 'X' }, { agent: 'Nadia', date: AUJ, lettre: 'AJ' }], ignorees: 1 })
egal('une colonne par jour', M.casesDuTableau([['Agent', '1', '2', '31'], ['Karim', 'X', 'R', 'M']], 2026, 12, AUJ).cases.map((c) => `${c.date}:${c.lettre}`),
  ['2026-12-01:X', '2026-12-02:R', '2026-12-31:M'])
egal('le 31 d’un mois de 30 jours est ignoré', M.casesDuTableau([['Agent', '1', '31'], ['Karim', 'X', 'X']], 2026, 11, AUJ).cases.length, 1)
egal('CSV point-virgule', lireCsv('\uFEFFNom;Lettre\r\nKarim;X\r\n'), [['Nom', 'Lettre'], ['Karim', 'X']])

// ── 117 : un site sans le mot « site » ──
egal('Souisi trouvé', M.marquerSites('absents à Souisi aujourd’hui', ['SOUISSI', 'AGDAL']), 'absents à site SOUISSI aujourd’hui')
egal('déjà « site » : rien', M.marquerSites('absents du site Souisi', ['SOUISSI']), 'absents du site Souisi')
egal('un nom en deux mots', M.marquerSites('résume Arrondissement Agdal', ['ARRONDISSEMENT AGDAL', 'AGDAL']), 'résume site ARRONDISSEMENT AGDAL')
egal('compris ensuite', comprendre(M.marquerSites('qui est absent à Souisi aujourd’hui', ['SOUISSI']), AUJ).site, 'souissi')

console.log(`\n  ${ok} réussis, ${ko} échoués`)
if (ko) process.exit(1)
