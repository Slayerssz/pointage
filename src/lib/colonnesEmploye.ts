/**
 * LES COLONNES DE LA FICHE, ET CELLES QUI PEUVENT MANQUER.
 *
 * Le logiciel est déployé AVANT que le bloc SQL ne soit lancé : il y
 * a toujours quelques heures où l'écran demande une colonne que la
 * base n'a pas encore. PostgREST répond alors « column ... does not
 * exist » et la requête entière échoue — ce n'est pas un champ vide
 * qu'on obtient, c'est la LISTE DES EMPLOYÉS qui disparaît.
 *
 * On demande donc le neuf, et si la base dit non, on redemande sans.
 * Le champ reste vide jusqu'au bloc, et tout le reste fonctionne.
 *
 * C'est une politesse envers celui qui lance les blocs : il le fait
 * quand il peut, pas à la seconde où l'on déploie.
 */

/** Les colonnes présentes depuis toujours. */
const SOCLE = 'id, company_id, site_id, matricule, nom_prenom, cin, cnss, '
  + 'date_naissance, date_embauche, qualification, departement, adresse, ville, '
  + 'mode_reglement, telephone, jour_de_repos, jours_travailles, jours_travail, '
  + 'actif, rib, banque, salaire, heures_par_jour, dette, horaire, '
  + 'situation_familiale, nombre_enfants, photo_path, date_sortie'

/** Celles qu'un bloc récent a pu ne pas encore poser.
 *
 *  LE MODE DE PAIEMENT Y MANQUAIT. La fiche ouverte depuis Employés ne
 *  le recevait donc jamais : un agent payé à l'heure se rouvrait « au
 *  mois », et l'enregistrer le repassait au mois sans qu'on l'ait
 *  demandé. Il est en base depuis le BLOC 83 ; on le lit. */
const RECENTES = 'mode_paiement, salaire_net, jours_par_semaine, heures_mensuelles_agent'

/** Celles du BLOC 104 : la validité de la C.I.N. et le brut au mois. */
const BLOC_104 = 'cin_valide_jusqu_au, salaire_brut_mois'

/** Celle du BLOC 106 : les personnes à charge (réduction d'I.R.). */
const BLOC_106 = 'personnes_a_charge'

/** Celle du BLOC 136 : le nom en arabe (liste 8, idée 464). */
const BLOC_136 = 'nom_arabe'

export const COLONNES_EMPLOYE = `${SOCLE}, ${RECENTES}, ${BLOC_104}, ${BLOC_106}, ${BLOC_136}`
export const COLONNES_EMPLOYE_SANS_136 = `${SOCLE}, ${RECENTES}, ${BLOC_104}, ${BLOC_106}`
export const COLONNES_EMPLOYE_SANS_106 = `${SOCLE}, ${RECENTES}, ${BLOC_104}`
export const COLONNES_EMPLOYE_SANS_104 = `${SOCLE}, ${RECENTES}`
export const COLONNES_EMPLOYE_SOCLE = SOCLE

/**
 * Lire avec ce que la base sait : tout, sinon sans le BLOC 104, sinon
 * le socle. Rend aussi le jeu de colonnes qui a marché, pour que la
 * liste imprimée demande la même chose.
 */
export async function lireEmployesAvecRepli<R extends { error: unknown }>(
  bati: (colonnes: string) => PromiseLike<R>,
): Promise<R & { colonnes: string }> {
  let colonnes = COLONNES_EMPLOYE
  let r = await bati(colonnes)
  for (const repli of [COLONNES_EMPLOYE_SANS_136, COLONNES_EMPLOYE_SANS_106, COLONNES_EMPLOYE_SANS_104, COLONNES_EMPLOYE_SOCLE]) {
    if (!(r.error && colonneManquante(r.error))) break
    colonnes = repli
    r = await bati(colonnes)
  }
  return { ...r, colonnes }
}

/** Vrai quand la base dit qu'une colonne demandée n'existe pas. */
export function colonneManquante(e: unknown): boolean {
  const m = (e as { message?: string } | null)?.message ?? ''
  const code = (e as { code?: string } | null)?.code ?? ''
  return code === '42703' || /column .* does not exist/i.test(m)
}
