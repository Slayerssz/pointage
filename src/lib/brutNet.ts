/**
 * LE SALAIRE BRUT ET LE NET À PAYER, DANS LES DEUX SENS.
 *
 * On tape le brut, le net paraît ; on tape le net, le brut paraît. Les
 * règles sont celles du bulletin de paie, à la même source :
 *
 *   C.N.S.S. = assiette × taux, l'assiette écrêtée au plafond s'il y en a un ;
 *   A.M.O.   = brut × taux ;
 *   I.R.     = le barème appliqué à la base imposable — brut moins les
 *              deux cotisations moins les frais professionnels (45 % du
 *              brut, plafonnés) — moins la réduction pour personnes à
 *              charge (« calculer_ir_mensuel » de la base, BLOC 106) ;
 *   net      = brut − C.N.S.S. − A.M.O. − I.R.
 *
 * TOUT SE COMPTE EN CENTIMES ENTIERS. Une multiplication en virgule
 * flottante donne 134,39999 au lieu de 134,40, et l'arrondi part du
 * mauvais côté une fois sur mille — c'est-à-dire sur la fiche de
 * quelqu'un. Les arrondis sont ceux de la base : au centime, la moitié
 * vers le haut, chaque retenue arrondie avant la soustraction.
 *
 * Ce fichier ne dépend de rien : les essais le chargent seul.
 */

export interface TrancheIr {
  salaire_min: number
  salaire_max: number | null
  taux: number
  somme_a_deduire: number
}

export interface TauxBrutNet {
  taux_cnss: number
  taux_amo: number
  /** Nul : pas d'écrêtement. */
  plafond_cnss: number | null
  /** Ancien seuil de l'I.R. : plus lu depuis le BLOC 106. */
  seuil_igr?: number
  /** Vide : l'I.R. vaut zéro, comme dans la base (et I.R. éteint). */
  bareme: TrancheIr[]
  /** Frais professionnels : taux en % du brut (45 par défaut). */
  frais_pro_taux?: number
  /** Frais professionnels : plafond annuel en DH (35 000 par défaut). */
  frais_pro_plafond_annuel?: number
  /** Réduction annuelle par personne à charge (700 DH par défaut). */
  deduction_personne?: number
  /** Plafond annuel de cette réduction (4 200 DH par défaut). */
  deduction_plafond?: number
  /** Personnes à charge de l'agent (0 par défaut). */
  personnes?: number
}

export interface DetailBrutNet {
  brut: number
  cnss: number
  amo: number
  ir: number
  net: number
}

/** Des dirhams aux centimes, sans dérive de virgule flottante. */
export function enCentimes(dh: number): number {
  return Math.round(Number((dh * 100).toFixed(4)))
}

const enDh = (c: number) => c / 100

/** a ÷ b arrondi au plus proche, la moitié vers le haut (a ≥ 0, b > 0). */
function diviserArrondi(a: number, b: number): number {
  return Math.floor((2 * a + b) / (2 * b))
}

/** Un taux en pour-cent (4,48) en points de base (448). */
const enPoints = (taux: number) => Math.round(Number((Number(taux) * 100).toFixed(4)))

/** L'I.R. d'une base imposable, en centimes, comme « calculer_igr ». */
function irCentimes(baseC: number, bareme: TrancheIr[]): number {
  const tranche = [...bareme]
    .sort((x, y) => Number(y.salaire_min) - Number(x.salaire_min))
    .find((t) => baseC >= enCentimes(Number(t.salaire_min))
      && (t.salaire_max == null || baseC <= enCentimes(Number(t.salaire_max))))
  if (!tranche) return 0
  // base × taux ÷ 100 − somme à déduire, plancher à zéro, au centime.
  const n = baseC * enPoints(tranche.taux) - enCentimes(Number(tranche.somme_a_deduire)) * 10000
  return n <= 0 ? 0 : diviserArrondi(n, 10000)
}

const ou = (v: number | undefined, d: number) => (v == null || Number.isNaN(Number(v)) ? d : Number(v))

/**
 * L'I.R. du mois en centimes, arrondi comme la base : la base imposable
 * est arrondie au centime une fois les frais pro (fractionnaires) ôtés,
 * puis le barème, puis la réduction (annuelle ÷ 12), arrondie à la fin.
 * On compte en 1/30 000 de centime pour rester exact.
 */
function irMensuelCentimes(brutC: number, cnss: number, amo: number, t: TauxBrutNet): number {
  const D = 30000
  const fpTaux = enPoints(ou(t.frais_pro_taux, 45))                    // ‱
  const fpPlafondC = enCentimes(ou(t.frais_pro_plafond_annuel, 35000))
  const fpN = Math.min(brutC * fpTaux * 3, fpPlafondC * 2500)          // × D
  const baseN = (brutC - cnss - amo) * D - fpN
  const baseC = baseN <= 0 ? 0 : diviserArrondi(baseN, D)
  const irC = irCentimes(baseC, t.bareme ?? [])
  const personnes = Math.max(0, Math.floor(ou(t.personnes, 0)))
  const dedC = Math.min(personnes * enCentimes(ou(t.deduction_personne, 700)),
                        enCentimes(ou(t.deduction_plafond, 4200)))
  const n = irC * 12 - dedC
  return n <= 0 ? 0 : diviserArrondi(n, 12)
}

/** La base imposable du mois, en dirhams (pour l'afficher). */
export function baseIrMensuelle(brut: number, t: TauxBrutNet): number {
  const brutC = Math.max(0, enCentimes(brut))
  const assiette = t.plafond_cnss != null && Number(t.plafond_cnss) > 0
    ? Math.min(brutC, enCentimes(Number(t.plafond_cnss))) : brutC
  const cnss = diviserArrondi(assiette * enPoints(t.taux_cnss), 10000)
  const amo = diviserArrondi(brutC * enPoints(t.taux_amo), 10000)
  const fpN = Math.min(brutC * enPoints(ou(t.frais_pro_taux, 45)) * 3,
                       enCentimes(ou(t.frais_pro_plafond_annuel, 35000)) * 2500)
  const baseN = (brutC - cnss - amo) * 30000 - fpN
  return baseN <= 0 ? 0 : diviserArrondi(baseN, 30000) / 100
}

function detailCentimes(brutC: number, t: TauxBrutNet) {
  const assiette = t.plafond_cnss != null && Number(t.plafond_cnss) > 0
    ? Math.min(brutC, enCentimes(Number(t.plafond_cnss)))
    : brutC
  const cnss = diviserArrondi(assiette * enPoints(t.taux_cnss), 10000)
  const amo = diviserArrondi(brutC * enPoints(t.taux_amo), 10000)
  const ir = (t.bareme ?? []).length > 0 ? irMensuelCentimes(brutC, cnss, amo, t) : 0
  return { brut: brutC, cnss, amo, ir, net: brutC - cnss - amo - ir }
}

/** Du brut au net, avec le détail des retenues. */
export function netDepuisBrut(brut: number, t: TauxBrutNet): DetailBrutNet {
  const c = detailCentimes(Math.max(0, enCentimes(brut)), t)
  return { brut: enDh(c.brut), cnss: enDh(c.cnss), amo: enDh(c.amo), ir: enDh(c.ir),
           net: enDh(c.net) }
}

/**
 * Du net au brut.
 *
 * Le plus petit brut qui donne EXACTEMENT ce net. Les arrondis font
 * qu'un net au centime près n'a pas toujours de brut : on prend alors
 * le plus petit brut qui donne au moins ce net, et « exact » le dit.
 *
 * Le net ne monte pas toujours avec le brut : au seuil de l'I.R., il
 * retombe. On cherche donc des deux côtés du seuil, en commençant par
 * le moins cher.
 */
export function brutDepuisNet(net: number, t: TauxBrutNet): DetailBrutNet & { exact: boolean } {
  const cible = Math.max(0, enCentimes(net))
  const netDe = (b: number) => detailCentimes(b, t).net
  // Le net ne baisse jamais quand le brut monte (l'I.R. est progressif et
  // continu) ; la recherche en deux morceaux reste juste et ne coûte rien.
  const seuil = enCentimes(Number(t.seuil_igr) || 6000)

  /** Le plus petit brut de [de, a] dont le net atteint la cible, ou null. */
  const chercher = (de: number, a: number): { b: number; exact: boolean } | null => {
    if (de > a || netDe(a) < cible) return null
    let bas = de, haut = a
    while (bas < haut) {
      const m = Math.floor((bas + haut) / 2)
      if (netDe(m) >= cible) haut = m; else bas = m + 1
    }
    // Quelques centimes autour : les arrondis ne montent pas tout droit.
    for (let b = Math.max(de, bas - 6); b <= Math.min(a, bas + 6); b++) {
      if (netDe(b) === cible) return { b, exact: true }
    }
    return { b: bas, exact: false }
  }

  let haut = Math.max(cible * 2, 100)
  while (netDe(haut) < cible && haut < 1e10) haut *= 2

  const sousSeuil = chercher(cible, Math.min(seuil - 1, haut))
  const auDela = chercher(Math.max(seuil, cible), Math.max(haut, seuil))
  const choix = sousSeuil?.exact ? sousSeuil
    : auDela?.exact ? auDela
    : sousSeuil ?? auDela ?? { b: cible, exact: false }
  const d = detailCentimes(choix.b, t)
  return { brut: enDh(d.brut), cnss: enDh(d.cnss), amo: enDh(d.amo), ir: enDh(d.ir),
           net: enDh(d.net), exact: choix.exact }
}

/**
 * LES HEURES QUI DONNENT CE BRUT, pour un agent à l'heure.
 *
 * La règle du simulateur, prise à l'envers : jusqu'au plafond, chaque
 * heure vaut le taux horaire ; au-delà, elle vaut le prix d'une heure
 * supplémentaire. On garde deux décimales, comme le simulateur.
 */
export function heuresDepuisBrut(
  brut: number,
  o: { tauxHoraire: number; plafond: number; prixSup: number },
): number {
  const { tauxHoraire, plafond, prixSup } = o
  if (!(tauxHoraire > 0) || !(brut > 0)) return 0
  const auPlafond = plafond * tauxHoraire
  if (brut <= auPlafond + 1e-9) return Math.round((brut / tauxHoraire) * 100) / 100
  return Math.round((plafond + (brut - auPlafond) / (prixSup > 0 ? prixSup : tauxHoraire)) * 100) / 100
}
