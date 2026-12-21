import type { Bloc, ChampContrat, ModeleContrat } from './contratsModeles'
import { CHAMPS_SOCIETE } from './champsSociete'

/**
 * DONNER À CHAQUE CHAMP SA PLACE DANS LE TEXTE.
 *
 * Un champ du panneau de gauche ne remplit le document que si le texte
 * porte son repère « {{id}} ». Or la plupart des documents RH ont été
 * recopiés de leur papier tels quels : « السيد », « الساكن », « رقم
 * البطاقة التعريف الوطنية », ou des pointillés « ………… ». Le panneau
 * proposait « Nom et prénom », on le tapait, et rien ne bougeait sur la
 * page : il n'y avait nulle part où l'écrire.
 *
 * Ici, au moment d'ouvrir le document, chaque champ DÉCLARÉ retrouve sa
 * place, de trois façons, de la plus sûre à la moins sûre :
 *
 *   1. Des pointillés juste après un libellé qui le désigne
 *      (« رقم : ………… », « Montant : …… ») deviennent ce champ.
 *   2. Une ligne qui n'est QUE le libellé (« السيد », « الساكن »)
 *      reçoit le champ à sa suite, comme on l'écrirait à la main.
 *   3. Un champ qui n'a toujours aucune place est écrit au bout de la
 *      ligne qui l'annonce (« طنجة في ») ; la date, à défaut, reçoit une
 *      ligne à elle juste avant la signature (« حرر بتاريخ »). Un autre
 *      champ resté sans place sort du panneau : il ne remplissait rien.
 *
 * On ne crée JAMAIS de champ ici : on ne place que ceux que le document
 * déclare déjà. Des pointillés qu'on ne sait pas relier restent des
 * pointillés — ils s'impriment comme sur le formulaire papier, et
 * l'administrateur peut les désigner lui-même dans « Modifier ».
 *
 * Le texte n'est pas réécrit en base : c'est fait à l'ouverture, à
 * l'identique à chaque fois. Un document où tout est déjà relié ressort
 * tel quel, au caractère près.
 */

const sansAccents = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Les pointillés de remplissage, sous toutes leurs formes. */
const TROU = /(?:[.…]{2,}|…|_{3,}|-{5,})/g
const UN_TROU = /(?:[.…]{2,}|…|_{3,}|-{5,})/

/**
 * CE QU'UN LIBELLÉ ANNONCE, par identifiant de champ. Les deux langues,
 * parce que les documents du groupe mêlent l'arabe et le français.
 */
const LIBELLES: Record<string, RegExp> = {
  nom: /\b(nom|prénom|prenom|monsieur|madame|m\.|mme)\b|الاسم الكامل|الاسم|السيد\s*\/?\s*ة?|المدعو|المعني بالأمر/i,
  cin: /\bc\.?i\.?n\.?\b|carte.{0,12}identité|البطاقة الوطنية|بطاقة التعريف(?: الوطنية)?(?: رقم| عدد)?|التعريف الوطنية(?: رقم| عدد)?|بطاقته الوطنية(?: عدد)?/i,
  adresse: /\b(adresse|domicile|demeurant)\b|العنوان|عنوانه|الساكن(?: ب)?|القاطن(?: ب)?/i,
  fait_a: /\b(fait à|lieu)\b|حرر ب|بمدينة/i,
  fait_le: /\b(date|fait le|le)\b|التاريخ|بتاريخ|حرر في|طنجة في/i,
  montant: /\b(montant|somme)\b|مبلغ|المبلغ|بالأرقام/i,
  fonction: /\b(fonction|qualité|poste|qualification)\b|الوظيفة|الصفة|بصفته|المنصب/i,
  matricule: /\b(matricule)\b|رقم التسجيل|رقم الانخراط/i,
  naissance: /\b(né le|née le|date de naissance)\b|المزداد(?: بتاريخ)?|تاريخ الازدياد/i,
}

/**
 * La distance la plus grande, en caractères, entre la fin du libellé et
 * les pointillés. Au-delà, ce qui précède n'annonce plus ce trou-là :
 * « مبلغ ………… درهم مع تسديدها على شكل دفعات ………… » — les seconds
 * pointillés ne sont pas le montant.
 */
const PORTEE = 16

/**
 * Le champ dont le libellé finit le plus près de la fin du texte.
 *
 * TOUS les libellés concourent, pas seulement ceux des champs à placer :
 * « المزداد بتاريخ : ………… » est une date de NAISSANCE. Si l'on ne
 * cherchait que « Le » (fait_le), on y écrirait la date du jour. Le
 * libellé le plus proche gagne ; à égalité, le plus long (le plus
 * précis). Il n'est retenu que si son champ est l'un de ceux à placer.
 */
function libelleLePlusProche(avant: string, ids: Set<string>): string | null {
  const net = sansAccents(avant)
  let meilleur: { id: string; fin: number; long: number } | null = null
  for (const [id, motif] of Object.entries(LIBELLES)) {
    const re = new RegExp(sansAccents(motif.source), motif.flags.includes('g') ? motif.flags : motif.flags + 'g')
    for (const m of net.matchAll(re)) {
      const fin = (m.index ?? 0) + m[0].length
      if (!meilleur || fin > meilleur.fin || (fin === meilleur.fin && m[0].length > meilleur.long)) {
        meilleur = { id, fin, long: m[0].length }
      }
    }
  }
  if (!meilleur || !ids.has(meilleur.id)) return null
  return net.length - meilleur.fin <= PORTEE ? meilleur.id : null
}

/** Une ligne qui n'est qu'un libellé : courte, sans valeur ni ponctuation finale. */
function seulementLibelle(texte: string, ids: Set<string>): string | null {
  const nu = texte.replace(/[\s:：\-–—]+$/, '').trim()
  if (!nu || nu.length > 40) return null
  if (/\{\{\w+\}\}/.test(nu) || UN_TROU.test(nu)) return null
  if (/[.؟?!،;]$/.test(nu) || /\d/.test(nu)) return null
  return libelleLePlusProche(nu, ids)
}

const referencés = (m: ModeleContrat): Set<string> => {
  const s = new Set<string>()
  const lire = (t: string) => { for (const x of t.matchAll(/\{\{(\w+)\}\}/g)) s.add(x[1]) }
  lire(m.titre ?? '')
  for (const b of m.blocs) {
    if (b.type === 'puces') b.items.forEach(lire)
    else if (b.type !== 'espace') lire(b.texte)
  }
  return s
}

/** Les champs déclarés qui n'ont aucune place dans le texte. */
export function champsSansPlace(m: ModeleContrat): ChampContrat[] {
  const r = referencés(m)
  return m.champs.filter((c) => !r.has(c.id))
}

/** Le libellé à écrire devant un champ placé d'office. */
function libelleEcrit(c: ChampContrat, arabe: boolean): string {
  if (!arabe) return c.id === 'fait_le' ? 'Fait le' : c.label
  const AR: Record<string, string> = {
    nom: 'الاسم الكامل', cin: 'رقم البطاقة الوطنية', adresse: 'العنوان',
    fait_a: 'حرر ب', fait_le: 'حرر بتاريخ', montant: 'المبلغ',
    fonction: 'الصفة', matricule: 'رقم التسجيل', naissance: 'تاريخ الازدياد',
  }
  return AR[c.id] ?? c.label
}

export function relierChamps(modele: ModeleContrat): ModeleContrat {
  if (champsSansPlace(modele).length === 0) return modele

  // Seuls les champs ENCORE sans place sont cherchés : un document à
  // moitié relié garde intacts les repères qu'on y a posés.
  const aPlacer = new Set(champsSansPlace(modele).map((c) => c.id))
  const places = new Set<string>()
  /* LES DATES DANS UNE PHRASE NE SONT PAS LA DATE DU DOCUMENT.
     « تعرض لحادث بتاريخ ………… » est le jour de l'accident ; « Le », en
     bas de page, celui où l'on signe. Les confondre, c'est dater
     l'accident du jour de l'attestation. Une date au milieu d'une
     phrase devient donc un champ à part, avec les mots qui l'annoncent
     sous le champ, pour qu'on sache de quelle date il s'agit. */
  const datesDuTexte: ChampContrat[] = []
  const dateDuTexte = (segment: string): string => {
    const id = datesDuTexte.length === 0 ? 'date_texte' : `date_texte_${datesDuTexte.length + 1}`
    const contexte = segment.replace(/\s+/g, ' ').trim().split(' ').slice(-4).join(' ')
    datesDuTexte.push({
      id,
      label: datesDuTexte.length === 0 ? 'Date citée dans le texte' : `Date citée dans le texte (${datesDuTexte.length + 1})`,
      type: 'date',
      aide: `Après « ${contexte} »`,
    })
    return id
  }

  // 1 et 2 : pointillés après un libellé, lignes qui ne sont qu'un libellé.
  const relierLigne = (texte: string): string => {
    const seul = seulementLibelle(texte, aPlacer)
    if (seul && !places.has(seul)) {
      places.add(seul)
      return `${texte.replace(/[\s:：]+$/, '')} : {{${seul}}}`
    }
    let out = ''
    let dernier = 0
    for (const m of texte.matchAll(TROU)) {
      const i = m.index ?? 0
      // Le segment entre les pointillés précédents et ceux-ci : un
      // libellé d'avant les pointillés précédents ne compte plus.
      const segment = texte.slice(dernier, i)
      let id = libelleLePlusProche(segment, aPlacer)
      // Plus de trente caractères avant, sur la même ligne : on est au
      // milieu d'une phrase, pas sur la ligne « بتاريخ ………… ».
      if (id === 'fait_le' && segment.trim().length > 30) id = dateDuTexte(segment)
      out += segment
      if (id) { out += `{{${id}}}`; places.add(id) } else out += m[0]
      dernier = i + m[0].length
    }
    return out + texte.slice(dernier)
  }

  // Le titre d'abord : « طنجة في ..... » en tête de page est la date
  // du document, avant toute date citée plus bas.
  const titre = relierLigne(modele.titre)
  let blocs: Bloc[] = modele.blocs.map((b) => {
    if (b.type === 'espace') return b
    if (b.type === 'puces') return { ...b, items: b.items.map(relierLigne) }
    return { ...b, texte: relierLigne(b.texte) }
  })

  // 3 : ce qui reste. D'abord une ligne qui annonce le champ et ne
  // porte encore aucun repère (« طنجة في », « حرر بتاريخ ») ; sinon une
  // ligne à lui, avant la signature.
  const arabe = modele.langue === 'ar'
  const restants = modele.champs.filter((c) => aPlacer.has(c.id) && !places.has(c.id))
  for (const c of restants) {
    const motif = LIBELLES[c.id]
    let pose = false
    if (motif) {
      blocs = blocs.map((b) => {
        if (pose || (b.type !== 'para' && b.type !== 'section')) return b
        const t = b.texte
        if (/\{\{\w+\}\}/.test(t) || t.length > 60) return b
        const re = new RegExp('(?:' + sansAccents(motif.source) + ')\\s*[:：]?\\s*$', motif.flags)
        if (!re.test(sansAccents(t.trim()))) return b
        pose = true
        return { ...b, texte: `${t.replace(/\s+$/, '')} {{${c.id}}}` }
      })
    }
    if (pose) { places.add(c.id); continue }

    // SEULE LA DATE reçoit une ligne à elle : un document signé porte
    // toujours sa date, et « حرر بتاريخ » ou « Fait le » au-dessus de la
    // signature est ce qu'on écrirait à la main. Un nom ou une adresse
    // n'ont pas de place naturelle qu'on puisse deviner — on ne les
    // ajoute pas au texte d'un courrier.
    if (c.id !== 'fait_le') continue

    // Une ligne à lui, avant la dernière ligne de signature s'il y en a une.
    const ligne: Bloc = { type: 'para', texte: `${libelleEcrit(c, arabe)} : {{${c.id}}}` }
    let fin = blocs.length
    while (fin > 0 && blocs[fin - 1].type === 'espace') fin--
    const derniere = blocs[fin - 1]
    const signature = derniere && derniere.type === 'para'
      && /^(التوقيع|توقيع|الإمضاء\.?|إمضاء|signature|lu et approuvé)/i.test(derniere.texte.trim())
    const ou = signature ? fin - 1 : fin
    blocs = [...blocs.slice(0, ou), ligne, ...blocs.slice(ou)]
    places.add(c.id)
  }

  // UN CHAMP SANS PLACE NE S'AFFICHE PLUS dans le panneau : on le
  // tapait, et rien ne bougeait sur la page. L'administrateur peut lui
  // en donner une dans « Modifier » ; il réapparaîtra alors.
  const champs = [
    ...modele.champs.filter((c) => !aPlacer.has(c.id) || places.has(c.id)),
    ...datesDuTexte,
  ]
  return { ...modele, titre, champs, blocs }
}

/**
 * LES CHAMPS QU'ON PEUT POSER SOI-MÊME dans un document, depuis
 * l'éditeur. Ceux qui portent « depuis » se remplissent tout seuls à
 * partir de la fiche de l'agent.
 */
export const CHAMPS_COURANTS: ChampContrat[] = [
  { id: 'nom', label: 'Nom et prénom', type: 'texte', depuis: 'nom_prenom' },
  { id: 'cin', label: 'N° C.I.N.', type: 'texte', depuis: 'cin' },
  { id: 'adresse', label: 'Domicile', type: 'long', depuis: 'adresse' },
  { id: 'naissance', label: 'Date de naissance', type: 'date', depuis: 'date_naissance' },
  { id: 'fonction', label: 'Qualité / fonction', type: 'texte' },
  { id: 'matricule', label: 'Matricule', type: 'texte' },
  { id: 'montant', label: 'Montant (DH)', type: 'texte' },
  { id: 'fait_a', label: 'Fait à', type: 'texte', depuis: 'ville' },
  { id: 'fait_le', label: 'Le', type: 'date' },
  ...CHAMPS_SOCIETE,
]

/** Les identifiants dans l'ordre où le texte les cite, sans doublon. */
export function idsCites(textes: string[]): string[] {
  const vus: string[] = []
  for (const t of textes) {
    for (const x of t.matchAll(/\{\{(\w+)\}\}/g)) if (!vus.includes(x[1])) vus.push(x[1])
  }
  return vus
}
