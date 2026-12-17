import type { Bloc, ChampContrat, ModeleContrat } from './contratsModeles'
import type { DocxLu, ParagrapheLu } from './lireDocx'

/**
 * TROUVER LES TROUS D'UN DOCUMENT IMPORTÉ.
 *
 * Un modèle papier est un texte figé percé d'endroits à remplir : des
 * pointillés, un deux-points suivi de rien, une date déjà tapée qui
 * n'était vraie que le jour où on l'a écrite.
 *
 * SANS CETTE ÉTAPE, L'IMPORT NE SERT À RIEN : on aurait recopié un
 * texte qu'il faudrait retaper à la main pour chaque agent, ce que
 * Word fait déjà. L'intérêt est ici — le document devient un modèle.
 *
 * ON NE DEVINE PAS AU-DELÀ DU SÛR. Un trou qu'on ne reconnaît pas
 * reste du texte, et celui qui importe le désigne lui-même. Inventer
 * un champ là où il n'y en a pas est pire que n'en trouver aucun : on
 * imprimerait un document amputé d'une phrase.
 */

/**
 * SANS LES ACCENTS. « Carte identite » s'écrit aussi souvent que
 * « Carte d'identité » : on tape vite, et un PDF fait avec une police
 * pauvre les perd tout seul. Chercher « identité » et rater
 * « identite », c'est rendre un champ « à nommer » pour une broutille
 * d'orthographe — et laisser à quelqu'un un travail qu'on pouvait
 * faire pour lui.
 */
const sansAccents = (v: string) =>
  v.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Les pointillés de remplissage, sous toutes leurs formes. */
const TROU = /(\.{2,}|…+|_{3,}|-{5,})/

/**
 * LE TROU D'UN DOCUMENT SCANNÉ.
 *
 * Une ligne de pointillés n'en est plus une après la reconnaissance :
 * « السيد : ............ » revient « السيد : .سي ». Les points, pris
 * un à un, ressemblent à des lettres, et la machine en fabrique.
 *
 * Sans cette règle, un document scanné rendait son texte mais AUCUN
 * champ — autrement dit, on avait attendu trente secondes pour rien.
 *
 * Elle ne joue qu'après un libellé reconnu et son deux-points, et
 * seulement sur un résidu de quatre caractères au plus CONTENANT un
 * point. Ce qui suit « السيد : » est un nom de personne, jamais deux
 * caractères et un point : le risque d'avaler une vraie valeur est
 * nul, et le gain est tout le document.
 */
const RESIDU_SCAN = /^.{0,4}$/

/**
 * CE QU'UN LIBELLÉ ANNONCE. La clé est ce qu'on lit juste avant le
 * trou ; elle décide du champ et de son type. Les deux langues sont
 * là : les documents du groupe mêlent l'arabe et le français, parfois
 * dans la même phrase.
 */
const LIBELLES: { motif: RegExp; champ: ChampContrat }[] = [
  { motif: /\b(nom|prénom|prenom)\b|الاسم|السيد\s*\/?\s*ة?|المدعو/i,
    champ: { id: 'nom', label: 'Nom et prénom', type: 'texte', depuis: 'nom_prenom' } },
  { motif: /\bc\.?i\.?n\.?\b|carte.{0,12}identité|البطاقة|بطاقة التعريف|ر\.?ت\.?و/i,
    champ: { id: 'cin', label: 'N° C.I.N.', type: 'texte', depuis: 'cin' } },
  { motif: /\b(adresse|domicile|demeurant|sise?)\b|العنوان|الساكن|مقرها/i,
    champ: { id: 'adresse', label: 'Domicile', type: 'long', depuis: 'adresse' } },
  { motif: /\b(fait à|lieu)\b|حرر ب|بمدينة/i,
    champ: { id: 'fait_a', label: 'Fait à', type: 'texte', depuis: 'ville' } },
  { motif: /\b(date|fait le|le)\b|التاريخ|بتاريخ|حرر في|\sفي\s*$/i,
    champ: { id: 'fait_le', label: 'Le', type: 'date' } },
  { motif: /\b(montant|somme|salaire)\b|مبلغ|المبلغ|الأجر|درهم/i,
    champ: { id: 'montant', label: 'Montant (DH)', type: 'texte' } },
  { motif: /\b(fonction|qualité|poste|qualification)\b|الوظيفة|الصفة|المنصب/i,
    champ: { id: 'fonction', label: 'Qualité / fonction', type: 'texte' } },
  { motif: /\b(matricule|n°\s*d.immatriculation)\b|رقم التسجيل|رقم الانخراط/i,
    champ: { id: 'matricule', label: 'Matricule', type: 'texte' } },
  { motif: /\b(société|entreprise|raison sociale)\b|الشركة|شركة/i,
    champ: { id: 'societe', label: 'Société', type: 'texte' } },
]

/** Une date déjà tapée : elle n'était vraie que le jour où on l'a écrite. */
const DATE_ECRITE = /\b(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}\/\d{1,2}\/\d{1,2}|\d{1,2}-\d{1,2}-\d{4})\b/

export interface Detection {
  modele: ModeleContrat
  /** Ce qu'on a reconnu, pour le dire à celui qui importe. */
  trouves: { id: string; label: string; vu: string }[]
  /** Les trous qu'on a vus sans savoir les nommer. */
  inconnus: number
}

/** Le libellé qui précède le trou décide du champ. */
function champPour(avant: string): ChampContrat | null {
  // On lit la fin du texte qui précède : « ... le nom : ..... » tient
  // au dernier libellé, pas au premier de la phrase.
  const queue = sansAccents(avant.slice(-60))
  for (const { motif, champ } of LIBELLES) {
    if (new RegExp(sansAccents(motif.source), motif.flags).test(queue)) return champ
  }
  return null
}

/**
 * Transforme un document lu en modèle : les trous deviennent des
 * jetons « {{id}} », le reste ne bouge pas d'un caractère.
 */
export function detecterChamps(
  lu: DocxLu,
  titreParDefaut: string,
  /** Vrai si le texte vient d'une reconnaissance d'image : ses trous
      ne sont plus des pointillés, mais ce qu'il en reste. */
  scanne = false,
): Detection {
  const champs = new Map<string, ChampContrat>()
  const trouves: Detection['trouves'] = []
  let inconnus = 0
  let anonymes = 0

  const poser = (c: ChampContrat, vu: string) => {
    if (!champs.has(c.id)) {
      champs.set(c.id, c)
      trouves.push({ id: c.id, label: c.label, vu: vu.slice(0, 40) })
    }
    return c.id
  }

  /**
   * ÔTER CE QUE LA RECONNAISSANCE A FAIT DES POINTILLÉS.
   *
   * « السيد : ............ » revient « السيد : .سي » : les points,
   * pris un à un, ressemblent à des lettres et la machine en
   * fabrique. Laisser ce résidu, c'est imprimer « السيد : .سي Ahmed »
   * sur le papier qu'un agent va signer.
   *
   * On ne touche qu'à un résidu de quatre caractères au plus
   * CONTENANT un point, après un deux-points. Ce qui suit « السيد : »
   * est un nom de personne, jamais deux caractères et un point : le
   * risque d'effacer une vraie valeur est nul.
   */
  const sansResidu = (texte: string): string => {
    if (!scanne) return texte
    const m = /^(.{3,60}?)\s*[:：]\s*(\S{1,4})\s*$/.exec(texte)
    if (m && /[.·،…]/.test(m[2]) && RESIDU_SCAN.test(m[2])) return m[1]
    return texte
  }

  const transformer = (texte: string): string => {
    let out = texte



    // 1. Les pointillés : le libellé qui précède dit de quoi il s'agit.
    let garde = 0
    while (TROU.test(out) && garde++ < 20) {
      const m = TROU.exec(out)
      if (!m) break
      const c = champPour(out.slice(0, m.index))
      if (c) {
        out = out.slice(0, m.index) + `{{${poser(c, m[0])}}}` + out.slice(m.index + m[0].length)
      } else {
        // On ne devine pas : le trou reste, et on le signale.
        inconnus++
        const id = `champ${++anonymes}`
        champs.set(id, { id, label: `À nommer (${anonymes})`, type: 'texte' })
        out = out.slice(0, m.index) + `{{${id}}}` + out.slice(m.index + m[0].length)
      }
    }

    // 2. Une date déjà tapée : sinon le modèle ressort daté d'hier.
    const d = DATE_ECRITE.exec(out)
    if (d) {
      out = out.replace(DATE_ECRITE,
        `{{${poser({ id: 'fait_le', label: 'Le', type: 'date' }, d[1])}}}`)
    }
    return out
  }

  /**
   * UNE LIGNE QUI N'EST QU'UN LIBELLÉ EST UN CHAMP.
   *
   * « السيد », « رقم البطاقة التعريف الوطنية », « الساكن » : trois
   * lignes nues, sans un seul pointillé. Le blanc est SOUS-ENTENDU —
   * c'est ainsi que ces formulaires sont écrits, et celui qui les
   * remplit à la main écrit à la suite.
   *
   * Les ignorer, c'était rendre un modèle sans aucun champ sur les
   * documents qui en ont le plus besoin. On n'accepte toutefois que
   * la ligne qui se RÉDUIT au libellé, deux-points compris : une
   * phrase qui contient le mot « nom » reste une phrase.
   */
  const ligneLibelle = (texte: string): ChampContrat | null => {
    const nu = texte.replace(/[\s:：\-–—]+$/, '').trim()
    if (!nu || nu.length > 40) return null
    /* On exigeait d'abord que le libellé occupe la ligne entière. En
       arabe il ne l'occupe presque jamais : « رقم البطاقة التعريف
       الوطنية » tient en quatre mots dont un seul est reconnu, et la
       C.I.N. passait à la trappe sur le document qui en a le plus
       besoin.
       On s'appuie donc sur ce qui distingue vraiment un libellé d'une
       phrase : il est court, il ne se termine pas, et il ne porte
       AUCUNE valeur — un chiffre sur la ligne veut dire qu'elle est
       déjà remplie, et une ligne remplie n'est pas un trou. */
    if (/[.؟?!،;]$/.test(nu) || /\d/.test(nu)) return null
    const net = sansAccents(nu)
    for (const { motif, champ } of LIBELLES) {
      if (new RegExp(sansAccents(motif.source), motif.flags).test(net)) return champ
    }
    return null
  }

  const blocs: Bloc[] = []
  let titre = titreParDefaut
  let premier = true
  for (const p of lu.paragraphes) {
    const brut = sansResidu(p.texte)
    const seul = ligneLibelle(brut)
    if (seul) {
      const id = poser(seul, brut)
      const ligne = `${brut.replace(/[\s:：]+$/, '')} : {{${id}}}`
      if (p.genre === 'puce') {
        const d = blocs[blocs.length - 1]
        if (d && d.type === 'puces') d.items.push(ligne)
        else blocs.push({ type: 'puces', items: [ligne] })
      } else blocs.push({ type: 'para', texte: ligne })
      premier = false
      continue
    }
    const texte = transformer(brut)
    if (premier && p.genre === 'titre') { titre = p.texte; premier = false; continue }
    premier = false
    if (p.genre === 'puce') {
      const dernier = blocs[blocs.length - 1]
      if (dernier && dernier.type === 'puces') dernier.items.push(texte)
      else blocs.push({ type: 'puces', items: [texte] })
    } else if (p.genre === 'section' || p.genre === 'titre') {
      blocs.push({ type: 'section', texte })
    } else {
      blocs.push({ type: 'para', texte })
    }
  }

  const arabe = lu.paragraphes.filter((p: ParagrapheLu) => p.arabe).length
  const langue: 'fr' | 'ar' = arabe > lu.paragraphes.length / 2 ? 'ar' : 'fr'

  return {
    modele: {
      titre,
      langue,
      champs: [...champs.values()],
      blocs,
      gauche: '',
      droite: langue === 'ar' ? 'التوقيع' : 'Signature',
    },
    trouves,
    inconnus,
  }
}
