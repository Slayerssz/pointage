/**
 * L'ASSISTANT — LES 60 IDÉES DE LA LISTE 3 (24 déc. 2026, BLOC 133).
 *
 * Liste : /mnt/project-files/pointage/idees-assistant-3.md (331 à 390).
 * Même règle que les listes d'avant (lib/assistantIdees.ts,
 * lib/assistantIdees2.ts) : un interrupteur par idée dans Paramètres de
 * programme, administrateurs seulement, aucune IA extérieure, et une
 * action attend toujours une confirmation.
 *
 * Ce fichier ne contient que des fonctions pures (essais :
 * supabase/tests/assistant-390.test.mjs). Les lectures et les actions
 * sont dans lib/assistantPlus3.ts, chargé avec le panneau.
 */
import { decouper, lireJour, moisDuMot, normaliser, type OptionsComprendre } from './assistant.ts'
import type { Idee } from './assistantIdees.ts'
import { lireIntervalle, periodeNommee, type NomsConnus, type Plus2 } from './assistantIdees2.ts'

const I = (n: number, cle: string, libelle: string, aide: string, existant?: string): Idee =>
  ({ n, cle: existant ?? `opt_asst_${cle}`, libelle, aide, existant })

export const IDEES3: Idee[] = [
  I(331, 'deux_sites_jour', 'Pointé sur deux sites', '« Pointés sur deux sites » : agents portés sur les fiches de deux sites le même jour (la grille n’a qu’une case par jour : on lit les fiches des superviseurs).'),
  I(332, 'pointe_apres_sortie', 'Pointé après la sortie', '« Pointés après la sortie » : cases remplies après la date de sortie (12 derniers mois).'),
  I(333, 'pointe_avant_embauche', 'Pointé avant l’embauche', '« Pointés avant l’embauche » : cases remplies avant la date d’entrée (12 derniers mois).'),
  I(334, 'conge_au_dela_solde', 'Congé au-delà du solde', '« Congés au-delà du solde » : congés posés ou demandés qui dépassent les jours acquis.'),
  I(335, 'malades_longtemps', 'Malades longtemps', '« Malades depuis longtemps » : agents en M depuis plus de 10 jours d’affilée.'),
  I(336, 'absences_feries', 'Absences autour des fériés', '« Absences autour des fériés » : agents souvent absents (AJ) la veille ou le lendemain d’un férié cette année.'),
  I(337, 'remplacant_deux_sites', 'Remplaçant sur deux sites', '« Remplaçants sur deux sites » : même remplaçant posé à deux endroits le même jour.'),
  I(338, 'avance_sup_net', 'Avance plus grande que le net', '« Avances plus grandes que le net » : demandes d’avance en attente qui dépassent le net de la dernière ligne de paie.'),
  I(339, 'pointe_sans_paie', 'Pointé mais sans paie', '« Pointés sans paie » : agents qui ont travaillé ce mois sans ligne de paie.'),
  I(340, 'total_virement', 'Total du virement vérifié', '« Total du virement » : net des agents payés par virement, avec et sans R.I.B. (ceux sans R.I.B. ne partent pas dans l’ordre).'),
  I(341, 'especes_sans_recu', 'Espèces sans reçu', '« Espèces sans reçu » : agents payés en espèces dont le reçu n’a pas été imprimé (enregistré à partir de cette version).'),
  I(342, 'recus_phrase', 'Reçus en une phrase', '« Prépare les reçus d’espèces de décembre » : La Paie s’ouvre sur ce mois, filtrée sur les espèces, prête à imprimer.'),
  I(343, 'payes_sans_bulletin', 'Payés sans bulletin', '« Payés sans bulletin » : agents cochés payés ce mois sans bulletin établi.'),
  I(344, 'dossier_agent', 'Dossier de l’agent', '« Dossier de Karim » : fiche, contrats et derniers bulletins réunis en un PDF, pour l’usage interne (les pièces scannées restent sur la fiche).'),
  I(345, 'avertissement_prepare', 'Avertissement préparé', '« Prépare un avertissement d’absence pour Karim » : le document RH s’ouvre déjà rempli, à vérifier et imprimer.'),
  I(346, 'sortie_preparee', 'Sortie préparée en une phrase', '« Prépare la sortie de Karim au 31 » : l’écran Sortie s’ouvre sur lui avec la date ; rien n’est enregistré avant votre clic.'),
  I(347, 'tenues_non_rendues', 'Tenues non rendues', '« Qui n’a pas rendu sa tenue ? » parmi les agents sortis.'),
  I(348, 'materiel_par_site', 'Demandes de matériel par site', '« Demandes de matériel » : tenues et matériel demandés ce mois, par site.'),
  I(349, 'demandes_trancher', 'Demandes à trancher', '« Demandes à trancher » : congés, avances et matériel en attente, avec Accepter et Refuser (confirmation à chaque fois).'),
  I(350, 'avis_demande', 'Avis sur une demande', '« Avis sur la demande de Karim » : le solde de congé et qui est déjà absent ces jours-là sur son site.'),
  I(351, 'motif_renvoi', 'Motif de renvoi rédigé', '« Renvoie la fiche de Souissi d’hier » : le motif est écrit d’après ce qui manque, puis la fiche repart après confirmation.'),
  I(352, 'fiches_renvoyees', 'Fiches renvoyées pas corrigées', '« Fiches renvoyées » : fiches retournées aux superviseurs qui ne sont pas revenues.'),
  I(353, 'heure_envoi', 'Heure d’envoi par superviseur', '« Heure d’envoi des fiches » : l’heure moyenne à laquelle chacun envoie sa fiche (30 derniers jours).'),
  I(354, 'pointages_loin', 'Pointages loin du site', '« Pointages loin du site » : fiches faites loin du site cette semaine (seulement si la position au pointage est allumée).'),
  I(355, 'fiches_hors_ligne', 'Fiches hors ligne en retard', '« Fiches arrivées en retard » : fiches envoyées après la fin de leur journée (Pointage ne note pas si c’était hors ligne, seulement l’heure d’arrivée).'),
  I(356, 'planning_semaine', 'Planning de la semaine prochaine', '« Planning de la semaine prochaine à Souissi » : qui travaille quel jour, d’après l’automatisation.'),
  I(357, 'automatisation_revoir', 'Automatisation à revoir', '« Automatisations à revoir » : agents automatisés dont aucune case n’a été touchée à la main depuis 30 jours.'),
  I(358, 'couper_automatisation', 'Couper l’automatisation', '« Arrête l’automatisation de Karim » : avec confirmation ; les cases déjà posées restent.'),
  I(359, 'feries_annee', 'Fériés de l’an prochain', '« Quels sont les jours fériés l’an prochain ? » : la liste de l’année (fêtes religieuses calculées, à confirmer à l’annonce).'),
  I(360, 'nouvel_agent', 'Nouvel agent guidé', '« Ajoute un agent » : nom, C.I.N., site, embauche et téléphone demandés un par un, puis la fiche créée après confirmation.'),
  I(361, 'completer_fiche', 'Compléter une fiche en parlant', '« Ajoute le téléphone de Karim 06… » : le champ est rempli après confirmation (téléphone, adresse, ville, C.I.N., CNSS, RIB, banque).'),
  I(362, 'nom_corrige', 'Nom corrigé partout', '« Corrige le nom de Karim Benaly en Karim Benali » : la fiche après confirmation ; les documents à venir prennent le nouveau nom (les bulletins déjà établis gardent l’ancien).'),
  I(363, 'equilibrer_sites', 'Équilibrer les sites', '« Équilibre les sites » : un transfert proposé d’un site en trop vers un site en manque, d’après les places notées (« Souissi a 12 places »).'),
  I(364, 'quiz', 'Quiz pour les nouveaux utilisateurs', '« Quiz » : quelques questions pour apprendre le logiciel.'),
  I(365, 'resume_superviseur', 'Résumé pour un superviseur', '« Résumé pour le superviseur Hassan » : sa semaine en quelques lignes, à copier et lui envoyer.'),
  I(366, 'droit_travail', 'Questions de droit du travail simples', '« Quel est le préavis ? », « congé maternité » : le Code du travail marocain en bref, à vérifier auprès d’un spécialiste.'),
  I(367, 'jours_ouvrables', 'Jours ouvrables d’un mois', '« Combien de jours de travail en février ? » : du lundi au samedi, sans les fériés.'),
  I(368, 'ecart_dates', 'Écart entre deux dates', '« Combien de jours entre le 3 et le 28 ? »'),
  I(369, 'mode_fin_mois', 'Mode fin de mois', 'Du 25 au 5, les questions de clôture sont proposées en premier.'),
  I(370, 'cloture_pourcentage', 'Clôture en pourcentage', '« Où en est la clôture ? » : le pourcentage de chaque société.'),
  I(371, 'cloture_comparee', 'Clôture comparée', '« Quelle société est la plus avancée ? » ce mois.'),
  I(372, 'tableau_validations', 'Tableau des validations', '« Tableau des validations » : qui a validé pointage, paie et paiements, et quand.'),
  I(373, 'mois_ouverts', 'Anciens mois encore ouverts', '« Anciens mois ouverts » : mois passés qui ne sont pas clôturés.'),
  I(374, 'reouvertures', 'Réouvertures expliquées', '« Réouvertures » : qui a demandé de rouvrir un mois, et pourquoi.'),
  I(375, 'recherche_modeles', 'Recherche dans le texte des modèles RH', '« Quel modèle parle du tabac ? » : dans le texte d’origine des Documents RH.'),
  I(376, 'document_deux_langues', 'Document RH en deux langues', '« Avertissement d’absence en deux langues » : le titre et le but en français à côté du texte arabe (les modèles n’existent qu’en une langue).'),
  I(377, 'bulletin_passe', 'Bulletin d’un mois passé', '« Montre le bulletin de novembre de Karim ».'),
  I(378, 'comparer_societes', 'Comparer deux sociétés', '« Compare SERCLEAN et GTA » : effectifs, absences et masse salariale côte à côte.'),
  I(379, 'masse_mois_prochain', 'Masse salariale du mois prochain', '« Masse salariale du mois prochain » : estimation d’après la dernière paie des agents encore en poste.'),
  I(380, 'agents_heure_jour', 'Agents à l’heure ou à la journée', '« Agents à l’heure », « agents à la journée » : la liste de chaque mode de paie.'),
  I(381, 'dettes_ouvertes', 'Dettes ouvertes', '« Dettes ouvertes » : qui doit combien, et depuis quand.'),
  I(382, 'dette_depart', 'Dette et départ', '« Dettes et départs » : agents avec une dette qui partent bientôt.'),
  I(383, 'assistant_superviseurs', 'Assistant pour les superviseurs', 'Sur le téléphone du superviseur : « qui manque à mon site ? » et la demande de remplaçant. Éteint au départ.'),
  I(384, 'remplacant_demande', 'Remplaçant demandé par la conversation', 'Le superviseur écrit « il me faut un remplaçant pour Karim demain » : après confirmation, le bureau reçoit la demande.'),
  I(385, 'repondre_superviseurs', 'Répondre aux superviseurs', '« Demandes des superviseurs », puis « réponds à Hassan : … » : la réponse part après confirmation.'),
  I(386, 'certificat_classe', 'Certificat classé', '« Dépose le certificat de Karim du 2 au 10 » : le fichier rangé sur sa fiche et M posé sur les jours, après confirmation.'),
  I(387, 'bilan_annee', 'Bilan de l’année', '« Bilan de l’année » : par société, effectifs, absences, arrivées et départs.'),
  I(388, 'mois_record', 'Mois record', '« Mois record » : le mois avec le plus et le moins d’absences de l’année.'),
  I(389, 'sites_stables', 'Sites stables', '« Sites stables » : sites sans aucun départ depuis 6 mois.'),
  I(390, 'avant_partir', 'Ce qui reste à faire avant de partir', 'À la déconnexion, un rappel des fiches et demandes encore ouvertes ; « avant de partir » le donne aussi.'),
]

/** Les interrupteurs neufs (aucune de ces idées n'était déjà faite). */
export const CLES_NEUVES3 = IDEES3.filter((i) => !i.existant).map((i) => i.cle)

/** 383 : éteint au départ (l'assistant reste aux administrateurs). */
export const ETEINTES3 = new Set(['opt_asst_assistant_superviseurs'])

/** Les idées 331 à 390 allumées, d'après les options lues. */
export function ideesActives3(options: Record<string, string> | undefined): Set<number> {
  return new Set(IDEES3.filter((i) => options?.[i.cle] === 'oui').map((i) => i.n))
}

/* ═══════ L'INTENTION ═══════ */

export interface Plus3 extends Omit<Plus2, 'genre'> {
  genre: 'plus3'
  champ?: string
  valeur?: string
  champs?: Record<string, string>
}

const p2 = (n: number) => String(n).padStart(2, '0')

/* ═══════ 367 / 368 — LES JOURS ═══════ */

/** Les jours d'un mois : lundi au samedi et lundi au vendredi, fériés retirés. */
export function joursOuvrables(annee: number, mois: number, feries: string[] = []) {
  const f = new Set(feries)
  const n = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  let lunSam = 0, lunVen = 0, dimanches = 0, feriesSemaine = 0
  for (let j = 1; j <= n; j++) {
    const iso = `${annee}-${p2(mois)}-${p2(j)}`
    const d = new Date(Date.UTC(annee, mois - 1, j)).getUTCDay()
    if (d === 0) { dimanches++; continue }
    if (f.has(iso)) { feriesSemaine++; continue }
    lunSam++
    if (d !== 6) lunVen++
  }
  return { jours: n, lunSam, lunVen, dimanches, feriesSemaine }
}

/** L'écart entre deux dates : les jours entre les deux, et en les comptant toutes les deux. */
export function ecartJours(du: string, au: string): { ecart: number; inclus: number; semaines: number; reste: number } {
  const t = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
  const ecart = Math.round((t(au) - t(du)) / 86400000)
  return { ecart, inclus: ecart + 1, semaines: Math.floor(ecart / 7), reste: ecart % 7 }
}

/* ═══════ 369 — LE MODE FIN DE MOIS ═══════ */

export const QUESTIONS_CLOTURE = [
  'Le mois est prêt à clôturer ?', 'Où en est la clôture ?', 'Pointés sans paie', 'Payés sans bulletin', 'Total du virement', 'Espèces sans reçu',
]
/** Du 25 au 5 : la clôture d'abord. */
export const modeFinDeMois = (jour: string) => { const j = Number(jour.slice(8, 10)); return j >= 25 || j <= 5 }

/* ═══════ 364 — LE QUIZ ═══════ */

export const QUIZ: { q: string; choix: string[]; bonne: number; pourquoi: string }[] = [
  { q: 'Que veut dire la lettre RT dans la grille ?', choix: ['Retard', 'Repos travaillé', 'Remplaçant'], bonne: 1, pourquoi: 'RT : l’agent a travaillé son jour de repos.' },
  { q: 'Où valide-t-on le pointage du mois ?', choix: ['Dans La Paie', 'Dans Employés', 'Dans Sites'], bonne: 0, pourquoi: 'La Paie : « Valider le pointage », puis la paie, puis les paiements.' },
  { q: 'Un agent malade avec certificat, quelle lettre ?', choix: ['AJ', 'M', 'C'], bonne: 1, pourquoi: 'M : maladie. AJ est une absence injustifiée, C un congé.' },
  { q: 'Comment voir ce qui a changé sur une fiche ?', choix: ['Le journal', 'La corbeille', 'Les notes'], bonne: 0, pourquoi: 'Le journal garde qui a changé quoi et quand.' },
  { q: 'Un agent part : où prépare-t-on son solde de tout compte ?', choix: ['Sortie', 'Remplaçants', 'Paramètres'], bonne: 0, pourquoi: 'Sortie : le départ, le reçu pour solde et les papiers.' },
  { q: 'Une fiche du superviseur est fausse : que faire ?', choix: ['La supprimer', 'La renvoyer avec un motif', 'Attendre la fin du mois'], bonne: 1, pourquoi: 'On la renvoie avec un motif ; le superviseur la corrige et la renvoie.' },
  { q: 'Où retrouver un employé supprimé par erreur ?', choix: ['Dans la corbeille (30 jours)', 'Nulle part', 'Dans La Paie'], bonne: 0, pourquoi: 'La corbeille garde 30 jours ce qui a été supprimé.' },
  { q: 'Un jour férié travaillé, quelle lettre ?', choix: ['X', 'XF', 'F'], bonne: 1, pourquoi: 'XF : férié travaillé ; F : férié chômé.' },
]

/* ═══════ 366 — LE DROIT DU TRAVAIL EN BREF ═══════ */

export const AVERTISSEMENT_DROIT = 'À vérifier auprès d’un spécialiste (inspection du travail, comptable ou avocat) : la convention collective ou le contrat peuvent prévoir mieux.'
export const DROIT_TRAVAIL: [string, RegExp, string][] = [
  ['preavis', / preavis /, 'Préavis de démission ou de licenciement (décret n° 2-04-469) — cadres et assimilés : 1 mois avant 1 an d’ancienneté, 2 mois de 1 à 5 ans, 3 mois après 5 ans. Employés et ouvriers : 8 jours avant 1 an, 1 mois de 1 à 5 ans, 2 mois après 5 ans.'],
  ['essai', / (periode d essai|essai) /, 'Période d’essai (art. 14) : 3 mois pour les cadres, 1 mois et demi pour les employés, 15 jours pour les ouvriers ; renouvelable une fois.'],
  ['conges', / (conges? (annuels?|payes?)|jours de conge|combien de conge) /, 'Congé annuel payé (art. 231 et 232) : 1,5 jour ouvrable par mois de service (2 jours avant 18 ans), soit 18 jours par an, plus 1,5 jour par tranche de 5 ans d’ancienneté, sans dépasser 30 jours.'],
  ['maternite', / maternite /, 'Congé de maternité (art. 152) : 14 semaines, dont 7 semaines au moins après l’accouchement.'],
  ['naissance', / (paternite|naissance) /, 'Congé de naissance (art. 269) : 3 jours payés pour le père dans le mois de la naissance ; des textes récents ont pu l’allonger.'],
  ['evenements', / (mariage|deces|evenements? familiaux) /, 'Absences pour événements familiaux (art. 274) : mariage du salarié 4 jours ; décès du conjoint, d’un enfant, d’un petit-enfant ou d’un parent 3 jours ; mariage d’un enfant 2 jours.'],
  ['duree', / (duree legale|heures par semaine|44 heures|duree du travail) /, 'Durée du travail (art. 184) : 2 288 heures par an, ou 44 heures par semaine, hors agriculture.'],
  ['heures_sup', / (heures sup|heures supplementaires) /, 'Heures supplémentaires (art. 201) : +25 % entre 6 h et 21 h, +50 % entre 21 h et 6 h ; +50 % et +100 % le jour du repos hebdomadaire.'],
  ['repos', / (repos hebdomadaire|jour de repos) /, 'Repos hebdomadaire (art. 205) : 24 heures au moins, en principe le vendredi, le samedi, le dimanche ou le jour du souk.'],
  ['feries', / (feries? payes?|jours? feries?) /, 'Jours fériés : les fêtes officielles sont chômées et payées pour les mensuels ; le 1er mai pour tous. Un férié travaillé se paie en plus, selon la convention ou le contrat.'],
  ['licenciement', / (indemnite|licenciement) /, 'Indemnité de licenciement (art. 53), après 6 mois de travail : 96 heures de salaire par année pour les 5 premières années, 144 heures de la 6e à la 10e, 192 heures de la 11e à la 15e, 240 heures au-delà.'],
]
export function droitTravail(texte: string): string | null {
  const t = ` ${normaliser(texte)} `
  return DROIT_TRAVAIL.find(([, re]) => re.test(t))?.[0] ?? null
}

/* ═══════ 360 — LE NOUVEL AGENT, QUESTION PAR QUESTION ═══════ */

export const CHAMPS_NOUVEL: [string, string][] = [
  ['nom', 'Nom et prénom'], ['cin', 'N° de C.I.N. (« rien » si vous ne l’avez pas)'], ['site', 'Site (ou annexe)'],
  ['embauche', 'Date d’embauche (« aujourd’hui », « 2 janvier »…)'], ['telephone', 'Téléphone (« rien » pour passer)'],
]
const RIEN = /^(rien|non|aucun|aucune|pas|walou|la|lla|-|passe|skip)$/i

/** « ajoute un agent | nom: X | cin: Y | réponse » → les champs connus et le prochain à demander. */
export function lireNouvelAgent(brut: string): { champs: Record<string, string>; manque: string | null; annule: boolean } {
  const morceaux = brut.split('|').map((x) => x.trim())
  const tete = morceaux.shift() ?? ''
  const champs: Record<string, string> = {}
  // « ajoute un agent Karim Benali » : le nom tout de suite.
  const nomDirect = /\bagent\s+(?:jdid\s+|nouveau\s+)?(?:nomm[ée]\s+|qui s['’]appelle\s+)?([\p{L}][\p{L}' .-]{2,})$/iu.exec(tete)
  if (nomDirect && !/^(jdid|nouveau|guid[ée])$/i.test(nomDirect[1].trim())) champs.nom = nomDirect[1].trim()
  let annule = false
  for (const m of morceaux) {
    if (!m) continue
    const k = /^(nom|cin|site|embauche|telephone)\s*:\s*(.*)$/i.exec(m)
    if (k) { champs[k[1].toLowerCase()] = k[2].trim(); continue }
    if (/^(annule|annuler|stop|laisse tomber|khlli|baraka)$/i.test(m)) { annule = true; break }
    const libre = CHAMPS_NOUVEL.find(([c]) => champs[c] == null)
    if (libre) champs[libre[0]] = RIEN.test(m) ? '' : m
  }
  return { champs, manque: CHAMPS_NOUVEL.find(([c]) => champs[c] == null)?.[0] ?? null, annule }
}
/** La phrase qui garde les réponses déjà données (le message suivant s'y ajoute). */
export const prefixeNouvelAgent = (champs: Record<string, string>) =>
  `ajoute un agent | ${Object.entries(champs).map(([k, v]) => `${k}: ${v}`).join(' | ')} | `

/* ═══════ 361 — UN CHAMP DE FICHE ═══════ */

const CHAMPS_FICHE3: [RegExp, string][] = [
  [/^(t[ée]l[ée]phone|tel|num[ée]ro(?: de t[ée]l[ée]phone)?|portable|gsm)$/i, 'telephone'], [/^adresse$/i, 'adresse'], [/^ville$/i, 'ville'],
  [/^c\.?\s?i\.?\s?n\.?$/i, 'cin'], [/^cnss$/i, 'cnss'], [/^r\.?i\.?b\.?$/i, 'rib'], [/^banque$/i, 'banque'],
]
const NOM_CHAMP = '(t[ée]l[ée]phone|tel|num[ée]ro(?: de t[ée]l[ée]phone)?|portable|gsm|adresse|ville|c\\.?\\s?i\\.?\\s?n\\.?|cnss|r\\.?i\\.?b\\.?|banque)'
export const LIBELLES_CHAMPS: Record<string, string> = { telephone: 'téléphone', adresse: 'adresse', ville: 'ville', cin: 'C.I.N.', cnss: 'CNSS', rib: 'RIB', banque: 'banque' }

/** « ajoute le téléphone de Karim 0612345678 », « l'adresse de Karim : 12 rue … ». */
export function lireChampFiche(brut: string): { champ: string; agent: string; valeur: string } | null {
  const champ = (x: string) => CHAMPS_FICHE3.find(([re]) => re.test(x.trim()))?.[1]
  const a = new RegExp(`^(?:ajoute|ajouter|mets|mettre|enregistre|compl[eè]te|note|zid)\\s+(?:le\\s+|la\\s+|l['’]\\s*|son\\s+|sa\\s+)?${NOM_CHAMP}\\s+(?:de|d['’]|du|à|a|pour|dyal|dial)\\s*(.+)$`, 'i').exec(brut.trim())
  const b = new RegExp(`^(?:le\\s+|la\\s+|l['’]\\s*)${NOM_CHAMP}\\s+(?:de|d['’]|du)\\s*(.+?)\\s+(?:est|c['’]est|:)\\s*(.+)$`, 'i').exec(brut.trim())
  if (b && champ(b[1])) return { champ: champ(b[1])!, agent: b[2].trim(), valeur: b[3].trim() }
  if (!a || !champ(a[1])) return null
  const c = champ(a[1])!
  const reste = a[2].trim()
  const sep = /\s*(?::|=|\s+est\s+)\s*/.exec(reste)
  if (sep && sep.index > 0) return { champ: c, agent: reste.slice(0, sep.index).trim(), valeur: reste.slice(sep.index + sep[0].length).trim() }
  // Sans « : », seul un numéro se sépare du nom : il est à la fin.
  if (['telephone', 'cin', 'cnss', 'rib'].includes(c)) {
    const v = /\s((?:\+?\d|[A-Za-z]{1,2}\s?\d)[\d\s.+-]{4,})$/.exec(` ${reste}`)
    if (v) return { champ: c, agent: reste.slice(0, reste.length - v[1].length).trim(), valeur: v[1].trim() }
  }
  return null
}

/* ═══════ 345 — LES AVERTISSEMENTS ═══════ */

export const DOC_AVERTISSEMENT: Record<string, string> = {
  absence: 'avert_absence', absences: 'avert_absence', retard: 'avert_absence', tabac: 'avert_tabac', cigarette: 'avert_tabac',
  tenue: 'avert_tenue', abandon: 'avert_abandon', 'abandon de poste': 'avert_abandon', blame: 'blame_premier', 'premier blame': 'blame_premier',
}

/* ═══════ LA DARIJA DE LA LISTE 3 ═══════ */

const MOIS_DARIJA: Record<string, string> = {
  yanayer: 'janvier', yennayer: 'janvier', yanayr: 'janvier', febrayer: 'fevrier', fbrayer: 'fevrier', febrayr: 'fevrier', abril: 'avril', ebril: 'avril',
  mayo: 'mai', yonyo: 'juin', younyou: 'juin', yolyoz: 'juillet', youlyouz: 'juillet', ghocht: 'aout', ghusht: 'aout', ghosht: 'aout',
  shtanbir: 'septembre', chtanbir: 'septembre', oktobr: 'octobre', ktober: 'octobre', nonbir: 'novembre', nouvanbir: 'novembre', dojanbir: 'decembre', dujanbir: 'decembre',
}

/**
 * La phrase en darija ramenée au français (« chkoun ma rddch tenue » →
 * « tenues non rendues »), puis comprise comme une phrase française.
 * Un dictionnaire seulement ; essayé quand la phrase telle quelle n'est
 * pas comprise.
 */
const DARIJA3_PHRASES: [RegExp, string][] = [
  [/\b(ma|maa) (rdd|redd|rja3|rejja3|rje3|rddo|rddat)(ch|sh)? (l)?(tenue|tenues|lbsa|lebsa|lhwayej|hwayej)\b/g, 'tenues non rendues'],
  [/\b(mrid|mrida|mrad|mradin|malades?) (bzaf|mn bzaf|chhal hadi|longtemps|ch7al hadi)\b/g, 'malades longtemps'],
  [/\b(jouj|zouj|2) (d )?(sites|blays|blayes|lblays|lblayes|blasat)\b/g, 'deux sites'],
  [/\b(mn|men) (b3d|ba3d|mora) (ma )?(khrej|khrj|khraj|sortie|lkhrouj)\b/g, 'apres la sortie'],
  [/\b(9bel|qbel|qbl) (ma )?(dkhel|dkhl|ydkhel|embauche|ybda)\b/g, 'avant l embauche'],
  [/\b(chkoun|shkoun) (li )?(3ndo|3ando|3endo|3ndhom) (dette|dyoun|ddin|din|lmsal)\b/g, 'dettes ouvertes'],
  [/\b(dyoun|ddin|lmsal|ldyoun)\b/g, 'dettes'],
  [/\b(ch7al|chhal|ch3al) (mn|men|d) (nhar|yom|lyam|youm|ayam) (bin|bayn|ma bin) (\d+) (w|o|et) (\d+)\b/g, 'combien de jours entre le $5 et le $7'],
  [/\b(ch7al|chhal|ch3al) (mn|men|d) (nhar|lyam|youm|ayam) (d |dyal )?(lkhdma|khdma|lkhedma|lkhdmat)\b/g, 'jours ouvrables'],
  [/\b(l3otal|3otal|l3outal|lfetes|les fetes|feries?) (dyal|dial|d) (l?3am) (jay|jaya|lmqbel|jdid|ljay)\b/g, 'jours feries l an prochain'],
  [/\b(l?3am) (jay|jaya|lmqbel|ljay)\b/g, 'l an prochain'],
  [/\b(wqef|wa9ef|wqf|w9ef|7bes|hbes|qte3|9te3|7bess)\b/g, 'arrete'],
  [/\b(zid|zidi|zid lia|zidli)\b/g, 'ajoute'],
  [/\b(tilifoun|tilifon|telifon|tilifone)\b/g, 'telephone'],
  [/\b(sla7|sle7|sale7|9add|qadd|bddel|bdel) (smiya|lsmiya|ism|lism|smya) (dyal|d|dial) (.+?) (b|l|bach) (.+)$/g, 'corrige le nom de $4 en $6'],
  [/\b(ma 3ndo(ch|hom)?|bla|ma 3ndhomch) (l)?(bulletin|bulletins|fiche de paie)\b/g, 'sans bulletin'],
  [/\b(wjjed|wajjed|wejjed|sayeb|sawb|wjjdli) (lia |li )?(avertissement|inzar|indar)\b/g, 'prepare un avertissement'],
  [/\b(3la|ala) (lghiyab|ghiyab|lghyab|ghyab)\b/g, 'd absence'],
  [/\b(wjjed|wajjed|sayeb|wjjdli) (la |l)?sortie (dyal|d|dial) (.+?) (l|f|nhar|le) (\d{1,2})\b/g, 'prepare la sortie de $4 au $6'],
  [/\bfiches? (li )?(trddat|trddo|rj3o|rej3o|trej3o|tredo|traddat|rj3at)\b/g, 'fiches renvoyees'],
  [/\b(b3id|b3ida|ba3id|b3ad) (3la|ala|mn|men) (l?site|lblasa|blasa)\b/g, 'loin du site'],
  [/\b(simana|smana|semaine) (jaya|jayya|lmqbla|ljaya)\b/g, 'semaine prochaine'],
  [/\b(ch7al|chhal|ch3al) (bqa|b9a|baqi|ba9i|bqat) (f|fl|fi)? ?(la |l)?cloture\b/g, 'ou en est la cloture'],
  [/\b(ina|ach men|achmen|chmen|anahiya) (charika|societe|chirka) (mtqdma|mt9dma|sbqat|kmlat|lmtqdma)\b/g, 'quelle societe est la plus avancee'],
  [/\b(chhour|chhor|lchhour|chhoura) (li )?(mazal|baqi|ba9i|mazala) (m7loulin|mahloulin|m7lolin|ma tsddoch|ma tsdatch|mftou7in|mfto7in)\b/g, 'anciens mois ouverts'],
  [/\b(3lach|lach|3lah|3lache) (t7el|t7al|7lo|hlo|t3awd t7el|t7lat|tfta7)\b/g, 'pourquoi rouvert'],
  [/\b(ina|achmen|chmen|anahouwa) (model|modele|wraq|lwr9a|document) (fih|fiha|kaytkellem 3la|kayhder 3la)\b/g, 'quel modele parle de'],
  [/\b(doukhan|ddoukhan|lgarro|garro|cigarette)\b/g, 'tabac'],
  [/\b(chhar|chher|chhr) (jay|jaya|lmqbel|ljay)\b/g, 'mois prochain'],
  [/\b(khalless|khaless|kaykhless|kaytkhelles|mkhalles|mkhlsin) (b|bl) ?(sa3a|sa3)\b/g, 'agents a l heure'],
  [/\b(khalless|khaless|kaykhless|kaytkhelles|mkhalles|mkhlsin) (b|bl) ?(nhar|youm|lyoum)\b/g, 'agents a la journee'],
  [/\b(chkoun|shkoun) (naqes|naqess|na9es|na9ess|ghayb|manque) (f|fl|fi|sur) (site|lsite|blasa|lblasa) (dyali|diali)\b/g, 'qui manque a mon site'],
  [/\b(khassni|khasni|khassna|bghit) (wa7ed |wahed |chi )?(remplacant|bdil|lbdil)( l| li)?\b/g, 'il me faut un remplacant pour'],
  [/\bbilan (dyal|d|dial) (l?3am|had l3am)\b/g, 'bilan de l annee'],
  [/\b(ina|achmen) (chhar|chher|mois) (fih|li fih) (ktar|kter|ktr) (ghiyab|lghiyab|absences)\b/g, 'quel mois a le plus d absences'],
  [/\bsites? (li )?ma (khrej|khrj|mcha) (mnhom|mnha|menhom|mnhoum) (7ta|hta) (wa7ed|wahed)\b/g, 'sites sans depart'],
  [/\b(chno|achno|chnou) (baqi|ba9i|bqa) (qbel|9bel) (ma )?(nmchi|nkhrej|nmchiw)\b/g, 'ce qui reste a faire avant de partir'],
  [/\b(jarrebni|jerrebni|jarbni|imti7an)\b/g, 'quiz'],
  [/\b(l9anoun|lqanoun|9anoun|qanoun|lqanon)\b/g, 'la loi'],
  [/\bavances? (kbira|kbar|ktar|kter) (mn|3la|men) (l?khlas|net|salaire)\b/g, 'avances plus grandes que le net'],
  [/\b(bla|bla ma) (paie|khlas|lkhlas)\b/g, 'sans paie'],
  [/\b(total|majmou3|lmajmou3) (dyal|d|dial) (l?virement)\b/g, 'total du virement'],
  [/\b(cash|lcash|kach) (bla|sans) (recu|wasl|lwasl|lwsl)\b/g, 'especes sans recu'],
  [/\b(wjjed|wajjed|wjjdli) (les |l)?(recus?|lwsoulat|wsoulat) (dyal|d|dial) (cash|lcash|especes)\b/g, 'prepare les recus d especes'],
  [/\b(materiel|lmateriel|tenues?|lbsa) (li )?(tlbo|tlbou|tlab|tlbat|tlbou)\b/g, 'demandes de materiel'],
  [/\bdemandes? (li )?(khas|khass|khassni|khasna) (nqrrer|n9rrer|nqarar|nfsl|nfasel)\b/g, 'demandes a trancher'],
  [/\b(chno|achno) (ra2yek|rayek|ra2yk|raik|rayk)( f| fi)?\b/g, 'avis sur'],
  [/\b(rdd|redd|rejje3|rj3|rejja3) (l?fiche)\b/g, 'renvoie la fiche'],
  [/\b(fo9ach|fu9ach|foqash|wqtach|w9tach|imta) (kaysifto|kaysifet|kaysift|kaysiftou|siftou|kaysifto)\b/g, 'a quelle heure envoie'],
  [/\bfiches? (li )?(jaw|wslo|wslat|ja) (m3ttlin|m3tlin|m3ettla|ma3tlin|m3ttla|retard)\b/g, 'fiches arrivees en retard'],
  [/\bautomatisations? (li )?(khassha|khasha|khass|khassna) (tchouf|tchaf|tetchaf|nchoufha|nchofo)\b/g, 'automatisations a revoir'],
  [/\b(3adl|3addel|wazen|wazn|3dl)\b/g, 'equilibre'],
  [/\b(qaren|9aren|qarn|9arn|qarni|9arni)\b/g, 'compare'], [/\bm3a\b/g, 'avec'],
  [/\b(jawb|jaweb|jawbo)\b/g, 'reponds a'],
  [/\b(ykhrej|khrej|ghadi ymchi|ghadi ykhrej|imchi|ghadi yemchi|khrjo)\b/g, 'part'],
  [/\b(werini|wrini|wariya|werrini|3tini|a3tini|atini)\b/g, 'montre'],
  [/\b(mn|men) (\d+) (l|ila|hta|7ta) (\d+)\b/g, 'du $2 au $4'],
]

/** La phrase en français si elle contenait de la darija connue ; null sinon. */
export function darija3(texte: string): string | null {
  const n = normaliser(texte)
  let s = ` ${n} `
  for (const [re, fr] of DARIJA3_PHRASES) s = s.replace(re, fr)
  s = s.trim()
  return s && s !== n ? s : null
}

/* ═══════ LA PHRASE → L'INTENTION ═══════ */

/**
 * Comprend les phrases des 60 idées. Null : la phrase suit les règles
 * d'avant (liste 2, puis les 119, puis assistant.ts). `actives` : les
 * idées 331 à 390 allumées.
 */
export function comprendre3(texte: string, jour: string, actives: Set<number>, o: OptionsComprendre = {}, noms: NomsConnus = {}): Plus3 | null {
  const r = comprendre3Brut(texte, jour, actives, o, noms)
  if (r) return r
  const fr = darija3(texte)
  return fr ? comprendre3Brut(fr, jour, actives, o, noms) : null
}

function comprendre3Brut(texte: string, jour: string, actives: Set<number>, o: OptionsComprendre = {}, noms: NomsConnus = {}): Plus3 | null {
  const a = (n: number) => actives.has(n)
  const brut = texte.trim()
  if (!brut) return null
  o = { ...o, lexique: undefined, tout: false, darija: true }
  const mots = decouper(brut.replace(/\b1er\b/gi, '1'), o).map((m) => MOIS_DARIJA[m] ?? m)
  if (mots.length === 0) return null
  const t = ` ${mots.join(' ')} `
  const P = (n: number, x: Omit<Plus3, 'genre' | 'n'> = {}): Plus3 => ({ genre: 'plus3', n, ...x })
  const [an, mo] = jour.split('-').map(Number)
  const periode = periodeNommee(brut, jour)
  const intervalle = lireIntervalle(brut, jour)
  const MOIS_RE = '(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)'
  /** Le mois nommé ; sans nom, ce mois. `avenir` : un mois nommé sans année est le prochain. */
  const moisDe = (avenir = false) => {
    for (let k = 0; k < mots.length; k++) {
      const mm = moisDuMot(mots[k])
      if (mm) {
        const y = /^\d{4}$/.test(mots[k + 1] ?? '') ? Number(mots[k + 1]) : avenir ? (mm < mo ? an + 1 : an) : (mm > mo ? an - 1 : an)
        return { annee: y, mois: mm }
      }
    }
    if (/ mois (dernier|passe|precedent) /.test(t)) return mo === 1 ? { annee: an - 1, mois: 12 } : { annee: an, mois: mo - 1 }
    if (/ mois prochain /.test(t)) return mo === 12 ? { annee: an + 1, mois: 1 } : { annee: an, mois: mo + 1 }
    return { annee: an, mois: mo }
  }
  const anneeDe = () => {
    const y = / (20\d\d) /.exec(t)
    if (y) return Number(y[1])
    if (/ (l an prochain|annee prochaine|prochaine annee) /.test(t)) return an + 1
    if (/ (l an dernier|l annee derniere|l an passe) /.test(t)) return an - 1
    return an
  }
  const siteNomme = () => { const m = / site (.+?)(?= (aujourdhui|hier|demain|ce|cette|en|le|du|depuis|pour|avec|et|a|au|sur|la)\b| ?$)/.exec(t); return m ? m[1].trim() : undefined }
  const sans = (s: string) => s.replace(/\b(aujourdhui|hier|demain|avanthier|apresdemain|ce mois|cette semaine)\b/g, ' ').replace(/\s+/g, ' ').trim()
  const societe = (x: string) => (noms.societes ?? []).find((s) => normaliser(s) === normaliser(x) || (normaliser(s).startsWith(normaliser(x)) && normaliser(x).length >= 3))

  /* ── Les phrases avec un nom, une date ou un texte ── */

  // 360 : un nouvel agent, question par question.
  if (a(360) && (/^ (ajoute|ajouter|cree|creer|nouvel|nouveau) (un |une )?(nouvel |nouveau )?agent( nouveau| jdid| guide)? /.test(t) || /^\s*ajoute un agent\s*\|/i.test(brut))) {
    const l = lireNouvelAgent(brut)
    return P(360, { champs: l.champs, quoi: l.annule ? 'annule' : (l.manque ?? undefined) })
  }
  // 361 : un champ de la fiche.
  if (a(361)) { const c = lireChampFiche(brut); if (c && c.agent && c.valeur) return P(361, { champ: c.champ, agent: c.agent, valeur: c.valeur }) }
  // 362 : un nom corrigé.
  if (a(362)) {
    const c = /^(?:(?:corrige|change|modifie)\s+(?:le\s+nom|l['’]\s*orthographe)\s+(?:de|d['’]|du)\s*|renomme\s+)(.+?)\s+(?:en|par|→|->)\s+(.+?)\s*$/i.exec(brut)
    if (c) return P(362, { agent: c[1].trim(), valeur: c[2].trim() })
  }
  // 358 : couper l'automatisation.
  if (a(358)) {
    const c = / (?:arrete|arreter|coupe|couper|stoppe|stop|desactive|desactiver) (?:l |de l |la )?automatisation (?:de |d |pour |du )(.+?) $/.exec(t)
    if (c && !/ site /.test(c[1])) return P(358, { agent: c[1] })
  }
  // 345 : un avertissement préparé.
  if (a(345)) {
    const c = / (?:prepare|preparer|fais|faire|redige|rediger|ecris|imprime|sors) (?:moi )?(?:un |une |l |le )?(avertissement|blame|premier blame)(?: (?:d |de |pour |sur |pour cause d |pour cause de )?(absence|absences|tabac|cigarette|tenue|abandon de poste|abandon|retard))? (?:pour|a|de|d|l) (.+?) $/.exec(t)
    if (c) return P(345, { agent: c[3], quoi: DOC_AVERTISSEMENT[c[2] ?? (c[1] === 'avertissement' ? 'absence' : 'blame')] })
  }
  // 346 : la sortie préparée.
  if (a(346)) {
    const c = / (?:prepare|preparer|fais|lance) (?:la )?sortie (?:de |d )(.+?)(?: (?:au|le|pour le|a partir du|a la date du) (.+?))? $/.exec(t)
    if (c && !/^(du|des) /.test(c[1])) {
      const d = c[2] ? lireJour(decouper(c[2], o), jour, true).date : null
      return P(346, { agent: c[1], date: d ?? undefined })
    }
  }
  // 350 : l'avis sur une demande.
  if (a(350)) {
    const c = / avis (?:sur )?(?:la )?demande (?:de conge )?(?:de |d )(.+?) $/.exec(t) ?? / (?:je donne|on donne|j accepte|on accepte) (?:le )?conge (?:a |de |d )(.+?) $/.exec(t)
    if (c) return P(350, { agent: c[1] })
  }
  // 351 : renvoyer une fiche, avec le motif.
  if (a(351)) {
    const c = / (?:renvoie|renvoyer|retourne|retourner|rends) (?:la )?fiche (?:de |du |d )?(?:site )?(.+?)(?: (?:d )?(?:hier|aujourdhui|avanthier|du|le) .*| (?:d )?(?:hier|aujourdhui|avanthier))? $/.exec(t)
    if (c) {
      const motif = /:\s*(.+)$/.exec(brut)?.[1]
      return P(351, { site: c[1].replace(/ (hier|aujourdhui|avanthier)$/, ''), date: lireJour(mots, jour, true).date ?? jour, texte: motif })
    }
  }
  // 365 : le résumé d'un superviseur.
  if (a(365)) {
    const c = / resume (?:de la semaine )?(?:pour |du |de |a envoyer a |d )(?:le )?superviseur (.+?) $/.exec(t) ?? / semaine du superviseur (.+?) $/.exec(t)
    if (c) return P(365, { texte: c[1], ...(periode ?? {}) })
  }
  // 375 : chercher dans les modèles RH.
  if (a(375)) {
    const c = / (?:quel|quels|lequel|lesquels) (?:modele|modeles|document|documents)(?: rh)? (?:parle|parlent|contient|contiennent|mentionne|mentionnent|evoque) (?:de |du |des |d |la |le |les )?(.+?) $/.exec(t)
      ?? / cherche (.+?) dans (?:les )?(?:modeles|documents rh) /.exec(t)
    if (c) return P(375, { texte: c[1] })
  }
  // 376 : un document en deux langues.
  if (a(376)) {
    const c = / (.+?) (?:en deux langues|en francais et en arabe|en arabe et en francais|bilingue|cote a cote) /.exec(t)
    if (c) return P(376, { texte: c[1].replace(/^(montre|affiche|donne|ouvre|imprime)( moi)? (le |la |l |un |une )?(document )?/, '').trim() })
  }
  // 377 : le bulletin d'un mois passé.
  if (a(377) && !/ (explique|imprime) /.test(t)) {
    const c = new RegExp(` bulletin (?:de |d )(.+?) (?:de |d |du mois de |pour |en )?${MOIS_RE}(?: (\\d{4}))? $`).exec(t)
      ?? new RegExp(` bulletin (?:de |d |du mois de |du )?${MOIS_RE}(?: (\\d{4}))? (?:de |d |pour )(.+?) $`).exec(t)
    if (c) {
      const premier = !moisDuMot(c[1].split(' ')[0])
      const agent = premier ? c[1] : c[3]
      const mm = moisDuMot(premier ? c[2] : c[1])!
      const y = (premier ? c[3] : c[2]) ? Number(premier ? c[3] : c[2]) : (mm > mo ? an - 1 : an)
      if (agent && !/^\d{4}$/.test(agent)) return P(377, { agent, annee: y, mois: mm })
    }
  }
  // 378 : deux sociétés.
  if (a(378)) {
    const c = / compare (?:les societes |la societe )?(.+?) (?:et|avec|a) (?:la societe )?(.+?)(?: ce mois| en .+)? $/.exec(t)
    if (c && societe(c[1]) && societe(c[2]) && societe(c[1]) !== societe(c[2])) return P(378, { texte: societe(c[1]), libelle: societe(c[2]), ...moisDe() })
  }
  // 384 : le remplaçant demandé.
  if (a(384)) {
    const c = / (?:il me faut|il nous faut|j ai besoin d|besoin d|demande|envoie une demande de|demander) (?:un |une )?remplacant(?: (?:pour|a la place de|de) (.+?))? $/.exec(t)
    if (c) return P(384, { agent: c[1] ? sans(c[1]) || undefined : undefined, date: lireJour(mots, jour, false).date ?? jour, texte: brut })
  }
  // 385 : répondre aux superviseurs.
  if (a(385)) {
    const c = /^(?:r[ée]ponds?|r[ée]pondre|reponds a)\s+(?:a|à|au superviseur|l)?\s*(.+?)\s*:\s*(.+)$/i.exec(brut)
    if (c) return P(385, { pour: c[1].replace(/^superviseur\s+/i, '').trim(), texte: c[2].trim() })
    if (/ (demandes (des |de mes )?superviseurs|reponds aux superviseurs|repondre aux superviseurs|demandes de remplacant) /.test(t)) return P(385)
  }
  // 386 : un certificat classé.
  if (a(386)) {
    const c = / (?:depose|deposer|range|ranger|classe|classer|ajoute|j ai recu|recu) (?:le |un |son )?certificat(?: medical| de maladie)? (?:de |d |pour )(.+?)(?: (?:du|de|entre|mn) .*)? $/.exec(t)
      ?? (intervalle ? / certificat (?:medical )?(?:de |d )(.+?) (?:du|de|entre) /.exec(t) : null)
    if (c) return P(386, { agent: c[1], du: intervalle?.du, au: intervalle?.au })
  }
  // 335 : un nombre de jours de maladie.
  if (a(335)) {
    const c = / malades? (?:depuis )?plus de (\d+) jours? /.exec(t)
    if (c) return P(335, { nombre: Number(c[1]) })
  }
  // 356 : le planning de la semaine prochaine.
  if (a(356) && / (planning (de (la )?)?semaine( prochaine)?|qui travaille (la )?semaine prochaine|planning semaine prochaine) /.test(t)) {
    const p = periodeNommee('semaine prochaine', jour)!
    const site = siteNomme() ?? (/ (?:a|au|sur|pour|de) (.+?) $/.exec(t.replace(/ (de )?(la )?semaine prochaine/, ''))?.[1])
    return P(356, { site: site && !/^(la|le|ce|cette)( |$)/.test(site) && !/semaine|planning/.test(site) ? site : undefined, du: p.du, au: p.au })
  }
  // 359 : les fériés d'une année.
  if (a(359) && / (feries?|jours feries|fetes) / .test(t) && / (l an prochain|annee prochaine|prochaine annee|20\d\d|de l annee|cette annee) /.test(t)) return P(359, { annee: anneeDe() })
  // 344 : le dossier de l'agent.
  if (a(344)) {
    const c = / dossier (?:complet )?(?:de |d |du personnel de |pour )(.+?)(?: en pdf| pdf)? $/.exec(t)
    if (c && !/^(marche|site|la societe) /.test(`${c[1]} `)) return P(344, { agent: c[1] })
  }
  // 368 : l'écart entre deux dates.
  if (a(368) && intervalle && / (combien de jours|nombre de jours|ecart|difference|jours entre|jours separent) /.test(t)) return P(368, { du: intervalle.du, au: intervalle.au })
  // 367 : les jours ouvrables d'un mois.
  if (a(367) && (/ jours (ouvrables|ouvres) /.test(t) || new RegExp(` combien de jours (de travail|travailles|ouvrables) (en|dans|pour|au mois de|sur|de) (le mois de )?${MOIS_RE}`).test(t))) return P(367, moisDe(true))
  // 366 : le droit du travail.
  if (a(366) && / (preavis|code du travail|droit du travail|la loi|legal|legale|legalement|licenciement|maternite|paternite|periode d essai|duree legale|indemnite) /.test(t)) {
    const d = droitTravail(t)
    if (d) return P(366, { texte: d })
  }
  // 364 : le quiz.
  if (a(364)) {
    const q = /^ quiz(?: (suivant|(\d+)))? /.exec(t)
    if (q || / (teste moi|test pour (les )?nouveaux|questions pour apprendre) /.test(t)) return P(364, { nombre: q?.[2] ? Number(q[2]) : q?.[1] ? -1 : undefined })
  }

  /* ── Les listes et les comptes ── */
  const liste: [number, RegExp, Omit<Plus3, 'genre' | 'n'>?][] = [
    [337, / (remplacants? .*(deux|2) (sites|endroits)|remplacant sur deux) /, moisDe()],
    [331, / ((agents? )?(pointes? )?sur (deux|2) sites( le meme jour)?|(deux|2) sites le meme jour|deux sites) /, moisDe()],
    [332, / ((pointes?|cases?|pointages?) apres (la |sa |leur )?sortie|apres la sortie) /],
    [333, / ((pointes?|cases?|pointages?) avant (l |son |leur )?(embauche|entree)|avant l embauche) /],
    [334, / (conges? (au dela|qui depasse|qui depassent|plus grands?|superieurs?) (du |le |de leur |de son |au )?solde|depasse (son |leur |le )?solde|au dela du solde) /],
    [335, / (malades? (depuis )?longtemps|en m depuis|longue maladie|arrets? (maladie )?longs?|malades longtemps) /],
    [336, / (absences? autour des feries|absents? (la )?veille (d un |des |du )?feries?|absents? (le )?lendemain (d un |des |du )?feries?|font le pont) /, { annee: anneeDe() }],
    [338, / (avances? .*(plus grandes?|depasse|depassent|superieures?|plus que) .*net|avances? trop (grandes|grosses)) /, moisDe()],
    [339, / ((pointes?|presents?) (mais )?sans (ligne de )?paie|sans ligne de paie|travaille sans paie|sans paie) /, moisDe()],
    [340, / (total du virement|total de l ordre de virement|verifie (le total du )?virement|controle du total du virement) /, moisDe()],
    [341, / (especes sans recu|payes? en especes sans recu|recus d especes (non |pas )?imprimes|sans recu d especes) /, moisDe()],
    [342, / (prepare|imprime|sors|preparer|imprimer) (les )?recus (d )?(especes|espece|cash) /, moisDe()],
    [343, / (payes? sans bulletin|sans bulletin) /, moisDe()],
    [347, / (tenues? (non |pas )?rendues?|(n a|n ont) pas rendu (sa |leur |la |les )?tenues?|pas rendu (sa |leur )?tenue|habits? (non |pas )?rendus?) /],
    [348, / (demandes? de materiel|materiel demande|tenues? demandees?|demandes? de tenues?) /, moisDe()],
    [349, / (demandes? a trancher|trancher les demandes|decider les demandes|demandes? a decider) /],
    [352, / fiches? (renvoyees?|retournees?)( pas corrigees?| non corrigees?)? /],
    [353, / (heures? (moyennes? )?d envoi|a quelle heure .*envoie|heure des fiches) /],
    [354, / (pointages? loin|fiches? (faites )?loin|loin du site) /, periode ?? periodeNommee('cette semaine', jour) ?? {}],
    [355, / (hors ligne|sans reseau|fiches? arrivees? (en )?retard|arrivees? plusieurs heures apres) /],
    [357, / (automatisations? a revoir|automatises? (pas |non )?verifies?|automatisation .*verifi) /],
    [363, / ((equilibre|equilibrer|reequilibre|reequilibrer) (les )?sites|sites en manque et en trop) /],
    [369, / (mode fin de mois|questions de cloture) /],
    [370, / (ou en est la cloture|avancement de la cloture|cloture en pourcentage|pourcentage de (la )?cloture|etat de la cloture) /, moisDe()],
    [371, / (societe (est )?la plus avancee|cloture comparee|compare (la )?cloture|classement de la cloture) /, moisDe()],
    [372, / (tableau des validations|qui a valide|validations du mois) /, moisDe()],
    [373, / (anciens mois|mois passes (encore )?ouverts|mois (encore )?ouverts|mois (pas|non) clotures) /],
    [374, / (reouvertures?|rouvert|rouvrir|reouvert|reouvrir) /],
    [379, / (masse salariale (du |de |pour )?(le )?mois prochain|estimation (de la )?(masse salariale|paie)|paie du mois prochain) /],
    [380, / (agents? (payes? )?(a l heure|a la journee|au jour)|modes? de paie|mode de paiement des agents) /, { quoi: / a l heure /.test(t) ? 'heure' : / (a la journee|au jour) /.test(t) ? 'jour' : 'tous' }],
    [382, / (dettes? .*(partent|part|depart|departs|sortie|sortent|quittent)|(partent|depart|departs) .*dettes?) /],
    [381, / (dettes ouvertes|dettes en cours|qui doit (combien|de l argent)|liste des dettes|dettes des agents|^ dettes $) /],
    [383, / qui manque (a|sur|dans|au) (mon|mes) sites? /],
    [387, / bilan (de l annee|annuel|de fin d annee|20\d\d) /, { annee: anneeDe() }],
    [388, / (mois record|quel mois (a eu |a |avec )?(le )?(plus|moins) d absences|mois (avec )?le plus d absences|mois le plus calme) /, { annee: anneeDe() }],
    [389, / (sites? stables?|sites? sans (aucun )?depart) /],
    [390, / (avant de partir|reste a faire avant|je peux partir|ce qui reste a faire) /],
  ]
  for (const [n, re, x] of liste) {
    if (!a(n) || !re.test(t)) continue
    // « remplacements sans reçu » reste à l'idée 156, « comment rouvrir » au tutoriel.
    if (n === 374 && / comment /.test(t)) continue
    if (n === 331 && / compare /.test(t)) continue
    return P(n, x ?? {})
  }
  return null
}

/** Exemples (suggestions) des idées 331 à 390. */
export const EXEMPLES_IDEES3: [number, string][] = [
  [331, 'Pointés sur deux sites'], [332, 'Pointés après la sortie'], [333, 'Pointés avant l’embauche'], [334, 'Congés au-delà du solde'],
  [335, 'Malades depuis longtemps'], [336, 'Absences autour des fériés'], [337, 'Remplaçants sur deux sites'], [338, 'Avances plus grandes que le net'],
  [339, 'Pointés sans paie'], [340, 'Total du virement'], [341, 'Espèces sans reçu'], [342, 'Prépare les reçus d’espèces de décembre'],
  [343, 'Payés sans bulletin'], [344, 'Dossier de …'], [345, 'Prépare un avertissement d’absence pour …'], [346, 'Prépare la sortie de … au 31'],
  [347, 'Qui n’a pas rendu sa tenue ?'], [348, 'Demandes de matériel'], [349, 'Demandes à trancher'], [350, 'Avis sur la demande de …'],
  [351, 'Renvoie la fiche de … d’hier'], [352, 'Fiches renvoyées'], [353, 'Heure d’envoi des fiches'], [354, 'Pointages loin du site'],
  [355, 'Fiches arrivées en retard'], [356, 'Planning de la semaine prochaine à …'], [357, 'Automatisations à revoir'], [358, 'Arrête l’automatisation de …'],
  [359, 'Quels sont les jours fériés l’an prochain ?'], [360, 'Ajoute un agent'], [361, 'Ajoute le téléphone de … 06…'], [362, 'Corrige le nom de … en …'],
  [363, 'Équilibre les sites'], [364, 'Quiz'], [365, 'Résumé pour le superviseur …'], [366, 'Quel est le préavis ?'], [367, 'Combien de jours de travail en février ?'],
  [368, 'Combien de jours entre le 3 et le 28 ?'], [369, 'Mode fin de mois'], [370, 'Où en est la clôture ?'], [371, 'Quelle société est la plus avancée ?'],
  [372, 'Tableau des validations'], [373, 'Anciens mois ouverts'], [374, 'Réouvertures'], [375, 'Quel modèle parle du tabac ?'],
  [376, 'Avertissement d’absence en deux langues'], [377, 'Montre le bulletin de novembre de …'], [378, 'Compare … et …'], [379, 'Masse salariale du mois prochain'],
  [380, 'Agents à l’heure'], [381, 'Dettes ouvertes'], [382, 'Dettes et départs'], [385, 'Demandes des superviseurs'], [386, 'Dépose le certificat de … du 2 au 10'],
  [387, 'Bilan de l’année'], [388, 'Mois record'], [389, 'Sites stables'], [390, 'Ce qui reste à faire avant de partir'],
]
