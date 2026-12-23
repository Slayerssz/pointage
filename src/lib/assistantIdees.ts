/**
 * L'ASSISTANT — LES 119 IDÉES D'AYOUB (23 déc. 2026, BLOC 130).
 *
 * Liste : /mnt/project-files/pointage/idees-assistant.md (A à D, 1 à 120,
 * la 26 retirée). Chaque idée a son interrupteur dans Paramètres de
 * programme ; une idée déjà faite avant garde l'interrupteur qu'elle
 * avait (`existant`), sans doublon.
 *
 * Ce fichier ne contient que des fonctions pures (essais :
 * supabase/tests/assistant-idees.test.mjs). Les lectures et les actions
 * sont dans lib/assistantPlus.ts, chargé avec le panneau.
 *
 * Toujours la même règle : aucune IA extérieure, rien ne sort du
 * serveur, et une action attend toujours une confirmation.
 */
import {
  ICI, VIDES, contient, decaler, decouper, lireJour, lireLettre, lireMois, lireSite, normaliser, proche, reste,
  type Lettre, type OptionsComprendre,
} from './assistant.ts'

export interface Idee {
  n: number
  cle: string
  libelle: string
  aide: string
  /** L'idée était déjà faite : son interrupteur d'avant. */
  existant?: string
}

const I = (n: number, cle: string, libelle: string, aide: string, existant?: string): Idee =>
  ({ n, cle: existant ?? `opt_asst_${cle}`, libelle, aide, existant })

export const IDEES: Idee[] = [
  // ── Liste A ──
  I(1, 'cloture_checklist', 'Checklist de clôture du mois', '« Le mois est prêt à clôturer ? » : jours vides, fiches manquantes, agents à corriger, demandes en attente.'),
  I(2, 'anomalies_motifs', 'Détecteur d’anomalies', '« Anomalies » : agents absents toujours le même jour de la semaine, sites dont les absences montent d’un coup.'),
  I(3, 'apercu_paie', 'Aperçu de paie par agent', '« Combien va toucher Karim ce mois ? » : jours, extras, retenues et net de sa ligne de paie. Rien n’est recalculé.'),
  I(4, 'changements', 'Ce qui a changé', '« Qu’est-ce qui a changé aujourd’hui sur Souissi ? » : les modifications du journal depuis le matin.'),
  I(5, 'qui_a_fait', 'Qui a fait quoi', '« Qui a modifié le pointage de Karim le 12 ? » : la réponse du journal.'),
  I(6, 'remplir_semaine', 'Remplir une semaine', '« Marque la semaine présente pour ce site » : toutes les cases vides de la semaine, avec une confirmation.'),
  I(7, 'annuler', 'Annuler sa propre action', 'Déjà fait : interrupteur « Assistant : annuler sa dernière action ».', 'opt_asst_annuler'),
  I(8, 'trouver_remplacant', 'Trouver un remplaçant', '« Qui peut remplacer Nadia demain ? » : les agents et remplaçants libres, les plus proches d’abord.'),
  I(9, 'alertes_echeances', 'Alertes contrats et C.I.N.', '« Échéances du mois » : contrats qui finissent et C.I.N. qui expirent ce mois, ensemble.'),
  I(10, 'point_matin', 'Résumé du matin', 'Déjà fait : interrupteur « Assistant : point du matin ».', 'opt_asst_point_matin'),
  I(11, 'fin_journee', 'Vérification de fin de journée', 'Après 17 h, une fois par jour : les sites sans pointage aujourd’hui.'),
  I(12, 'graphiques', 'Graphiques à la demande', '« Montre les absences par site en graphique » : dessiné dans la conversation.'),
  I(13, 'imprimer', 'Imprimer depuis la conversation', '« Imprime le bulletin de Karim » : ouvre les bulletins sur lui, prêts à imprimer.'),
  I(14, 'boutons_suite', 'Réponses avec boutons', 'Sous les réponses : ouvrir l’écran, exporter, imprimer.'),
  I(15, 'favoris', 'Questions favorites', 'Déjà fait : interrupteur « Assistant : questions favorites ».', 'opt_asst_favoris'),
  I(16, 'rapports_programmes', 'Rapports programmés', '« Chaque lundi, donne-moi les absences de la semaine passée » : la réponse arrive le jour venu, à l’ouverture.'),
  I(17, 'carte_agent', 'Carte profil agent', '« Parle-moi de Karim » : site, ancienneté, contrat, absences, dernière paie.'),
  I(18, 'classements', 'Classements', '« Top 10 des agents avec le plus d’absences cette année ».'),
  I(19, 'comparer_sites', 'Comparaison de sites', '« Compare Souissi et Agdal ce mois » : côte à côte.'),
  I(20, 'dates_libres', 'Dates et nombres écrits librement', '« 15 dec », « lkhmis jay », « fin du mois », « dans deux jours ».'),
  I(21, 'ecriture_arabe', 'Écriture arabe', 'Déjà fait : interrupteur « Assistant : comprendre toutes les façons d’écrire ».', 'opt_asst_comprendre_tout'),
  I(22, 'corrections', 'Apprend des corrections', 'Déjà fait : interrupteur « Assistant : habitudes de chacun ».', 'opt_asst_habitudes'),
  I(23, 'surnoms', 'Surnoms', '« Karim c’est Abdelkarim Benali » : retenu pour ce compte, et compris ensuite.'),
  I(24, 'garde_fou', 'Garde-fou', 'Avant une action, il prévient si elle semble fausse : jour de repos, jour férié, agent sorti, date à venir.'),
  I(25, 'expliquer_ecran', 'Expliquer l’écran', '« Que veut dire la colonne RT ? » : les colonnes et les boutons expliqués.'),
  I(27, 'suggestions_saisie', 'Suggestions de saisie', 'Pendant qu’on tape, il propose la fin de la question.'),
  I(28, 'grande_fenetre', 'Grande fenêtre', 'Un bouton pour ouvrir l’assistant en grand ou sur le côté de la page.'),
  I(29, 'journal_assistant', 'Journal de l’assistant', '« Journal de l’assistant » : ce qu’il a fait, pour qui et quand.'),
  I(30, 'droits', 'Droits par utilisateur', '« Droits de l’assistant » : l’administrateur choisit qui peut le laisser agir.'),
  // ── Liste B ──
  I(31, 'controle_paie', 'Contrôle de la paie avant validation', '« Contrôle la paie » : les lignes qui changent beaucoup par rapport au mois dernier.'),
  I(32, 'pourquoi_rouge', 'Pourquoi c’est rouge', '« Pourquoi la fiche de Karim est orange ? » : ce qui manque ou ne va pas.'),
  I(33, 'corriger', 'Corrige-le pour moi', 'Après l’explication, il propose de corriger ce qui peut l’être (espaces, majuscules), avec confirmation.'),
  I(34, 'motifs_absence', 'Motifs d’absence', '« Pourquoi Karim était absent le 9 ? » : le congé, la note ou le document enregistré.'),
  I(35, 'surveillance_heures', 'Surveillance des heures', '« Qui approche son plafond d’heures ? » : les agents à 90 % ou plus de leur plafond du mois.'),
  I(36, 'manque_effectif', 'Manque d’effectif', '« Quels sites manquent d’agents aujourd’hui ? » : effectif comparé au pointage du jour.'),
  I(37, 'suivi_superviseurs', 'Suivi des superviseurs', '« Quel superviseur n’a pas envoyé la fiche du jour ? »'),
  I(38, 'a_faire_admin', 'À faire du jour pour chaque admin', '« Mes tâches » : vos rappels, notes reçues et ce qui est en retard, pour vous seul.'),
  I(39, 'reporter_rappel', 'Reporter un rappel', '« Rappelle-moi dans une heure » sur n’importe quelle alerte ou rappel.'),
  I(40, 'brouillons_messages', 'Brouillons de messages', '« Écris un message à Karim pour… » : un court message WhatsApp à copier. Rien n’est envoyé.'),
  I(41, 'recherche_documents', 'Recherche de documents', '« Trouve le contrat de Karim » : ouvre le document enregistré.'),
  I(42, 'documents_manquants', 'Documents manquants', '« Quels agents n’ont pas de contrat ou de photo ? »'),
  I(43, 'anniversaires', 'Anniversaires et ancienneté', '« Anniversaires du mois » : naissances et années de service.'),
  I(44, 'jours_feries', 'Jours fériés', '« Le 11 janvier est férié ? », « Prochain férié » : les fériés marocains de Pointage.'),
  I(45, 'et_si', 'Et si', '« Et si Karim travaille 3 jours de plus ? » : l’écart estimé, sans rien enregistrer.'),
  I(46, 'tendances', 'Tendances d’un mois à l’autre', '« Les absences augmentent ? » : six mois en petit graphique.'),
  I(47, 'chiffre_rapide', 'Chiffre rapide', '« Combien d’agents aujourd’hui ? » : un grand chiffre.'),
  I(48, 'filtres_parles', 'Filtres en langage naturel', '« Montre seulement les agents de Souissi » : la liste filtrée, ou le filtre posé sur la Paie.'),
  I(49, 'trier_parle', 'Trier en parlant', '« Trie par salaire le plus haut » : le tableau trié dans la conversation.'),
  I(50, 'aller_date', 'Aller à une date', '« Ouvre le pointage de mardi dernier » : la journée, et le bouton pour la grille.'),
  I(51, 'plusieurs_etapes', 'Commandes en plusieurs étapes', '« Transfère Karim à Agdal et marque-le présent aujourd’hui » : une seule confirmation.'),
  I(52, 'resume_avant', 'Résumé avant confirmation', 'Avant une grosse action, la liste case par case : avant → après.'),
  I(53, 'lecture_seule', 'Mode lecture seule', 'Pour un utilisateur donné : il peut poser des questions, jamais agir (réglé dans « Droits de l’assistant »).'),
  I(54, 'reponses_rapides', 'Réponses rapides', 'Une question déjà posée dans la minute répond tout de suite.'),
  I(55, 'hors_connexion', 'Réponses hors connexion', 'Sans connexion, il redonne la dernière réponse connue à la même question, avec son heure.'),
  I(56, 'ton', 'Ton des réponses', '« Parle-moi en darija », « en français simple », « formel » : retenu pour vous.'),
  I(57, 'longueur', 'Longueur des réponses', '« Réponses courtes » ou « détaillées » : retenu pour vous.'),
  I(58, 'raccourci', 'Raccourci clavier', 'Déjà fait : interrupteur « Assistant : raccourci clavier » (Ctrl + Espace).', 'opt_asst_raccourci'),
  I(59, 'copier', 'Copier la réponse', 'Un bouton pour copier une réponse ou un tableau.'),
  I(60, 'avis', 'Boutons d’avis', 'Pouce en haut ou en bas sous chaque réponse.'),
  // ── Liste C ──
  I(61, 'alerte_proactive', 'Alerte proactive', 'Après 10 h, il prévient le premier s’il reste des sites sans pointage, même fermé.'),
  I(62, 'routine', 'Apprend la routine', 'Si vous regardez souvent le même site, il commence la journée par son résumé.'),
  I(63, 'bilan_hebdo', 'Bilan hebdomadaire', 'Le lundi : le résumé de la semaine passée sur tous les sites.'),
  I(64, 'paie_guidee', 'Validation de la paie guidée', '« Guide-moi pour valider la paie » : les étapes, avec où on en est.'),
  I(65, 'doublons', 'Doublons', '« Doublons » : agents saisis deux fois ou avec la même C.I.N.'),
  I(66, 'nettoyage', 'Nettoyage des données', '« Fiches sans téléphone ou sans RIB » : la liste à corriger.'),
  I(67, 'sante_site', 'Note de santé du site', '« Note des sites » : un score simple par site (absences, fiches en retard, jours vides).'),
  I(68, 'fiabilite_agent', 'Note de fiabilité de l’agent', '« Fiabilité de Karim » : sa présence sur trois mois.'),
  I(69, 'prevision', 'Prévision', '« Combien d’absences en janvier ? » : d’après les mois passés.'),
  I(70, 'cout_site', 'Coût par site', '« Combien coûte Souissi ce mois ? » : d’après les lignes de paie.'),
  I(71, 'renouvellements', 'Renouvellements', '« Qui dois-je renouveler le mois prochain ? »'),
  I(72, 'solde_conges', 'Solde de congés', '« Combien de jours de congé reste-t-il à Karim ? »'),
  I(73, 'planning_conges', 'Planning des congés', '« Qui est en congé la semaine prochaine ? » : un petit calendrier.'),
  I(74, 'conflits_conges', 'Conflit de congés', '« Conflits de congés » : deux agents du même poste et du même site en congé le même jour.'),
  I(75, 'sources', 'Réponses avec sources', 'Chaque réponse dit d’où viennent les chiffres, avec un bouton pour ouvrir l’écran.'),
  I(76, 'doute', 'Doute exprimé', 'Quand un nom de site est deviné, il le dit et propose les autres.'),
  I(77, 'question_retour', 'Question de retour', 'S’il manque un nom, il le demande, et votre réponse complète la question.'),
  I(78, 'langues_melangees', 'Langues mélangées', 'Une phrase qui mélange français, darija et anglais (« chkoun absent today ? »).'),
  I(79, 'lecture_voix', 'Réponses à voix haute', 'Un bouton 🔊 lit la réponse, avec les voix de l’ordinateur seulement.'),
  I(80, 'pointage_liste', 'Pointage à la voix', '« Karim présent, Nadia absente » : plusieurs cases d’un coup, avec confirmation (dicté si l’ordinateur reconnaît la voix).'),
  I(81, 'photo_pointage', 'Photo vers pointage', 'Photo d’une fiche imprimée : les noms et lettres lus, à vérifier avant d’écrire. L’écriture à la main est mal lue.'),
  I(82, 'excel_pointage', 'Excel vers pointage', 'Déposer un Excel ou un CSV (nom, lettre ou une colonne par jour) : aperçu, puis import confirmé.'),
  I(83, 'exporter', 'Tout exporter', 'Sous un tableau : PDF ou Excel.'),
  I(84, 'partager', 'Partager une réponse', 'Envoyer un tableau à un autre utilisateur de Pointage : il le voit à l’ouverture de son assistant.'),
  I(85, 'notes_equipe', 'Notes d’équipe', '« Note pour Hasnae : … » : affichée quand elle ouvre l’assistant.'),
  I(86, 'resume_retour', 'Résumé de retour', '« Qu’est-ce qui s’est passé pendant mon absence ? » depuis votre dernière visite.'),
  I(87, 'periode', 'Recherche par période', '« Absences entre le 5 et le 15 ».'),
  I(88, 'taches_recurrentes', 'Tâches récurrentes', '« Chaque 25, rappelle-moi de préparer le virement ».'),
  I(89, 'tutoriels', 'Mini tutoriels', '« Comment clôturer un mois ? » : le guide pas à pas, une étape à la fois.'),
  I(90, 'tour_nouveautes', 'Tour des nouveautés', 'Après une mise à jour, un message dit ce qui est nouveau.'),
  // ── Liste D ──
  I(91, 'controle_cnss', 'Contrôle CNSS', '« Contrôle CNSS » : jours payés de la paie qui ne collent pas au pointage.'),
  I(92, 'virement', 'Préparation du virement', '« Prépare l’ordre de virement de décembre » : ouvre les paiements du mois, à vérifier.'),
  I(93, 'avances', 'Avances sur salaire', '« Combien d’avances a pris Karim ce mois ? » et leur effet sur le net.'),
  I(94, 'solde_depart', 'Fin de contrat expliquée', '« Que doit-on payer à Karim s’il part ? » : aperçu estimé du solde de tout compte.'),
  I(95, 'fiche_vs_pointage', 'Comparaison fiches superviseurs', '« Écarts fiche et pointage hier » : ce que la fiche dit et ce que la grille porte.'),
  I(96, 'retards_superviseurs', 'Retards récurrents', '« Superviseurs souvent en retard » : sur les 30 derniers jours.'),
  I(97, 'site_sans_superviseur', 'Site sans superviseur', '« Sites sans superviseur » : avec des agents mais personne pour la fiche.'),
  I(98, 'agents_sans_site', 'Agents sans site', '« Agents sans site » : ceux qui attendent dans une annexe « Tous ».'),
  I(99, 'annexes_vides', 'Annexes vides', '« Annexes vides » : sans agent, avec la proposition de les supprimer (confirmation, corbeille 30 jours).'),
  I(100, 'corbeille', 'Corbeille', '« Qu’est-ce qui a été supprimé ce mois ? » et « restaure … », avec confirmation.'),
  I(101, 'sauvegarde', 'Sauvegarde à la demande', '« Fais une sauvegarde maintenant » : le classeur Excel du mois (paie et pointage).'),
  I(102, 'etat_logiciel', 'État du logiciel', '« Tout marche bien ? » : vitesse, connexion, version de ce poste et des autres.'),
  I(103, 'postes_a_jour', 'Postes pas à jour', '« Quels postes n’ont pas la dernière version ? »'),
  I(104, 'qui_connecte', 'Qui est connecté', '« Qui travaille sur Pointage en ce moment ? »'),
  I(105, 'resume_utilisateur', 'Résumé par utilisateur', '« Qu’a fait Hasnae aujourd’hui ? » d’après le journal.'),
  I(106, 'rappel_utilisateur', 'Rappel à un utilisateur', '« Rappelle à Hasnae de vérifier Souissi demain » : affiché à sa connexion.'),
  I(107, 'objectifs', 'Objectifs du mois', '« Objectif : zéro fiche en retard » et « Où en sont les objectifs ? »'),
  I(108, 'questions_du_jour', 'Questions du jour', 'Chaque matin, 3 questions utiles selon ce qui se passe.'),
  I(109, 'mode_reunion', 'Mode réunion', '« Mode réunion » : un résumé d’une page à imprimer.'),
  I(110, 'agenda_semaine', 'Agenda de la semaine', '« Agenda de la semaine » : fins de contrat, congés, fériés, fin du mois.'),
  I(111, 'recherche_notes', 'Recherche dans les notes', '« Cherche “clé” dans les notes ».'),
  I(112, 'parcours_agent', 'Historique d’un agent', '« Raconte le parcours de Karim » : sites, sorties, salaires, absences.'),
  I(113, 'bulletin_explique', 'Explication d’un bulletin', '« Explique le bulletin de Karim » : ligne par ligne, en mots simples.'),
  I(114, 'questions_chaine', 'Questions en chaîne sur un groupe', '« Et parmi eux, lesquels sont à Agdal ? »'),
  I(115, 'memoire_jour', 'Mémoire de la conversation du jour', '« Qu’est-ce que je t’ai demandé ce matin ? », et « lui » pour le dernier agent cité.'),
  I(116, 'raccourcis_mots', 'Raccourcis de mots', '« ARR veut dire Arrondissement Souissi » : retenu pour ce compte.'),
  I(117, 'sites_mal_ecrits', 'Noms de sites mal écrits', '« Absents à Souisi » : le site est trouvé même mal écrit, sans le mot « site ».'),
  I(118, 'role', 'Réponses adaptées au rôle', 'Déjà fait par la base : chaque compte ne lit que ce que ses droits ouvrent.', 'opt_assistant'),
  I(119, 'signaler', 'Signaler une mauvaise réponse', 'Un bouton garde la question et la réponse pour l’améliorer.'),
  I(120, 'tableau_bord', 'Tableau de bord de l’assistant', '« Tableau de bord de l’assistant » : questions et actions les plus faites (administrateurs).'),
]

/** Les interrupteurs neufs (sans ceux des idées déjà faites). */
export const CLES_NEUVES = IDEES.filter((i) => !i.existant).map((i) => i.cle)

/** Les idées allumées, d'après les options lues. */
export function ideesActives(options: Record<string, string> | undefined): Set<number> {
  return new Set(IDEES.filter((i) => options?.[i.cle] === 'oui').map((i) => i.n))
}

/* ═══════ L'INTENTION ═══════ */

export interface Plus {
  genre: 'plus'
  n: number
  agent?: string
  site?: string
  site2?: string
  date?: string
  du?: string
  au?: string
  annee?: number
  mois?: number
  lettre?: Lettre
  nombre?: number
  texte?: string
  pour?: string
  quoi?: string
  regle?: Regle
  cases?: { agent: string; lettre: Lettre }[]
}

/** Une règle de répétition : un jour du mois, ou un jour de la semaine (0 = dimanche). */
export type Regle = { jourMois: number } | { jourSemaine: number } | { chaqueJour: true }

const JOURS_SEMAINE: Record<string, number> = {
  dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
}

/* ═══════ IDÉE 20 — DATES ÉCRITES LIBREMENT ═══════ */

const DARIJA_JOURS: Record<string, string> = {
  l7ed: 'dimanche', lhad: 'dimanche', had: '', letnin: 'lundi', tnin: 'lundi', ltnin: 'lundi',
  tlat: 'mardi', tlata: 'mardi', ltlat: 'mardi', ltlata: 'mardi', larb3a: 'mercredi', arb3a: 'mercredi', larba: 'mercredi',
  lkhmis: 'jeudi', khmis: 'jeudi', lekhmis: 'jeudi', jem3a: 'vendredi', ljem3a: 'vendredi', ljm3a: 'vendredi', jemaa: 'vendredi',
  sebt: 'samedi', ssebt: 'samedi', essebt: 'samedi',
}
const NOMBRES_ECRITS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, wahed: 1, jouj: 2, tlata: 3, rb3a: 4, khamsa: 5,
}

/**
 * Récrit la phrase avec des dates que l'assistant comprend déjà :
 * « lkhmis jay » → « jeudi prochain », « fin du mois » → « le 31 »,
 * « dans deux jours » → la date, « 15 dec » reste tel quel (déjà compris).
 */
export function datesLibres(texte: string, aujourdhui: string): string {
  const [a, m] = aujourdhui.split('-').map(Number)
  const dernier = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const fmt = (iso: string) => { const [, mm, jj] = iso.split('-'); return `${Number(jj)}/${Number(mm)}` }
  let s = ` ${texte} `
  s = s.replace(/\b(l?jay|jaya|lijay|lli jay)\b/gi, 'prochain')
  for (const [k, v] of Object.entries(DARIJA_JOURS)) {
    if (v) s = s.replace(new RegExp(`\\b${k}\\b`, 'gi'), v)
  }
  s = s.replace(/\bfin (du|de ce|ce) mois\b/gi, `le ${dernier}`)
  s = s.replace(/\bd[ée]but (du|de ce|ce) mois\b/gi, 'le 1')
  s = s.replace(/\b(b3d|ba3d) (ghedda|ghda)\b/gi, 'apresdemain')
  s = s.replace(/\bdans (\d+|[a-z]+) (jours?|semaines?|iyam|ayam)\b/gi, (tout, n: string, u: string) => {
    const k = /^\d+$/.test(n) ? Number(n) : NOMBRES_ECRITS[n.toLowerCase()]
    if (!k) return tout
    return `le ${fmt(decaler(aujourdhui, /^sem/i.test(u) ? k * 7 : k))}`
  })
  s = s.replace(/\bil y a (\d+|[a-z]+) jours?\b/gi, (tout, n: string) => {
    const k = /^\d+$/.test(n) ? Number(n) : NOMBRES_ECRITS[n.toLowerCase()]
    return k ? `le ${fmt(decaler(aujourdhui, -k))}` : tout
  })
  return s.trim()
}

/* ═══════ IDÉES 23 ET 116 — SURNOMS ET RACCOURCIS ═══════ */

/** « Karim c'est Abdelkarim Benali », « ARR veut dire Arrondissement Souissi ». */
export function lireSurnom(texte: string): { court: string; long: string } | null {
  const m = /^\s*(?:retiens(?:\s+que)?\s+|note\s+que\s+|souviens[- ]toi\s+que\s+)?[«"]?([\p{L}\d.'’ -]{1,30}?)[»"]?\s+(?:c['’]est|=|veut dire|signifie|est le surnom de|est l['’]abr[ée]viation de|means)\s+[«"]?([\p{L}\d.'’ -]{2,60}?)[»"]?\s*[.!]?\s*$/iu.exec(texte)
  if (!m) return null
  const court = m[1].trim()
  const long = m[2].trim()
  if (!court || !long || normaliser(court) === normaliser(long)) return null
  // « qui c'est … » est une question, pas un surnom.
  if (['qui', 'quoi', 'ou', 'ca', 'cela', 'il', 'elle', 'ce'].includes(normaliser(court))) return null
  return { court, long }
}

/** Remplace les surnoms et raccourcis connus par leur sens, mot entier, sans tenir compte des accents. */
export function appliquerSurnoms(texte: string, surnoms: Record<string, string>): string {
  let s = texte
  for (const [court, long] of Object.entries(surnoms)) {
    const echappe = court.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    s = s.replace(new RegExp(`(^|[^\\p{L}\\d])${echappe}(?=$|[^\\p{L}\\d])`, 'giu'), `$1${long}`)
  }
  return s
}

/* ═══════ IDÉE 78 — LANGUES MÉLANGÉES ═══════ */

const ANGLAIS: Record<string, string> = {
  today: 'aujourdhui', yesterday: 'hier', tomorrow: 'demain', absent: 'absent', sick: 'malade',
  who: 'qui', how: 'combien', many: '', show: 'montre', me: '', list: 'liste', agents: 'agents',
  working: 'travaille', week: 'semaine', next: 'prochain', last: 'dernier', month: 'mois', site: 'site',
  leave: 'conge', present: 'present', and: 'et', of: 'de', the: '', at: 'sur', in: 'sur', is: 'est', are: 'sont',
}
/** Les mots anglais courants ramenés au français (la darija l'est déjà par l'option d'avant). */
export function languesMelangees(texte: string): string {
  // Seulement une phrase qui a vraiment de l'anglais : « me » ou « is » seuls sont aussi français.
  if (!/\b(today|yesterday|tomorrow|who|show|how|working|sick|week|list|leave)\b/i.test(texte)) return texte
  return texte.split(/(\s+)/).map((m) => {
    const k = m.toLowerCase().replace(/[?!.,]/g, '')
    return k in ANGLAIS && ANGLAIS[k] !== k ? m.replace(new RegExp(k, 'i'), ANGLAIS[k]) : m
  }).join('').replace(/\s+/g, ' ').trim()
}

/* ═══════ IDÉE 80 — PLUSIEURS CASES D'UN COUP ═══════ */

const MOTS_LETTRE: [Lettre, RegExp][] = [
  ['RT', /^(rt|repos travaill[ée]e?)$/i],
  ['XX', /^(xx|deux gardes|double garde)$/i],
  ['X', /^(x|p|pr[ée]sente?s?|present)$/i],
  ['AJ', /^(aj|a|absente?s?|abs|ghayba?)$/i],
  ['M', /^(m|malade|mrida?)$/i],
  ['C', /^(c|cong[ée]|conji)$/i],
  ['R', /^(r|repos|raha)$/i],
]

/**
 * « Karim présent, Nadia absente, Omar M » : une case par morceau. Il en
 * faut au moins deux, et chaque morceau doit finir par une lettre.
 */
export function lireListePointage(texte: string): { agent: string; lettre: Lettre }[] | null {
  const morceaux = texte.split(/\s*(?:[,;\n]|\bpuis\b)\s*/i).map((x) => x.trim()).filter(Boolean)
  if (morceaux.length < 2) return null
  const cases: { agent: string; lettre: Lettre }[] = []
  for (const brut of morceaux) {
    const trouve = lireUneCase(brut)
    if (!trouve) return null
    cases.push(trouve)
  }
  return cases
}

/** « Karim Benali présent », « NADIA M » : le nom, puis la lettre à la fin. */
export function lireUneCase(brut: string): { agent: string; lettre: Lettre } | null {
  const m = brut.trim().replace(/^(et|w)\s+/i, '').replace(/[.!]+$/, '')
  const mots = m.split(/\s+/)
  for (const k of [2, 1]) {
    if (mots.length <= k) continue
    const fin = mots.slice(-k).join(' ')
    for (const [l, re] of MOTS_LETTRE) {
      if (re.test(fin)) {
        const agent = mots.slice(0, -k).join(' ')
        return agent.length >= 2 ? { agent, lettre: l } : null
      }
    }
  }
  return null
}

/* ═══════ IDÉES 16 ET 88 — RÉPÉTER ═══════ */

/** « chaque lundi », « chaque 25 », « tous les jours » : la règle et les mots qui restent. */
export function lireRepetition(texte: string): { regle: Regle; reste: string } | null {
  const t = texte.trim()
  const m = /^(?:chaque|tous les|toutes les|every|kol)\s+(\d{1,2}|[a-zéû]+)(?:\s+du\s+mois)?\s*[,:]?\s*(.*)$/i.exec(t)
  if (!m) return null
  const quoi = normaliser(m[1])
  let regle: Regle | null = null
  if (/^\d+$/.test(quoi) && Number(quoi) >= 1 && Number(quoi) <= 31) regle = { jourMois: Number(quoi) }
  else if (quoi in JOURS_SEMAINE) regle = { jourSemaine: JOURS_SEMAINE[quoi] }
  else if (['jour', 'jours', 'day', 'nhar', 'matin'].includes(quoi)) regle = { chaqueJour: true }
  if (!regle) return null
  return { regle, reste: m[2].trim() }
}

/** La règle tombe-t-elle ce jour ? (« chaque 31 » tombe le dernier jour d'un mois plus court). */
export function tombeLe(regle: Regle, iso: string): boolean {
  const [a, m, j] = iso.split('-').map(Number)
  if ('chaqueJour' in regle) return true
  if ('jourSemaine' in regle) return new Date(Date.UTC(a, m - 1, j)).getUTCDay() === regle.jourSemaine
  const dernier = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return j === Math.min(regle.jourMois, dernier)
}

export function regleLisible(r: Regle): string {
  if ('chaqueJour' in r) return 'chaque jour'
  if ('jourSemaine' in r) return `chaque ${Object.keys(JOURS_SEMAINE)[r.jourSemaine]}`
  return `chaque ${r.jourMois} du mois`
}

/* ═══════ IDÉE 56 ET 57 — LE TON ET LA LONGUEUR ═══════ */

export type Ton = 'normal' | 'simple' | 'formel' | 'darija'

const DARIJA_REPONSES: [RegExp, string][] = [
  [/^C’est fait/i, 'Safi, tdar'], [/^Je ne trouve aucun/i, 'Ma l9itch hta'], [/^Je n’ai pas compris/i, 'Ma fhemtch'],
  [/^Personne/i, 'Hta wa7ed'], [/^Avec plaisir/i, 'Bla jmil'], [/^Il me manque/i, 'Khassni'],
  [/^Aucun/i, 'Hta wa7ed'], [/^Bonjour/i, 'Salam'],
]
/** Le ton choisi par le compte, sur le début de la réponse seulement (les chiffres ne bougent pas). */
export function appliquerTon(texte: string, ton: Ton): string {
  if (!texte || ton === 'normal') return texte
  if (ton === 'darija') {
    for (const [re, mot] of DARIJA_REPONSES) if (re.test(texte)) return texte.replace(re, mot)
    return texte
  }
  if (ton === 'simple') {
    return texte.replace(/^C’est fait : /, 'Fait : ').replace(/^Je ne trouve aucun/, 'Pas de').replace(/\s*\([^)]{30,}\)/g, '')
  }
  return texte.replace(/^C’est fait/, 'L’opération est effectuée').replace(/^Avec plaisir/, 'Je vous en prie')
}

/** Une réponse courte : au plus `n` lignes ou rangées, le reste annoncé. */
export function raccourcir<T>(liste: T[] | undefined, court: boolean, n = 5): { liste: T[] | undefined; caches: number } {
  if (!liste || !court || liste.length <= n) return { liste, caches: 0 }
  return { liste: liste.slice(0, n), caches: liste.length - n }
}

/* ═══════ LES SCORES (67, 68) ET LA PRÉVISION (69) ═══════ */

/** Une note sur 100 : 100 moins les absences, les fiches en retard et les jours vides, pondérés. */
export function noteSante(o: { tauxAbsence: number; fichesRetard: number; joursVides: number }): number {
  const n = 100 - o.tauxAbsence * 200 - o.fichesRetard * 4 - o.joursVides * 3
  return Math.max(0, Math.min(100, Math.round(n)))
}

/** La fiabilité : la part des jours prévus réellement travaillés, sur 100. */
export function noteFiabilite(travailles: number, absents: number): number {
  const prevus = travailles + absents
  return prevus === 0 ? 100 : Math.round((travailles / prevus) * 100)
}

/** Prévoir : la moyenne des derniers mois, corrigée par le même mois de l'an dernier s'il est connu. */
export function prevoir(derniers: number[], memeMoisAnPasse?: number | null, moyenneAnPasse?: number | null): number {
  const l = derniers.filter((x) => Number.isFinite(x))
  if (l.length === 0) return memeMoisAnPasse ?? 0
  const moy = l.reduce((a, b) => a + b, 0) / l.length
  if (memeMoisAnPasse != null && moyenneAnPasse) return Math.round(moy * (memeMoisAnPasse / moyenneAnPasse))
  return Math.round(moy)
}

/** Les écarts de paie (31) : une ligne qui bouge de plus de `seuil` du net ou de 5 jours. */
export function ecartAnormal(avant: { net: number; jours: number }, apres: { net: number; jours: number }, seuil = 0.3): string | null {
  if (avant.net > 0 && Math.abs(apres.net - avant.net) / avant.net > seuil) {
    return `net ${apres.net > avant.net ? '+' : ''}${Math.round(((apres.net - avant.net) / avant.net) * 100)} %`
  }
  if (Math.abs(apres.jours - avant.jours) >= 5) return `${apres.jours - avant.jours > 0 ? '+' : ''}${apres.jours - avant.jours} jours`
  return null
}

/* ═══════ IDÉE 25 — LES COLONNES ET LES BOUTONS ═══════ */

export const GLOSSAIRE: [string[], string][] = [
  [['x', 'present'], 'X : présent, une garde normale travaillée.'],
  [['xx', 'deux gardes', 'double'], 'XX : deux gardes le même jour (jour et nuit) — compte double.'],
  [['rt', 'repos travaille'], 'RT : repos travaillé — l’agent a travaillé son jour de repos ; payé comme une garde, avec la majoration réglée dans la Paie.'],
  [['r', 'repos'], 'R : repos — le jour de repos de la semaine, non travaillé.'],
  [['aj', 'absent', 'absence'], 'AJ : absence (non justifiée) — non payée.'],
  [['m', 'malade', 'maladie'], 'M : maladie — payée ou non selon le réglage « maladie payée » du mois.'],
  [['c', 'conge'], 'C : congé — décompté du solde de congés de l’agent.'],
  [['x05', 'demi garde', 'demi'], 'X05 : une demi-garde.'],
  [['jours payes', 'jours'], 'Jours payés : les gardes qui entrent dans le salaire du mois.'],
  [['net', 'net a payer'], 'Net à payer : brut, plus primes, moins CNSS, AMO, I.R., dettes et autres retenues.'],
  [['brut', 'salaire brut'], 'Brut : le salaire avant les retenues (base × jours payés, plus les heures et majorations).'],
  [['cnss'], 'CNSS : la retenue de sécurité sociale de l’agent, au taux réglé dans les Paramètres de paie.'],
  [['amo'], 'AMO : l’assurance maladie obligatoire, retenue avec la CNSS.'],
  [['ir', 'igr', 'impot'], 'I.R. : l’impôt sur le revenu, calculé sur le barème réglé.'],
  [['a corriger', 'orange'], 'Orange « À corriger » : une information de la fiche manque ou a une forme inattendue (CNSS, RIB, C.I.N., téléphone).'],
  [['rouge'], 'Rouge : une case ou une fiche refusée par une règle (mois clos, C.I.N. expirée, site tenu par un superviseur…).'],
  [['valider', 'validation'], 'Valider le pointage : ferme le mois à la saisie ; la paie se calcule alors sur ces cases.'],
  [['cloturer', 'cloture'], 'Clôturer : le mois est validé et payé ; plus aucune case ne change sans réouverture.'],
  [['annexe', 'annexes'], 'Annexe : un lieu d’un site principal ; chaque agent est rattaché à une annexe.'],
  [['tous'], 'Annexe « Tous » : celle au nom du site, où vont les agents qui n’ont pas encore de lieu précis.'],
  [['sortie', 'sortir'], 'Sortie : le départ d’un agent, avec ses papiers (solde, attestation).'],
  [['remplacant', 'joker'], 'Remplaçant (joker) : une personne payée à la journée pour remplacer un absent.'],
]

export function expliquerTerme(sujet: string): string | null {
  const n = normaliser(sujet)
  const mots = n.split(' ')
  let meilleur: [number, string] | null = null
  for (const [cles, texte] of GLOSSAIRE) {
    for (const c of cles) {
      const ok = c.includes(' ') ? n.includes(c) : mots.includes(c)
      if (ok && (!meilleur || c.length > meilleur[0])) meilleur = [c.length, texte]
    }
  }
  return meilleur?.[1] ?? null
}

/* ═══════ IDÉE 82 — UN TABLEAU DÉPOSÉ ═══════ */

/**
 * Les cases d'un tableau (lignes de cellules) : soit « nom ; lettre »
 * (le jour donné), soit « nom ; 1 ; 2 ; … » avec les jours du mois en
 * tête. Les lignes sans nom ou sans lettre connue sont comptées à part.
 */
export function casesDuTableau(lignes: string[][], annee: number, mois: number, jourDefaut: string):
  { cases: { agent: string; date: string; lettre: Lettre }[]; ignorees: number } {
  const lettreDe = (v: string): Lettre | null => {
    const t = v.trim()
    if (!t) return null
    for (const [l, re] of MOTS_LETTRE) if (re.test(t)) return l
    return null
  }
  const cases: { agent: string; date: string; lettre: Lettre }[] = []
  let ignorees = 0
  if (lignes.length === 0) return { cases, ignorees }
  const tete = lignes[0].map((c) => c.trim())
  const colonnesJours = tete.map((c, k) => (k > 0 && /^\d{1,2}$/.test(c) && Number(c) >= 1 && Number(c) <= 31 ? Number(c) : 0))
  const parJour = colonnesJours.filter(Boolean).length >= 2
  const corps = parJour || !lettreDe(tete[1] ?? '') ? lignes.slice(1) : lignes
  const dernier = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  for (const l of corps) {
    const nom = (l[0] ?? '').trim()
    if (!nom || /^\d+$/.test(nom)) { if (l.some((c) => c.trim())) ignorees++; continue }
    if (parJour) {
      colonnesJours.forEach((j, k) => {
        if (!j || j > dernier) return
        const lettre = lettreDe(l[k] ?? '')
        if (lettre) cases.push({ agent: nom, date: `${annee}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`, lettre })
      })
    } else {
      const lettre = lettreDe(l[1] ?? '')
      if (lettre) cases.push({ agent: nom, date: jourDefaut, lettre })
      else ignorees++
    }
  }
  return { cases, ignorees }
}

/* ═══════ LA PHRASE → L'IDÉE ═══════ */

/**
 * Comprend les phrases des 119 idées. Null : la phrase suit les règles
 * d'avant (assistant.ts). `actives` : les idées allumées.
 */
export function comprendrePlus(texte: string, aujourdhui: string, actives: Set<number>,
                               o: OptionsComprendre = {}): Plus | null {
  const a = (n: number) => actives.has(n)
  const brut = texte.trim()
  if (!brut) return null
  // Le grand dictionnaire (« prochaine » → « prochain », « dire » → « mets ») est fait pour les
  // questions d'avant : les idées lisent la phrase telle qu'écrite, darija traduite.
  o = { ...o, lexique: undefined, tout: false, darija: o.darija || o.tout }
  const mots = decouper(brut, o)
  if (mots.length === 0) return null
  const t = ` ${mots.join(' ')} `
  const P = (n: number, x: Omit<Plus, 'genre' | 'n'> = {}): Plus => ({ genre: 'plus', n, ...x })
  const nom = (exclus: string[][] = []) => reste(mots, new Set(), exclus)
  const agentOuIci = (exclus: string[][]) => nom(exclus) || (mots.includes('lui') || / (cet|cette) (agent|agente) /.test(t) ? ICI : '')

  // 23 / 116 : « X c'est Y », « ARR veut dire … ».
  if (a(23) || a(116)) {
    const s = lireSurnom(brut)
    if (s) return P(s.court.length <= 5 && s.court === s.court.toUpperCase() && a(116) ? 116 : a(23) ? 23 : 116,
                    { texte: s.court, quoi: s.long })
  }

  // 16 / 88 : « chaque lundi, … », « chaque 25, rappelle-moi de … ».
  if (a(16) || a(88)) {
    const r = lireRepetition(brut)
    if (r && r.reste) {
      const rappel = /^(rappelle|rappel|fakkarni|remind)/i.test(normaliser(r.reste))
      if (rappel && a(88)) return P(88, { regle: r.regle, texte: r.reste })
      if (!rappel && a(16)) return P(16, { regle: r.regle, texte: r.reste.replace(/^(donne[- ]moi|montre[- ]moi|envoie[- ]moi)\s+/i, '') })
    }
    if (/ (mes|les) (rapports|taches recurrentes|rappels recurrents) /.test(t)) return P(a(16) ? 16 : 88, { quoi: 'liste' })
  }

  // 85 / 106 : « note pour Hasnae : … », « rappelle à Hasnae de … ».
  if (a(85)) {
    const m = /^(?:laisse(?:r)?\s+une\s+)?note\s+(?:pour|a|à)\s+([\p{L}' -]{2,30}?)\s*:\s*(.+)$/iu.exec(brut)
    if (m) return P(85, { pour: m[1].trim(), texte: m[2].trim() })
  }
  if (a(106)) {
    const m = /^rappelle\s+(?:a|à)\s+([\p{L}' -]{2,30}?)\s+(?:de\s+|d['’]\s*|qu['’e]\s*)(.+)$/iu.exec(brut)
    if (m) {
      const jour = lireJour(decouper(m[2], o), aujourdhui, false)
      return P(106, { pour: m[1].trim(), texte: m[2].trim(), date: jour.date ?? aujourdhui })
    }
  }

  // 39 : « rappelle-moi dans une heure / dans 2 heures ».
  if (a(39)) {
    const m = /(?:rappelle[- ]?moi|rappel)\s+(?:(.+?)\s+)?dans\s+(\d+|une|un|deux|trois)\s+(heures?|h|minutes?|min)\b/i.exec(brut)
    if (m) {
      const n = /^\d+$/.test(m[2]) ? Number(m[2]) : NOMBRES_ECRITS[m[2].toLowerCase()] ?? 1
      return P(39, { nombre: /^m/i.test(m[3]) ? n : n * 60, texte: (m[1] ?? '').replace(/^(de|d['’])\s*/i, '').trim() })
    }
  }

  // 56 / 57 : le ton et la longueur.
  if (a(56)) {
    if (/ (parle|reponds|ecris) (moi )?(en )?darija | b darija /.test(t)) return P(56, { quoi: 'darija' })
    if (/ (parle|reponds|ecris) (moi )?(en )?(francais )?(simple|simplement) | francais simple /.test(t)) return P(56, { quoi: 'simple' })
    if (/ (parle|reponds|ecris) (moi )?(de facon |en )?(formel|formellement|poliment) | ton formel /.test(t)) return P(56, { quoi: 'formel' })
    if (/ ton normal /.test(t)) return P(56, { quoi: 'normal' })
  }
  if (a(57)) {
    if (/ reponses? (plus )?(courtes?|breves?) /.test(t)) return P(57, { quoi: 'court' })
    if (/ reponses? (plus )?(detaillees?|longues?|completes?) /.test(t)) return P(57, { quoi: 'long' })
  }

  // 30 / 53 : les droits.
  if ((a(30) || a(53)) && / droits? (de l )?assistant | qui peut (le laisser )?agir /.test(t)) return P(a(30) ? 30 : 53)

  // 29 : le journal de l'assistant.
  if (a(29) && / (journal|historique) (de l )?assistant | qu as tu fait | ce que tu as fait /.test(t)) return P(29)
  // 120 : le tableau de bord.
  if (a(120) && / (tableau de bord|statistiques|stats) (de l )?assistant /.test(t)) return P(120)

  // 115 : la mémoire du jour.
  if (a(115) && / (qu est ce que|quoi|ce que) (je t ai|j ai) (demande|dit|pose) | mes questions (d aujourdhui|du jour|de ce matin) /.test(t)) {
    return P(115)
  }

  // 114 : « et parmi eux, lesquels sont à Agdal ? »
  if (a(114) && / parmi (eux|elles|ceux ci|ces agents|la liste) /.test(t)) {
    const pris = new Set<number>()
    const site = lireSite(mots, pris) ?? (() => {
      const k = mots.findIndex((m) => ['a', 'au', 'sur', 'chez'].includes(m))
      return k >= 0 ? mots.slice(k + 1).filter((m) => !VIDES.has(m) && !['sont', 'travaillent'].includes(m)).join(' ') || undefined : undefined
    })()
    const lettre = lireLettre(mots, pris, false) ?? undefined
    return P(114, { site, lettre })
  }

  // 80 : « Karim présent, Nadia absente ».
  if (a(80) && /[,;\n]|\bpuis\b/.test(brut)) {
    // Le jour peut être dit n'importe où (« … dimanche », « hier : … ») : lu sur toute la phrase, retiré des morceaux.
    const jour = lireJour(mots, aujourdhui, false)
    const sansJour = brut.replace(/\b(aujourd['’]?hui|hier|demain|avant[- ]hier|apr[eè]s[- ]demain|lyoum|lbareh|ghedda|(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(\s+(dernier|prochain|pass[ée]))?|le\s+\d{1,2}(\/\d{1,2})?)\b\s*:?/gi, ' ').replace(/\s+([,;])/g, '$1')
    const l = lireListePointage(sansJour)
    if (l) return P(80, { cases: l, date: jour.date ?? aujourdhui })
  }

  // 51 : « transfère Karim à Agdal et marque-le présent aujourd'hui ».
  if (a(51)) {
    const m = /^(?:transf[eè]re|d[ée]place|mets|affecte|mute)\s+(.+?)\s+(?:a|à|au|sur|vers)\s+(?:l['’]annexe\s+|le site\s+|site\s+)?(.+?)(?:\s+et\s+(?:marque|mets|pointe)[- ]?(?:le|la|l['’])?\s*(.+))?$/i.exec(brut)
    if (m && !/^(tout|tous)/i.test(m[1])) {
      const suite = m[3] ? decouper(m[3], o) : []
      const pris = new Set<number>()
      const lettre = suite.length ? lireLettre(suite, pris, true) : null
      const jour = suite.length ? lireJour(suite, aujourdhui, true) : { date: null }
      if (!m[3] || lettre) return P(51, { agent: m[1].trim(), site: m[2].trim(), lettre: lettre ?? undefined, date: jour.date ?? aujourdhui })
    }
  }

  // 6 : « marque la semaine présente pour ce site ».
  if (a(6) && / semaine /.test(t) && contient(mots, ['marque', 'mets', 'remplis', 'remplir', 'pointe', 'marquer'])) {
    const pris = new Set<number>()
    const site = lireSite(mots, pris) ?? (mots.includes('ici') ? ICI : undefined)
    const lettre = lireLettre(mots, pris, true) ?? 'X'
    const derniere = / semaine (derniere|passee) /.test(t)
    const [an, mo, jo] = aujourdhui.split('-').map(Number)
    const jsem = (new Date(Date.UTC(an, mo - 1, jo)).getUTCDay() + 6) % 7
    const lundi = decaler(aujourdhui, -jsem - (derniere ? 7 : 0))
    return P(6, { site: site ?? ICI, lettre, du: lundi, au: decaler(lundi, 6) })
  }

  // 33 : « corrige-le », « corrige la fiche de Karim ».
  if (a(33) && /^(corrige|corriger|repare|fix)/.test(mots[0])) {
    return P(33, { agent: agentOuIci([['corrige', 'corriger', 'repare', 'fix', 'fiche', 'le', 'la', 'pour', 'moi']]) || ICI })
  }

  // 32 : « pourquoi la fiche de Karim est orange / rouge ».
  if (a(32) && mots[0] === 'pourquoi' && contient(mots, ['orange', 'rouge', 'corriger', 'erreur', 'probleme'])) {
    return P(32, { agent: agentOuIci([['pourquoi', 'fiche', 'orange', 'rouge', 'corriger', 'erreur', 'probleme', 'est']]) })
  }

  // 34 : « pourquoi Karim était absent le 9 ? »
  if (a(34) && mots[0] === 'pourquoi' && contient(mots, ['absent', 'absente', 'malade', 'conge', 'ghayb'])) {
    const jour = lireJour(mots, aujourdhui, true)
    const agent = reste(mots, new Set([...jour.pris, 0]), [['absent', 'absente', 'malade', 'conge', 'etait', 'ghayb']])
    return P(34, { agent: agent || ICI, date: jour.date ?? aujourdhui })
  }

  // 45 : « et si Karim travaille 3 jours de plus ? »
  if (a(45) && / et si /.test(t)) {
    const n = mots.map(Number).find((x) => Number.isFinite(x) && x > 0 && x < 32)
      ?? NOMBRES_ECRITS[mots.find((m) => m in NOMBRES_ECRITS) ?? ''] ?? 1
    const moins = / (de moins|en moins|moins) /.test(t)
    const agent = reste(mots, new Set(), [['si', 'travaille', 'travaillait', 'jours', 'jour', 'plus', 'moins', 'de', 'en', 'fait', 'faisait']])
    return P(45, { agent: agent || ICI, nombre: moins ? -n : n })
  }

  // 3 : « combien va toucher Karim ce mois ? », « aperçu de paie de Karim ».
  if (a(3) && (/ (va|vais|ira) (toucher|gagner|recevoir) | apercu (de )?(la )?paie | combien touchera /.test(t))) {
    return P(3, { agent: agentOuIci([['combien', 'va', 'toucher', 'gagner', 'recevoir', 'apercu', 'paie', 'touchera']]) || ICI,
                  ...lireMois(mots, aujourdhui, true) })
  }

  // 113 : « explique le bulletin de Karim ».
  if (a(113) && contient(mots, ['bulletin', 'fiche']) && contient(mots, ['explique', 'expliquer', 'detaille', 'comprendre'])
      && !contient(mots, ['colonne', 'bouton'])) {
    return P(113, { agent: agentOuIci([['explique', 'expliquer', 'detaille', 'bulletin', 'comprendre', 'paie']]) || ICI,
                    ...lireMois(mots, aujourdhui, true) })
  }

  // 13 : « imprime le bulletin de Karim ».
  if (a(13) && contient(mots, ['imprime', 'imprimer', 'print']) && contient(mots, ['bulletin', 'bulletins'])) {
    return P(13, { agent: agentOuIci([['imprime', 'imprimer', 'print', 'bulletin', 'bulletins', 'paie']]) })
  }

  // 112 : « raconte le parcours de Karim ».
  if (a(112) && / (parcours|historique|histoire|carriere) (de|d) /.test(t) && !/ assistant /.test(t)) {
    return P(112, { agent: agentOuIci([['raconte', 'parcours', 'historique', 'histoire', 'carriere', 'montre']]) || ICI })
  }

  // 17 : « parle-moi de Karim », « profil de Karim ».
  if (a(17) && (/ parle (moi )?de | profil de | carte (de|d) | fiche complete de /.test(t)) && !contient(mots, ['absent', 'malade', 'conge', 'connecte'])) {
    const agent = agentOuIci([['parle', 'moi', 'profil', 'carte']])
    if (agent) return P(17, { agent })
  }

  // 93 : « combien d'avances a pris Karim ce mois ? »
  if (a(93) && contient(mots, ['avance', 'avances', 'acompte', 'acomptes', 'sold'])) {
    return P(93, { agent: nom([['combien', 'avance', 'avances', 'acompte', 'acomptes', 'pris', 'prise', 'prises', 'a']]),
                   ...lireMois(mots, aujourdhui, true) })
  }

  // 94 : « que doit-on payer à Karim s'il part ? »
  if (a(94) && (/ s il part | si (il|elle) (part|quitte) | solde de tout compte | s elle part /.test(t))) {
    return P(94, { agent: agentOuIci([['que', 'doit', 'on', 'payer', 'si', 'il', 'part', 'quitte', 'solde', 'tout', 'compte', 's']]) || ICI })
  }

  // 72 : « combien de jours de congé reste-t-il à Karim ? »
  if (a(72) && contient(mots, ['conge', 'conges']) && contient(mots, ['reste', 'restent', 'solde', 'droit', 'reliquat'])) {
    return P(72, { agent: agentOuIci([['combien', 'jours', 'conge', 'conges', 'reste', 'restent', 'il', 'solde', 'droit', 'reliquat', 't']]) })
  }

  // 68 : « fiabilité de Karim », « agents les moins fiables ».
  if (a(68) && contient(mots, ['fiabilite', 'fiable', 'fiables', 'serieux'])) {
    return P(68, { agent: nom([['fiabilite', 'fiable', 'fiables', 'note', 'serieux', 'moins', 'plus', 'agents']]) })
  }

  // 41 / 42 : les documents.
  if (a(42) && contient(mots, ['contrat', 'photo', 'document', 'documents', 'papiers']) && / (n ont pas|sans|manquent|manquants?) /.test(t)) {
    return P(42)
  }
  if (a(41) && contient(mots, ['trouve', 'cherche', 'retrouve']) && contient(mots, ['contrat', 'document', 'engagement', 'scan', 'papier'])
      && !contient(mots, ['notes', 'note'])) {
    const agent = agentOuIci([['trouve', 'cherche', 'retrouve', 'contrat', 'document', 'engagement', 'scan', 'papier', 'signe']])
    if (agent) return P(41, { agent, quoi: contient(mots, ['contrat']) ? 'contrat' : contient(mots, ['engagement']) ? 'engagement' : undefined })
  }

  // 111 : « cherche clé dans les notes ».
  if (a(111) && contient(mots, ['notes', 'note']) && contient(mots, ['cherche', 'chercher', 'trouve', 'recherche'])) {
    const debut = mots.findIndex((m) => proche(m, ['cherche', 'chercher', 'trouve', 'recherche']))
    const fin = mots.findIndex((m, k) => k > debut && ['dans', 'parmi', 'in'].includes(m))
    const cherches = mots.slice(debut + 1, fin > debut ? fin : undefined).filter((m) => !VIDES.has(m) && m !== 'notes')
    return P(111, { texte: cherches.join(' ') })
  }

  // 40 : « écris un message à Karim pour … ».
  if (a(40) && /^(?:[ée]cris|r[ée]dige|pr[ée]pare)\s+(?:un\s+)?(?:petit\s+)?(?:message|msg|whatsapp|sms)\s+(?:a|à|pour)\s+(.+?)(?:\s+(?:pour|qu['’e]|de)\s+(.+))?$/i.test(brut)) {
    const m = /^(?:[ée]cris|r[ée]dige|pr[ée]pare)\s+(?:un\s+)?(?:petit\s+)?(?:message|msg|whatsapp|sms)\s+(?:a|à|pour)\s+(.+?)(?:\s+(?:pour|qu['’e]|de)\s+(.+))?$/i.exec(brut)!
    return P(40, { pour: m[1].trim(), texte: (m[2] ?? '').trim() })
  }

  // 8 : « qui peut remplacer Nadia demain ? »
  if (a(8) && contient(mots, ['remplacer', 'remplace', 'remplacant', 'remplacante'])
      && (mots[0] === 'qui' || / (trouve|cherche|propose) /.test(t))) {
    const jour = lireJour(mots, aujourdhui, true)
    const agent = reste(mots, jour.pris, [['qui', 'peut', 'remplacer', 'remplace', 'remplacant', 'remplacante', 'trouve', 'cherche', 'propose', 'pour']])
    return P(8, { agent: agent || ICI, date: jour.date ?? aujourdhui })
  }

  // 5 : « qui a modifié le pointage de Karim le 12 ? »
  if (a(5) && mots[0] === 'qui' && contient(mots, ['modifie', 'change', 'touche', 'efface', 'supprime', 'pointe', 'marque', 'saisi'])) {
    const jour = lireJour(mots, aujourdhui, true)
    const agent = reste(mots, jour.pris, [['qui', 'a', 'modifie', 'change', 'touche', 'efface', 'supprime', 'pointe', 'marque', 'saisi', 'case']])
    return P(5, { agent, date: jour.date ?? undefined })
  }

  // 105 : « qu'a fait Hasnae aujourd'hui ? »
  if (a(105) && (/ (qu a|qu est ce qu a|qu est ce que) ([a-z]+ )+fait /.test(t) || / qu a fait | a fait quoi /.test(t))
      && !/ (tu|assistant) /.test(t)) {
    const jour = lireJour(mots, aujourdhui, false)
    const qui = reste(mots, jour.pris, [['qu', 'a', 'fait', 'quoi', 'est', 'ce', 'que', 'qu']])
    if (qui) return P(105, { pour: qui, date: jour.date ?? aujourdhui })
  }

  // 4 : « qu'est-ce qui a changé aujourd'hui sur Souissi ? »
  if (a(4) && (/ (qui|quoi) a (change|bouge) | changements | modifications /.test(t)) && !contient(mots, ['assistant'])) {
    const jour = lireJour(mots, aujourdhui, false)
    const pris = new Set(jour.pris)
    const site = lireSite(mots, pris) ?? (() => {
      // « sur Souissi », « chez Agdal » : le dernier de ces mots (« qui a changé » n'en est pas un).
      let k = -1
      mots.forEach((m, j) => { if (['sur', 'chez', 'au'].includes(m) || (m === 'a' && !['qui', 'quoi', 'y'].includes(mots[j - 1]))) k = j })
      const n = k >= 0 ? mots.slice(k + 1).filter((m, j) => !VIDES.has(m) && !pris.has(k + 1 + j) && !['aujourdhui', 'hier'].includes(m)).join(' ') : ''
      return n || undefined
    })()
    return P(4, { site, date: jour.date ?? aujourdhui })
  }

  // 104 : « qui est connecté ? »
  if (a(104) && / (connecte|connectes|en ligne|online) | qui (travaille|est) sur pointage /.test(t)) return P(104)
  // 102 / 103 : l'état du logiciel.
  if (a(103) && / postes? /.test(t) && / (version|a jour|mis a jour|derniere) /.test(t)) return P(103)
  if (a(102) && (/ tout (marche|va|fonctionne) | etat du logiciel | (le logiciel|pointage) (marche|va bien) | vitesse /.test(t))) return P(102)
  // 101 : la sauvegarde.
  if (a(101) && contient(mots, ['sauvegarde', 'sauvegarder', 'backup']) && !/ (corbeille|supprime) /.test(t)) {
    return P(101, lireMois(mots, aujourdhui, true))
  }
  // 100 : la corbeille.
  if (a(100) && (contient(mots, ['corbeille', 'restaure', 'restaurer', 'recupere', 'recuperer']) || / (a ete|ont ete) supprime /.test(t))) {
    const restaurer = contient(mots, ['restaure', 'restaurer', 'recupere', 'recuperer'])
    return P(100, { quoi: restaurer ? 'restaurer' : 'liste',
                    texte: restaurer ? nom([['restaure', 'restaurer', 'recupere', 'recuperer', 'corbeille']]) : undefined })
  }
  // 99 / 98 / 97 : les sites et annexes.
  if (a(99) && / annexes? (vides?|sans agents?) /.test(t)) return P(99)
  if (a(98) && / agents? (sans site|sans annexe|non (rattaches?|affectes?)|rattaches? a aucun site) /.test(t)) return P(98)
  if (a(97) && / sites? sans superviseurs? /.test(t)) return P(97)
  // 96 / 95 / 37 : les superviseurs.
  if (a(96) && contient(mots, ['superviseur', 'superviseurs']) && contient(mots, ['retard', 'retards', 'tard', 'souvent'])) return P(96)
  if (a(95) && contient(mots, ['ecart', 'ecarts', 'difference', 'differences', 'compare']) && contient(mots, ['fiche', 'fiches'])) {
    const jour = lireJour(mots, aujourdhui, false)
    return P(95, { date: jour.date ?? decaler(aujourdhui, -1) })
  }
  if (a(37) && contient(mots, ['superviseur', 'superviseurs']) && contient(mots, ['fiche', 'fiches', 'envoye', 'envoyee'])) {
    const jour = lireJour(mots, aujourdhui, false)
    return P(37, { date: jour.date ?? aujourdhui })
  }

  // 91 / 92 / 31 / 64 / 1 : la paie et le mois.
  if (a(91) && contient(mots, ['cnss', 'damancom']) && contient(mots, ['controle', 'verifie', 'verifier', 'ecarts', 'colle'])) {
    return P(91, lireMois(mots, aujourdhui, true))
  }
  if (a(92) && contient(mots, ['virement', 'virements'])) return P(92, lireMois(mots, aujourdhui, true))
  if (a(31) && contient(mots, ['paie']) && contient(mots, ['controle', 'controler', 'verifie', 'verifier', 'anomalies', 'anormales', 'ecarts'])) {
    return P(31, lireMois(mots, aujourdhui, true))
  }
  if (a(64) && contient(mots, ['paie']) && contient(mots, ['guide', 'guider', 'etapes', 'etape', 'aide'])) {
    return P(64, lireMois(mots, aujourdhui, true))
  }
  if (a(1) && (/ (pret|prete) (a|pour) (cloturer|valider|la cloture) | checklist | cloture /.test(t)) && !contient(mots, ['comment'])) {
    return P(1, lireMois(mots, aujourdhui, true))
  }

  // 89 : « comment clôturer un mois ? » — le guide pas à pas.
  if (a(89) && ['comment', 'how', 'kifach', 'kifash'].includes(mots[0]) && mots.length > 1) {
    return P(89, { texte: mots.slice(1).join(' ') })
  }
  // 25 : « que veut dire la colonne RT ? »
  if (a(25) && (/ (veut dire|signifie|veulent dire|signifient) | c est quoi (la|le|cette|ce) (colonne|bouton|lettre|case) | (colonne|bouton) /.test(t))
      && !contient(mots, ['trie', 'choisir'])) {
    return P(25, { texte: mots.filter((m) => !['que', 'veut', 'dire', 'signifie', 'quoi', 'c', 'est', 'la', 'le', 'colonne', 'bouton', 'lettre', 'case', 'veulent', 'signifient', 'cette', 'ce'].includes(m)).join(' ') || mots.join(' ') })
  }

  // 107 : les objectifs.
  if (a(107)) {
    if (/ (ou en sont|ou on en est|suivi) (les |des )?objectifs? | mes objectifs | les objectifs /.test(t)) return P(107, { quoi: 'suivi' })
    if (/^objectif\b|(?:fixe|mets|pose)\s+(?:un\s+)?objectif/i.test(brut)) {
      const n = mots.map(Number).find((x) => Number.isFinite(x)) ?? (/ zero /.test(t) ? 0 : undefined)
      const mesure = / fiches? .*retard| retard /.test(t) ? 'fiches_retard'
        : / sites? sans pointage /.test(t) ? 'sites_sans_pointage' : contient(mots, ['absence', 'absences', 'absents']) ? 'absences' : null
      if (mesure) return P(107, { quoi: mesure, nombre: n ?? 0 })
      return P(107, { quoi: 'incompris' })
    }
  }

  // 109 : mode réunion. 110 : agenda. 86 : retour. 38 : mes tâches.
  if (a(109) && / (mode )?reunion /.test(t)) return P(109)
  if (a(110) && / (agenda|programme|planning) (de la |cette )?semaine /.test(t)) return P(110)
  if (a(86) && / (pendant|depuis) (mon absence|ma derniere (visite|connexion)|que je suis parti) | quoi de neuf /.test(t)) return P(86)
  if (a(38) && / (mes taches|ma liste|a faire pour moi|mon a faire) /.test(t)) return P(38)

  // 74 / 73 / 71 : congés et contrats.
  if (a(74) && contient(mots, ['conflit', 'conflits', 'chevauchent', 'chevauchement'])) return P(74)
  if (a(73) && contient(mots, ['conge', 'conges']) && / semaine (prochaine|qui vient)| (planning|calendrier) /.test(t)) {
    const [an, mo, jo] = aujourdhui.split('-').map(Number)
    const jsem = (new Date(Date.UTC(an, mo - 1, jo)).getUTCDay() + 6) % 7
    const prochaine = / prochaine | qui vient /.test(t)
    const lundi = decaler(aujourdhui, -jsem + (prochaine ? 7 : 0))
    return P(73, { du: lundi, au: decaler(lundi, 6) })
  }
  if (a(71) && contient(mots, ['renouveler', 'renouvellement', 'renouvellements', 'renouvelle'])) {
    const m = lireMois(mots, aujourdhui, false)
    return P(71, m.moisPar === 'defaut' ? lireMois(['mois', 'prochain'], aujourdhui, false) : m)
  }

  // 70 : « combien coûte Souissi ce mois ? »
  if (a(70) && contient(mots, ['coute', 'cout', 'couts', 'coutent', 'cost'])) {
    const pris = new Set<number>()
    const site = lireSite(mots, pris) ?? (nom([['combien', 'coute', 'cout', 'couts', 'coutent', 'cost', 'site', 'par']]) || undefined)
    return P(70, { site, ...lireMois(mots, aujourdhui, true) })
  }
  // 69 : « combien d'absences en janvier ? » (un mois à venir).
  if (a(69) && (contient(mots, ['prevision', 'prevoir', 'prevois', 'estimation']) || (mots[0] === 'combien' && contient(mots, ['absences', 'absents', 'absence'])))) {
    let m = lireMois(mots, aujourdhui, false)
    const auj = aujourdhui.slice(0, 7)
    // « en janvier » dit en décembre : le janvier qui vient.
    if (m.moisPar === 'nomme' && !mots.some((x) => /^20\d\d$/.test(x)) && `${m.annee}-${String(m.mois).padStart(2, '0')}` < auj) {
      m = { ...m, annee: m.annee + 1 }
    }
    const cible = `${m.annee}-${String(m.mois).padStart(2, '0')}`
    if (cible > auj || contient(mots, ['prevision', 'prevoir', 'prevois', 'estimation'])) {
      return P(69, m.moisPar === 'defaut' ? lireMois(['mois', 'prochain'], aujourdhui, false) : m)
    }
  }
  // 67 : la santé des sites.
  if (a(67) && (/ (note|sante|score|classement) (des |du )?sites? /.test(t))) return P(67, lireMois(mots, aujourdhui, true))

  // 65 / 66 : doublons, nettoyage.
  if (a(65) && contient(mots, ['doublon', 'doublons', 'deux fois', 'double']) && !/ garde /.test(t)) return P(65)
  if (a(66) && (/ (sans|pas de|manque) (telephone|rib|cnss|tel|numero) /.test(t) || contient(mots, ['nettoyage', 'nettoyer']))) return P(66)

  // 63 : le bilan de la semaine.
  if (a(63) && / bilan (de la )?semaine | (resume|bilan) hebdo/.test(t)) return P(63)

  // 87 : « absences entre le 5 et le 15 ».
  if (a(87) && / (entre|du) (le )?\d{1,2}(\/\d{1,2})? (et|au) (le )?\d{1,2}/.test(t)) {
    const m = / (?:entre|du) (?:le )?(\d{1,2})(?:\/(\d{1,2}))? (?:et|au) (?:le )?(\d{1,2})(?:\/(\d{1,2}))?/.exec(t)!
    const [an, mo] = aujourdhui.split('-').map(Number)
    const mois = lireMois(mots, aujourdhui, true)
    const mm1 = m[2] ? Number(m[2]) : mois.moisPar === 'defaut' ? mo : mois.mois
    const mm2 = m[4] ? Number(m[4]) : mm1
    const iso = (j: string, mm: number) => `${mois.moisPar === 'defaut' ? an : mois.annee}-${String(mm).padStart(2, '0')}-${String(Number(j)).padStart(2, '0')}`
    const pris = new Set<number>()
    return P(87, { du: iso(m[1], mm1), au: iso(m[3], mm2), lettre: lireLettre(mots, pris, false) ?? 'AJ', site: lireSite(mots, new Set()) })
  }

  // 18 : classements.
  if (a(18) && (/ top \d+ | (le|les) plus d /.test(t) || contient(mots, ['classement', 'top']))) {
    const n = Number(/ top (\d+) /.exec(t)?.[1] ?? 10)
    const pris = new Set<number>()
    const lettre = lireLettre(mots, pris, false) ?? 'AJ'
    const annee = / (cette annee|annee|an) /.test(t)
    return P(18, { nombre: Math.min(50, Math.max(1, n)), lettre, ...(annee ? { annee: Number(aujourdhui.slice(0, 4)), mois: 0 } : lireMois(mots, aujourdhui, true)) })
  }

  // 19 : « compare Souissi et Agdal ce mois ».
  if (a(19) && contient(mots, ['compare', 'comparer', 'comparaison', 'versus', 'vs'])) {
    const k = mots.findIndex((m) => proche(m, ['compare', 'comparer', 'comparaison']))
    const corps = mots.slice(k + 1).filter((m) => !['les', 'le', 'la', 'sites', 'site'].includes(m))
    const sep = corps.findIndex((m) => ['et', 'avec', 'vs', 'versus', 'a'].includes(m))
    if (sep > 0) {
      const finNom = (l: string[]) => {
        const e = l.findIndex((m) => ['ce', 'cet', 'en', 'pour', 'mois', 'sur'].includes(m) || /^\d/.test(m))
        return (e >= 0 ? l.slice(0, e) : l).filter((m) => !VIDES.has(m)).join(' ')
      }
      const s1 = finNom(corps.slice(0, sep))
      const s2 = finNom(corps.slice(sep + 1))
      const moisNommes = corps.some((m) => /^(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)$/.test(m))
      if (s1 && s2 && !(moisNommes && !/ site /.test(t))) return P(19, { site: s1, site2: s2, ...lireMois(mots, aujourdhui, true) })
    }
  }

  // 12 / 46 : graphiques et tendances.
  if (a(46) && (contient(mots, ['tendance', 'tendances', 'evolution']) || / (augmentent|baissent|montent|diminuent) /.test(t))) {
    const pris = new Set<number>()
    return P(46, { lettre: lireLettre(mots, pris, false) ?? 'AJ' })
  }
  if (a(12) && contient(mots, ['graphique', 'graph', 'courbe', 'diagramme', 'barres'])) {
    const pris = new Set<number>()
    return P(12, { lettre: lireLettre(mots, pris, false) ?? 'AJ', ...lireMois(mots, aujourdhui, true) })
  }

  // 47 : « combien d'agents aujourd'hui ? »
  if (a(47) && / combien (d |de )?(agents|personnes|employes) (aujourdhui|ce matin|lyoum|sur le terrain|au travail|presents?) /.test(t)) {
    return P(47, { date: aujourdhui })
  }

  // 35 / 36 : heures, effectif.
  if (a(35) && contient(mots, ['plafond', 'heures']) && contient(mots, ['approche', 'approchent', 'depasse', 'depassent', 'proche', 'plafond'])) return P(35)
  if (a(36) && (/ (manque|manquent) (d )?(agents|effectif|personnel) | manque d effectif | sous effectif /.test(t))) {
    const jour = lireJour(mots, aujourdhui, false)
    return P(36, { date: jour.date ?? aujourdhui })
  }

  // 43 / 44 : anniversaires, fériés.
  if (a(43) && contient(mots, ['anniversaire', 'anniversaires', 'anciennete'])) return P(43, lireMois(mots, aujourdhui, false))
  if (a(44) && (contient(mots, ['ferie', 'feries']) && (/ prochain | est (il |ce )?ferie | ferie \? /.test(`${t}`) || mots.includes('prochain')))) {
    const jour = lireJour(mots, aujourdhui, true)
    return P(44, { date: jour.date ?? undefined, quoi: jour.date ? 'jour' : 'prochain' })
  }

  // 9 : contrats et C.I.N. ensemble.
  if (a(9) && (/ echeances? /.test(t) || (contient(mots, ['contrats', 'contrat']) && mots.includes('cin')))) return P(9, lireMois(mots, aujourdhui, false))

  // 2 : les anomalies.
  if (a(2) && contient(mots, ['anomalie', 'anomalies', 'bizarre', 'bizarres', 'etrange'])) return P(2)

  // 48 / 49 / 50 : l'écran ouvert.
  if (a(49) && contient(mots, ['trie', 'trier', 'classe', 'range', 'sort'])) {
    const champ = contient(mots, ['salaire', 'net', 'paie']) ? 'net' : contient(mots, ['jours', 'jour']) ? 'jours'
      : contient(mots, ['absences', 'absents']) ? 'absences' : contient(mots, ['nom', 'noms', 'alphabetique']) ? 'nom' : 'net'
    return P(49, { quoi: champ, nombre: / (moins|plus bas|croissant|petit) /.test(t) ? 1 : -1 })
  }
  if (a(48) && / (seulement|que|uniquement|filtre) /.test(t) && contient(mots, ['montre', 'affiche', 'filtre', 'garde', 'liste'])) {
    const pris = new Set<number>()
    const site = lireSite(mots, pris) ?? (() => {
      const k = mots.findIndex((m) => ['a', 'au', 'sur', 'de', 'du'].includes(m) && mots[mots.indexOf(m) - 1] !== 'liste')
      const n = k >= 0 ? mots.slice(k + 1).filter((m) => !VIDES.has(m)).join(' ') : ''
      return n || undefined
    })()
    return P(48, { site, texte: / (femmes|hommes) /.test(t) ? 'genre' : undefined })
  }
  if (a(50) && contient(mots, ['ouvre', 'va', 'affiche', 'montre']) && contient(mots, ['pointage', 'grille', 'journee'])) {
    const jour = lireJour(mots, aujourdhui, true)
    if (jour.date && jour.date !== aujourdhui) return P(50, { date: jour.date })
  }

  return null
}

/* ═══════ IDÉE 117 — LES NOMS DE SITES SANS LE MOT « SITE » ═══════ */

/**
 * « absents à Souisi aujourd'hui » → « absents site Souissi aujourd'hui » :
 * un nom de site connu (à une faute près, mots de 5 lettres et plus) est
 * précédé du mot « site », que l'assistant sait déjà lire. La phrase
 * qui dit déjà « site » ou « annexe » ne change pas.
 */
export function marquerSites(texte: string, noms: string[]): string {
  const mots = texte.trim().split(/\s+/)
  const n = mots.map((m) => normaliser(m))
  if (n.some((m) => ['site', 'sites', 'annexe', 'annexes', 'chantier'].includes(m))) return texte
  const cles = noms.map((nom) => ({ nom, mots: normaliser(nom).split(' ').filter((m) => m.length >= 3) }))
    .filter((c) => c.mots.length > 0)
    .sort((x, y) => y.mots.length - x.mots.length)
  for (let k = 0; k < n.length; k++) {
    for (const c of cles) {
      const bout = n.slice(k, k + c.mots.length)
      if (bout.length < c.mots.length) continue
      const ok = c.mots.every((m, j) => m === bout[j] || (m.length >= 5 && bout[j].length >= 4 && distanceSimple(m, bout[j]) <= 1))
      if (!ok) continue
      // Un mot de tous les jours qui serait aussi un nom de site ne compte pas seul.
      if (c.mots.length === 1 && VIDES.has(bout[0])) continue
      return [...mots.slice(0, k), 'site', c.nom, ...mots.slice(k + c.mots.length)].join(' ')
    }
  }
  return texte
}

function distanceSimple(a: string, b: string): number {
  const d: number[] = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prec = d[0]
    d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prec + (a[i - 1] === b[j - 1] ? 0 : 1))
      prec = t
    }
  }
  return d[b.length]
}

/** Des phrases d'exemple, une par idée qu'on interroge (suggestions de saisie, aide). */
export const EXEMPLES_IDEES: [number, string][] = [
  [1, 'Le mois est prêt à clôturer ?'], [2, 'Anomalies'], [3, 'Combien va toucher … ce mois ?'],
  [4, 'Qu’est-ce qui a changé aujourd’hui ?'], [5, 'Qui a modifié le pointage de … ?'], [6, 'Marque la semaine présente pour ce site'],
  [8, 'Qui peut remplacer … demain ?'], [9, 'Échéances du mois'], [12, 'Absences par site en graphique'],
  [13, 'Imprime le bulletin de …'], [16, 'Chaque lundi, donne-moi le bilan de la semaine'], [17, 'Parle-moi de …'],
  [18, 'Top 10 des agents avec le plus d’absences cette année'], [19, 'Compare … et … ce mois'], [23, '… c’est …'],
  [25, 'Que veut dire RT ?'], [29, 'Journal de l’assistant'], [30, 'Droits de l’assistant'], [31, 'Contrôle la paie'],
  [32, 'Pourquoi la fiche de … est orange ?'], [34, 'Pourquoi … était absent le … ?'], [35, 'Qui approche son plafond d’heures ?'],
  [36, 'Quels sites manquent d’agents aujourd’hui ?'], [37, 'Quel superviseur n’a pas envoyé la fiche du jour ?'], [38, 'Mes tâches'],
  [39, 'Rappelle-moi dans une heure'], [40, 'Écris un message à … pour …'], [41, 'Trouve le contrat de …'],
  [42, 'Quels agents n’ont pas de contrat ou de photo ?'], [43, 'Anniversaires du mois'], [44, 'Prochain férié'],
  [45, 'Et si … travaille 3 jours de plus ?'], [46, 'Les absences augmentent ?'], [47, 'Combien d’agents aujourd’hui ?'],
  [49, 'Trie par salaire le plus haut'], [50, 'Ouvre le pointage de mardi dernier'], [51, 'Transfère … à … et marque-le présent aujourd’hui'],
  [56, 'Parle-moi en darija'], [57, 'Réponses courtes'], [63, 'Bilan de la semaine'], [64, 'Guide-moi pour valider la paie'],
  [65, 'Doublons'], [66, 'Fiches sans téléphone ou sans RIB'], [67, 'Note des sites'], [68, 'Fiabilité de …'],
  [69, 'Combien d’absences en janvier ?'], [70, 'Combien coûte … ce mois ?'], [71, 'Qui dois-je renouveler le mois prochain ?'],
  [72, 'Combien de jours de congé reste-t-il à … ?'], [73, 'Qui est en congé la semaine prochaine ?'], [74, 'Conflits de congés'],
  [80, '… présent, … absent'], [85, 'Note pour … : …'], [86, 'Qu’est-ce qui s’est passé pendant mon absence ?'],
  [87, 'Absences entre le 5 et le 15'], [88, 'Chaque 25, rappelle-moi de préparer le virement'], [89, 'Comment clôturer un mois ?'],
  [91, 'Contrôle CNSS'], [92, 'Prépare l’ordre de virement'], [93, 'Combien d’avances a pris … ce mois ?'],
  [94, 'Que doit-on payer à … s’il part ?'], [95, 'Écarts entre fiches et pointage hier'], [96, 'Superviseurs souvent en retard'],
  [97, 'Sites sans superviseur'], [98, 'Agents sans site'], [99, 'Annexes vides'], [100, 'Qu’est-ce qui a été supprimé ce mois ?'],
  [101, 'Fais une sauvegarde maintenant'], [102, 'Tout marche bien ?'], [103, 'Quels postes n’ont pas la dernière version ?'],
  [104, 'Qui est connecté ?'], [105, 'Qu’a fait … aujourd’hui ?'], [106, 'Rappelle à … de …'], [107, 'Où en sont les objectifs ?'],
  [109, 'Mode réunion'], [110, 'Agenda de la semaine'], [111, 'Cherche … dans les notes'], [112, 'Raconte le parcours de …'],
  [113, 'Explique le bulletin de …'], [114, 'Et parmi eux, lesquels sont à … ?'], [115, 'Qu’est-ce que je t’ai demandé aujourd’hui ?'],
  [116, 'ARR veut dire …'], [120, 'Tableau de bord de l’assistant'],
]
