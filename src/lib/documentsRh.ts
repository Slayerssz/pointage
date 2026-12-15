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
const MONTANT: ChampContrat = { id: 'montant', label: 'Montant (DH)', type: 'texte' }

export interface DocumentRh {
  /** La clé interne : elle ne change jamais. */
  cle: string
  libelle: string
  /** À quoi il sert, en une ligne — c'est ce qu'on lit dans la liste. */
  aQuoi: string
  langue: 'fr' | 'ar'
  /** Le modèle, bâti pour une société : son nom et ses mentions légales. */
  modele: (societe: string) => ModeleContrat
  /**
   * LE DOSSIER OÙ IL SE RANGE. Trente documents dans une seule liste,
   * on ne trouve plus rien : « avertissement », « engagement » et
   * « inspection du travail » ne se cherchent pas au même moment.
   * L'administrateur peut le changer depuis l'écran — c'est alors la
   * base qui fait foi, et ceci n'est plus que le rangement d'origine.
   */
  dossier?: string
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

  // ──────────────────────────────────────────────────────────────────
  //  مكان/ الزمان))
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avis_vehicules',
    libelle: "Avis aux conducteurs — إشعار سائقي السيارات",
    aQuoi: "Rappelle aux conducteurs leur responsabilité sur les véhicules de la société.",
    langue: 'ar',
    dossier: "Avis et notes de service",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "مكان/ الزمان))",
        langue: 'ar',
        champs: [FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إشعار` },
          { type: 'para', texte: `تحية طيبة` },
          { type: 'para', texte: `نحن الموقعين أسفله شركة ${m.raison}` },
          { type: 'para', texte: `ندعو جميع سائقي السيارات الخاصة بالشركة الى الالتزام وتحمل المسؤولية القانونية الكاملة عن أي حادث يقع أثناء استخدام السيارة بما في ذلك أضرار مادية أو خسائر أو مخالفات.` },
          { type: 'para', texte: `كما هو مذكور في الالتزام الخاص بتحمل مسؤولية السيارة.` },
          { type: 'para', texte: `وإعفاء الشركة من كافة المسؤوليات الناتجة عن الحوادث والمخالفات.` },
          { type: 'para', texte: `والسلام` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  ا
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'comite_hygiene',
    libelle: "Comité de sécurité et d’hygiène — لجنة السلامة وحفظ الصحة",
    aQuoi: "La déclaration au délégué régional du travail quand on crée le comité.",
    langue: 'ar',
    dossier: "Inspection du travail",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "ا",
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إشعار بإحداث لجنة السلامة وحفظ الصحة` },
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل بطنجة،` },
          { type: 'para', texte: `الموضوع إشعار بإحداث لجنة السلامة وحفظ الصحة` },
          { type: 'para', texte: `سلام تام بوجود مولانا الإمام،` },
          { type: 'para', texte: `يشرفني أن أخبركم أنه تطبيقا لمقتضيات مدونة الشغل، ولاسيما المواد المتعلقة بإحداث لجنة السلامة وحفظ الصحة بالمقاولات التي تشغل خمسين (50) أجيرا فأكثر، فقد قامت شركتنا بإحداث لجنة السلامة وحفظ الصحة.` },
          { type: 'para', texte: `وفي هذا الإطار، تم عقد اجتماع بتاريخ ………… بمقر الشركة الكائن بـ بتجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة، أسفر عن تشكيل لجنة السلامة وحفظ الصحة وفق المقتضيات القانونية الجاري بها العمل.` },
          { type: 'para', texte: `وتتكون اللجنة من رئيس أي المشغل و منذوبي الاجراء و طبيب الشغل` },
          { type: 'para', texte: `وستتولى اللجنة ممارسة الاختصاصات المنصوص عليها قانونا، لاسيما ما يتعلق بالكشف عن المخاطر المهنية، وتتبع ظروف العمل، واقتراح تدابير الوقاية، والبحث في أسباب حوادث الشغل.` },
          { type: 'para', texte: `نوافيكم بهذا الإشعار قصد الإخبار، مع استعدادنا لمد مصالحكم بكل الوثائق أو المعطيات الإضافية عند الطلب.` },
          { type: 'para', texte: `وتفضلوا، سيدي المدير، بقبول فائق عبارات التقدير والاحترام.` },
          { type: 'para', texte: `الإمضاء.` },
          { type: 'para', texte: `التاريخ {{fait_le}}` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  اشهاد بالتوصل
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'attestation_reception',
    libelle: "Attestation de réception — اشهاد بالتوصل",
    aQuoi: "Ce que l’agent signe en reconnaissant avoir reçu une somme.",
    langue: 'ar',
    dossier: "Attestations",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "اشهاد بالتوصل",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE, MONTANT],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `أنا الموقع أسفله:` },
          { type: 'para', texte: `السيد/ة : {{nom}} الحاملة لبطاقة التعريف الوطنية : {{cin}}` },
          { type: 'para', texte: `بموجب هذه الوثيقة وبكافة الضمانات الفعلية والقانونية أشهد على نفسي وأصرح وأنا بكامل قواي` },
          { type: 'para', texte: `العقلية والجسدية بأنني قد توصلت من شركة ${m.raison} الكائن مقرها` },
          { type: 'para', texte: `بتجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 شارع الرباط طنجة. بمبلغ {{montant}} درهم.` },
          { type: 'para', texte: `عبارة عن جميع مستحقاتي وليس لدي أي متابعة قانونية او مادية اتجاه الشركة.` },
          { type: 'para', texte: `اشهاد بتوصل تام وصحيح متحملا بذلك كافة المسؤوليات القانونية الناتجة عنه.` },
          { type: 'para', texte: `حرر بتاريخ {{fait_le}}` },
          { type: 'para', texte: `توقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  اشهاد
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'attestation',
    libelle: "Attestation — اشهاد",
    aQuoi: "L’attestation générale que la société délivre à un agent.",
    langue: 'ar',
    dossier: "Attestations",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "اشهاد",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `نحن الموقعين اسفله` },
          { type: 'para', texte: `شركة ${m.raison} الكائن مقرها الكائن بتجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة.` },
          { type: 'para', texte: `نقر على أن السيد/ة : {{nom}} الحامل لبطاقة التعريف الوطنية رقم …………` },
          { type: 'para', texte: `بصفته )حارس أمن خاص(.` },
          { type: 'para', texte: `تعرض لحادث بتاريخ………… وذلك خارج مكان العمل وخارج إطار العمل.` },
          { type: 'para', texte: `وبالتالي فإن الشركة غير مسؤولة عن هذا الحادث ولا يمكن اعتباره حادث شغل.` },
          { type: 'para', texte: `وقد حررت هذه الشهادة بناءً على طلب المعني بالأمر، للإدلاء بها لدى الجهات المختصة عند الحاجة.` },
          { type: 'para', texte: `توقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  طنجة في
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'reconnaissance_dette',
    libelle: "Reconnaissance de dette — اعتراف بدين",
    aQuoi: "La dette que l’agent reconnaît, à retenir sur sa paie.",
    langue: 'ar',
    dossier: "Dettes et avances",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "طنجة في",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE, MONTANT],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `اعتراف بدين` },
          { type: 'para', texte: `أنا الموقع اسفله.` },
          { type: 'para', texte: `السيد` },
          { type: 'para', texte: `رقم البطاقة التعريف الوطنية` },
          { type: 'para', texte: `الساكن` },
          { type: 'para', texte: `أقر أنني اقترضت من شركة ${m.raison} مبلغ ………… درهم مع تسديدها على شكل دفعات………… درهم كل شهر ابتداءا من شهر` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  إقرار واعتراف بدين
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'reconnaissance_dette_2',
    libelle: "Reconnaissance et déclaration de dette — إقرار واعتراف بدين",
    aQuoi: "La version longue, avec les modalités de remboursement.",
    langue: 'ar',
    dossier: "Dettes et avances",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "إقرار واعتراف بدين",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE, MONTANT],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `الحمد لله وحده` },
          { type: 'para', texte: `بتاريخ ………… بمدينة طنجة.` },
          { type: 'para', texte: `أنا الموقع أسفله السيد/ة : {{nom}} المغربي الراشد الحامل لبطاقة التعريف الوطنية عدد: ………… عنوانه زنقة المعدنوس رقم 46 طنجة.` },
          { type: 'para', texte: `أقر وأعترف، وانا في كامل قواي العقلية وبإرادتي الحرة، بأني مدين للسيد: عمر بنسلامة السواني رقم بطاقته الوطنية عدد: K210738 المغربي الراشد عنوانه حي المجاهدين تجزئة الفتح رقم 11 طنجة. بمبلغ مالي قدره:` },
          { type: 'para', texte: `بالأرقام ………… درهم بالحروف) ………… درهم (.` },
          { type: 'para', texte: `وأتعهد بأداء هذا المبلغ للدائن في أجل أقصاه …………وفق الجدول التالي:` },
          { type: 'para', texte: `القسط :1 ………… درهم بتاريخ` },
          { type: 'para', texte: `القسط :2 ………… درهم بتاريخ` },
          { type: 'para', texte: `القسط :3 ………… درهم بتاريخ` },
          { type: 'para', texte: `القسط :4 ………… درهم بتاريخ` },
          { type: 'para', texte: `القسط :5 ………… درهم بتاريخ` },
          { type: 'para', texte: `وأقر بأن هذا الدين ثابت في ذمتي، ومستحق الأداء وفق الشروط المذكورة أعلاه، وأنني ألتزم بأدائه كاملا دون أي تحفظ، وفي حالة امتناعي أو تأخير عن الوفاء، يحق للدائن اللجوء إلى الجهات القضائية المختصة للمطالبة بحقه واتخاذ جميع الإجراءات القانونية اللازمة.` },
          { type: 'para', texte: `إمضاء المدين: إمضاء الدائن:` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  الالتزام
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'engagement',
    libelle: "Engagement — الالتزام",
    aQuoi: "L’engagement général que l’agent signe envers la société.",
    langue: 'ar',
    dossier: "Engagements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "الالتزام",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `الى إدارة شركة ${m.raison}` },
          { type: 'para', texte: `أنا الموقع أسفلهالاسم الكامل …………رقم البطاقة التعريف الوطنية : {{cin}}` },
          { type: 'para', texte: `أتعهد بالالتزام بما يلي:` },
          { type: 'para', texte: `احترام أوقات العمل المحددة.` },
          { type: 'para', texte: `عدم مغادرة مقر العمل إلا بعد الحصول على إذن مسبق من المسؤول المباشر.` },
          { type: 'para', texte: `الالتزام بكافة القوانين والإجراءات المعتمدة.` },
          { type: 'para', texte: `التحلي بالانضباط والمسؤولية في أداء المهام الموكلة إليّ.` },
          { type: 'para', texte: `كما أقر بأنني على علم تام بأن أي إخلال بهذه الالتزامات قد يعرضني للإجراءات التأديبية المعمول بها.` },
          { type: 'para', texte: `حرر بتاريخ {{fait_le}}` },
          { type: 'para', texte: `الإمضاء.` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'engagement_conges',
    libelle: "Engagement — congés annuels — التزام العطل السنوية",
    aQuoi: "Ce que l’agent signe au sujet de ses congés payés.",
    langue: 'ar',
    dossier: "Engagements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "التزام",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `انا الموقع اسفله.` },
          { type: 'para', texte: `السيد` },
          { type: 'para', texte: `رقم البطاقة التعريف الوطنية` },
          { type: 'para', texte: `الساكن` },
          { type: 'para', texte: `أصرح بشرفي وأنا في كامل قواي العقلية بأنني استفدت من عطلتي السنوية طيلة مدة عملي في شركة ${m.raison}` },
          { type: 'para', texte: `طنجة في {{fait_le}}` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  تصريح بالشرف
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'engagement_arret',
    libelle: "Déclaration sur l’honneur — arrêt de travail — تصريح بالتوقف عن العمل",
    aQuoi: "La déclaration de l’agent qui cesse le travail.",
    langue: 'ar',
    dossier: "Engagements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "تصريح بالشرف",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `أنا الموقع أسفله:` },
          { type: 'para', texte: `السيد: …………، مغربي، كامل الاهلية والحامل لبطاقة التعريف الوطنية رقم : ………… والساكن …………………………..` },
          { type: 'para', texte: `رقم التسجيل في الضمان الاجتماعي:` },
          { type: 'para', texte: `بمقتضى توقيعي على هذه الوثيقة وتحت كافة الضمانات الفعلية والقانونية أشهد على نفسي وأصرح وأنا بكامل قواي العقلية و الجسدية بأني كنت أعمل لدى شركة .. ………… وتوقفت عن ممارسة مهامي داخل الشركة بتاريخ ………….` },
          { type: 'para', texte: `التزام تام و صحيح متحملة بذلك كافة المسؤوليات القانونية الناتجة عنه` },
          { type: 'para', texte: `حرر ……………` },
          { type: 'para', texte: `التوقيع:………..` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'engagement_cnss_conjoint',
    libelle: "Engagement — C.N.S.S. du conjoint — التزام التسجيل مع الزوج",
    aQuoi: "Pour l’agent déjà couvert par la C.N.S.S. de son conjoint.",
    langue: 'ar',
    dossier: "Engagements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "التزام",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `انا الموقعة اسفله` },
          { type: 'para', texte: `السيدة ; ………… الحاملة لبطاقة التعريف الوطنية رقم: …………` },
          { type: 'para', texte: `القاطنة: …………` },
          { type: 'para', texte: `اشتغل في شركة ${m.raison} الكائن مقرها …………` },
          { type: 'para', texte: `أصرح بشرفي وانا في كامل قواي العقلية في هذا الالتزام على انني مصرحة مع زوجي في الصندوق الوطني` },
          { type: 'para', texte: `للضمان الاجتماعي لذلك طلبت من شركة ${m.raison} بعدم التصريح بي في الضمان الاجتماعي.` },
          { type: 'para', texte: `كما انني التزم بتحمل المسؤولية في حالة وقوع حدث مادي او معنوي وقت العمل.` },
          { type: 'para', texte: `وليس لدي أي متابعة قانونية او مادية اتجاه الشركة.` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'engagement_un_mois',
    libelle: "Engagement — travail d’un mois — التزام عمل لمدة شهر",
    aQuoi: "L’engagement de travailler un mois, signé à l’embauche.",
    langue: 'ar',
    dossier: "Engagements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "التزام",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `أنا الموقع اسفله.` },
          { type: 'para', texte: `السيد/ة : {{nom}}` },
          { type: 'para', texte: `رقم البطاقة التعريف الوطنية : {{cin}}` },
          { type: 'para', texte: `الساكن : {{adresse}}` },
          { type: 'para', texte: `أعمل لصالح شركة ${m.raison} الكائن تجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 شارع الرباط طنجة.` },
          { type: 'para', texte: `أشتغل لمدة شهر كامل دون أخذ يوم راحة اسبوعية. ودالك بمحض ارادتي وبرغبة مني دون أي اكراه او اجبار من الشركة.` },
          { type: 'para', texte: `هذا ما ألتزم به وأعترف به وأنا عن حسن نية وفي كامل الوعي والإدراك.` },
          { type: 'para', texte: `طنجة في {{fait_le}}` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام وتصريح بالعمل
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'engagement_declaration_travail',
    libelle: "Engagement et déclaration de travail — التزام وتصريح بالعمل",
    aQuoi: "Ce que l’agent déclare sur sa situation au moment d’entrer.",
    langue: 'ar',
    dossier: "Engagements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "التزام وتصريح بالعمل",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `أنا الموقع أسفله :` },
          { type: 'para', texte: `السيد: ………………..، المزداد بتاريخ: …………… ………….، مغربي، كامل الأهلية والحامل لبطاقة التعريف الوطنية رقم : …………. والساكن…………….` },
          { type: 'para', texte: `بموجب هذه الوثيقة و بكافة الضمانات الفعلية والقانونية أشهد على نفسي وألتزم وأنا بكامل قواي العقلية والجسدية بأني أعمل ………… لدى شركة/محل :………… الكائن مقرها …………، وذلك لمدة تزيد عن ………… سنوات.` },
          { type: 'para', texte: `التزام بالعمل تام وصحيح متحملا بذلك كافة المسؤوليات القانونية الناتجة عنه.` },
          { type: 'para', texte: `حرر …………` },
          { type: 'para', texte: `إمضاء: …………` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التاريخ ......................
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avert_tabac',
    libelle: "Avertissement — tabac — إنذار التدخين",
    aQuoi: "L’avertissement écrit pour avoir fumé sur le poste.",
    langue: 'ar',
    dossier: "Avertissements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "التاريخ ......................",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إنذار` },
          { type: 'para', texte: `من إدارة شركة ${m.raison}` },
          { type: 'para', texte: `الى السيد/ة : {{nom}}` },
          { type: 'para', texte: `رقم بطاقة التعريف الوطنية : {{cin}}` },
          { type: 'para', texte: `حارس الأمن` },
          { type: 'para', texte: `الموضوع إنذار بسبب مخالفة تعليمات العمل (التدخين)` },
          { type: 'para', texte: `نود إحاطتكم علمًا بأنه لوحظ قيامكم بالتدخين داخل موقع العمل، وذلك بتاريخ …………، وهو ما يُعد مخالفة صريحة لتعليمات وأنظمة العمل المعمول بها، والتي تمنع التدخين داخل أماكن العمل لما يسببه من مخاطر صحية وأمنية.` },
          { type: 'para', texte: `وعليه، نوجه إليكم هذا الإنذار الرسمي، ونؤكد على ضرورة الالتزام التام بتعليمات المراقب وعدم تكرار مثل هذه المخالفة مستقبلاً، مع التنبيه إلى أن تكرارها قد يعرضكم لإجراءات تأديبية أشد وفقًا للوائح المعتمدة.` },
          { type: 'para', texte: `نأمل منكم التقيد بالتعليمات والحرص على أداء واجباتكم الوظيفية بالشكل المطلوب.` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  طنجة في .................
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avert_tenue',
    libelle: "Avertissement — tenue de travail — إنذار الزي الرسمي",
    aQuoi: "L’avertissement pour ne pas avoir porté la tenue.",
    langue: 'ar',
    dossier: "Avertissements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "طنجة في .................",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إنذار` },
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل بطنجة` },
          { type: 'para', texte: `من إدارة شركة: …………` },
          { type: 'para', texte: `الموضوع: عدم ارتداء الزي الرسمي للشركة` },
          { type: 'para', texte: `نخبرك سيدي المدير بخصوص الاجير السيد/ة : {{nom}} الحامل لبطاقة التعريف الوطنية رقم …………` },
          { type: 'para', texte: `بناءً على ما تم رفعه من شكوى ضده وهو عدم ارتداء الزي الرسمي للشركة والمتفق عليه في عقد العمل مما يسـبب إرباكًا وخللًا في سـير العمل، ويعتبر خرقًا للوائح وأنظمة الشركة بشكل عام.` },
          { type: 'para', texte: `كما هو مكتوب في الالتزام مذكور فيه في حالة عدم ارتداء ملابس العمل فإن هذا الفعل يشكل خطأ جسيم يترتب عنه التوقيف لمدة محددة أو الفصل.` },
          { type: 'para', texte: `لذلك نوجه له هذا الإنذار الذي يعتبر نهائيا. في حالة عدم ارتدائه بدلة العمل سنضطر إلى اتخاذ إجراءات القانونية في حقه.` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  من إدارة شركة ........................................
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'blame_premier',
    libelle: "Premier blâme — التوبيخ الأول",
    aQuoi: "Le premier blâme écrit, au titre de l’article 37 du Code du travail.",
    langue: 'ar',
    dossier: "Avertissements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "من إدارة شركة ........................................",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `التوبيخ` },
          { type: 'para', texte: `الى السيد/ة : {{nom}}` },
          { type: 'para', texte: `رقم البطاقة التعريف الوطنية : {{cin}}` },
          { type: 'para', texte: `الموضوع: توبيخ أول.` },
          { type: 'para', texte: `بـناء عـلى توجيـهات مديـر عام الشركة بشأن عدم التـزامك وإخلالك بالتزاماتك المهنية حيث ارتكبت:` },
          { type: 'para', texte: `- الغياب غير مبرر و ترك مكان العمل دون علم المسؤول` },
          { type: 'para', texte: `بالرغم من التنبيهات المتكررة ومع ذلك لم نجـد التجـاوب المطلوب منك، علـيه نوجه لك هـذا التوبيخ الأول الخـطي بمقتضى مدونة الشغل الساري المفعول ولا سيما الفصل 37 ومقتضيات النظام الداخلي للشركة` },
          { type: 'para', texte: `لذا، يتعين عليك مستقبلا التحلي بالجديـة والانضباط وروح المسؤولية والتـقيد اكـثر بالأنظمة واللوائح المعــمول بها في الشـركه حرصـا على مصـلحتـك ومصلـحة العـمل على حد سواء وحتـى لانضـطر الى إتـخاد إجــراءات آخـرى أشـد بحـقك قد تصـل الى إنهـاء خدمـاتك حسـب النـظام. كـما وعلــيك التـوقـيع على هـذا الاشـعار بما يفــيد العـلم والاستـلام.` },
          { type: 'para', texte: `حرر في {{fait_le}}` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  حرر بتاريخ.........................
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avert_absence',
    libelle: "Avertissement — absence sans autorisation — غياب دون إذن",
    aQuoi: "L’avertissement pour une absence non justifiée.",
    langue: 'ar',
    dossier: "Avertissements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "حرر بتاريخ.........................",
        langue: 'ar',
        champs: [NOM, CIN, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `الإنذار` },
          { type: 'para', texte: `السيد / السيد/ة : {{nom}}` },
          { type: 'para', texte: `.رقم بطاقة التعريف الوطنية` },
          { type: 'para', texte: `العنوان الشخصي` },
          { type: 'para', texte: `الموضوع: غياب عن العمل دون إذن` },
          { type: 'para', texte: `نحن الموقعين اسفله` },
          { type: 'para', texte: `شركة ${m.raison}` },
          { type: 'para', texte: `لقد تغيبت عن العمل لمدة ………. يوم بشكل متتالي دون تقديم أي إشعار وبلا إذن مسبق أو سبب مبرر لغيابك. وأننا حاولنا الاتصال بك عبر الهاتف لكنك لم تجب ونحن نعتبر هذا التصرف انتهاكاً لسياسة الشركة ويضر سير العمل بها.` },
          { type: 'para', texte: `وبناء على ما سبق فقد تم إصدار هذا الانذار وإرساله إليك ونتمنى تقديم تفسير خطي لأسباب غيابك. ونمهلك فترة …….. يوم من تاريخ الإصدار، وهو بمثابة إنذار وإنه في حال عدم الاستجابة سنضطر لاتخاذ عدة إجراءات تأديبية.` },
          { type: 'para', texte: `والسلام` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avert_abandon',
    libelle: "Abandon de poste sans autorisation — مغادرة مكان العمل دون إذن",
    aQuoi: "Ce que l’agent signe après avoir quitté son poste sans prévenir.",
    langue: 'ar',
    dossier: "Avertissements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "التزام",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `انا الموقع اسفله` },
          { type: 'para', texte: `السيد/ة : {{nom}} الحامل لبطاقة التعريف الوطنية رقم …………` },
          { type: 'para', texte: `اعمل لصالح شركة ${m.raison} الكائن بتجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 طريق الرباط طنجة.` },
          { type: 'para', texte: `الموضوع: مغادرة مكان العمل دون اذن` },
          { type: 'para', texte: `أصرح بشرفي وانا في كامل قواي العقلية انني اتحمل المسؤولية القانونية في حالة وقوع أي حادث خارج مكان وأوقات العمل.` },
          { type: 'para', texte: `حيث لن أقوم بمغادرة العمل الا في حالة الضرورة مع أخذ اذن من المسؤول المباشر.` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  إشعار ببدء تسوية الوضعية لمفتشية الشغل
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avis_regularisation',
    libelle: "Avis de régularisation — إشعار ببدء تسوية الوضعية",
    aQuoi: "L’avis adressé à l’inspection du travail quand on régularise une situation.",
    langue: 'ar',
    dossier: "Inspection du travail",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "إشعار ببدء تسوية الوضعية لمفتشية الشغل",
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إلى السيد/ة : {{nom}} مفتشة الشغل بطنجة` },
          { type: 'para', texte: `الموضوع: إشعار بتسوية الوضعية القانونية` },
          { type: 'para', texte: `سلام تام بوجود مولانا الإمام،` },
          { type: 'para', texte: `تبعا للملاحظات المسجلة في محضر الزيارة، يشرفنا أن نخبركم أننا شرعنا في تسوية جميع الملاحظات المتعلقة بتطبيق مقتضيات مدونة الشغل، وذلك على الشكل التالي:` },
          { type: 'para', texte: `•إحداث لجنة المقاولة` },
          { type: 'para', texte: `•إحداث لجنة السلامة وحفظ الصحة` },
          { type: 'para', texte: `•إعداد النظام الداخلي )سبق ايداعه بمفتشية الشغل 4 مرات(` },
          { type: 'para', texte: `•مباشرة إجراءات التعاقد مع طبيب الشغل` },
          { type: 'para', texte: `•تسوية وضعية التأمين عن حوادث الشغل` },
          { type: 'para', texte: `ونلتزم باستكمال جميع الإجراءات داخل الآجال القانوني.` },
          { type: 'para', texte: `وتفضلوا بقبول فائق الاحترام.` },
          { type: 'para', texte: `الإمضاء` },
          { type: 'para', texte: `بنسلامة السواني عمر مسير شركة` },
          { type: 'para', texte: `…………` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  إشعار بتأسيس لجنة المقاولة
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avis_comite_entreprise',
    libelle: "Avis — comité d’entreprise — إشعار بتأسيس لجنة المقاولة",
    aQuoi: "La déclaration de création du comité d’entreprise.",
    langue: 'ar',
    dossier: "Inspection du travail",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "إشعار بتأسيس لجنة المقاولة",
        langue: 'ar',
        champs: [NOM, ADRESSE, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `من:` },
          { type: 'para', texte: `اسم المقاولة…………` },
          { type: 'para', texte: `العنوان: بتجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة` },
          { type: 'para', texte: `رقم الانخراط بالصندوق الوطني للضمان الاجتماعي …………` },
          { type: 'para', texte: `إلى السيد المدير الجهوي للشغل بـ: (مكان)` },
          { type: 'para', texte: `الموضوع: إشعار بتأسيس لجنة المقاولة طبقًا لمدونة الشغل` },
          { type: 'para', texte: `سلام تام بوجود مولانا الإمام،` },
          { type: 'para', texte: `طبقًا لمقتضيات المواد المنظمة للجنة المقاولة ضمن مدونة الشغل، يشرفنا أن نخبركم أنه بتاريخ ………… تم عقد اجتماع بمقر شركتنا، أسفر عن تأسيس لجنة المقاولة بعد استيفاء الشروط القانونية المعمول بها.` },
          { type: 'para', texte: `وقد تم تشكيل اللجنة على النحو التالي:` },
          { type: 'para', texte: `المشغل: …………` },
          { type: 'para', texte: `ممثلو الأجراء (المنتخبون): السيد/ة : {{nom}} و…………` },
          { type: 'para', texte: `الكاتب …………` },
          { type: 'para', texte: `وتجدر الإشارة إلى أن هذه اللجنة أُحدثت داخل مقاولتنا التي يفوق عدد أجرائها خمسين (50) أجيرًا، وذلك امتثالًا للمقتضيات القانونية الجاري بها العمل.` },
          { type: 'para', texte: `وإذ نوافيكم بهذا الإشعار قصد الإخبار واتخاذ المتعين، تقبلوا، السيد المفتش، فائق عبارات التقدير والاحترام.` },
          { type: 'para', texte: `حرر بـ: …………` },
          { type: 'para', texte: `خاتم المقاولة` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  طنجة في...................
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avis_changement_lieu',
    libelle: "Avis de changement de lieu de travail — بلاغ تغيير مكان العمل",
    aQuoi: "L’avis au délégué régional quand un poste change de lieu.",
    langue: 'ar',
    dossier: "Inspection du travail",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "طنجة في...................",
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `بلاغ` },
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل بطنجة` },
          { type: 'para', texte: `تحية طيبة.` },
          { type: 'para', texte: `نحن الموقعين اسفله شركة ${m.raison}نبلغك سيد بالنسبة للأجراء:` },
          { type: 'para', texte: `السيد` },
          { type: 'para', texte: `عند انتهاء عقد الصفقة العمومية لأعمال الحراسة ب كلية الطب والصيدلة طنجة في تاريخ ………… حيت ان الاجراء المذكورين أعلاه امتنعوا عن الالتحاق بالشركة من اجل تصفية حسابهم وأخذ جميع مستحقاتهم. حيت قاموا بالعمل مع شركة أخرى دون استقالتهم من الشركة وانهاء الخدمة مع الشركة. حتى يومنا هدا لم نجد تجاوبا منهم.` },
          { type: 'para', texte: `نخبرك سيدي على اننا كنا نريد التحاقهم الى الشركة من اجل تسوية وضعيتهم وأخد حسابهم.` },
          { type: 'para', texte: `وعليه فإننا نخبرك انهم بعدم استجابتهم لنا فإننا سوف نضطر الى اتخاد الإجراءات القانونية في حقهم.` },
          { type: 'para', texte: `والسلام` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  طنجة في .....................
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avis_directeur_regional',
    libelle: "Avis au directeur régional du travail — إشعار المدير الجهوي",
    aQuoi: "L’avis général adressé au délégué régional du travail.",
    langue: 'ar',
    dossier: "Inspection du travail",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "طنجة في .....................",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إشعار` },
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل بطنجة` },
          { type: 'para', texte: `الموضوع: اشعار بالالتحاق بمقر الشركة` },
          { type: 'para', texte: `نحن الموقعين أسفله شركة ${m.raison}` },
          { type: 'para', texte: `نخبرك سيدي بالنسبة للأجيرالسيد الخالدي ادريس رقم البطاقة : {{cin}}` },
          { type: 'para', texte: `نخبرك سيدي أنه يجب عليه الالتحاق بمقر الشركة الكائن بتجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 طريق الرباط طنجة. داخل أجل لا يتعدى 48 ساعة قصد إخباره بمكان عمله الجديد كحارس أمن خاص تابع للشركة.` },
          { type: 'para', texte: `توقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'age_retraite',
    libelle: "Engagement — âge de la retraite — سن التقاعد",
    aQuoi: "Ce que signe l’agent qui a atteint l’âge de la retraite.",
    langue: 'ar',
    dossier: "Engagements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "التزام",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `أنا الموقع أسفله:` },
          { type: 'para', texte: `الاسم الكامل: …………` },
          { type: 'para', texte: `الحامل لبطاقة التعريف الوطنية رقم: …………` },
          { type: 'para', texte: `حارس امن خاص.` },
          { type: 'para', texte: `أصرح بشرفي وأنا في كامل قواي العقلية والجسدية بأنني لا أرغب في` },
          { type: 'para', texte: `التصريح بي من طرف شركة ${m.raison} في الصندوق الوطني` },
          { type: 'para', texte: `للضمان الاجتماعي وذلك لأسباب شخصية بسبب وصولي سن التقاعد، وفي حالة مغادرتي للعمل.` },
          { type: 'para', texte: `ألتزم بأن لا أطالب الشركة بأي تعويض. وأنا أتحمل مسؤوليتي في` },
          { type: 'para', texte: `حالة وقوع حدث مادي أو معنوي في العمل.` },
          { type: 'para', texte: `وبهذا أشهد بتوقيعي اسفله.` },
          { type: 'para', texte: `حرر بتاريخ {{fait_le}}` },
          { type: 'para', texte: `التوقيع:` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  محضر جلسة استماع الى الاجير
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'proces_verbal_audition',
    libelle: "Procès-verbal d’audition — محضر جلسة الاستماع إلى الأجير",
    aQuoi: "Le procès-verbal de l’audition de l’agent, avant toute sanction.",
    langue: 'ar',
    dossier: "Procédure disciplinaire",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "محضر جلسة استماع الى الاجير",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `التاريخ {{fait_le}}` },
          { type: 'para', texte: `المكان: تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة.الجهة المشغِّلة: شركة ${m.raison}الأجير المعني:` },
          { type: 'para', texte: `الاسم الكامل: …………` },
          { type: 'para', texte: `رقم بطاقة التعريف الوطنية : {{cin}}` },
          { type: 'para', texte: `موضوع الجلسة: الاستماع إلى الأجير بخصوص …………` },
          { type: 'para', texte: `الحاضرون:` },
          { type: 'para', texte: `- السيد/ة : {{nom}} المسؤول الاداري` },
          { type: 'para', texte: `- السيد/ة : {{nom}} ممثل الأجراء` },
          { type: 'para', texte: `- الأجير المعني: …………` },
          { type: 'para', texte: `افتتاح الجلسة:` },
          { type: 'para', texte: `افتتحت الجلسة في تمام الساعة ………… بتاريخ …………، وتم تذكير الأجير بسبب الاستدعاء، والمتمثل في ………… التي وقعت بتاريخ ………… …………، حيث سُجلت ملاحظات ووردت …………` },
          { type: 'para', texte: `تصريحات الأجير:` },
          { type: 'para', texte: `…………ملاحظات الإدارة:` },
          { type: 'para', texte: `…………ختم الجلسة:` },
          { type: 'para', texte: `بعد استماع اللجنة إلى أقوال الأجير ومناقشة الواقعة، تقرر رفع هذا المحضر إلى إدارة الشركة لاتخاذ القرار المناسب طبقًا لأحكام مدونة الشغل. تمت قراءة هذا المحضر على الحاضرين الذين وقّعوا عليه بعد الاطلاع والموافقة.` },
          { type: 'para', texte: `التوقيعات` },
          { type: 'para', texte: `توقيع الأجير توقيع المسؤول الإداري توقيع ممثل الأجراء.` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  وكالة
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'procuration',
    libelle: "Procuration — وكالة",
    aQuoi: "La procuration donnée à quelqu’un pour représenter la société.",
    langue: 'ar',
    dossier: "Attestations",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "وكالة",
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `أنا الموقع أسفله` },
          { type: 'para', texte: `السيد: بنسلامة السواني عمر الحامل لبطاقة التعريف الوطنية رقم K210738` },
          { type: 'para', texte: `صاحب شركة GROUPE TRIPLE AAA الكائن بتجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة.` },
          { type: 'para', texte: `أشهد وأصرح أنني أوكل السيد: وفي عماد الحامل لبطاقة التعريف الوطنية رقم: M444879.` },
          { type: 'para', texte: `وذلك لينوب عن الشركة ويقوم مقامها بتمثيلها لدى الإدارات العمومية والشبه العمومية، وجميع الجهات التي يهمها الأمر سواء تعلق الأمر بالشواهد الإدارية كما له حق التكلم باسم الشركة لدى جميع المصالح الإدارية عامة، بما فيها المحاكم والهيئات القضائية بمختلف درجاتها وأصنافها في حالة حدوث أي نزاع.` },
          { type: 'para', texte: `إثباتا لما ذكر أعلاه، أوقع بخط يدي على هذا التوكيل قصد الإدلاء به لدى المصالح الإدارية العامة عند الحاجة والضرورة.` },
          { type: 'para', texte: `هذا التوكيل صالح الى غاية 31/12/2024` },
          { type: 'para', texte: `الإمضاء` },
          { type: 'espace' },
        ],
      }
    },
  },
]

/** Le modèle d'une clé. Inconnue : null. */
export function documentRhDe(cle: string): DocumentRh | null {
  return DOCUMENTS_RH.find((d) => d.cle === cle) ?? null
}
