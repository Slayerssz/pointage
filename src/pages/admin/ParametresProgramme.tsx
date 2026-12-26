import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { ErrorNote, Spinner } from '../../components/ui'
import { useState } from 'react'
import { CLE_OPTIONS, useOption } from '../../lib/options'

/**
 * LES RÉGLAGES DU LOGICIEL LUI-MÊME.
 *
 * Pas la paie, pas les permissions : ce qui commande le programme. Ils
 * vivent en base et non dans le code, pour deux raisons.
 *
 * Une clé d'API écrite dans un fichier finit sur un dépôt public — le
 * nôtre l'est. Et un réglage qu'il faut redéployer pour changer n'est
 * pas un réglage : c'est une décision qu'on repousse.
 *
 * LA CLÉ NE SE RELIT PAS. L'écran dit seulement si elle est posée.
 * La renvoyer au navigateur servirait à la voler, pas à la régler.
 */
interface Reglage {
  cle: string
  libelle: string
  aide: string
  genre: string
  secret: boolean
  valeur: string | null
  renseigne: boolean
  maj_le: string | null
}

export default function ParametresProgramme() {
  const qc = useQueryClient()
  // RANGÉS PAR CATÉGORIES (option, liste 2) : chaque option sous sa
  // famille, avec une recherche. Éteinte, l'écran est celui d'avant.
  const parCategories = useOption('opt_parametres_categories')
  // TOUT ALLUMER PAR CATÉGORIE (option, liste 4) : un bouton par famille.
  const toutParCategorie = useOption('opt_categorie_tout')
  const [cherche, setCherche] = useState('')

  const liste = useQuery({
    queryKey: ['parametres-programme'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('parametres_programme_tableau')
      if (error) throw error
      return (data ?? []) as Reglage[]
    },
  })

  const regler = useMutation({
    mutationFn: async ({ cle, valeur }: { cle: string; valeur: string }) => {
      const { error } = await supabase.rpc('regler_programme', {
        p_cle: cle, p_valeur: valeur,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parametres-programme'] })
      qc.invalidateQueries({ queryKey: ['champs-obligatoires'] })
      qc.invalidateQueries({ queryKey: CLE_OPTIONS })
    },
  })

  const reglerGroupe = useMutation({
    mutationFn: async ({ cles, valeur }: { cles: string[]; valeur: string }) => {
      const { error } = await supabase.rpc('regler_programme_plusieurs', {
        p_cles: cles, p_valeur: valeur,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parametres-programme'] })
      qc.invalidateQueries({ queryKey: CLE_OPTIONS })
    },
  })

  /* LES OPTIONS DE CONFORT (BLOC 104) À PART : douze interrupteurs,
     dans l'ordre où on les a décidées. Les réglages d'avant gardent
     leur place et leur forme. */
  const toutes = liste.data ?? []
  const anciens = toutes.filter((r) => !r.cle.startsWith('opt_'))
  const options = ORDRE_OPTIONS
    .map((cle) => toutes.find((r) => r.cle === cle))
    .filter((r): r is Reglage => Boolean(r))
  const allumees = options.filter((r) => r.genre === 'oui_non' && r.valeur === 'oui').length
  const nouvelles = ORDRE_NOUVELLES
    .map((cle) => toutes.find((r) => r.cle === cle))
    .filter((r): r is Reglage => Boolean(r))
  const liste3 = ORDRE_LISTE_3
    .map((cle) => toutes.find((r) => r.cle === cle))
    .filter((r): r is Reglage => Boolean(r))
  const liste4 = ORDRE_LISTE_4
    .map((cle) => toutes.find((r) => r.cle === cle))
    .filter((r): r is Reglage => Boolean(r))
  const liste5 = ORDRE_LISTE_5
    .map((cle) => toutes.find((r) => r.cle === cle))
    .filter((r): r is Reglage => Boolean(r))
  const liste67 = (CATEGORIES.find(([n]) => n === 'Vitesse et fluidité')?.[1] ?? [])
    .map((cle) => toutes.find((r) => r.cle === cle))
    .filter((r): r is Reglage => Boolean(r))
  const liste8 = (CATEGORIES.find(([n]) => n === 'Fiches, notes et documents')?.[1] ?? [])
    .map((cle) => toutes.find((r) => r.cle === cle))
    .filter((r): r is Reglage => Boolean(r))
  const assistant = [
    ...ORDRE_ASSISTANT.map((cle) => toutes.find((r) => r.cle === cle)).filter((r): r is Reglage => Boolean(r)),
    // BLOC 130 — les 119 idées : « Assistant N : … », dans l'ordre de la liste.
    ...toutes.filter((r) => /^Assistant \d+ :/.test(r.libelle ?? ''))
      .sort((x, y) => Number(/\d+/.exec(x.libelle)![0]) - Number(/\d+/.exec(y.libelle)![0])),
  ]

  const listeOptions = (groupe: Reglage[]) => (
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {groupe.map((r) => (
            <li key={r.cle} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">{r.libelle}</p>
                <p className="mt-0.5 text-xs text-slate-500">{r.aide}</p>
              </div>
              {r.genre === 'oui_non' ? (
                <Interrupteur
                  allume={r.valeur === 'oui'}
                  libelle={r.libelle}
                  occupe={regler.isPending && regler.variables?.cle === r.cle}
                  onChange={(v) => regler.mutate({ cle: r.cle, valeur: v ? 'oui' : 'non' })}
                />
              ) : (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    regler.mutate({ cle: r.cle, valeur: String(f.get('v') ?? '').trim() })
                  }}
                >
                  <input
                    name="v" key={r.valeur ?? ''} defaultValue={r.valeur ?? ''}
                    inputMode="numeric" pattern="[0-9]*"
                    className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm"
                  />
                  <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">
                    Enregistrer
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
  )

  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">
        Ce qui commande le programme : la carte du Pointage, et l’exigence de
        remplir entièrement la fiche d’un nouvel agent.
      </p>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}
      {regler.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(regler.error as Error)}</ErrorNote></div>
      )}
      {reglerGroupe.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(reglerGroupe.error as Error)}</ErrorNote></div>
      )}

      <ul className="space-y-5">
        {anciens.map((r) => (
          <li key={r.cle} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">{r.libelle}</p>
                <p className="mt-1 text-xs text-slate-500">{r.aide}</p>
              </div>

              {r.genre === 'oui_non' ? (
                <select
                  value={r.valeur ?? 'non'}
                  onChange={(e) => regler.mutate({ cle: r.cle, valeur: e.target.value })}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  <option value="non">Non</option>
                  <option value="oui">Oui</option>
                </select>
              ) : (
                <div className="w-full sm:w-80">
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const f = new FormData(e.currentTarget)
                      regler.mutate({ cle: r.cle, valeur: String(f.get('v') ?? '') })
                      e.currentTarget.reset()
                    }}
                  >
                    <input
                      name="v"
                      type={r.secret ? 'password' : 'text'}
                      placeholder={r.renseigne ? '•••••••• (déjà posée)' : 'Non renseignée'}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                    <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">
                      Enregistrer
                    </button>
                  </form>
                  {r.secret && (
                    <p className="mt-1 text-xs text-slate-500">
                      {r.renseigne
                        ? 'Posée. Elle ne se relit pas : écrivez-en une nouvelle pour la remplacer.'
                        : 'Absente : la vue carte restera fermée et le dira.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {parCategories && (() => {
        const opts = toutes.filter((r) => r.cle.startsWith('opt_'))
        const mot = sansAccents(cherche.trim())
        const vues = opts.filter((r) => !mot || sansAccents(`${r.libelle} ${r.aide}`).includes(mot))
        return (
          <div className="mt-8">
            <input
              value={cherche}
              onChange={(e) => setCherche(e.target.value)}
              placeholder="Chercher un réglage…"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {CATEGORIES.map(([titre]) => {
              const groupe = vues.filter((r) => categorieDe(r.cle) === titre)
              if (groupe.length === 0) return null
              return (
                <div key={titre} className="mt-6">
                  <h2 className="text-base font-semibold text-slate-900">{titre}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {`${groupe.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${
                      groupe.filter((r) => r.genre === 'oui_non').length}`}
                  </p>
                  {toutParCategorie && (() => {
                    // « Assistant ouvert à tous » et le rangement lui-même restent à la main.
                    const cles = groupe.filter((r) => r.genre === 'oui_non' && !HORS_GROUPE.includes(r.cle))
                      .map((r) => r.cle)
                    if (cles.length === 0) return null
                    return (
                      <div className="mt-1.5 flex gap-2" data-testid="categorie-tout">
                        {([['oui', 'Tout allumer'], ['non', 'Tout éteindre']] as const).map(([v, l]) => (
                          <button key={v} type="button" disabled={reglerGroupe.isPending}
                            onClick={() => reglerGroupe.mutate({ cles, valeur: v })}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                            {l}
                          </button>
                        ))}
                      </div>
                    )
                  })()}
                  {listeOptions(groupe)}
                </div>
              )
            })}
            {vues.length === 0 && (
              <p className="mt-4 text-sm text-slate-500">Aucun réglage ne correspond à « {cherche} ».</p>
            )}
          </div>
        )
      })()}

      {!parCategories && <>
      {/* ── LES OPTIONS DE CONFORT ── */}
      <div className="mt-8">
        <h2 className="text-base font-semibold text-slate-900">Options de confort</h2>
        <p className="mt-1 text-sm text-slate-500">
          Chaque option s’allume et s’éteint ici, à tout moment. Éteinte, elle est
          cachée et ses données sont gardées. Aucune ne change le pointage ni la paie.
        </p>
        {liste.data && options.length === 0 && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Les interrupteurs apparaîtront ici après la mise à jour de la base (BLOC 104).
          </p>
        )}
        {options.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            {allumees === 0 ? 'Toutes éteintes.' : `${allumees} allumée(s) sur ${
              options.filter((r) => r.genre === 'oui_non').length}.`}
          </p>
        )}
        {listeOptions(options)}
      </div>

      {/* ── LES NOUVELLES IDÉES (BLOC 119) ── */}
      {nouvelles.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">Nouvelles options (22 décembre 2026)</h2>
          <p className="mt-1 text-sm text-slate-500">
            Les idées retenues par AYOUB. Chacune s’éteint ici si elle gêne : l’écran redevient
            celui d’avant. Aucune ne change le pointage ni la paie.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {`${nouvelles.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${nouvelles.length}.`}
          </p>
          {listeOptions(nouvelles)}
        </div>
      )}

      {/* ── LA TROISIÈME LISTE (BLOC 121) ── */}
      {liste3.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">Nouvelles options (23 décembre 2026)</h2>
          <p className="mt-1 text-sm text-slate-500">
            La troisième liste d’idées. Chacune s’éteint ici si elle gêne : l’écran redevient
            celui d’avant. Aucune ne change le pointage ni la paie.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {`${liste3.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${liste3.length}.`}
          </p>
          {listeOptions(liste3)}
        </div>
      )}

      {/* ── LA QUATRIÈME LISTE (BLOC 132) ── */}
      {liste4.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">Nouvelles options (24 décembre 2026)</h2>
          <p className="mt-1 text-sm text-slate-500">
            La quatrième liste d’idées. Chacune s’éteint ici si elle gêne : l’écran redevient
            celui d’avant. Aucune ne change le pointage ni la paie.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {`${liste4.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${liste4.length}.`}
          </p>
          {listeOptions(liste4)}
        </div>
      )}

      {/* ── LA CINQUIÈME LISTE (BLOC 134) ── */}
      {liste5.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">Nouvelles options (24 décembre 2026, liste 5)</h2>
          <p className="mt-1 text-sm text-slate-500">
            La cinquième liste d’idées. Chacune s’éteint ici si elle gêne : l’écran redevient
            celui d’avant. Aucune ne change le pointage ni la paie.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {`${liste5.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${liste5.length}.`}
          </p>
          {listeOptions(liste5)}
        </div>
      )}

      {/* ── LES LISTES 6 ET 7 : VITESSE ET FLUIDITÉ (BLOC 135) ── */}
      {liste67.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">Vitesse et fluidité (26 décembre 2026, listes 6 et 7)</h2>
          <p className="mt-1 text-sm text-slate-500">
            Les idées pour aller plus vite. Chacune s’éteint ici si elle gêne : l’écran redevient
            celui d’avant. Aucune ne change le pointage ni la paie, et la synchronisation
            instantanée reste toujours active.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {`${liste67.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${liste67.length}.`}
          </p>
          {listeOptions(liste67)}
        </div>
      )}

      {liste8.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">Fiches, notes et documents (26 décembre 2026, liste 8)</h2>
          <p className="mt-1 text-sm text-slate-500">
            Les 28 idées de la liste 8. Chacune s’éteint ici si elle gêne : l’écran redevient
            celui d’avant. Aucune ne change le pointage ni la paie.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {`${liste8.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${liste8.length}.`}
          </p>
          {listeOptions(liste8)}
        </div>
      )}

      {assistant.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">L’assistant (23 décembre 2026)</h2>
          <p className="mt-1 text-sm text-slate-500">
            Ce que l’assistant sait faire en plus. Il reste réservé aux administrateurs tant que
            « Assistant ouvert à tous les utilisateurs » est éteint, et rien ne sort du serveur.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {`${assistant.filter((r) => r.valeur === 'oui').length} allumée(s) sur ${assistant.length}.`}
          </p>
          {listeOptions(assistant)}
        </div>
      )}
      </>}
    </div>
  )
}

const sansAccents = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** LES CATÉGORIES (liste 2). Une option absente de toutes tombe dans « Autres ». */
const CATEGORIES: [string, string[]][] = [
  ['Affichage et menu', ['opt_nouveau_look', 'opt_chargement_moderne', 'opt_noms_menu',
    'opt_menu_categories', 'opt_parametres_categories', 'opt_nouveautes', 'opt_visite_guidee',
    'opt_arabe_complet', 'opt_fete_cloture', 'opt_aujourdhui', 'opt_ligne_colonne', 'opt_compteur',
    'opt_graphiques_interactifs', 'opt_confirmations_style', 'opt_categorie_tout', 'opt_mois_en_cours',
    'opt_changer_mot_de_passe', 'opt_mot_de_passe_oublie', 'opt_reglages_utilisateur']],
  ['Pointage', ['opt_impression_periode', 'opt_pointage_position', 'opt_position_distance',
    'opt_remplacement_absent', 'opt_pointage_hors_ligne', 'opt_annuler_pointage',
    'opt_calendrier_mois', 'opt_zoom_grille', 'opt_selection_cases', 'opt_fiches_sup_mois',
    'opt_valider_conformes', 'opt_carte_fiches_jour', 'opt_arrivee_remplacant']],
  ['Téléphone du superviseur', ['opt_non_pointes_haut', 'opt_contraste_soleil', 'opt_recap_envoi',
    'opt_vibration_envoi', 'opt_recherche_fiche_jour', 'opt_brouillon_telephone', 'opt_dernier_site',
    'opt_reponse_visible', 'opt_heure_envoi', 'opt_fiche_renvoyee_haut', 'opt_sites_faits_vert',
    'opt_tirer_actualiser', 'opt_annuler_demande', 'opt_langue_geste', 'opt_candidat_superviseur',
    'opt_sites_confies', 'opt_feries_a_venir', 'opt_compte_a_rebours', 'opt_photo_note_telephone']],
  ['Sites et annexes', ['opt_fin_marche', 'opt_sites_favoris', 'opt_deplacer_sites', 'opt_annexe_tous']],
  ['Documents RH', ['opt_lettre_client', 'opt_lettre_transfert', 'opt_document_rh_pdf',
    'opt_dupliquer_modele_rh']],
  ['Comptes et postes', ['opt_deconnexion_distance', 'opt_blocage_essais', 'opt_desactiver_compte',
    'opt_compte_temporaire', 'opt_telephones_superviseurs']],
  ['Paie', ['opt_resume_cloture', 'opt_sauvegarde_mois', 'opt_ecarts_paie', 'opt_masquer_montants',
    'opt_paie_photos', 'opt_paie_colonnes', 'opt_ligne_paie_surlignee']],
  ['Employés et remplaçants', ['opt_cin_validite', 'opt_fiche_historique', 'opt_brouillon_fiche',
    'opt_son_fiche', 'opt_photos_listes', 'opt_photo_deposer', 'opt_alerte_quitter',
    'opt_rapport_a_corriger', 'opt_liste_cin', 'opt_colonnes_largeur', 'opt_colonnes_choix',
    'opt_remplacants_photos', 'opt_agent_suivant', 'opt_clic_droit_agent', 'opt_etiquette_nouveau',
    'opt_modeles_rh_favoris', 'opt_dernier_document_rh', 'opt_transfert_societes', 'opt_remplacants_frequents',
    'opt_recherche_remplacant', 'opt_sans_contrat_en_cours', 'opt_motif_sortie']],
  ['Saisie et vérifications', ['opt_rib_verifie', 'opt_telephone_verifie', 'opt_cnss_verifie',
    'opt_cin_format', 'opt_noms_nettoyes', 'opt_dates_rapides', 'opt_entree_suivant',
    'opt_telephone_espace', 'opt_carte_survol', 'opt_champ_manquant']],
  ['Recherche et raccourcis', ['opt_recherche_rapide', 'opt_recherche_tolerante',
    'opt_filtres_memorises', 'opt_ctrl_s', 'opt_echap_ferme', 'opt_f5_donnees']],
  ['Alertes, journal et données', ['opt_alertes', 'opt_journal_admin', 'opt_corbeille',
    'opt_synchro_instantanee', 'opt_notification_fiche', 'opt_rappel_note', 'opt_tout_lu',
    'opt_rappel_cnss', 'opt_superviseur_silencieux', 'opt_piece_jointe_note', 'opt_agents_par_superviseur',
    'opt_pyramide_ages']],
  ['Vitesse et fluidité', ['opt_synchro_legere', 'opt_photos_compressees', 'opt_employes_paquets',
    'opt_reprise_coupure', 'opt_cache_nettoye', 'opt_impression_a4', 'opt_majuscules_auto', 'opt_retour_place',
    'opt_barre_progression', 'opt_prechargement_menu', 'opt_dernieres_donnees', 'opt_chargement_sans_sauts',
    'opt_reglages_une_fois', 'opt_case_immediate', 'opt_clics_groupes', 'opt_ligne_seule', 'opt_calculs_a_part',
    'opt_animations_coupees', 'opt_remplacants_frappe', 'opt_colonnes_utiles', 'opt_synchro_reprise']],
  ['Fiches, notes et documents', ['opt_rib_cle', 'opt_cin_connue', 'opt_rib_tel_pris', 'opt_nom_arabe',
    'opt_duplicata', 'opt_recherche_tel_cnss', 'opt_resume_changements', 'opt_notes_sur_fiche',
    'opt_derniere_societe', 'opt_lettre_rappel_cin', 'opt_cnss_pris', 'opt_recherche_remplacants',
    'opt_recherche_sites', 'opt_mention_note', 'opt_lettre_pieces', 'opt_remplacant_deja_agent',
    'opt_candidat_connu', 'opt_note_a_faire', 'opt_note_diese', 'opt_certificat_travail',
    'opt_attestation_travail', 'opt_lettre_affectation', 'opt_notes_grille', 'opt_lettre_fin_contrat',
    'opt_attestation_conge', 'opt_attestation_travail_ar', 'opt_recherche_modeles', 'opt_recherche_notes']],
  ['Assistant', ['opt_assistant', 'opt_assistant_tous']],
  ['Autres', []],
]

/** Ce que « Tout allumer » ne touche pas : l'assistant ouvert à tous (gardé
    fermé tant qu'il n'est pas testé) et le rangement par catégories lui-même. */
const HORS_GROUPE = ['opt_assistant_tous', 'opt_parametres_categories', 'opt_categorie_tout']

/** La catégorie d'une option : les « opt_asst_ » vont avec l'assistant. */
function categorieDe(cle: string): string {
  if (cle.startsWith('opt_asst_')) return 'Assistant'
  return CATEGORIES.find(([, c]) => c.includes(cle))?.[0] ?? 'Autres'
}

/** L'ordre dans lequel les options ont été décidées. */
const ORDRE_OPTIONS = [
  'opt_impression_periode', 'opt_resume_cloture', 'opt_alertes', 'opt_cin_validite',
  'opt_journal_admin', 'opt_pointage_position', 'opt_position_distance',
  'opt_remplacement_absent', 'opt_pointage_hors_ligne', 'opt_sauvegarde_mois',
  'opt_fiche_historique', 'opt_recherche_rapide', 'opt_annuler_pointage',
]

/** BLOC 119 — les nouvelles idées, dans l'ordre de la liste d'AYOUB. */
const ORDRE_NOUVELLES = [
  'opt_fin_marche', 'opt_corbeille', 'opt_arabe_complet', 'opt_sites_favoris', 'opt_ecarts_paie',
  'opt_filtres_memorises', 'opt_brouillon_fiche', 'opt_son_fiche', 'opt_rib_verifie',
  'opt_telephone_verifie', 'opt_cnss_verifie', 'opt_cin_format', 'opt_noms_nettoyes',
  'opt_dates_rapides', 'opt_entree_suivant', 'opt_telephone_espace', 'opt_carte_survol',
  'opt_ctrl_s', 'opt_echap_ferme', 'opt_ligne_colonne', 'opt_aujourdhui', 'opt_compteur',
  'opt_champ_manquant', 'opt_photos_listes', 'opt_recherche_tolerante',
  'opt_nouveau_look',
]

const ORDRE_LISTE_3 = [
  'opt_synchro_instantanee',
  'opt_chargement_moderne',
  'opt_noms_menu',
  'opt_nouveautes',
  'opt_visite_guidee',
  'opt_calendrier_mois',
  'opt_zoom_grille',
  'opt_selection_cases',
  'opt_colonnes_largeur',
  'opt_colonnes_choix',
  'opt_rapport_a_corriger',
  'opt_liste_cin',
  'opt_photo_deposer',
  'opt_alerte_quitter',
  'opt_masquer_montants',
  'opt_deplacer_sites',
  'opt_graphiques_interactifs',
  'opt_fete_cloture',
  'opt_assistant',
  'opt_assistant_tous',
]

/** BLOC 132 — la quatrième liste, dans l'ordre de la liste d'AYOUB. */
const ORDRE_LISTE_4 = [
  'opt_non_pointes_haut', 'opt_contraste_soleil', 'opt_agent_suivant', 'opt_confirmations_style',
  'opt_categorie_tout', 'opt_clic_droit_agent', 'opt_notification_fiche', 'opt_recap_envoi',
  'opt_vibration_envoi', 'opt_recherche_fiche_jour', 'opt_etiquette_nouveau', 'opt_modeles_rh_favoris',
  'opt_dernier_document_rh', 'opt_mot_de_passe_oublie', 'opt_mois_en_cours', 'opt_brouillon_telephone',
  'opt_dernier_site', 'opt_reponse_visible', 'opt_ligne_paie_surlignee', 'opt_f5_donnees',
  'opt_heure_envoi', 'opt_fiche_renvoyee_haut', 'opt_sites_faits_vert', 'opt_tirer_actualiser',
  'opt_annuler_demande', 'opt_langue_geste', 'opt_valider_conformes', 'opt_changer_mot_de_passe',
  'opt_rappel_note', 'opt_tout_lu',
]

/** BLOC 134 — la cinquième liste, dans l'ordre de la liste d'AYOUB. */
const ORDRE_LISTE_5 = [
  'opt_transfert_societes', 'opt_candidat_superviseur', 'opt_deconnexion_distance', 'opt_lettre_client',
  'opt_rappel_cnss', 'opt_remplacants_frequents', 'opt_document_rh_pdf', 'opt_recherche_remplacant',
  'opt_blocage_essais', 'opt_desactiver_compte', 'opt_lettre_transfert', 'opt_sans_contrat_en_cours',
  'opt_dupliquer_modele_rh', 'opt_piece_jointe_note', 'opt_compte_temporaire', 'opt_sites_confies',
  'opt_feries_a_venir', 'opt_compte_a_rebours', 'opt_superviseur_silencieux', 'opt_reglages_utilisateur',
  'opt_motif_sortie', 'opt_agents_par_superviseur', 'opt_arrivee_remplacant', 'opt_carte_fiches_jour',
  'opt_pyramide_ages', 'opt_telephones_superviseurs', 'opt_photo_note_telephone',
]

/** BLOC 122 — les 22 idées de l'assistant, dans l'ordre de la liste d'AYOUB. */
const ORDRE_ASSISTANT = [
  'opt_asst_ici',
  'opt_asst_suggestions',
  'opt_asst_suite',
  'opt_asst_darija',
  'opt_asst_voix',
  'opt_asst_actions_groupees',
  'opt_asst_resume_site',
  'opt_asst_comparaisons',
  'opt_asst_tableaux',
  'opt_asst_noms_cliquables',
  'opt_asst_documents',
  'opt_asst_recherche_floue',
  'opt_asst_explications',
  'opt_asst_rappels',
  'opt_asst_annuler',
  'opt_asst_raccourci',
  'opt_asst_favoris',
  'opt_asst_anomalies',
  'opt_asst_point_matin',
  'opt_asst_aide_logiciel',
  'opt_asst_historique',
  'opt_asst_animation',
]

/** Un interrupteur : un clic l'allume ou l'éteint, et il le dit. */
function Interrupteur({ allume, libelle, occupe, onChange }: {
  allume: boolean; libelle: string; occupe: boolean; onChange: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={allume}
      aria-label={libelle}
      disabled={occupe}
      onClick={() => onChange(!allume)}
      className="flex shrink-0 items-center gap-2 disabled:opacity-50"
    >
      <span className={`text-xs font-semibold ${allume ? 'text-emerald-700' : 'text-slate-400'}`}>
        {allume ? 'Activée' : 'Désactivée'}
      </span>
      <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
        allume ? 'bg-emerald-600' : 'bg-slate-300'
      }`}>
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${
          allume ? 'translate-x-5' : 'translate-x-0.5'
        }`} />
      </span>
    </button>
  )
}
