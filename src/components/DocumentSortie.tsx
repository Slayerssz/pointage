import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { documentRhDe } from '../lib/documentsRh'
import { dateDoc, valeursEmploye } from '../lib/champsDocument'
import { messageErreur } from '../lib/erreurBase'
import { todayIso } from '../lib/dates'
import { useAuth } from '../contexts/AuthContext'
import { estAdministrateur } from '../lib/roles'
import type { ModeleContrat } from '../lib/contratsModeles'
import type { Employee } from '../lib/types'
import type { Sortie } from '../lib/sorties'
import { CLE_PAPIER, useModeleSortie, type PapierSortie } from '../lib/papiersSortie'
import { RedactionDocument } from './ContratRedaction'
import EditeurDocument, { type ADEditer } from './EditeurDocument'

/**
 * LES PAPIERS DU DÉPART, MODIFIABLES PAR CHAMPS.
 *
 * Le reçu pour solde de tout compte et la démission s'ouvrent ici comme
 * dans les Documents RH : les champs à gauche, la page à droite, les
 * zones jaunes, et pour l'administrateur « Créer la zone » et l'éditeur
 * de texte. Ce qu'on y change est GARDÉ pour la société, et sert à
 * toutes les impressions suivantes.
 *
 * DEUX CLÉS, DEUX PAPIERS :
 *  - le reçu de la section Sorties garde son propre texte (celui qu'on
 *    imprime depuis toujours, qui porte la raison sociale et le R.C.).
 *    Ses retouches se rangent sous « sortie_solde » et ne paraissent pas
 *    dans la liste des Documents RH, où un autre reçu existe déjà ;
 *  - la démission est CELLE des Documents RH (« demission ») : une
 *    retouche faite ici se retrouve là-bas, et inversement.
 *
 * Rien n'est recalculé : le montant, la date et le mode de règlement
 * viennent du départ enregistré (ou du formulaire en cours), tels quels.
 */

export default function DocumentSortie({
  papier, employee, entreprise, companyId, sortie, saisie, onClose,
}: {
  papier: PapierSortie
  employee: Employee
  entreprise: string
  companyId: string | undefined
  /** Le départ enregistré, s'il l'est : c'est lui qui porte le montant. */
  sortie: Sortie | null
  /** Ce que le formulaire de départ affiche en ce moment, s'il est ouvert. */
  saisie?: { date_sortie: string; montant: string; mode: string }
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const { modele, retouche, chargement } = useModeleSortie(papier, companyId, entreprise)
  const cle = CLE_PAPIER[papier]
  const [aEditer, setAEditer] = useState<ADEditer | null>(null)

  const intitule = papier === 'solde' ? 'Reçu pour solde de tout compte' : 'Demande de démission'
  const libelle = papier === 'solde'
    ? 'Reçu pour solde de tout compte (Sorties)'
    : (documentRhDe('demission')?.libelle ?? intitule)

  /* CE QUE LE DÉPART SAIT DÉJÀ. Gardé tel quel d'un rendu à l'autre :
     l'écran de saisie repart de ces valeurs chaque fois qu'il en reçoit
     de nouvelles. */
  const langue = modele?.langue ?? 'fr'
  const saisieDate = saisie?.date_sortie
  const saisieMontant = saisie?.montant
  const saisieMode = saisie?.mode
  const valeursInitiales = useMemo<Record<string, string>>(() => {
    if (papier === 'demission') {
      const v: Record<string, string> = {
        fonction: employee.qualification ?? '',
        fait_le: dateDoc(todayIso()),
      }
      return v
    }
    const dateSolde = saisieDate ?? sortie?.date_sortie ?? employee.date_sortie ?? todayIso()
    const montant = saisieMontant != null ? saisieMontant
      : sortie?.montant != null ? String(sortie.montant) : ''
    return {
      ...valeursEmploye(employee, { langue } as ModeleContrat),
      nom: employee.nom_prenom,
      adresse: [employee.adresse, employee.ville].filter(Boolean).join(', '),
      montant,
      mode: saisieMode ?? sortie?.mode_reglement ?? employee.mode_reglement ?? '',
      fait_le: dateDoc(dateSolde),
      ...((sortie?.champs_document ?? {}) as Record<string, string>),
    }
    // Le modèle n'y entre que par sa langue : inutile de repartir à
    // chaque zone créée.
  }, [papier, employee, sortie, saisieDate, saisieMontant, saisieMode, langue])

  if (chargement && !modele) return null

  if (aEditer) {
    return (
      <EditeurDocument
        doc={aEditer}
        companyId={companyId}
        onClose={() => setAEditer(null)}
      />
    )
  }

  return (
    <RedactionDocument
      modele={modele}
      employee={employee}
      entreprise={entreprise}
      intitule={intitule}
      prefixeFichier={papier === 'solde' ? 'Solde' : 'Demission'}
      valeursInitiales={valeursInitiales}
      preremplirEnArabe
      onDesigner={estAdmin && modele ? () => setAEditer({
        cle,
        id: retouche?.id,
        libelle,
        aQuoi: papier === 'solde'
          ? 'Le reçu imprimé depuis la section Sorties.'
          : (documentRhDe('demission')?.aQuoi ?? ''),
        dossier: papier === 'solde' ? 'Sorties' : undefined,
        modele,
      }) : undefined}
      onEnregistrerModele={estAdmin ? async (m) => {
        /* LA ZONE EST GARDÉE POUR LA SOCIÉTÉ. Une retouche existante
           reçoit une version de plus ; sinon une retouche recouvre le
           texte d'origine, qui reste et se rétablit. */
        const { error } = retouche
          ? await supabase.rpc('modifier_document_importe', {
              p_id: retouche.id, p_modele: m, p_libelle: libelle })
          : await supabase.rpc('modifier_document_origine', {
              p_cle: cle, p_modele: m, p_libelle: libelle,
              p_a_quoi: '', p_dossier: papier === 'solde' ? 'Sorties' : null,
              p_langue: m.langue, p_societe: companyId ?? null })
        if (error) throw new Error(messageErreur(error as Error))
        await qc.invalidateQueries({ queryKey: ['documents-importes'] })
      } : undefined}
      onClose={onClose}
    />
  )
}
