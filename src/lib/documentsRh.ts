import type { ChampContrat, ModeleContrat } from './contratsModeles'
import { societeDe, societeDuCode } from './societes'
import type { CleOption } from './options'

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

/** Ce que la société apporte au document, quand on le sait d'elle.
 *
 * LA SOCIÉTÉ OUVERTE, ET ELLE SEULE. Le siège et la ville viennent de
 * sa fiche (Gestion → Entreprises → « Infos de la société »). Les
 * textes d'origine portaient l'adresse de GROUPE TRIPLE AAA écrite en
 * dur : elle ne s'imprime plus que pour GROUPE TRIPLE AAA, tant que sa
 * fiche ne dit pas autre chose. Une autre société sans siège en arabe
 * sort des pointillés, à compléter à la main — jamais l'adresse d'une
 * autre. */
function mentions(nomSociete: string) {
  const s = societeDe(nomSociete)
  const code = societeDuCode(nomSociete)
  const gta = code?.raisonSociale === 'GROUPE TRIPLE AAA'
  return {
    raison: s?.raisonSociale ?? nomSociete,
    siege: s?.siege ?? '',
    siegeAr: s?.siegeAr ?? s?.siege ?? '',
    patente: s?.patente ?? '',
    /** Le siège en arabe, là où le texte d'origine écrivait celui de GTA. */
    adresseAr: (texteOrigine: string) =>
      s?.siegeArSaisi && s.siegeAr ? s.siegeAr
        : gta ? texteOrigine
          : s?.siegeAr || '…………',
    /** La ville de la société en arabe ; Tanger tant que la fiche ne dit rien. */
    villeAr: s?.villeAr || 'طنجة',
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
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل ب${m.villeAr}،` },
          { type: 'para', texte: `الموضوع إشعار بإحداث لجنة السلامة وحفظ الصحة` },
          { type: 'para', texte: `سلام تام بوجود مولانا الإمام،` },
          { type: 'para', texte: `يشرفني أن أخبركم أنه تطبيقا لمقتضيات مدونة الشغل، ولاسيما المواد المتعلقة بإحداث لجنة السلامة وحفظ الصحة بالمقاولات التي تشغل خمسين (50) أجيرا فأكثر، فقد قامت شركتنا بإحداث لجنة السلامة وحفظ الصحة.` },
          { type: 'para', texte: `وفي هذا الإطار، تم عقد اجتماع بتاريخ ………… بمقر الشركة الكائن بـ ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}، أسفر عن تشكيل لجنة السلامة وحفظ الصحة وفق المقتضيات القانونية الجاري بها العمل.` },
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
          { type: 'para', texte: `ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 شارع الرباط طنجة')}. بمبلغ {{montant}} درهم.` },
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
          { type: 'para', texte: `شركة ${m.raison} الكائن مقرها الكائن ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}.` },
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
        titre: `${m.villeAr} في`,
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
          { type: 'para', texte: `بتاريخ ………… بمدينة ${m.villeAr}.` },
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
          { type: 'para', texte: `${m.villeAr} في {{fait_le}}` },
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
          { type: 'para', texte: `أعمل لصالح شركة ${m.raison} الكائن ${m.adresseAr('تجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 شارع الرباط طنجة')}.` },
          { type: 'para', texte: `أشتغل لمدة شهر كامل دون أخذ يوم راحة اسبوعية. ودالك بمحض ارادتي وبرغبة مني دون أي اكراه او اجبار من الشركة.` },
          { type: 'para', texte: `هذا ما ألتزم به وأعترف به وأنا عن حسن نية وفي كامل الوعي والإدراك.` },
          { type: 'para', texte: `${m.villeAr} في {{fait_le}}` },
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
        titre: `${m.villeAr} في .................`,
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إنذار` },
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل ب${m.villeAr}` },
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
          { type: 'para', texte: `اعمل لصالح شركة ${m.raison} الكائن ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 طريق الرباط طنجة')}.` },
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
          { type: 'para', texte: `إلى السيد/ة : {{nom}} مفتشة الشغل ب${m.villeAr}` },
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
          { type: 'para', texte: `العنوان: ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}` },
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
        titre: `${m.villeAr} في...................`,
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `بلاغ` },
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل ب${m.villeAr}` },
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
        titre: `${m.villeAr} في .....................`,
        langue: 'ar',
        champs: [NOM, CIN, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إشعار` },
          { type: 'para', texte: `الى السيد المدير الجهوي للشغل ب${m.villeAr}` },
          { type: 'para', texte: `الموضوع: اشعار بالالتحاق بمقر الشركة` },
          { type: 'para', texte: `نحن الموقعين أسفله شركة ${m.raison}` },
          { type: 'para', texte: `نخبرك سيدي بالنسبة للأجير السيد/ة : {{nom}} رقم البطاقة : {{cin}}` },
          { type: 'para', texte: `نخبرك سيدي أنه يجب عليه الالتحاق بمقر الشركة الكائن ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 الطابق الأول رقم 2 طريق الرباط طنجة')}. داخل أجل لا يتعدى 48 ساعة قصد إخباره بمكان عمله الجديد كحارس أمن خاص تابع للشركة.` },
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
          { type: 'para', texte: `المكان: ${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}.الجهة المشغِّلة: شركة ${m.raison}الأجير المعني:` },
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
          { type: 'para', texte: `صاحب شركة ${m.raison} الكائن ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}.` },
          { type: 'para', texte: `أشهد وأصرح أنني أوكل السيد: وفي عماد الحامل لبطاقة التعريف الوطنية رقم: M444879.` },
          { type: 'para', texte: `وذلك لينوب عن الشركة ويقوم مقامها بتمثيلها لدى الإدارات العمومية والشبه العمومية، وجميع الجهات التي يهمها الأمر سواء تعلق الأمر بالشواهد الإدارية كما له حق التكلم باسم الشركة لدى جميع المصالح الإدارية عامة، بما فيها المحاكم والهيئات القضائية بمختلف درجاتها وأصنافها في حالة حدوث أي نزاع.` },
          { type: 'para', texte: `إثباتا لما ذكر أعلاه، أوقع بخط يدي على هذا التوكيل قصد الإدلاء به لدى المصالح الإدارية العامة عند الحاجة والضرورة.` },
          { type: 'para', texte: `هذا التوكيل صالح الى غاية {{fait_le}}` },
          { type: 'para', texte: `الإمضاء` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  التزام
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'engagement_conges_2',
    libelle: "Engagement — congés — التزام العطل",
    aQuoi: "La version courte de l’engagement sur les congés.",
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
          { type: 'para', texte: `أصرح بشرفي وأنا في كامل قواي العقلية بأنني استفدت من عطلتي السنوية طيلة مدة عملي في شركة ${m.raison} SARL` },
          { type: 'para', texte: `${m.villeAr} في {{fait_le}}` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  طنجة في 16/11/2026
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'bulletin_information',
    libelle: "Bulletin d’information — بلاغ",
    aQuoi: "Le bulletin que la direction adresse à un agent ou à un service.",
    langue: 'ar',
    dossier: "Avis et notes de service",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: `${m.villeAr} في 16/11/2026`,
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `من إدارة شركة ${m.raison}` },
          { type: 'para', texte: `المراقب {{nom}}` },
          { type: 'para', texte: `الى السيد رئيس المجلس الجماعي ${m.villeAr}` },
          { type: 'para', texte: `الموضوع تقرير حول حادثة سرقة بالمركز الثقافي بوكماخ` },
          { type: 'para', texte: `سلام تام بوجود مولانا الامام` },
          { type: 'para', texte: `اما بعد` },
          { type: 'para', texte: `تبعا للموضوع المشار اليه أعلاه ارفع اليكم هذا التقرير بخصوص حادث السرقة الذي وقع بالمركز الثقافي بوكماخ {{fait_le}}` },
          { type: 'para', texte: `حيت أشعرت من طرف الحارس الامن السيد أحمد رمزي أنه حوالي الساعة الخامسة صباحا أثناء توجهه الى دورة المياه قام شخص بالتسلل الى وسط المركز بعدما قام بقطع القطبان الحديدية بواسطة مقص خاص للنافدة الخلفية للمركز وإزالة الزجاج البلاستيكي` },
          { type: 'para', texte: `وقام بسرعة أخد تلفاز من نوع TIGER 32 مستغلا وجود حواجز خشبية تحجب الرؤيا عن الحارس الذي كان متواجد بالباب الرئيسي. هدا الاخير ما ان سمع صوت ضجيج حتى تحرك من أجل إيقاف السارق الذي استطاع الهرب رفقة شخص أخر كان ينتظره بدراجة نارية وهدا ما وثقته كاميرات المراقبة بالمركز. في حين تم اشعار السلطات الأمنية التي حضرت الى عين المكان وقامت برفع البصمات والقيام بالإجراءات الازمة والاستماع للحراس وتحرير المحاضر ومباشرة التحقيقات.` },
          { type: 'para', texte: `وكذلك التحق المراقب بعين المكان من أجل المعاينة ومعرفة التفاصيل وأخبر الإدارة بهذه الواقعة.` },
          { type: 'para', texte: `ختاما تقبلوا منا سيدي المدير فائق العبارات والتقدير والاحترام.` },
          { type: 'para', texte: `والسلام` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  طنجة في 2023/09/18
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'rapport_tentative_vol',
    libelle: "Rapport — tentative de vol — محضر إثبات محاولة سرقة",
    aQuoi: "Le procès-verbal adressé aux autorités après une tentative de vol sur un site.",
    langue: 'ar',
    dossier: "Rapports",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: `${m.villeAr} في 2023/09/18`,
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `الى السيد المحترم رئيس جماعة ${m.villeAr}` },
          { type: 'para', texte: `الموضوع: محضر اثبات محاولة السرقة التي تعرض لها المركز الثقافي بوكماخ.` },
          { type: 'para', texte: `سلام تام بوجود مولانا الامام` },
          { type: 'para', texte: `وبعد` },
          { type: 'para', texte: `على إثر اشعارنا من طرف حارس الامن التابع لشركة ${m.raison} والمسمى الادريسي السباعي زهير. بخصوص محاولة السرقة التي تعرض لها المركز الثقافي بوكماخ.` },
          { type: 'para', texte: `والذي تتشرف شركتنا بالقيام بأعمال حراسته وذالك يوم الاحد على الساعة الرابعة صباحا.` },
          { type: 'para', texte: `حيث أقدم هذا الشخص بتكسير زجاج الباب الخلفي لغرض السرقة.` },
          { type: 'para', texte: `الا انه لاذا بالفرار بعدما أحس بتواجد حارس الامن الذي أكد بأن المركز يعرف توافد عديد من المتسكعين والمخمورين في وقت متأخر من الليل.` },
          { type: 'para', texte: `وختاما تقبلوا منا أسمى عبارات الاحترام والتقدير` },
          { type: 'para', texte: `شركة ${m.raison}` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  حرر في طنجة بتاريخ 16/11/2026
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'courrier_commune',
    libelle: "Courrier au président de commune — رسالة إلى رئيس الجماعة",
    aQuoi: "Le courrier officiel adressé au président du conseil communal.",
    langue: 'ar',
    dossier: "Rapports",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: `حرر في ${m.villeAr} بتاريخ 16/11/2026`,
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `من الشركة ${m.raison}` },
          { type: 'para', texte: `إلى السيد رئيس المجلس الجماعي لمدينة ${m.villeAr}` },
          { type: 'para', texte: `الموضوع: تقرير حول حادثة سرقة بالمركز الثقافي بوكماخ` },
          { type: 'para', texte: `سلام تام بوجود مولانا الإمام،` },
          { type: 'para', texte: `وبعد،` },
          { type: 'para', texte: `تبعا للموضوع المشار إليه أعلاه، أرفع إلى سيادتكم هذا التقرير المتعلق بحادثة السرقة التي وقعت بالمركز الثقافي بوكماخ بتاريخ {{fait_le}}.` },
          { type: 'para', texte: `حيث تم إشعاري من طرف حارس الأمن، السيد أحمد رمزي، بأنه في حدود الساعة الخامسة صباحا، وأثناء توجهه إلى دورة المياه، أقدم شخص مجهول على التسلل إلى داخل المركز، بعدما قام بقطع القطبان الحديدية الخاصة بالنافذة الخلفية للمركز بواسطة مقص، وإزالة الزجاج البلاستيكي.` },
          { type: 'para', texte: `وقد تمكن الشخص المذكور من الاستيلاء بسرعة على جهاز تلفاز من نوع TIGER 32، مستغلا وجود حواجز خشبية تحجب الرؤية عن حارس الأمن الذي كان متواجدا بالباب الرئيسي للمركز.` },
          { type: 'para', texte: `وفور سماعه صوت الضجيج، تحرك الحارس من أجل إيقاف السارق، غير أن هذا الأخير تمكن من الفرار رفقة شخص آخر كان ينتظره على متن دراجة نارية، وذلك حسب ما وثقته كاميرات المراقبة المثبتة بالمركز.` },
          { type: 'para', texte: `وعلى إثر ذلك، تم إشعار السلطات الأمنية التي حضرت إلى عين المكان، حيث باشرت الإجراءات اللازمة، بما في ذلك رفع البصمات، والاستماع إلى الحراس، وتحرير المحاضر، وفتح التحقيقات اللازمة للكشف عن ملابسات هذه الواقعة.` },
          { type: 'para', texte: `كما انتقل المراقب إلى عين المكان من أجل إجراء المعاينة والوقوف على تفاصيل الحادث، حيث قام بإشعار إدارة الشركة بالواقعة.` },
          { type: 'para', texte: `وفي الختام، تقبلوا، سيدي الرئيس، فائق عبارات التقدير والاحترام.` },
          { type: 'para', texte: `والسلام.` },
          { type: 'para', texte: `التوقيع:` },
          { type: 'para', texte: `المراقب: {{nom}}` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  رسالة اخبارية
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'lettre_sommeil',
    libelle: "Lettre d’information — sommeil au poste — رسالة إخبارية : النوم",
    aQuoi: "La lettre adressée à l’agent surpris endormi à son poste.",
    langue: 'ar',
    dossier: "Avertissements",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "رسالة اخبارية",
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `: الى السيد` },
          { type: 'para', texte: `نحن شركة${m.raison} الكائنة ${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}.` },
          { type: 'para', texte: `بصفتنا الشركة المكلفة بالصفقة العمومية لأعمال الحراسة ب…………` },
          { type: 'para', texte: `نود أن نخبرك بأننا سنتخذ في حقك اجراءات قانونية طبقا لما يتماشى مع طبيعة العمل في شركتنا،` },
          { type: 'para', texte: `ونحيطك علما، فإننا قمنا باستبدال وقت عملك لمرة بسبب ترك مكان عملك فارغا والتجول في` },
          { type: 'para', texte: `الأرجاء، لكنك لم تستجب للشروط التي اتفقنا عليها، ومؤخرا لاحظناك تنام أثناء مزاولة عملك, وبما` },
          { type: 'para', texte: `ان المواد المتفق عليها سلفا في التماشي مع طبيعة العمل، سنقوم بإجراء قانوني صارم، وسيتم فصلك` },
          { type: 'para', texte: `عن عملك إذا تكرر منك هذا الفعل.` },
          { type: 'para', texte: `حرر بتاريخ` },
          { type: 'para', texte: `توقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  بتاريخ: 18/02/2025
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'avis_horaires',
    libelle: "Avis — respect des horaires — إشعار احترام مواقيت العمل",
    aQuoi: "Le rappel adressé au personnel sur le respect des horaires.",
    langue: 'ar',
    dossier: "Avis et notes de service",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "بتاريخ: 18/02/2025",
        langue: 'ar',
        champs: [FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إشعار` },
          { type: 'para', texte: `الموضوع: إحترام مواقيت العمل` },
          { type: 'para', texte: `نحن الموقعين أسفله` },
          { type: 'para', texte: `شركة ${m.raison} الكائن ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}.` },
          { type: 'para', texte: `يشرفني أن أتقدم بإبلاغ كافة حراس الأمن الخاص بالقصر البلدي بالالتزام بساعات العمل المحددة من الساعة السابعة صباحا إلى الساعة السابعة مساءا.وذلك ضمن إجراءاتنا المستمرة لضمان أعلى معايير الأمن والانضباط داخل العمل. جاء هذا القرار بعد مراجعة داخلية للتأكد من التزام جميع العاملين بالمسؤوليات الموكلة إليهم، وحرصًا منا على تقديم خدمة آمنة وموثوقة لعملائنا.` },
          { type: 'para', texte: `والسلام` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  بتاريخ: 07/02/2025
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'lettre_information',
    libelle: "Lettre d’information — رسالة إخبارية",
    aQuoi: "La lettre d’information type, adressée à une autorité ou à un client.",
    langue: 'ar',
    dossier: "Rapports",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "بتاريخ: 07/02/2025",
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إلى السيد المحترم` },
          { type: 'para', texte: `رئيس جماعة ${m.villeAr}` },
          { type: 'para', texte: `الموضوع: إشعار بشأن فصل حارس أمن المرآب بالقصر البلدية` },
          { type: 'para', texte: `سلام تام بوجود مولانا الإمام وبعد،` },
          { type: 'para', texte: `يشرفني أن أتقدم إلى سيادتكم بإبلاغكم بأنه قد تم فصل حارس أمن المرآب، السيد الخالدي إدريس، من عمله، وذلك ضمن إجراءاتنا المستمرة لضمان أعلى معايير الأمن والانضباط داخل المرآب. جاء هذا القرار بعد مراجعة داخلية للتأكد من التزام جميع العاملين بالمسؤوليات الموكلة إليهم، وحرصًا منا على تقديم خدمة آمنة وموثوقة لعملائنا.` },
          { type: 'para', texte: `لقد قمنا باتخاذ التدابير اللازمة لتعيين بديل مؤهل لضمان استمرارية الخدمة دون أي تأثير على راحتكم وسلامتكم. نشكر تفهمكم وثقتكم بنا، ونتطلع إلى الاستمرار في تقديم أفضل الخدمات لكم.` },
          { type: 'para', texte: `لأي استفسارات، لا تترددوا في التواصل مع الإدارة.` },
          { type: 'para', texte: `وفي انتظار ذلك تقبلوا منا فائق التقدير والاحترام` },
          { type: 'para', texte: `والسلام` },
          { type: 'para', texte: `التوقيع` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  محضر إحداث لجنة السلامة وحفظ الصحة
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'pv_comite_hygiene',
    libelle: "Procès-verbal — comité de sécurité et d’hygiène — محضر إحداث لجنة السلامة",
    aQuoi: "Le procès-verbal de la réunion qui crée le comité, avec ses membres.",
    langue: 'ar',
    dossier: "Inspection du travail",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "محضر إحداث لجنة السلامة وحفظ الصحة",
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `اسم الشركة ${m.raison}.` },
          { type: 'para', texte: `رقم السجل التجاري 79751` },
          { type: 'para', texte: `المقر الاجتماعي ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}.` },
          { type: 'para', texte: `تاريخ الاجتماع : {{fait_le}}` },
          { type: 'para', texte: `مكان الاجتماع: المقر الاجتماعي للشركة` },
          { type: 'para', texte: `أولاً: الإطار القانوني` },
          { type: 'para', texte: `عملاً بمقتضيات مدونة الشغل، ولاسيما المواد المتعلقة بإحداث لجنة السلامة وحفظ الصحة بالمقاولات التي تشغل خمسين (50) أجيراً على الأقل، وحرصاً من إدارة الشركة على حماية صحة وسلامة الأجراء العاملين بمواقع الحراسة المختلفة، تم عقد هذا الاجتماع قصد إحداث اللجنة المذكورة.` },
          { type: 'para', texte: `ثانياً: تشكيل اللجنة` },
          { type: 'para', texte: `تم الاتفاق على تشكيل لجنة السلامة وحفظ الصحة على الشكل التالي` },
          { type: 'para', texte: `السيد/ بنسلامة السواني عمر المشغل – رئيساً` },
          { type: 'para', texte: `السيد/ طبيب الشغل` },
          { type: 'para', texte: `السيد/ الأبيض محمد ممثل الأجراء – عضواً` },
          { type: 'para', texte: `السيد/ وفي عماد ممثل الأجراء – عضواً` },
          { type: 'para', texte: `ثالثاً: اختصاصات اللجنة` },
          { type: 'para', texte: `تتولى اللجنة المهام التالية:` },
          { type: 'para', texte: `الكشف عن المخاطر المهنية التي قد يتعرض لها حراس الأمن أثناء مزاولة مهامهم.` },
          { type: 'para', texte: `السهر على تطبيق النصوص التشريعية والتنظيمية المتعلقة بالسلامة وحفظ الصحة.` },
          { type: 'para', texte: `تتبع استعمال معدات وتجهيزات الوقاية الفردية.` },
          { type: 'para', texte: `دراسة ظروف العمل بمختلف مواقع الحراسة واقتراح تحسينها.` },
          { type: 'para', texte: `البحث في أسباب حوادث الشغل والأمراض المهنية واقتراح تدابير الوقاية.` },
          { type: 'para', texte: `المساهمة في نشر ثقافة السلامة المهنية داخل الشركة.` },
          { type: 'para', texte: `رابعاً: نظام الاجتماعات` },
          { type: 'para', texte: `تجتمع اللجنة مرة كل ثلاثة (3) أشهر على الأقل، وكلما دعت الضرورة لذلك.` },
          { type: 'para', texte: `يتم تحرير محضر لكل اجتماع يوقع من طرف الأعضاء الحاضرين.` },
          { type: 'para', texte: `توضع المحاضر رهن إشارة مفتش الشغل عند الطلب.` },
          { type: 'para', texte: `خامساً: مدة الانتداب` },
          { type: 'para', texte: `تم تحديد مدة انتداب أعضاء اللجنة في سنتين قابلة للتجديد وفقاً للقانون.` },
          { type: 'para', texte: `سادساً: سريان القرار` },
          { type: 'para', texte: `يدخل هذا المحضر حيز التنفيذ ابتداءً من تاريخ توقيعه، ويلتزم جميع الأجراء بالتقيد بالتوصيات الصادرة عن اللجنة.` },
          { type: 'para', texte: `حرر بالـ: {{fait_le}}` },
          { type: 'para', texte: `إمضاء وختم الشركة` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  محضر تأسيس لجنة المقاولة
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'pv_comite_entreprise',
    libelle: "Procès-verbal — comité d’entreprise — محضر تأسيس لجنة المقاولة",
    aQuoi: "Le procès-verbal de la réunion qui crée le comité d’entreprise.",
    langue: 'ar',
    dossier: "Inspection du travail",
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: "محضر تأسيس لجنة المقاولة",
        langue: 'ar',
        champs: [NOM, FAIT_LE],
        defauts: { societe: m.raison },
        gauche: '',
        droite: 'التوقيع',
        blocs: [
          { type: 'para', texte: `إنه في يوم {{fait_le}} ، على الساعة التاسعة صباحا،` },
          { type: 'para', texte: `شركة: ${m.raison}` },
          { type: 'para', texte: `الكائن بـ: ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}.` },
          { type: 'para', texte: `انعقد الاجتماع التأسيسي لإحداث لجنة المقاولة طبقًا لمقتضيات مدونة الشغل المغربية.` },
          { type: 'para', texte: `أولاً: الحاضرون` },
          { type: 'para', texte: `السيد: بنسلامة السواني عمر (المشغل) – رئيسًا` },
          { type: 'para', texte: `السيد: الأبيض محمد (مندوب الأجراء)` },
          { type: 'para', texte: `السيد: .وفي عماد (مندوب الأجراء)` },
          { type: 'para', texte: `ثانيًا: جدول الأعمال` },
          { type: 'para', texte: `الإعلان عن إحداث لجنة المقاولة طبقًا للقانون.` },
          { type: 'para', texte: `تحديد تركيبة اللجنة.` },
          { type: 'para', texte: `تعيين كاتب اللجنة.` },
          { type: 'para', texte: `تحديد كيفية سير الاجتماعات الدورية.` },
          { type: 'para', texte: `ثالثًا: المداولات والقرارات` },
          { type: 'para', texte: `بعد التأكد من أن عدد الأجراء يفوق 50 أجيرًا بصفة اعتيادية، تقرر ما يلي:` },
          { type: 'para', texte: `إحداث لجنة المقاولة بصفة رسمية ابتداءً من تاريخ هذا المحضر. تحديد تركيبتها كما يلي:` },
          { type: 'para', texte: `الرئيس: بنسلامة السواني عمر.` },
          { type: 'para', texte: `ممثلا الأجراء: وفي عماد` },
          { type: 'para', texte: `تعيين السيد: الأبيض محمد كاتبًا للجنة.` },
          { type: 'para', texte: `تعقد اللجنة اجتماعاتها مرة كل ستة أشهر على الأقل، أو كلما دعت الضرورة لذلك.` },
          { type: 'para', texte: `يلتزم أعضاء اللجنة باحترام السر المهني في كل ما يخص المعطيات المقدمة لهم.` },
          { type: 'para', texte: `حرر هذا المحضر في التاريخ أعلاه، ووقع عليه جميع الأعضاء الحاضرين.` },
          { type: 'para', texte: `الإمضاءات` },
          { type: 'para', texte: `الرئيس. مندوب الأجراء. كاتب اللجنة..` },
          { type: 'para', texte: `خاتم الشركة` },
          { type: 'espace' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  BLOC 134 — la lettre de transfert (option « Lettre de transfert »)
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'lettre_transfert',
    libelle: 'Lettre de transfert',
    aQuoi: 'Remise à l’agent quand il change de site ou de société : où il va, et à partir de quand.',
    langue: 'fr',
    dossier: 'Affectations',
    modele: () => {
      return {
        titre: 'LETTRE DE TRANSFERT',
        langue: 'fr',
        champs: [
          NOM, CIN, FONCTION,
          { id: 'ancien_lieu', label: 'Site ou société actuels', type: 'texte' },
          { id: 'nouveau_lieu', label: 'Nouveau site ou nouvelle société', type: 'texte' },
          { id: 'date_effet', label: 'À compter du', type: 'date' },
          FAIT_A, FAIT_LE,
        ],
        gauche: 'Signature de l’agent',
        droite: 'La Direction',
        blocs: [
          { type: 'para', texte: 'Monsieur / Madame {{nom}}' },
          { type: 'para', texte: 'C.I.N. n° {{cin}}' },
          { type: 'espace' },
          { type: 'section', texte: 'Objet : transfert d’affectation' },
          { type: 'espace' },
          { type: 'para', texte: 'Madame, Monsieur,' },
          {
            type: 'para',
            texte: 'Nous vous informons qu’à compter du {{date_effet}}, vous êtes transféré(e) de {{ancien_lieu}} à {{nouveau_lieu}}, où vous exercerez en qualité de {{fonction}}.',
          },
          {
            type: 'para',
            texte: 'Vos horaires et vos consignes vous seront communiqués par votre responsable à votre arrivée. Votre ancienneté et votre historique restent acquis.',
          },
          { type: 'para', texte: 'Nous vous prions de bien vouloir signer le présent document pour en accuser réception.' },
          { type: 'espace' },
          { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  BLOC 134 — la lettre au client (option « Lettre au client »)
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'lettre_client',
    libelle: 'Lettre au client — changement d’agent',
    aQuoi: 'Prévient un client qu’un agent est remplacé ou change sur son site.',
    langue: 'fr',
    dossier: 'Affectations',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'CHANGEMENT D’AGENT SUR VOTRE SITE',
        langue: 'fr',
        champs: [
          { id: 'client', label: 'Client', type: 'texte' },
          { id: 'site', label: 'Site', type: 'texte' },
          { id: 'ancien_agent', label: 'Agent remplacé', type: 'texte' },
          { ...NOM, label: 'Agent affecté' },
          CIN,
          { id: 'date_effet', label: 'À compter du', type: 'date' },
          { id: 'motif', label: 'Motif', type: 'texte', aide: 'Remplacement pendant un congé, changement d’agent…' },
          FAIT_A, FAIT_LE,
        ],
        gauche: '',
        droite: 'La Direction',
        blocs: [
          { type: 'para', texte: 'À l’attention de {{client}}' },
          { type: 'espace' },
          { type: 'section', texte: 'Objet : changement d’agent sur le site {{site}}' },
          { type: 'espace' },
          { type: 'para', texte: 'Madame, Monsieur,' },
          {
            type: 'para',
            texte: 'Nous avons l’honneur de vous informer qu’à compter du {{date_effet}}, {{ancien_agent}} sera remplacé(e) sur le site {{site}} par {{nom}}, titulaire de la C.I.N. n° {{cin}}. Motif : {{motif}}.',
          },
          {
            type: 'para',
            texte: `Ce changement n’affecte en rien la qualité du service. ${m.raison} reste à votre disposition pour toute précision.`,
          },
          { type: 'para', texte: 'Veuillez agréer, Madame, Monsieur, l’expression de nos salutations distinguées.' },
          { type: 'espace' },
          { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
        ],
      }
    },
  },

  // ──────────────────────────────────────────────────────────────────
  //  BLOC 136 — LISTE 8 : huit documents de plus, chacun derrière son
  //  interrupteur. Remplis depuis la fiche de l'agent et de la société
  //  ouverte ; ce que la fiche ne sait pas reste en pointillés.
  // ──────────────────────────────────────────────────────────────────
  {
    cle: 'rappel_cin',
    libelle: 'Lettre de rappel — renouvellement de la C.I.N.',
    aQuoi: 'Demande à l’agent de renouveler sa C.I.N. qui expire, et d’en remettre une copie au bureau.',
    langue: 'fr',
    dossier: 'Dossier du personnel',
    modele: () => ({
      titre: 'RENOUVELLEMENT DE VOTRE CARTE NATIONALE D’IDENTITÉ',
      langue: 'fr',
      champs: [NOM, CIN, { id: 'cin_valide', label: 'Valable jusqu’au', type: 'date', depuis: 'cin_valide_jusqu_au' },
        { id: 'delai', label: 'Copie à remettre avant le', type: 'date' }, FAIT_A, FAIT_LE],
      gauche: 'Signature de l’agent',
      droite: 'La Direction',
      blocs: [
        { type: 'para', texte: 'Monsieur / Madame {{nom}}' },
        { type: 'espace' },
        { type: 'section', texte: 'Objet : renouvellement de votre C.I.N.' },
        { type: 'espace' },
        { type: 'para', texte: 'Madame, Monsieur,' },
        { type: 'para', texte: 'Votre carte nationale d’identité n° {{cin}}, enregistrée dans votre dossier, est valable jusqu’au {{cin_valide}}.' },
        { type: 'para', texte: 'Nous vous prions de la faire renouveler et de remettre une copie de la nouvelle carte au bureau avant le {{delai}}, afin que votre dossier du personnel reste à jour.' },
        { type: 'para', texte: 'Veuillez agréer, Madame, Monsieur, nos salutations distinguées.' },
        { type: 'espace' },
        { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
      ],
    }),
  },
  {
    cle: 'demande_pieces',
    libelle: 'Demande de pièces manquantes',
    aQuoi: 'Liste ce que l’agent doit apporter, d’après ce qui manque sur sa fiche.',
    langue: 'fr',
    dossier: 'Dossier du personnel',
    modele: () => ({
      titre: 'PIÈCES À COMPLÉTER',
      langue: 'fr',
      champs: [NOM, CIN, { id: 'pieces', label: 'Pièces manquantes', type: 'long', aide: 'Remplies d’après la fiche ; corrigez au besoin.' },
        { id: 'delai', label: 'À remettre avant le', type: 'date' }, FAIT_A, FAIT_LE],
      gauche: 'Signature de l’agent',
      droite: 'La Direction',
      blocs: [
        { type: 'para', texte: 'Monsieur / Madame {{nom}}' },
        { type: 'para', texte: 'C.I.N. n° {{cin}}' },
        { type: 'espace' },
        { type: 'section', texte: 'Objet : pièces à compléter dans votre dossier' },
        { type: 'espace' },
        { type: 'para', texte: 'Madame, Monsieur,' },
        { type: 'para', texte: 'Afin de compléter votre dossier du personnel, nous vous prions de remettre au bureau, avant le {{delai}}, les pièces suivantes : {{pieces}}.' },
        { type: 'para', texte: 'Nous vous remercions de votre diligence.' },
        { type: 'espace' },
        { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
      ],
    }),
  },
  {
    cle: 'certificat_travail',
    libelle: 'Certificat de travail',
    aQuoi: 'Remis à l’agent qui part : ses dates d’entrée et de sortie, et son poste.',
    langue: 'fr',
    dossier: 'Attestations',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'CERTIFICAT DE TRAVAIL',
        langue: 'fr',
        champs: [NOM, CIN,
          { id: 'date_entree', label: 'Date d’entrée', type: 'date', depuis: 'date_embauche' },
          { id: 'date_sortie', label: 'Date de sortie', type: 'date', depuis: 'date_sortie' },
          { ...FONCTION, depuis: 'qualification' }, FAIT_A, FAIT_LE],
        gauche: '',
        droite: 'La Direction',
        blocs: [
          { type: 'para', texte: `Nous soussignés, ${m.raison}${m.siege ? `, dont le siège est à ${m.siege}` : ''}, certifions que :` },
          { type: 'espace' },
          { type: 'para', texte: 'Monsieur / Madame {{nom}}, titulaire de la C.I.N. n° {{cin}},' },
          { type: 'para', texte: 'a été employé(e) au sein de notre société du {{date_entree}} au {{date_sortie}}, en qualité de {{fonction}}.' },
          { type: 'para', texte: 'Il / Elle nous quitte libre de tout engagement.' },
          { type: 'para', texte: 'Le présent certificat est délivré à l’intéressé(e) pour servir et valoir ce que de droit.' },
          { type: 'espace' },
          { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
        ],
      }
    },
  },
  {
    cle: 'attestation_travail',
    libelle: 'Attestation de travail',
    aQuoi: 'Pour un agent toujours en poste : depuis quand il travaille, et à quel poste.',
    langue: 'fr',
    dossier: 'Attestations',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'ATTESTATION DE TRAVAIL',
        langue: 'fr',
        champs: [NOM, CIN, { id: 'cnss', label: 'N° C.N.S.S.', type: 'texte', depuis: 'cnss' },
          { id: 'date_entree', label: 'Date d’entrée', type: 'date', depuis: 'date_embauche' },
          { ...FONCTION, depuis: 'qualification' }, FAIT_A, FAIT_LE],
        gauche: '',
        droite: 'La Direction',
        blocs: [
          { type: 'para', texte: `Nous soussignés, ${m.raison}${m.siege ? `, dont le siège est à ${m.siege}` : ''}, attestons que :` },
          { type: 'espace' },
          { type: 'para', texte: 'Monsieur / Madame {{nom}}, titulaire de la C.I.N. n° {{cin}}, immatriculé(e) à la C.N.S.S. sous le n° {{cnss}},' },
          { type: 'para', texte: 'est employé(e) au sein de notre société depuis le {{date_entree}}, en qualité de {{fonction}}, et y travaille à ce jour.' },
          { type: 'para', texte: 'La présente attestation est délivrée à l’intéressé(e), sur sa demande, pour servir et valoir ce que de droit.' },
          { type: 'espace' },
          { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
        ],
      }
    },
  },
  {
    cle: 'lettre_affectation',
    libelle: 'Lettre d’affectation du nouvel agent',
    aQuoi: 'Dit au nouvel agent son site, son superviseur et sa date de début.',
    langue: 'fr',
    dossier: 'Affectations',
    modele: () => ({
      titre: 'LETTRE D’AFFECTATION',
      langue: 'fr',
      champs: [NOM, CIN, { id: 'matricule', label: 'Matricule', type: 'texte', depuis: 'matricule' },
        { id: 'site', label: 'Site', type: 'texte' },
        { id: 'superviseur', label: 'Superviseur', type: 'texte' },
        { id: 'date_debut', label: 'À compter du', type: 'date', depuis: 'date_embauche' },
        { ...FONCTION, depuis: 'qualification' }, FAIT_A, FAIT_LE],
      gauche: 'Signature de l’agent',
      droite: 'La Direction',
      blocs: [
        { type: 'para', texte: 'Monsieur / Madame {{nom}}' },
        { type: 'para', texte: 'C.I.N. n° {{cin}} · Matricule {{matricule}}' },
        { type: 'espace' },
        { type: 'section', texte: 'Objet : votre affectation' },
        { type: 'espace' },
        { type: 'para', texte: 'Madame, Monsieur,' },
        { type: 'para', texte: 'Nous avons le plaisir de vous confirmer votre affectation, à compter du {{date_debut}}, sur le site {{site}}, en qualité de {{fonction}}.' },
        { type: 'para', texte: 'Votre superviseur est {{superviseur}}. C’est auprès de cette personne que vous vous présenterez le premier jour, et à elle que vous vous adresserez pour toute question sur votre poste.' },
        { type: 'para', texte: 'Nous vous prions de signer le présent document pour en accuser réception.' },
        { type: 'espace' },
        { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
      ],
    }),
  },
  {
    cle: 'fin_contrat',
    libelle: 'Lettre de fin de contrat',
    aQuoi: 'Prévient l’agent que son contrat à durée déterminée ne sera pas renouvelé.',
    langue: 'fr',
    dossier: 'Sorties',
    modele: () => ({
      titre: 'NON-RENOUVELLEMENT DU CONTRAT DE TRAVAIL',
      langue: 'fr',
      champs: [NOM, CIN, { ...FONCTION, depuis: 'qualification' },
        { id: 'date_fin', label: 'Le contrat prend fin le', type: 'date', depuis: 'date_sortie' }, FAIT_A, FAIT_LE],
      gauche: 'Signature de l’agent',
      droite: 'La Direction',
      blocs: [
        { type: 'para', texte: 'Monsieur / Madame {{nom}}' },
        { type: 'para', texte: 'C.I.N. n° {{cin}}' },
        { type: 'espace' },
        { type: 'section', texte: 'Objet : fin de votre contrat de travail' },
        { type: 'espace' },
        { type: 'para', texte: 'Madame, Monsieur,' },
        { type: 'para', texte: 'Nous vous informons que votre contrat de travail à durée déterminée, en qualité de {{fonction}}, arrive à son terme le {{date_fin}} et ne sera pas renouvelé.' },
        { type: 'para', texte: 'Votre dernier jour de travail sera donc le {{date_fin}}. Votre solde de tout compte et votre certificat de travail seront tenus à votre disposition au bureau.' },
        { type: 'para', texte: 'Nous vous remercions pour le travail accompli et vous prions d’agréer, Madame, Monsieur, nos salutations distinguées.' },
        { type: 'espace' },
        { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
      ],
    }),
  },
  {
    cle: 'attestation_conge',
    libelle: 'Attestation de congé',
    aQuoi: 'Atteste les dates du congé accepté de l’agent.',
    langue: 'fr',
    dossier: 'Attestations',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'ATTESTATION DE CONGÉ',
        langue: 'fr',
        champs: [NOM, CIN, { ...FONCTION, depuis: 'qualification' },
          { id: 'conge_du', label: 'Congé du', type: 'date' },
          { id: 'conge_au', label: 'au', type: 'date' }, FAIT_A, FAIT_LE],
        gauche: '',
        droite: 'La Direction',
        blocs: [
          { type: 'para', texte: `Nous soussignés, ${m.raison}, attestons que :` },
          { type: 'espace' },
          { type: 'para', texte: 'Monsieur / Madame {{nom}}, titulaire de la C.I.N. n° {{cin}}, employé(e) en qualité de {{fonction}},' },
          { type: 'para', texte: 'bénéficie d’un congé du {{conge_du}} au {{conge_au}} inclus, accordé par la direction.' },
          { type: 'para', texte: 'La présente attestation est délivrée à l’intéressé(e) pour servir et valoir ce que de droit.' },
          { type: 'espace' },
          { type: 'para', texte: 'Fait à {{fait_a}}, le {{fait_le}}.' },
        ],
      }
    },
  },
  {
    cle: 'attestation_travail_ar',
    libelle: 'Attestation de travail en arabe — شهادة عمل',
    aQuoi: 'L’attestation de travail en arabe, pour un agent toujours en poste.',
    langue: 'ar',
    dossier: 'Attestations',
    modele: (societe) => {
      const m = mentions(societe)
      return {
        titre: 'شهادة عمل',
        langue: 'ar',
        champs: [NOM, CIN, { id: 'cnss', label: 'N° C.N.S.S.', type: 'texte', depuis: 'cnss' },
          { id: 'date_entree', label: 'Date d’entrée', type: 'date', depuis: 'date_embauche' },
          { id: 'fonction', label: 'الصفة (fonction)', type: 'texte' },
          { id: 'fait_a', label: 'حرر ب (fait à)', type: 'texte' }, FAIT_LE],
        defauts: { societe: m.raison, fait_a: m.villeAr },
        gauche: '',
        droite: 'التوقيع والختم',
        blocs: [
          { type: 'para', texte: `نحن الموقعين أسفله، شركة ${m.raison} الكائن مقرها ب${m.adresseAr('تجزئة فلورينسيا عمارة 10 طابق الأول رقم 2 شارع الرباط طنجة')}،` },
          { type: 'para', texte: 'نشهد بأن السيد/ة : {{nom}}' },
          { type: 'para', texte: 'الحامل/ة لبطاقة التعريف الوطنية رقم : {{cin}}' },
          { type: 'para', texte: 'المسجل/ة بالصندوق الوطني للضمان الاجتماعي تحت رقم : {{cnss}}' },
          { type: 'para', texte: 'يعمل/تعمل لدى شركتنا منذ {{date_entree}} بصفة {{fonction}}، ولا يزال/تزال يزاول/تزاول عمله/عملها إلى يومنا هذا.' },
          { type: 'para', texte: 'وقد سلمت له/لها هذه الشهادة بطلب منه/منها للإدلاء بها عند الحاجة.' },
          { type: 'espace' },
          { type: 'para', texte: 'حرر ب{{fait_a}} بتاريخ {{fait_le}}' },
        ],
      }
    },
  },
]

/** BLOC 134 — les modèles qui n'existent que si leur interrupteur est allumé. */
export const DOCUMENTS_RH_OPTIONNELS: Record<string, CleOption> = {
  lettre_transfert: 'opt_lettre_transfert',
  lettre_client: 'opt_lettre_client',
  // BLOC 136 — liste 8.
  rappel_cin: 'opt_lettre_rappel_cin',
  demande_pieces: 'opt_lettre_pieces',
  certificat_travail: 'opt_certificat_travail',
  attestation_travail: 'opt_attestation_travail',
  lettre_affectation: 'opt_lettre_affectation',
  fin_contrat: 'opt_lettre_fin_contrat',
  attestation_conge: 'opt_attestation_conge',
  attestation_travail_ar: 'opt_attestation_travail_ar',
}

/** Le modèle d'une clé. Inconnue : null. */
export function documentRhDe(cle: string): DocumentRh | null {
  return DOCUMENTS_RH.find((d) => d.cle === cle) ?? null
}
