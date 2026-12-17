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

/** Celles qu'un bloc récent a pu ne pas encore poser. */
const RECENTES = 'salaire_net, jours_par_semaine, heures_mensuelles_agent'

export const COLONNES_EMPLOYE = `${SOCLE}, ${RECENTES}`
export const COLONNES_EMPLOYE_SOCLE = SOCLE

/** Vrai quand la base dit qu'une colonne demandée n'existe pas. */
export function colonneManquante(e: unknown): boolean {
  const m = (e as { message?: string } | null)?.message ?? ''
  const code = (e as { code?: string } | null)?.code ?? ''
  return code === '42703' || /column .* does not exist/i.test(m)
}
