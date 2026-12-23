/**
 * L'ASSISTANT — LE GRAND DICTIONNAIRE (option « Comprendre toutes les
 * façons d'écrire »).
 *
 * Rien que des données : chaque façon d'écrire un mot (darija en
 * lettres latines, darija en lettres arabes, français parlé, anglais,
 * fautes courantes) ramenée au mot français que l'assistant connaît
 * déjà. La phrase suit ensuite les mêmes règles que le français.
 *
 * Le panneau ne charge ce fichier qu'à la première ouverture de
 * l'assistant : il ne pèse rien sur les autres écrans.
 *
 * La darija en lettres latines (« arabizi ») écrit avec des chiffres
 * les sons qui n'existent pas en français : 3 = ع (a), 7 = ح (h),
 * 9 = ق (q/k), 5 = خ (kh), 2 = ء, 8 ou 4 = غ (gh). Chacun l'écrit à sa
 * façon : « lyoum », « liouma », « lyouma » ; « ch7al », « chhal »,
 * « shhal ». Le squelette (plus bas) ramène ces variantes à une seule.
 */
import { ECRANS, distance, normaliser } from './assistant.ts'

/** Le mot que l'assistant connaît → toutes les façons de l'écrire. */
const VARIANTES: Record<string, string[]> = {
  // ── Les questions ──
  qui: ['chkoun', 'chkon', 'chkun', 'achkoun', 'chkoune', 'shkoun', 'shkon', 'chkoon', 'chekoun', 'chkouna',
        'achkon', 'mnou', 'menou', 'chkouni', 'شكون', 'شكوني', 'مين', 'منو', 'quiest', 'ki'],
  combien: ['ch7al', 'chhal', 'ch3al', 'shhal', 'sh7al', 'chehal', 'chal', 'ch7l', 'chhl', '9ddach', '9addach',
            'qaddach', 'qeddach', 'gddach', 'kaddach', 'kddach', 'chhal mn', 'شحال', 'قداش', 'كم', 'cmb', 'cbn',
            'combine', 'conbien', 'cobien', 'combein'],
  quoi: ['chno', 'chnou', 'achno', 'achnou', 'chnowa', 'chnouwa', 'chnahoma', 'chnahouma', 'ach', 'chnu',
         'شنو', 'اشنو', 'واش', 'qoi', 'koi', 'quoa'],
  ou: ['fein', 'fayn', 'fen', 'feen', 'fyn', 'fine', 'fain', 'فين', 'اين', 'أين'],
  quand: ['imta', 'emta', 'imtah', 'fo9ach', 'fou9ach', 'fwa9ach', 'foqach', 'fawqach', 'امتى', 'فوقاش', 'qand'],
  comment: ['kifach', 'kifash', 'kif', 'kifch', 'kifech', 'kifah', 'كيفاش', 'كيف', 'cmt', 'commen', 'coment'],
  pourquoi: ['3lach', 'alach', '3lash', '3lah', '3la ach', 'lach', 'علاش', 'لماذا', 'pk', 'pq', 'pourkoi', 'prq',
             'pourquoa', 'pourqoi'],
  est: ['wach', 'wash', 'was', 'واش', 'estce', 'esque', 'eske'],

  // ── Les lettres du pointage ──
  absent: ['ghayb', 'ghayeb', 'ghaib', 'ghayib', 'ghaieb', 'ghaeb', '8ayb', '4ayb', 'ghab', 'ghabt', 'majach',
           'majash', 'ma ja', 'ma jach', 'majatch', 'ma jatch', 'ma khdamch', 'makhdamch', 'makhdemch',
           'غايب', 'غائب', 'ماجاش', 'abs', 'absant', 'absnt', 'abscent', 'absant', 'absen', 'absente', 'absant'],
  absents: ['ghaybin', 'ghaybine', 'ghaybeen', 'ghayben', 'ghaybin', 'ghabo', 'ghabou', 'ghabu', 'majawch',
            'ma jawch', 'majawsh', 'غايبين', 'غائبين', 'absants', 'abscents'],
  present: ['hader', '7ader', 'hadir', '7adir', 'hadr', 'hadra', '7adra', 'hadrin', '7adrin', 'hadrine', 'kayn',
            'kayen', 'kaynin', 'jaw', 'ja', 'jat', 'حاضر', 'حاضرين', 'كاين', 'presant', 'presnt',
            'prsent', 'p'],
  malade: ['mrid', 'mred', 'mrida', 'mriida', 'mrd', 'mrad', 'mradin', 'mardin', 'mridin', 'mrida', 'mard',
           'lmard', 'maladi', 'malad', 'mlade', 'مريض', 'مريضة', 'مراض', 'مرضى', 'sick'],
  conge: ['konji', 'conji', 'conje', 'kongi', 'konje', '3otla', 'l3otla', 'otla', '3otlat', 'vacance', 'vacs',
          'عطلة', 'كونجي', 'congee', 'conger', 'cong'],
  repos: ['raha', 'ra7a', 'r7a', 'mrta7', 'mertah', 'rta7', 'راحة', 'rpos', 'repo', 'reppos'],

  // ── Les jours et les mois ──
  aujourdhui: ['lyoum', 'lyom', 'elyoum', 'lyouma', 'liouma', 'lyoma', 'lioum', 'lyouum', 'liyoum', 'l youm',
               'had nhar', 'hadnhar', 'had nhar', 'nhar dyal lyoum', 'اليوم', 'ليوم', 'ajd', 'auj', 'aujourd',
               'aujourdui', 'ojourdui', 'aujoudhui', 'ajourdhui', 'aujrdhui', 'today'],
  hier: ['lbareh', 'lbarh', 'lbare7', 'lbar7', 'elbareh', 'bare7', 'bareh', 'lbari7', 'l bare7', 'lbere7',
         'البارح', 'لبارح', 'امس', 'أمس', 'hiere', 'yer'],
  demain: ['ghedda', 'ghda', 'ghadda', 'ghdda', 'ghedwa', 'ghodwa', 'ghada', '8edda', '4edda', 'ghdwa',
           'غدا', 'غدوة', 'demin', 'deamin', 'dmain'],
  avanthier: ['wlbare7', 'wlbareh', 'lwel lbare7', 'lwel lbareh', 'awel lbare7', 'qbl lbare7', '9bel lbare7',
              'قبل البارح'],
  apresdemain: ['b3d ghedda', 'ba3d ghda', 'b3d ghda', 'ba3d ghedda', 'baad ghda', 'بعد غدا'],
  mois: ['chhar', 'chher', 'cheher', 'shhar', 'chehar', 'chhr', 'ch7ar', 'chahr', 'lchhar', 'شهر', 'الشهر',
         'moi', 'mios', 'mosi'],
  semaine: ['simana', 'smana', 'ssimana', 'osbou3', 'ousbou3', 'سيمانة', 'اسبوع', 'semain', 'smaine'],
  dernier: ['li fat', 'lfayt', 'lfat', 'li daz', 'lidaz', 'lmadi', 'li 9bel', 'li qbel', 'li mcha', 'li fatt',
            'الفايت', 'اللي فات', 'الماضي', 'derneir', 'dernie', 'passer'],
  prochain: ['jay', 'ljay', 'li jay', 'lijay', 'jayy', 'جاي', 'الجاي', 'prochin', 'prochaine'],

  // ── Les choses de Pointage ──
  salaire: ['khlass', 'khlas', 'l5las', '5las', 'lkhlas', 'salir', 'salair', 'saliir', 'ojra', 'lojra', 'l2ojra',
            'flous', 'lflous', 'خلاص', 'الخلاص', 'اجرة', 'أجرة', 'راتب', 'salere', 'salarie', 'slaire'],
  agents: ['3ommal', 'l3ommal', 'khddama', 'lkhddama', 'khdama', 'nas', 'wa7ed', 'wahed', 'wahd', '3amel',
           'l3amel', 'mwadafin', 'عمال', 'العمال', 'عامل', 'خدامة', 'agen', 'agnets', 'ajents'],
  travaille: ['khdam', 'khdama', 'khddam', 'kaykhdem', 'kaykhdam', 'kheddam', 'khedam', 'kaykhdmo', 'khdmo',
              'khdemt', 'kheddem', 'خدام', 'كيخدم', 'يخدم', 'يعمل', 'travay', 'travaile'],
  travaillent: ['khdamin', 'khddamin', 'kheddamin', 'kaykhdmou', 'خدامين'],
  jours: ['iyam', 'ayam', 'liyam', 'nhar', 'nharat', 'nhour', 'ايام', 'أيام', 'jrs', 'jous'],
  site: ['blassa', 'plassa', 'blasa', 'lblasa', 'lblassa', 'lmawqi3', 'mawqi3', 'chantie', 'chanti', 'موقع',
         'الموقع', 'بلاصة', 'sit', 'stie', 'siite'],
  contrat: ['contra', 'lcontra', 'kontra', '3a9d', '3aqd', 'l3a9d', 'عقد', 'العقد', 'kontrat', 'contart', 'contract'],
  cin: ['lbita9a', 'bita9a', 'btaqa', 'lbtaqa', 'la carte', 'lakart', 'karta', 'بطاقة', 'البطاقة'],
  telephone: ['tilifoun', 'tilifon', 'tlifoun', 'nemra', 'nmra', 'ra9m', 'raqm', 'portabl', 'tel', 'tele',
              'تيليفون', 'نمرة', 'رقم', 'telefone', 'telphone', 'telefon'],
  embauche: ['dkhel', 'dkhal', 'bda', 'bda ykhdem', 'tkhddem', 'embouche', 'ambauche', 'enbauche'],
  sortis: ['khrej', 'khraj', 'khrjo', 'mcha', 'mchaw', 'msha', 'خرج', 'خرجو', 'sortit'],
  demandes: ['talabat', 'tlabat', 'talab', 'طلبات', 'طلب', 'demende', 'demmandes', 'demandess'],
  paie: ['lpaie', 'lpay', 'pai', 'pae', 'pei'],
  feries: ['3id', 'l3id', 'a3yad', 'l3otal', 'عيد', 'اعياد', 'ferie', 'ferier', 'ferrie'],
  tableau: ['jadwal', 'jdwal', 'جدول', 'tablo', 'tablau', 'tablaeu'],
  resume: ['mol5as', 'molakhas', 'mulakhas', 'mol5s', 'l5olasa', 'khoulasa', 'lkhoulasa', 'kholasa', '5olasa',
           'resumi', 'resumili', 'résumé', 'ملخص', 'خلاصة', 'resumer', 'reusme', 'resum', 'rsume', 'summary',
           'recapitule'],
  compare: ['9aren', 'qaren', 'qarn', 'قارن', 'compar', 'comparre'],
  rappelle: ['fakkarni', 'fekkerni', 'fkerni', 'fakarni', 'fkkrni', 'fekarni', 'fakerni', 'ftakarni', 'dakkarni',
             'فكرني', 'ذكرني', 'rapel', 'rapelle', 'rappel', 'rapple', 'remind'],
  rappels: ['tadkirat', 'tadakir', 'تذكيرات', 'rapels', 'rappeles'],
  aide: ['3awni', '3awenni', '3awnni', 'aawni', 'm3awna', 'عاوني', 'مساعدة', 'aid', 'aidde', 'help'],
  salam: ['slm', 'salamo', 'salamou', 'salam alaykom', 'salamo alaykom', 'ahlan', 'labas', 'lbas', 'cv', 'coucou',
          'bjr', 'bonjoir', 'bonjours', 'السلام', 'سلام', 'مرحبا', 'اهلا'],
  merci: ['choukran', 'chokran', 'shukran', 'chkran', 'baraka', 'barakalahofik', 'barak llah fik', 'mrc', 'mci',
          'thanks', 'thx', 'شكرا', 'بارك الله فيك'],
  alertes: ['tanbihat', 'تنبيهات', 'alerte', 'alrtes', 'allertes'],
  taches: ['chno ndir', 'achno ndir', 'chno khassni ndir', 'chnou ndir', 'khassni ndir', 'dakchi li khass',
           'tache', 'taches', 'taf', 'todo', 'boulot', 'chantiers', 'mahamat', 'مهام', 'شنو ندير', 'tches', 'tahces'],
  ecran: ['lpage', 'safha', 'sfha', 'sf7a', 'l3arda', 'lecran', 'chacha', 'chacha', 'صفحة', 'الصفحة', 'الشاشة',
          'page', 'ecrant', 'ecrn', 'screen'],
  vois: ['katchouf', 'katchof', 'kat chouf', 'tchouf', 'chayf', 'chayef', 'كتشوف', 'شايف', 'voit', 'voie', 'voix', 'see'],
  ici: ['hna', 'hnaya', 'hena', 'hnya', 'هنا', 'هنايا'],

  // ── Les verbes ──
  donne: ['3tini', 'a3tini', 'aatini', '3atini', '3tina', 'atini', 'jibli', 'jib li', 'jibli', 'n3tik', 'عطيني',
          'اعطيني', 'جيبلي', 'done', 'donnes', 'donnez'],
  montre: ['werrini', 'warrini', 'warini', 'wrini', 'worini', 'werini', 'werriini', 'choufli', 'chofli', 'chouf',
           'chof', 'وريني', 'شوف', 'montres', 'montrer', 'monter'],
  ouvre: ['7el', '7ell', '7elli', 'hel', 'hell', '7ll', 'fte7', 'fta7', 'ftah', 'حل', 'فتح', 'ouvr', 'ouver',
          'ouvert', 'ouvrire', 'open'],
  mets: ['7ot', '7at', 'hot', '7tt', '7ott', '7oti', '7ott', 'dir', 'dirr', 'dirlo', 'sjel', 'sejjel', 'sajjel',
         'sajel', 'qayed', '9ayed', '9yed', 'حط', 'دير', 'سجل', 'met', 'mettre', 'mete', 'mettez'],
  efface: ['7ayed', 'hayed', '7yd', '7ayd', 'msse7', 'mse7', 'ms7', 'mse7', 'msah', 'حيد', 'مسح', 'effac',
           'efacer', 'effacé', 'eface', 'supprim', 'suprime'],
  cherche: ['9elleb', 'qalleb', 'qelleb', '9leb', 'qalab', 'قلب', 'cherch', 'chercher'],
  fiche: ['lfiche', 'fich', 'fishe'],

  // ── Les petits mots ──
  et: ['wa', 'و'],
  de: ['dial', 'dyal', 'dyel', 'dialt', 'dyalt', 'dyali', 'dialo', 'dyalo', 'mn', 'men', 'ديال', 'من'],
  sur: ['f', 'fi', 'fe', 'في', 'ف'],
  pour: ['3la', 'ala', 'على', 'pr', 'pour'],
  ce: ['had', 'hada', 'hadi', 'hadchi', 'هاد', 'هذا', 'هادي', 'hadak', 'hadik'],
  tous: ['kolchi', 'kulchi', 'koulchi', 'ga3', 'gaa3', 'kamlin', 'kolhom', 'koulhoum', 'كلشي', 'كاملين', 'ga3hom'],
  avec: ['m3a', 'maa', 'mea', 'مع'],
  finit: ['tsala', 'tsali', 'ysali', 'kaysali', 'kaysala', 'ghaysali', 'ghatsali', 'salat', 'kaytsala', 'تسالي', 'يسالي'],
  dans: ['b3d', 'ba3d', 'baad', 'mn daba', 'men daba'],
  maintenant: ['daba', 'db', 'دابا', 'mnt', 'maintenat'],
}

/**
 * Les phrases en plusieurs mots ramenées à un seul (avant le découpage),
 * le plus long d'abord : « chhar li fat » avant « li fat ».
 */
const PHRASES: [string, string][] = Object.entries(VARIANTES)
  .flatMap(([canon, vs]) => vs.filter((v) => v.includes(' ')).map((v) => [normaliser(v), canon] as [string, string]))
  .concat([
    ['chhar li fat', 'mois dernier'], ['chhar lfayt', 'mois dernier'], ['chhar lmadi', 'mois dernier'],
    ['chhar li daz', 'mois dernier'], ['chhar li 9bel', 'mois dernier'], ['chhar li jay', 'mois prochain'],
    ['chhar jay', 'mois prochain'], ['chhar ljay', 'mois prochain'],
    ['had chhar', 'ce mois'], ['hadchhar', 'ce mois'], ['had chher', 'ce mois'], ['had simana', 'cette semaine'],
    ['chno kayn', 'resume'], ['chnou kayn', 'resume'], ['ach kayn', 'resume'], ['achno kayn', 'resume'],
    ['chno katchouf', 'quoi vois'], ['chnou katchouf', 'quoi vois'],
    ['chhal mn wa7ed', 'combien agents'], ['chhal mn wahed', 'combien agents'], ['ch7al mn wa7ed', 'combien agents'],
    ['qu est ce que', 'quoi'], ['qu est ce qu', 'quoi'], ['c est quoi', 'quoi'],
    ['est ce que', ''], ['est ce qu', ''],
    ['n oublie pas', 'rappelle'], ['fais moi penser', 'rappelle'], ['pense a me rappeler', 'rappelle'],
    ['ajoute un rappel', 'rappelle'], ['mets un rappel', 'rappelle'], ['note un rappel', 'rappelle'],
    ['programme un rappel', 'rappelle'], ['cree un rappel', 'rappelle'],
    ['dans quel site', 'ou'], ['sur quel site', 'ou'], ['a quel site', 'ou'],
    ['en arret maladie', 'malade'], ['arret maladie', 'malade'],
    ['n est pas venu', 'absent'], ['ne sont pas venus', 'absents'], ['pas venu', 'absent'], ['pas venus', 'absents'],
    ['qui manque', 'qui absent'], ['qui manquent', 'qui absents'],
  ])
  .sort((a, b) => b[0].length - a[0].length)

/**
 * Le squelette d'un mot : les chiffres de l'arabizi rendus en lettres,
 * « sh » = « ch », « ou » = « u », les « e » muets retirés, les lettres
 * doublées ramenées à une. « ch7al », « chhal », « shhal » ont le même.
 */
export function squelette(mot: string): string {
  return mot
    .replace(/sh/g, 'ch').replace(/kh/g, '5').replace(/gh|8|4/g, 'g')
    .replace(/7/g, 'h').replace(/9|q/g, 'k').replace(/3|2/g, 'a')
    .replace(/ou|oo/g, 'u').replace(/ee|ii/g, 'i').replace(/y/g, 'i')
    .replace(/(?<=.)e/g, '')
    .replace(/(.)\1+/g, '$1')
}

const EXACT = new Map<string, string>()
const PAR_SQUELETTE = new Map<string, string>()
for (const [canon, vs] of Object.entries(VARIANTES)) {
  for (const v of vs) {
    const n = normaliser(v)
    if (n.includes(' ')) continue
    if (!EXACT.has(n)) EXACT.set(n, canon)
    // Les mots très courts (« f », « ja », « p ») : jamais par ressemblance.
    if (n.length >= 4 && /[a-z0-9]/.test(n)) {
      const s = squelette(n)
      if (s.length >= 3 && !PAR_SQUELETTE.has(s)) PAR_SQUELETTE.set(s, canon)
    }
  }
}
const SQUELETTES = [...PAR_SQUELETTE.keys()]

/**
 * Les mots que le français de Pointage connaît déjà : on ne les « corrige »
 * jamais (« fin », « le », « absent »…). Les canoniques en font partie.
 */
const FRANCAIS = new Set<string>([
  ...Object.keys(VARIANTES),
  ...ECRANS.flatMap((e) => e.mots),
  'sorti', 'sortie', 'depart', 'departs', 'partis', 'parti', 'embauche', 'anciennete', 'telephone', 'numero',
  'fin', 'le', 'la', 'les', 'de', 'du', 'des', 'un', 'une', 'en', 'au', 'aux', 'a', 'et', 'ou', 'qui', 'que',
  'quoi', 'mon', 'ma', 'mes', 'son', 'sa', 'ses', 'ce', 'cet', 'cette', 'il', 'elle', 'lui', 'moi', 'tu', 'je',
  'nous', 'vous', 'on', 'sur', 'pour', 'par', 'dans', 'avec', 'sans', 'pas', 'plus', 'moins', 'tout', 'tous',
  'present', 'presents', 'absente', 'absentes', 'malades', 'conges', 'jour', 'mois', 'novembre', 'decembre',
  'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre',
  'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'li', 'fat', 'agent', 'employe',
  'quel', 'quelle', 'quels', 'quelles', 'est', 'sont', 'fait', 'fais', 'faire', 'liste', 'nom', 'noms',
  'paye', 'payer', 'ouvre', 'ouvrir', 'fiche', 'fiches', 'document', 'documents', 'attestation', 'site', 'sites',
  'annexe', 'annexes', 'resume', 'tableau', 'compare', 'point', 'situation', 'semaine', 'heure', 'heures',
])

/**
 * Les mots de la phrase, chacun ramené au mot que l'assistant connaît.
 * Un mot inconnu (un nom d'agent, de site) reste tel quel : seuls les
 * mots du dictionnaire, ou très proches d'eux, sont changés.
 */
export function elargir(mots: string[]): string[] {
  let t = ` ${mots.join(' ')} `
  for (const [p, canon] of PHRASES) {
    if (t.includes(` ${p} `)) t = t.split(` ${p} `).join(` ${canon} `)
  }
  const sortie: string[] = []
  for (const m of t.split(' ').filter(Boolean)) {
    if (FRANCAIS.has(m)) { sortie.push(m); continue }
    const exact = EXACT.get(m)
    if (exact) { sortie.push(...exact.split(' ')); continue }
    // Une autre façon d'écrire le même mot (« liouma », « ghaaayb », « sh7al »).
    if (m.length >= 4 && !/^\d+$/.test(m)) {
      const s = squelette(m)
      const parSquelette = PAR_SQUELETTE.get(s)
      if (parSquelette) { sortie.push(parSquelette); continue }
      // À une lettre près, sur un mot assez long pour ne pas prendre un nom.
      if (s.length >= 6) {
        const proche = SQUELETTES.find((k) => k.length >= 6 && Math.abs(k.length - s.length) <= 1 && distance(s, k) <= 1)
        if (proche) { sortie.push(PAR_SQUELETTE.get(proche)!); continue }
      }
    }
    sortie.push(m)
  }
  return sortie
}

/**
 * Les sujets qui ne sont pas de Pointage : l'assistant le dit poliment
 * au lieu de chercher un agent de ce nom.
 */
export const HORS_SUJET = new Set([
  'meteo', 'pluie', 'soleil', 'weather', 'ta9s', 'tqs', 'football', 'foot', 'match', 'barca', 'raja', 'wydad',
  'recette', 'cuisine', 'tajine', 'blague', 'nokta', 'joke', 'politique', 'election', 'bourse', 'bitcoin', 'crypto',
  'film', 'films', 'serie', 'musique', 'chanson', 'traduis', 'traduire', 'translate', 'capitale', 'president',
  'roi', 'actualite', 'actualites', 'news', 'horoscope', 'poeme', 'chatgpt', 'google', 'youtube',
  'facebook', 'instagram', 'tiktok', 'whatsapp', 'voiture', 'priere', 'equation', 'temps',
])

/** Ce que reçoit comprendre() (lib/assistant.ts) quand le dictionnaire est chargé. */
export const LEXIQUE = { elargir, horsSujet: HORS_SUJET }
