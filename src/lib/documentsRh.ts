import type { ChampContrat, ModeleContrat } from './contratsModeles'
import { societeDe } from './societes'

/**
 * LES DOCUMENTS RH — ceux qu'on demande au bureau toute l'année.
 *
 * Une démission à faire signer, un reçu pour solde de tout compte, une
 * déclaration C.N.S.S. Rien de compliqué à écrire, mais il faut que ce
 * soit la bonne formule, avec les bonnes mentions, et que le nom ne soit
 * pas tapé de travers.
 *
 * CE SONT LES MÊMES MODÈLES QUE LES CONTRATS. Même structure
 * (« ModeleContrat »), mêmes jetons « {{nom}} », même rendu à l'écran et
 * au PDF (« ContratDocument »), même préremplissage depuis la fiche de
 * l'employé, même barre d'impression. Un document RH n'est qu'un contrat
 * plus court — il n'y avait aucune raison d'inventer un second système
 * d'impression.
 *
 * ILS VIVENT DANS LE LOGICIEL, PAS EN BASE. On les relit, on les
 * corrige et on les déploie avec le reste. Un texte signé au nom d'une
 * société ne doit pas pouvoir changer sans que personne ne le voie.
 *
 * Les textes ci-dessous sont ceux des documents fournis par le groupe,
 * repris mot pour mot ; seules les parties à remplir sont devenues des
 * champs.
 */

const NOM: ChampContrat = { id: 'nom', label: 'Nom et prénom', type: 'texte', depuis: 'nom_prenom' }
const CIN: ChampContrat = { id: 'cin', label: 'N° C.I.N.', type: 'texte', depuis: 'cin' }
const ADRESSE: ChampContrat = { id: 'adresse', label: 'Domicile', type: 'long', depuis: 'adresse' }
const FONCTION: ChampContrat = { id: 'fonction', label: 'Qualité / fonction', type: 'texte' }
const FAIT_A: ChampContrat = { id: 'fait_a', label: 'Fait à', type: 'texte', depuis: 'ville' }
const FAIT_LE: ChampContrat = { id: 'fait_le', label: 'Le', type: 'date' }

export interface DocumentRh {
  /** La clé interne : elle ne change jamais. */
  cle: string
  libelle: string
  /** À quoi il sert, en une ligne — c'est ce qu'on lit dans la liste. */
  aQuoi: string
  langue: 'fr' | 'ar'
  /** Le modèle, bâti pour une société : son nom et ses mentions légales. */
  modele: (societe: string) => ModeleContrat
}

/** Ce que la société apporte au document, quand on le sait d'elle. */
function mentions(nomSociete: string) {
  const s = societeDe(nomSociete)
  return {
    raison: s?.raisonSociale ?? nomSociete,
    siege: s?.siege ?? '',
    siegeAr: s?.siegeAr ?? s?.siege ?? '',
    patente: s?.patente ?? '',
  }
}

export const DOCUMENTS_RH: DocumentRh[] = [
  // ──────────────────────────────────────────────────────────────────
  //  طلب استقالة — la démission, écrite par l'agent
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'demission',
    libelle: 'Demande de démission — طلب استقالة',
    aQuoi: 'La lettre que l’agent signe pour quitter son poste de son plein gré.',
    langue: 'ar',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'طلب استقالة',
        langue: 'ar',
        champs: [NOM, CIN, FONCTION, FAIT_A, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: 'السيد/ة : {{nom}}' },
          { type: 'para', texte: 'رقم البطاقة الوطنية : {{cin}}' },
          { type: 'para', texte: 'الصفة : {{fonction}}' },
          { type: 'espace' },
          { type: 'para', texte: `طلب إلى مدير ${m.raison}` },
          { type: 'espace' },
          { type: 'section', texte: 'الموضوع : طلب استقالة' },
          { type: 'espace' },
          {
            type: 'para',
            texte:
              'يؤسفني إبلاغ سيادتكم بأنني أتقدم باستقالتي وسأترك العمل. أود أن أوضح أن قراري بالاستقالة جاء بإرادتي الكاملة وبالاقتناع التام، وذلك لأسباب شخصية وموضوعية تتعلق بظروفي الخاصة.',
          },
          {
            type: 'para',
            texte: 'أرجو من سيادتكم قبول استقالتي مع خالص التقدير لتفهمكم للموقف.',
          },
          { type: 'para', texte: 'وفي انتظار ذلك تفضلوا بقبول تحياتي الخاصة.' },
          { type: 'para', texte: 'والسلام.' },
          { type: 'espace' },
          { type: 'para', texte: 'حرر في {{fait_a}} بتاريخ {{fait_le}}' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  Le reçu pour solde de tout compte — article 75 du Code du travail
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'solde_tout_compte',
    libelle: 'Reçu pour solde de tout compte',
    aQuoi: 'Ce que l’agent signe en recevant son dernier règlement et son certificat de travail.',
    langue: 'fr',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'RECU POUR SOLDE DE TOUT COMPTE',
        langue: 'fr',
        champs: [
          NOM, CIN, ADRESSE,
          { id: 'montant', label: 'Somme reçue (DH)', type: 'texte' },
          {
            id: 'paiement', label: 'Payée par', type: 'texte',
            aide: 'Virement, Versement, Espèces…',
          },
          { id: 'siege', label: 'Siège de la société', type: 'long' },
          { id: 'patente', label: 'N° de patente', type: 'texte' },
          FAIT_LE,
        ],
        // Ce que la société apporte d'elle-même. Vide, le champ sort en
        // pointillés et se complète à la main : mieux qu'une adresse
        // inventée sur une pièce que l'agent signe.
        defauts: { siege: m.siege, patente: m.patente },
        gauche: '',
        droite: 'Signature',
        blocs: [
          {
            type: 'para',
            texte: `Reconnais avoir reçu de ${m.raison} sise à {{siege}}.`,
          },
          { type: 'para', texte: 'N° Patente : {{patente}}' },
          { type: 'espace' },
          { type: 'para', texte: 'Mon certificat de travail, et' },
          {
            type: 'para',
            texte:
              'Pour SOLDE DE TOUT COMPTE, la somme de {{montant}} DH payée par {{paiement}}.',
          },
          { type: 'espace' },
          {
            type: 'para',
            texte:
              'En paiement des salaires, accessoires de salaires, remboursements de frais et toutes indemnités, quels qu’en soient la nature ou le montant, qui m’étaient dus au titre de l’exécution et de la cessation de mon contrat de travail.',
          },
          { type: 'espace' },
          {
            type: 'para',
            texte:
              'Je déclare connaître les dispositions de l’article 75 du Code du travail, qui me confère le droit de dénoncer ce reçu pour solde de tout compte dans un délai maximum de 60 jours à partir de la date de signature du présent.',
          },
          {
            type: 'para',
            texte: 'Le présent reçu a été établi en deux exemplaires, dont un m’a été remis.',
          },
          { type: 'espace' },
          { type: 'para', texte: 'FAIT LE {{fait_le}}' },
          { type: 'espace' },
          {
            type: 'para',
            texte: 'Je soussigné(e) {{nom}}                  C.I.N n° {{cin}}',
          },
          { type: 'para', texte: 'Demeurant {{adresse}}.' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  إقرار بعدم الرغبة في التصريح لدى الصندوق الوطني للضمان الاجتماعي
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'cnss_refus_declaration',
    libelle: 'Refus de déclaration C.N.S.S. — إقرار بعدم الرغبة في التصريح',
    aQuoi: 'La déclaration par laquelle l’agent dit ne pas vouloir être déclaré à la C.N.S.S.',
    langue: 'ar',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'إقرار بعدم الرغبة في التصريح لدى الصندوق الوطني للضمان الاجتماعي (CNSS)',
        langue: 'ar',
        champs: [NOM, CIN, FAIT_A, FAIT_LE],
        gauche: '',
        droite: 'إمضاء المعني(ة) بالأمر',
        blocs: [
          { type: 'para', texte: 'أنا الموقع(ة) أسفله :' },
          { type: 'para', texte: 'السيد(ة) : {{nom}}' },
          { type: 'para', texte: 'الحامل(ة) لبطاقة التعريف الوطنية رقم : {{cin}}' },
          { type: 'para', texte: `العامل(ة) لدى ${m.raison}` },
          { type: 'espace' },
          {
            type: 'para',
            texte:
              'أصرح بأنني لا أرغب في التصريح بي لدى الصندوق الوطني للضمان الاجتماعي (CNSS)، وأن هذا الموقف صادر عني بإرادتي الشخصية.',
          },
          {
            type: 'para',
            texte:
              'وأؤكد أن هذا الطلب صدر عني دون إكراه أو ضغط، وأنني أتحمل مسؤولية التصريحات والطلبات الصادرة عني في حدود ما يسمح به القانون.',
          },
          { type: 'para', texte: 'حرر هذا الإقرار بناءً على طلبي للإدلاء به عند الاقتضاء.' },
          { type: 'espace' },
          { type: 'para', texte: 'حرر بـ : {{fait_a}}' },
          { type: 'para', texte: 'بتاريخ : {{fait_le}}' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام — l'engagement qui accompagne le refus de déclaration
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'cnss_engagement',
    libelle: 'Engagement C.N.S.S. — التزام',
    aQuoi: 'L’engagement de ne rien réclamer, qui accompagne le refus de déclaration.',
    langue: 'ar',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'التزام',
        langue: 'ar',
        champs: [
          NOM, CIN, FONCTION,
          {
            id: 'motif', label: 'Motif personnel', type: 'long',
            aide: 'Par exemple : مصرح بي في التأمين العسكري',
          },
          FAIT_LE,
        ],
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: 'أنا الموقع(ة) أسفله :' },
          { type: 'para', texte: 'الاسم الكامل : {{nom}}' },
          { type: 'para', texte: 'الحامل(ة) لبطاقة التعريف الوطنية رقم : {{cin}}' },
          { type: 'para', texte: '{{fonction}}' },
          { type: 'espace' },
          {
            type: 'para',
            texte:
              `أصرح بشرفي وأنا في كامل قواي العقلية والجسدية بأنني لا أرغب في التصريح بي من طرف ${m.raison} في الصندوق الوطني للضمان الاجتماعي وذلك لأسباب شخصية ({{motif}}).`,
          },
          {
            type: 'para',
            texte: 'وفي حالة مغادرتي للعمل ألتزم بأن لا أطالب الشركة بأي تعويض.',
          },
          {
            type: 'para',
            texte: 'وأنا أتحمل مسؤوليتي في حالة وقوع حدث مادي أو معنوي في العمل.',
          },
          { type: 'para', texte: 'وبهذا أشهد بتوقيعي أسفله.' },
          { type: 'espace' },
          { type: 'para', texte: 'حرر بتاريخ {{fait_le}}' },
        ],
      }
    },
  },
]

/** Le modèle d'une clé. Inconnue : null. */
export function documentRhDe(cle: string): DocumentRh | null {
  return DOCUMENTS_RH.find((d) => d.cle === cle) ?? null
}
