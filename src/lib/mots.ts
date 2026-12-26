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
  fermer: ['Fermer', 'إغلاق'],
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

  // ── La page de connexion ──
  // Elle paraît AVANT qu'on sache qui entre : sa langue ne peut pas
  // venir du compte. Elle vient donc du poste, et le choix fait ici
  // est gardé pour la fois suivante.
  titreConnexion: ['Pointage', 'التسجيل'],
  sousTitreConnexion: ['Système de pointage du personnel', 'نظام تسجيل حضور الموظفين'],
  nomUtilisateur: ['Nom d’utilisateur', 'اسم المستخدم'],
  motDePasse: ['Mot de passe', 'كلمة المرور'],
  seConnecter: ['Se connecter', 'تسجيل الدخول'],
  connexionEnCours: ['Connexion…', 'جارٍ الدخول…'],
  identifiantsFaux: ['Nom d’utilisateur ou mot de passe incorrect.',
                     'اسم المستخدم أو كلمة المرور غير صحيحة.'],
  erreurConnexion: ['Erreur de connexion', 'خطأ في الاتصال'],

  // ── Les notes ──
  chercherNotes: ['Chercher dans les notes…', 'ابحث في الملاحظات…'],
  tousLesTypes: ['Tous les types', 'كل الأنواع'],
  tousLesAuteurs: ['Tous les auteurs', 'كل الكُتّاب'],
  noteLibre: ['Note libre (sans type)', 'ملاحظة حرة (بدون نوع)'],
  facultatif: ['facultatif', 'اختياري'],
  personnel: ['Personnel', 'الموظفون'],
  remplacants: ['Remplaçants', 'النواب'],
  aucuneNote: ['Aucune note pour le moment.', 'لا توجد ملاحظة حتى الآن.'],
  aucuneNoteTrouvee: ['Aucune note ne contient cela.', 'لا توجد ملاحظة تحتوي على ذلك.'],
  titre: ['Titre', 'العنوان'],
  noteEcrite: ['Note écrite', 'نص الملاحظة'],

  // ── Les pannes, et ce qu'on en dit ──
  pannePartie: ['Cette partie n’a pas pu s’afficher.', 'تعذّر عرض هذا الجزء.'],
  panneReste: ['Le reste du logiciel fonctionne : vous pouvez changer de section sans fermer l’application.',
               'بقية البرنامج تعمل: يمكنك تغيير القسم دون إغلاق التطبيق.'],
  reessayer: ['Réessayer', 'إعادة المحاولة'],
  copierDetail: ['Copier le détail', 'نسخ التفاصيل'],
  copie: ['Copié', 'تم النسخ'],
  detailTechnique: ['Détail technique', 'التفاصيل التقنية'],
  panneDans: ['Panne survenue dans', 'وقع العطل في'],
  dateInvalide: ['Date invalide — format jj/mm/aaaa', 'تاريخ غير صالح — الصيغة يوم/شهر/سنة'],

  // ── Les refus que la base renvoie ──
  blocManquant: ['Cet écran appelle une fonction que la base n’a pas encore.',
                 'هذه الشاشة تستدعي دالة غير موجودة بعد في القاعدة.'],
  droitRefuse: ['Vous n’avez pas le droit de faire cela.', 'ليس لديك الحق في القيام بذلك.'],

  // ── Les options de confort (BLOC 104) ──
  horsLigneAttente: ['saisie(s) en attente d’envoi, faute de réseau. Elles partiront toutes seules dès que la connexion revient.',
                     'إدخال(ات) في انتظار الإرسال بسبب انقطاع الشبكة. ستُرسَل تلقائيًا فور عودة الاتصال.'],
  horsLigneRefusees: ['Le bureau n’a pas accepté ces saisies faites sans réseau :',
                      'لم يقبل المكتب هذه الإدخالات التي تمت دون شبكة:'],
  compris: ['Compris', 'فهمت'],
  unAgent: ['Un agent', 'عون'],
  enAttenteReseau: ['En attente du réseau…', 'في انتظار الشبكة…'],
  positionNotee: ['Position notée avec la fiche.', 'تم تسجيل الموقع مع الورقة.'],
  positionRefusee: ['Position non partagée : autorisez la localisation dans le navigateur.',
                    'الموقع غير مُشارَك: اسمح بتحديد الموقع في المتصفح.'],
  agentsLibresVoir: ['Agents libres pour le remplacer', 'أعوان متاحون لتعويضه'],
  agentsLibresMasquer: ['Masquer les agents libres', 'إخفاء الأعوان المتاحين'],
  agentsLibresRecherche: ['Recherche des agents libres…', 'جارٍ البحث عن الأعوان المتاحين…'],
  agentsLibresAucun: ['Aucun agent libre du même site ou de la même ville.',
                      'لا يوجد عون متاح في نفس الموقع أو نفس المدينة.'],
  appeler: ['Appeler', 'اتصال'],
  memeSite: ['même site', 'نفس الموقع'],
  memePrincipal: ['même site principal', 'نفس الموقع الرئيسي'],
  memeVille: ['même ville', 'نفس المدينة'],
  auRepos: ['au repos', 'في راحة'],
  pasEncorePointe: ['pas encore pointé', 'لم يُسجَّل بعد'],

  // ── Le reste ──
  chargement: ['Chargement…', 'جارٍ التحميل…'],
  ajouterNote: ['Ajouter une note', 'إضافة ملاحظة'],
  voirNoteEcrite: ['Voir la note écrite', 'عرض نص الملاحظة'],
  agentConcerne: ['Agent concerné', 'العون المعني'],
  quiTientLePoste: ['Qui tient le poste à sa place', 'مَن يشغل المنصب مكانه'],
  faitLegaliser: ['Ce que l’agent a fait légaliser', 'ما صادق عليه العون'],
  soldeLegalise: ['Solde de compte légalisé', 'تصفية الحساب مُصادَق عليها'],
  demissionLegalisee: ['Démission légalisée', 'الاستقالة مُصادَق عليها'],
  notesToutes: ['Les vôtres, et celles de tout le monde — avec l’auteur et la date.',
                'ملاحظاتك وملاحظات الجميع — مع الكاتب والتاريخ.'],
  notesCarnet: ['Votre carnet. Personne d’autre ne les lit, hormis l’administrateur.',
                'دفترك. لا يقرؤها أحد غيرك، باستثناء المدير.'],
  noteCourt: ['Note', 'ملاحظة'],
  noteLe: ['noté le', 'سُجِّلت في'],
  modifiee: ['modifiée', 'مُعدَّلة'],
  par: ['par', 'بواسطة'],
  compteSupprime: ['un compte supprimé', 'حساب محذوف'],
  motLe: ['le', 'في'],
  jourFerie: ['jour férié', 'يوم عيد'],
  ferieAide: ['Cela ne change rien au pointage : marquez la journée comme d’habitude.',
              'هذا لا يغير شيئًا في التسجيل: سجّل اليوم كالمعتاد.'],
  reserveSuperviseurs: ['Cet espace est réservé aux superviseurs.',
                        'هذا الفضاء مخصص للمشرفين.'],

  // ── BLOC 101 : les six permissions nouvelles ──
  perm_demander_conge: ['Créer des demandes de congé', 'إنشاء طلبات العطلة'],
  perm_demander_avance: ['Créer des demandes d’avance', 'إنشاء طلبات التسبيق'],
  perm_voir_soldes_conges: ['Voir les soldes de congé', 'الاطلاع على أرصدة العطل'],
  perm_remettre_tenues: ['Remettre et récupérer des tenues', 'تسليم واسترجاع البذلات'],
  perm_inventaire_site: ['Faire l’inventaire du site', 'جرد الموقع'],
  rechargerPage: ['Recharger la page', 'إعادة تحميل الصفحة'],
  perm_demander_materiel: ['Demander des tenues', 'طلب البذلات'],

  // ── Les types de note, lus en arabe ──
  note_remplacement: ['Remplacement', 'تعويض'],
  note_demission: ['Démission', 'استقالة'],
  note_sortie: ['Sortie', 'مغادرة'],
  note_solde_legalise: ['Solde légalisé', 'رصيد مصادق عليه'],
  note_nouvel_agent: ['Nouvel agent', 'عون جديد'],
  note_malade: ['Maladie', 'مرض'],
  note_conge: ['Congé', 'عطلة'],
  noteLong_remplacement: ['Remplacement', 'تعويض'],
  noteLong_demission: ['Démission', 'استقالة'],
  noteLong_sortie: ['Sortie', 'مغادرة'],
  noteLong_solde_legalise: ['Réception du solde de compte légalisé', 'استلام رصيد الحساب المصادق عليه'],
  noteLong_nouvel_agent: ['Nouvel agent ajouté', 'إضافة عون جديد'],
  noteLong_malade: ['Agent malade', 'عون مريض'],
  noteLong_conge: ['Agent en congé', 'عون في عطلة'],

  // ── Les demandes du téléphone ──
  nouvelleDemande: ['Nouvelle demande', 'طلب جديد'],
  demandeConge: ['Congé', 'عطلة'],
  demandeAvance: ['Avance', 'تسبيق'],
  demandeMateriel: ['Tenue', 'بذلة'],
  choisirAgent: ['Choisir un agent…', 'اختر عونًا…'],
  choisirSite: ['Choisir un site…', 'اختر موقعًا…'],
  dateDu: ['Du', 'من'],
  dateAu: ['Au', 'إلى'],
  motifFacultatif: ['Motif (facultatif)', 'السبب (اختياري)'],
  demandeEnvoyee: ['Demande envoyée. L’administrateur vous répondra ici.',
                   'تم إرسال الطلب. سيجيبك المدير هنا.'],
  soldeReste: ['Jours de congé restants', 'أيام العطلة المتبقية'],
  aucunePermissionDemande: ['L’administrateur ne vous a ouvert aucune demande pour l’instant.',
                            'لم يفتح لك المدير أي طلب حتى الآن.'],
  quantite: ['Quantité', 'الكمية'],
  article: ['Article', 'الصنف'],
  autreArticle: ['Autre (écrire ci-dessous)', 'آخر (اكتب أدناه)'],
  quoiBesoin: ['De quoi avez-vous besoin ?', 'ماذا تحتاج؟'],
  prendrePhoto: ['Prendre une photo', 'التقاط صورة'],
  photoAjoutee: ['Photo ajoutée', 'تمت إضافة الصورة'],
  retirerPhoto: ['Retirer la photo', 'حذف الصورة'],
  congesDemandes: ['Congés et avances demandés', 'العطل والتسبيقات المطلوبة'],
  materielDemande: ['Tenue demandée', 'البذلة المطلوبة'],
  annulerDemande: ['Retirer la demande', 'سحب الطلب'],
  st_en_attente: ['En attente', 'في الانتظار'],
  st_approuvee: ['Approuvée', 'مقبولة'],
  st_confirmee: ['Acceptée', 'مقبولة'],
  st_acceptee: ['Acceptée', 'مقبولة'],
  st_refusee: ['Refusée', 'مرفوضة'],
  st_livree: ['Livrée', 'مُسلَّمة'],
  dirhams: ['DH', 'درهم'],
  jours: ['jours', 'أيام'],

  // ── Les tenues, sur place ──
  tenues: ['Tenues', 'البذلات'],
  tenuesDuSite: ['Tenues et matériel du site', 'بذلات ومعدات الموقع'],
  remettre: ['Remettre', 'تسليم'],
  recuperer: ['Récupérer', 'استرجاع'],
  detient: ['Détient', 'لديه'],
  rienDetenu: ['Aucun agent de ce site ne détient de tenue.', 'لا يحمل أي عون في هذا الموقع بذلة.'],
  remettreTenue: ['Remettre une tenue', 'تسليم بذلة'],
  enStock: ['en stock', 'في المخزون'],
  faireInventaire: ['Faire l’inventaire', 'إجراء الجرد'],
  inventaireEnregistre: ['Inventaire enregistré.', 'تم حفظ الجرد.'],
  ajouterLigne: ['Ajouter une ligne', 'إضافة سطر'],
  etat_bon: ['Bon état', 'حالة جيدة'],
  etat_use: ['Usé', 'مُستهلَك'],
  etat_hors_service: ['Hors service', 'معطّل'],
  remarqueFacultative: ['Remarque (facultatif)', 'ملاحظة (اختياري)'],
  enregistrerInventaire: ['Enregistrer l’inventaire', 'حفظ الجرد'],
  derniersInventaires: ['Derniers inventaires', 'آخر عمليات الجرد'],
  fait: ['Fait.', 'تم.'],

  // ── La quatrième liste (BLOC 132) ──
  contrasteFort: ['Contraste fort', 'تباين قوي'],
  envoyerFicheQ: ['Envoyer la fiche ?', 'إرسال الورقة؟'],
  plusModifiable: ['Vous ne pourrez plus la modifier, sauf si le bureau vous la retourne.',
                   'لن تتمكن من تعديلها بعد ذلك، إلا إذا أعادها لك المكتب.'],
  envoyer: ['Envoyer', 'إرسال'],
  aucunAgentTrouve: ['Aucun agent ne correspond à cette recherche.', 'لا يوجد عون يطابق هذا البحث.'],
  effacerRecherche: ['Effacer la recherche', 'مسح البحث'],
  envoyeeA: ['Envoyée à', 'أُرسلت على الساعة'],
  relacherActualiser: ['Relâchez pour actualiser', 'اترك للتحديث'],
  tirerActualiser: ['Tirez pour actualiser', 'اسحب للتحديث'],
  actualisation: ['Actualisation…', 'جارٍ التحديث…'],
  reponseBureau: ['Réponse du bureau', 'جواب المكتب'],
  annulerDemandeQ: ['Retirer cette demande ?', 'سحب هذا الطلب؟'],
  motDePasseOublie: ['Mot de passe oublié ?', 'نسيت كلمة المرور؟'],
  mdpOublieAide: ['Écrivez votre nom d’utilisateur : l’administrateur recevra la demande et vous donnera un nouveau mot de passe.',
                  'اكتب اسم المستخدم: سيتلقى المدير الطلب ويمنحك كلمة مرور جديدة.'],
  mdpDemandeEnvoyee: ['Demande envoyée. L’administrateur vous donnera un nouveau mot de passe.',
                      'تم إرسال الطلب. سيمنحك المدير كلمة مرور جديدة.'],
  changerMotDePasse: ['Changer mon mot de passe', 'تغيير كلمة المرور'],
  nouveauMotDePasse: ['Nouveau mot de passe', 'كلمة المرور الجديدة'],
  retaperMotDePasse: ['Retapez le nouveau mot de passe', 'أعد كتابة كلمة المرور الجديدة'],
  mdpTropCourt: ['Au moins 8 caractères.', 'ثمانية أحرف على الأقل.'],
  mdpDifferents: ['Les deux mots de passe ne sont pas identiques.', 'كلمتا المرور غير متطابقتين.'],
  rappelLe: ['Rappel le', 'تذكير في'],
  meRappeler: ['Me la rappeler le (facultatif)', 'ذكّرني بها في (اختياري)'],
  // ── L'assistant du superviseur (Assistant 383 / 384) ──
  asstQuiManque: ['Qui manque à mon site ?', 'من الغائب في موقعي؟'],
  asstDemander: ['Demander', 'اسأل'],
  asstPersonne: ['personne ne manque', 'لا أحد غائب'],
  asstAucunSite: ['Aucun site à votre nom aujourd’hui.', 'لا يوجد موقع باسمك اليوم.'],
  asstDemandePour: ['Demande pour le', 'طلب ليوم'],
  asstChoisirSite: ['Choisissez le site, puis « Envoyer au bureau ».', 'اختر الموقع، ثم «إرسال إلى المكتب».'],
  asstJeComprends: ['Je comprends : « qui manque à mon site ? »', 'أفهم: «من الغائب في موقعي؟»'],
  asstEtRemplacant: [' et « il me faut un remplaçant pour … demain »', ' و«أحتاج معوِّضًا لـ… غدًا»'],
  asstPasEnvoye: ['Pas envoyé :', 'لم يُرسَل:'],
  asstEnvoyee: ['Demande envoyée au bureau. La réponse s’affichera ici.', 'تم إرسال الطلب إلى المكتب. سيظهر الجواب هنا.'],
  asstLeBureau: ['Le bureau :', 'المكتب:'],
  asstVu: ['Vu', 'تمت القراءة'],
  asstEnvoyerBureau: ['Envoyer au bureau', 'إرسال إلى المكتب'],
  // ── La cinquième liste (BLOC 134) ──
  feriesAVenir: ['Prochains jours fériés', 'العطل الرسمية المقبلة'],
  aucunFerie: ['Aucun jour férié prévu pour l’instant.', 'لا توجد عطلة رسمية مبرمجة حاليًا.'],
  resteAvantLimite: ['Temps restant pour envoyer la fiche', 'الوقت المتبقي لإرسال الورقة'],
  limitePassee: ['Heure limite passée', 'تجاوزت الساعة القصوى'],
  avant: ['avant', 'قبل'],
  heuresCourt: ['h', 'س'],
  minutesCourt: ['min', 'د'],
  proposerCandidat: ['Proposer un candidat', 'اقتراح مرشح'],
  mesCandidats: ['Mes candidats', 'مرشحيّ'],
  nomCandidat: ['Nom et prénom du candidat', 'الاسم الكامل للمرشح'],
  telephoneCandidat: ['Téléphone', 'الهاتف'],
  cinCandidat: ['C.I.N.', 'رقم البطاقة الوطنية'],
  candidatEnvoye: ['Candidat envoyé. Le bureau vous répondra ici.', 'تم إرسال المرشح. سيجيبك المكتب هنا.'],
  confierSites: ['Confier mes sites pendant un congé', 'إسناد مواقعي خلال العطلة'],
  confierAide: ['Pendant ces jours, votre collègue pointe vos sites à votre place.',
                'خلال هذه الأيام، يسجّل زميلك الحضور في مواقعك بدلًا منك.'],
  choisirCollegue: ['Choisir un collègue…', 'اختر زميلًا…'],
  aucunCollegue: ['Aucun collègue des mêmes sociétés.', 'لا يوجد زميل من نفس الشركات.'],
  confier: ['Confier', 'إسناد'],
  sitesConfiesA: ['Sites confiés à', 'المواقع مسندة إلى'],
  sitesRecusDe: ['Sites reçus de', 'مواقع مستلمة من'],
  chercherRemplacant: ['Nom ou téléphone…', 'الاسم أو الهاتف…'],
  confirmerArrivee: ['Remplaçant arrivé', 'وصل النائب'],
  arriveA: ['Arrivé à', 'وصل على الساعة'],
  pieceJointe: ['Pièce jointe (photo ou PDF)', 'مرفق (صورة أو PDF)'],
  ouvrirPiece: ['Ouvrir la pièce jointe', 'فتح المرفق'],
  choisirFichier: ['Choisir un fichier', 'اختيار ملف'],
  compteBloque: ['Ce compte est bloqué : demandez à l’administrateur de le débloquer.',
                 'هذا الحساب محظور: اطلب من المدير فتحه.'],
}

/** Le mot, dans la langue demandée. */
export function mot(cle: string, langue: Langue): string {
  const m = MOTS[cle]
  if (!m) return cle
  return langue === 'ar' ? m[1] : m[0]
}

/* ────────────────────────────────────────────────────────────────────
 *  LA LANGUE AVANT D'ÊTRE ENTRÉ
 *
 *  La page de connexion paraît AVANT qu'on sache qui entre : sa langue
 *  ne peut pas venir du compte, puisqu'il n'y a pas encore de compte.
 *  Elle vient donc du POSTE, et le choix fait là est gardé pour la
 *  fois suivante.
 *
 *  Dès qu'on est entré, la langue du compte reprend la main et se
 *  recopie ici : le superviseur qui a mis son compte en arabe trouve
 *  l'écran de connexion déjà en arabe au prochain passage, sans avoir
 *  rien à redemander.
 * ──────────────────────────────────────────────────────────────────── */
const CLE_LANGUE_POSTE = 'langue-poste'

export function langueDuPoste(): Langue {
  try {
    const v = localStorage.getItem(CLE_LANGUE_POSTE)
    if (v === 'ar' || v === 'fr') return v
    // Rien de noté : on suit le navigateur, qui en sait déjà un peu.
    return (navigator.language ?? '').startsWith('ar') ? 'ar' : 'fr'
  } catch { return 'fr' }
}

export function poserLangueDuPoste(l: Langue) {
  try { localStorage.setItem(CLE_LANGUE_POSTE, l) } catch { /* navigation privée */ }
}

/* ────────────────────────────────────────────────────────────────────
 *  LES REFUS QUE LA BASE RENVOIE
 *
 *  Un refus est écrit en français DANS la base, et ressort tel quel à
 *  l'écran : le superviseur qui ne lit pas le français reçoit une
 *  phrase qui ne lui dit rien, au moment précis où il a besoin de
 *  comprendre ce qu'on lui refuse.
 *
 *  On les traduit ICI, et non dans le SQL, pour trois raisons : le
 *  bureau doit garder le français, les mois clôturés ne se touchent
 *  pas, et un refus mal traduit en base serait un refus mal traduit
 *  POUR TOUT LE MONDE.
 *
 *  Le « % » de Postgres est rempli avant d'arriver : on retrouve donc
 *  la phrase par son dessin, et l'on reporte la valeur dans l'arabe.
 *  Une phrase qu'on ne reconnaît pas ressort en français — diminuée,
 *  jamais perdue.
 * ──────────────────────────────────────────────────────────────────── */
const REFUS: [string, string][] = [
  // BLOC 132 — mot de passe oublié, depuis l'écran de connexion.
  ['Cette demande n’est pas ouverte.', 'هذا الطلب غير متاح.'],
  ['Écrivez votre nom d’utilisateur.', 'اكتب اسم المستخدم.'],
  ['% agent(s) ne sont pas encore pointés.', '% عون(أعوان) لم يُسجَّلوا بعد.'],
  ['Action réservée au bureau et aux superviseurs.', 'إجراء خاص بالمكتب والمراقبين.'],
  ['Agent introuvable.', 'العون غير موجود.'],
  ['Ce poste n’est pas autorisé pour votre compte. Demandez à l’administrateur de l’autoriser.',
   'هذا الجهاز غير مسموح به لحسابك. اطلب من المدير السماح به.'],
  ['Ce site ne vous a pas été confié ce jour-là.', 'لم يُسنَد إليك هذا الموقع في ذلك اليوم.'],
  ['Ce site ne vous a pas été confié.', 'لم يُسنَد إليك هذا الموقع.'],
  ['Ce site ne vous est pas confié ce jour-là.', 'هذا الموقع ليس مُسنَدًا إليك في ذلك اليوم.'],
  ['Ce site ne vous est pas confié.', 'هذا الموقع ليس مُسنَدًا إليك.'],
  ['Cet agent n’appartient pas à la société de la note.', 'هذا العون لا ينتمي إلى شركة الملاحظة.'],
  ['Cet agent n’est pas sur un site qui vous est confié.', 'هذا العون ليس في موقع مُسنَد إليك.'],
  ['Cette fiche est déjà soumise.', 'هذه الورقة مُرسَلة من قبل.'],
  ['Cette fiche est verrouillée par l’administrateur.', 'هذه الورقة مقفلة من طرف المدير.'],
  ['Cette fiche est verrouillée.', 'هذه الورقة مقفلة.'],
  ['Cette fiche n’est plus un brouillon.', 'لم تعد هذه الورقة مسودة.'],
  ['Cette note n’est pas la vôtre.', 'هذه الملاحظة ليست لك.'],
  // Liste 8 (BLOC 136).
  ['Connectez-vous.', 'سجّل الدخول.'],
  ['Vingt collègues au plus dans une note.', 'عشرون زميلا على الأكثر في ملاحظة واحدة.'],
  ['Cette société ne vous a pas été confiée.', 'لم تُسنَد إليك هذه الشركة.'],
  ['Connectez-vous pour écrire une note.', 'سجّل الدخول لكتابة ملاحظة.'],
  ['Dites QUI est remplacé.', 'حدِّد مَن يُعوَّض.'],
  ['Dites pour quel site : un remplaçant sert toutes les sociétés.',
   'حدِّد الموقع: النائب يعمل لدى كل الشركات.'],
  ['Dites quelle ligne annuler.', 'حدِّد السطر المراد إلغاؤه.'],
  ['Dites qui le remplace : un poste vide est un poste perdu.',
   'حدِّد مَن يعوّضه: المنصب الفارغ منصب ضائع.'],
  ['Désactivé par l’administrateur.', 'مُعطَّل من طرف المدير.'],
  ['Fiche déjà soumise : demandez au bureau de vous la retourner.',
   'الورقة مُرسَلة: اطلب من المكتب إرجاعها إليك.'],
  ['Fiche introuvable.', 'الورقة غير موجودة.'],
  ['Genre de journée inconnu : « % ».', 'نوع اليوم غير معروف: « % ».'],
  ['La date de sortie est obligatoire.', 'تاريخ المغادرة إلزامي.'],
  ['La lettre « % » n’est pas un type de garde connu.', 'الحرف « % » ليس نوع حراسة معروفًا.'],
  ['La section « % » ne vous a pas été confiée.', 'القسم « % » لم يُسنَد إليك.'],
  ['Le % n’est pas encore arrivé.', 'لم يحِن % بعد.'],
  ['Le mois de %/% est clôturé : demandez sa réouverture.',
   'شهر %/% مُقفَل: اطلب إعادة فتحه.'],
  ['Le montant ne peut pas être négatif.', 'لا يمكن أن يكون المبلغ سالبًا.'],
  ['Note introuvable.', 'الملاحظة غير موجودة.'],
  ['Planifiez un agent OU un remplaçant, pas les deux.', 'خطِّط لعون أو لنائب، لا للاثنين.'],
  ['Proposez pour un agent OU pour un remplaçant, pas les deux.',
   'اقترح لعون أو لنائب، لا للاثنين.'],
  ['Remplaçant introuvable.', 'النائب غير موجود.'],
  ['Site introuvable.', 'الموقع غير موجود.'],
  ['Une demande est déjà en attente pour %.', 'هناك طلب في الانتظار بخصوص %.'],
  ['Une note vide ne s’enregistre pas : choisissez un type, ou écrivez.',
   'الملاحظة الفارغة لا تُحفَظ: اختر نوعًا أو اكتب.'],
  // BLOC 101
  ['Action réservée à : %. Rôle actuel : %.', 'إجراء مخصص لـ: %. الدور الحالي: %.'],
  ['Les dates du congé sont obligatoires.', 'تواريخ العطلة إلزامية.'],
  ['La date de fin doit être après la date de début.', 'يجب أن يكون تاريخ النهاية بعد تاريخ البداية.'],
  ['Un congé de plus de soixante jours se demande au bureau.',
   'العطلة التي تتجاوز ستين يومًا تُطلب من المكتب.'],
  ['Plafond de 18 jours de congé dépassé pour % : % jours déjà pris ou prévus, % de plus.',
   'تم تجاوز سقف 18 يوم عطلة لسنة %: % أيام مأخوذة أو مبرمجة، و% إضافية.'],
  ['Le montant de l’avance doit être positif.', 'يجب أن يكون مبلغ التسبيق موجبًا.'],
  ['Le montant de l’avance est trop élevé.', 'مبلغ التسبيق مرتفع جدًا.'],
  ['Genre de demande inconnu.', 'نوع الطلب غير معروف.'],
  ['Cette demande n’est plus en attente.', 'هذا الطلب لم يعد في الانتظار.'],
  ['Article introuvable.', 'الصنف غير موجود.'],
  ['La quantité doit être positive.', 'يجب أن تكون الكمية موجبة.'],
  ['Stock insuffisant : il en reste %.', 'المخزون غير كافٍ: المتبقي %.'],
  ['Cet agent n’en détient que %.', 'هذا العون لا يحمل سوى %.'],
  ['Un inventaire vide ne s’enregistre pas.', 'الجرد الفارغ لا يُحفَظ.'],
  ['Chaque ligne d’inventaire a un nom et une quantité.', 'كل سطر في الجرد له اسم وكمية.'],
  ['Dites ce dont vous avez besoin.', 'حدِّد ما تحتاجه.'],
  // BLOC 104
  ['Position illisible.', 'الموقع غير مقروء.'],
  // BLOC 134
  ['Écrivez le nom du candidat.', 'اكتب اسم المرشح.'],
  ['Photo refusée.', 'الصورة مرفوضة.'],
  ['Action réservée à l’administrateur.', 'إجراء مخصص للمدير.'],
  ['Seul un superviseur confie ses sites.', 'المشرف وحده يسند مواقعه.'],
  ['La date de début est déjà passée.', 'تاريخ البداية قد مضى.'],
  ['Soixante jours au plus.', 'ستون يومًا على الأكثر.'],
  ['Choisissez un collègue superviseur.', 'اختر زميلًا مشرفًا.'],
  ['Ce collègue n’a pas accès à toutes vos sociétés.', 'هذا الزميل لا يملك الولوج إلى كل شركاتك.'],
  ['Vos sites sont déjà confiés sur ces dates.', 'مواقعك مسندة مسبقًا في هذه التواريخ.'],
  ['Aucun remplaçant n’est posé pour cet agent ce jour-là.', 'لا يوجد نائب مسجل لهذا العون في ذلك اليوم.'],
  ['Réglages illisibles.', 'إعدادات غير مقروءة.'],
]

/** Les refus de la base, pour l'essai : on vérifie qu'aucun ne manque. */
export const REFUS_CONNUS = REFUS.map(([fr]) => fr)

/**
 * Traduit un refus venu de la base. Rend la phrase d'origine quand on
 * ne la reconnaît pas : diminuée, jamais perdue.
 */
export function refusTraduit(message: string, langue: Langue): string {
  if (langue !== 'ar' || !message) return message
  // L'apostrophe droite du SQL et la courbe de l'écran sont la même.
  const net = (v: string) => v.replace(/['’]/g, '’').trim()
  const m = net(message)
  for (const [fr, ar] of REFUS) {
    const dessin = net(fr)
    if (!dessin.includes('%')) {
      if (m === dessin) return ar
      continue
    }
    // Un « % » rempli par Postgres : on le retrouve par son dessin et
    // l'on reporte la valeur dans l'arabe, dans le même ordre.
    const rx = new RegExp('^' + dessin.split('%')
      .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$')
    const trouve = rx.exec(m)
    if (!trouve) continue
    let i = 1
    return ar.replace(/%/g, () => trouve[i++] ?? '%')
  }
  return message
}
