/**
 * LA LANGUE DE L'ESPACE SUPERVISEUR.
 *
 * Un superviseur garde un poste la nuit à Tanger. Lui servir un écran
 * en français quand il lit l'arabe, c'est lui demander de deviner — et
 * une lettre devinée est une paie fausse.
 *
 * LE CHOIX EST LE SIEN, pas celui de l'administrateur : c'est lui qui
 * lit l'écran. Il le change depuis son compte, et cela ne regarde
 * personne d'autre.
 *
 * SEUL SON ESPACE EST TRADUIT. Les écrans de bureau restent en
 * français : les traduire à moitié serait pire que pas du tout, et
 * personne ne les ouvre en arabe aujourd'hui.
 */
export type Langue = 'fr' | 'ar'

/** Les mots de l'espace superviseur, français d'abord. */
const MOTS: Record<string, [string, string]> = {
  // ── La barre du bas ──
  accueil: ['Accueil', 'الرئيسية'],
  demandes: ['Demandes', 'الطلبات'],
  historique: ['Historique', 'السجل'],
  notes: ['Notes', 'الملاحظات'],
  compte: ['Compte', 'حسابي'],

  // ── L'accueil ──
  mesSitesAujourdhui: ['Mes sites aujourd’hui', 'مواقعي اليوم'],
  aucunSite: ['Aucun site ne vous a encore été confié. L’administrateur vous en attribuera depuis son écran.',
              'لم يُسند إليك أي موقع بعد. سيقوم المدير بإسناده لك من شاشته.'],
  pointes: ['pointés', 'مُسجَّل'],
  aFaire: ['à faire', 'متبقٍ'],

  // ── Les états d'une fiche ──
  non_commencee: ['Non commencée', 'لم تبدأ'],
  brouillon: ['Brouillon', 'مسودة'],
  soumise: ['Soumise', 'مُرسَلة'],
  verifiee: ['Vérifiée', 'مُصادق عليها'],
  retournee: ['Retournée', 'مُعادة'],

  // ── La fiche du jour ──
  mesSites: ['Mes sites', 'مواقعي'],
  presents: ['Présents', 'حاضرون'],
  absents: ['Absents', 'غائبون'],
  nonPointes: ['Non pointés', 'غير مُسجَّلين'],
  chercherAgent: ['Chercher un agent…', 'ابحث عن عون…'],
  present: ['Présent', 'حاضر'],
  absent: ['Absent', 'غائب'],
  plus: ['Plus', 'المزيد'],
  annuler: ['Annuler', 'إلغاء'],
  repos: ['Repos', 'راحة'],
  malade: ['Malade', 'مرض'],
  conge: ['Congé', 'عطلة'],
  reposTravaille: ['Repos travaillé', 'راحة مُشتغَلة'],
  ferieTravaille: ['Férié travaillé', 'عيد مُشتغَل'],
  ajouterRemarque: ['Ajouter une remarque', 'إضافة ملاحظة'],
  changerRemarque: ['Changer la remarque', 'تغيير الملاحظة'],
  remplacePar: ['Remplacé par…', 'ناب عنه…'],
  changerRemplacant: ['Changer le remplaçant', 'تغيير النائب'],
  choisirRemplacant: ['Choisir un remplaçant…', 'اختر نائبًا…'],
  personneRetirer: ['Personne (retirer)', 'لا أحد (إزالة)'],
  quiTientPoste: ['Qui tient le poste à sa place aujourd’hui ?', 'من ينوب عنه في المركز اليوم؟'],
  demanderSortie: ['Demander sa sortie', 'طلب مغادرته'],
  proposerSalaire: ['Proposer un salaire', 'اقتراح أجر'],
  soumettreFiche: ['Soumettre la fiche', 'إرسال الورقة'],
  agentsNonPointes: ['agent(s) non pointé(s)', 'عون غير مُسجَّل'],
  voirPlanning: ['Voir le planning de la semaine', 'عرض برنامج الأسبوع'],
  marquerPresents: ['Marquer présents les', 'تسجيل حضور'],
  agentsNonPointesFin: ['agent(s) non pointé(s)', 'عون غير مُسجَّل'],
  envoi: ['Envoi…', 'جارٍ الإرسال…'],
  ficheRetournee: ['Fiche retournée', 'ورقة مُعادة'],

  // ── Les demandes ──
  mesDemandes: ['Mes demandes', 'طلباتي'],
  cequeVousAvezDemande: ['Ce que vous avez demandé au bureau, et sa réponse.',
                         'ما طلبته من المكتب، وجوابه.'],
  sortiesDemandees: ['Sorties demandées', 'طلبات المغادرة'],
  salairesProposes: ['Salaires proposés', 'الأجور المقترحة'],
  enAttente: ['En attente', 'في الانتظار'],
  acceptee: ['Acceptée', 'مقبولة'],
  approuvee: ['Approuvée', 'مُوافَق عليها'],
  refusee: ['Refusée', 'مرفوضة'],
  rienDemande: ['Vous n’avez encore rien demandé.', 'لم تطلب شيئًا بعد.'],
  pourquoi: ['Pourquoi ?', 'لماذا؟'],
  envoyerDemande: ['Envoyer la demande', 'إرسال الطلب'],
  montantDh: ['Montant en DH', 'المبلغ بالدرهم'],
  proposer: ['Proposer', 'اقتراح'],
  quiRemplace: ['Qui le remplace ?', 'من يعوضه؟'],
  bureauDecidera: ['Le bureau décidera. L’agent reste en poste d’ici là.',
                   'المكتب هو من يقرر. يبقى العون في مركزه إلى حين ذلك.'],
  rienNeChange: ['Une proposition. Rien ne change tant que le bureau n’a pas tranché.',
                 'مجرد اقتراح. لا شيء يتغير حتى يبتّ المكتب.'],

  // ── L'historique ──
  trenteJours: ['Vos trente derniers jours, et ce que le bureau en a fait.',
                'آخر ثلاثين يومًا، وما فعله المكتب بها.'],
  aucuneFiche: ['Aucune fiche sur les trente derniers jours.', 'لا توجد ورقة في آخر ثلاثين يومًا.'],
  retourneeMotif: ['Retournée', 'مُعادة'],
  historiqueFerme: ['L’historique n’est pas ouvert pour votre compte.',
                    'السجل غير مفتوح لحسابك.'],

  // ── Le planning ──
  planning: ['Planning', 'البرنامج'],
  planningAide: ['Ce que vous prévoyez pour les sept prochains jours. Cela ne pointe personne : la fiche du jour reste à remplir.',
                 'ما تخطط له للأيام السبعة القادمة. هذا لا يسجل حضور أحد: تبقى ورقة اليوم للملء.'],
  travail: ['Travail', 'عمل'],
  remplacement: ['Remplacement', 'نيابة'],
  planifier: ['Planifier', 'برمجة'],
  replier: ['Replier', 'طيّ'],
  retirer: ['Retirer', 'إزالة'],
  aucunAgent: ['Aucun agent sur ce site.', 'لا يوجد أي عون في هذا الموقع.'],
  consulterSeulement: ['Vous pouvez consulter le planning, mais pas le modifier.',
                       'يمكنك الاطلاع على البرنامج دون تعديله.'],

  // ── Le compte ──
  monCompte: ['Mon compte', 'حسابي'],
  cequeJePeuxFaire: ['Ce que je peux faire', 'ما يمكنني فعله'],
  affichage: ['Affichage', 'العرض'],
  clair: ['Clair', 'فاتح'],
  sombre: ['Sombre', 'داكن'],
  petit: ['Petit', 'صغير'],
  moyen: ['Moyen', 'متوسط'],
  grand: ['Grand', 'كبير'],
  langue: ['Langue', 'اللغة'],
  roleSuperviseur: ['Superviseur', 'مشرف'],
  sitesConfies: ['site(s) confié(s)', 'موقع مُسنَد'],
  francais: ['Français', 'الفرنسية'],
  arabe: ['العربية', 'العربية'],
  deconnexion: ['Déconnexion', 'تسجيل الخروج'],

  // ── Les treize permissions, telles qu'il les lit sur son compte ──
  perm_saisir_presence: ['Saisir la présence', 'تسجيل الحضور'],
  perm_remarque: ['Ajouter une remarque', 'إضافة ملاحظة'],
  perm_planifier: ['Planifier les jours de travail', 'برمجة أيام العمل'],
  perm_proposer_salaire: ['Proposer un salaire', 'اقتراح أجر'],
  perm_ajouter_remplacant: ['Ajouter un remplaçant', 'إضافة نائب'],
  perm_supprimer_remplacant: ['Supprimer un remplaçant', 'حذف نائب'],
  perm_remplacer_repos: ['Remplacer un agent en jour de repos', 'تعويض عون في يوم راحته'],
  perm_demander_sortie: ['Demander la sortie d’un agent', 'طلب مغادرة عون'],
  perm_tout_present: ['« Tout marquer présent »', '«تسجيل الجميع حاضرين»'],
  perm_soumettre: ['Soumettre la fiche', 'إرسال الورقة'],
  perm_notes: ['Accéder à ses notes', 'الوصول إلى ملاحظاته'],
  perm_historique: ['Consulter l’historique', 'الاطلاع على السجل'],
  perm_voir_agents: ['Voir les informations des agents', 'الاطلاع على معلومات الأعوان'],
  regleParAdmin: ['Réglé par l’administrateur. Ce qui est fermé l’est aussi dans la base : l’écran ne fait que vous éviter des portes closes.',
                  'يحدده المدير. ما هو مغلق مغلق أيضًا في القاعدة: الشاشة تجنّبك أبوابًا موصدة فحسب.'],

  // ── Le reste ──
  chargement: ['Chargement…', 'جارٍ التحميل…'],
  jourFerie: ['jour férié', 'يوم عيد'],
  ferieAide: ['Cela ne change rien au pointage : marquez la journée comme d’habitude.',
              'هذا لا يغير شيئًا في التسجيل: سجّل اليوم كالمعتاد.'],
  reserveSuperviseurs: ['Cet espace est réservé aux superviseurs.',
                        'هذا الفضاء مخصص للمشرفين.'],
}

/** Le mot, dans la langue demandée. */
export function mot(cle: string, langue: Langue): string {
  const m = MOTS[cle]
  if (!m) return cle
  return langue === 'ar' ? m[1] : m[0]
}

