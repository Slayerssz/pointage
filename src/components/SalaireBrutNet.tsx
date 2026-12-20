import { useEffect, useRef } from 'react'
import { brutDepuisNet, heuresDepuisBrut, netDepuisBrut } from '../lib/brutNet'
import type { TauxSociete } from '../lib/tauxSalaire'
import { lireNombre } from '../lib/nombreSaisi'
import { ChampDecimal } from './ui'

/**
 * LE SALAIRE BRUT ET LE NET À PAYER, CÔTE À CÔTE ET LIÉS.
 *
 * On tape l'un, l'autre se calcule : avec la C.N.S.S., l'A.M.O. et
 * l'I.R. des Paramètres de paie de la société — les règles du bulletin.
 *
 * AU MOIS, la paie verse le NET tel qu'il est saisi : c'est lui qui
 * reste dans « salaire », comme avant, et la paie ne change pas d'un
 * centime. Le brut est gardé à côté (BLOC 104), pour qu'il se relise
 * tel qu'on l'a tapé.
 *
 * À L'HEURE, le brut, le net et le total d'heures vont ensemble : taper
 * un brut donne les heures qui le font, au taux horaire de la société.
 * L'enregistrement passe par le même chemin que le simulateur.
 */
export interface ValeursSalaire {
  /** Au mois : le net à payer. À l'heure : le brut. (La colonne « salaire ».) */
  salaire: string
  salaire_net: string
  salaire_brut_mois: string
  heures_mensuelles_agent: string
}

const dh = (n: number) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Le texte qu'on remet dans un champ : « 2797,8 » et pas « 2797.80 ». */
const texte = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

export default function SalaireBrutNet({
  mode, valeurs, onChange, taux, modifiable, inputCls, champ,
}: {
  mode: 'mois' | 'heure'
  valeurs: ValeursSalaire
  onChange: (v: Partial<ValeursSalaire>) => void
  taux: TauxSociete | null
  /** À l'heure, seul l'administrateur change le salaire. */
  modifiable: boolean
  inputCls: string
  /** Le cadre d'un champ de la fiche (libellé, étoile, explication). */
  champ: (label: string, input: React.ReactNode, aide?: string) => React.ReactNode
}) {
  const prixSup = (t: TauxSociete) => {
    const maj = t.majoration_sup_active ? t.majoration_heures_sup : 0
    return t.majoration_sup_mode === 'dirhams' ? t.smig_horaire + maj : t.smig_horaire * (1 + maj / 100)
  }

  /* AU MOIS, UNE FICHE D'AVANT N'A QUE LE NET : on calcule le brut qui
     lui correspond, une fois, à l'ouverture. Le net, lui, ne bouge pas. */
  const complete = useRef(false)
  useEffect(() => {
    if (complete.current || !taux || mode !== 'mois') return
    complete.current = true
    const net = lireNombre(valeurs.salaire)
    const brut = lireNombre(valeurs.salaire_brut_mois)
    if (net == null) return
    // Le brut gardé ne vaut que s'il redonne exactement ce net.
    if (brut != null && netDepuisBrut(brut, taux).net === net) return
    onChange({ salaire_brut_mois: texte(brutDepuisNet(net, taux).brut) })
  }, [taux, mode, valeurs.salaire, valeurs.salaire_brut_mois, onChange])

  const brutTape = (v: string) => {
    const b = lireNombre(v)
    if (mode === 'mois') {
      onChange({ salaire_brut_mois: v,
                 ...(taux && b != null ? { salaire: texte(netDepuisBrut(b, taux).net) } : {}),
                 ...(v.trim() === '' ? { salaire: '' } : {}) })
    } else {
      onChange({ salaire: v,
                 ...(taux && b != null ? {
                   salaire_net: texte(netDepuisBrut(b, taux).net),
                   heures_mensuelles_agent: texte(heuresDepuisBrut(b, {
                     tauxHoraire: taux.smig_horaire, plafond: taux.plafond_heures,
                     prixSup: prixSup(taux) })),
                 } : {}),
                 ...(v.trim() === '' ? { salaire_net: '' } : {}) })
    }
  }

  const netTape = (v: string) => {
    const n = lireNombre(v)
    const brut = taux && n != null ? brutDepuisNet(n, taux).brut : null
    if (mode === 'mois') {
      onChange({ salaire: v,
                 ...(brut != null ? { salaire_brut_mois: texte(brut) } : {}),
                 ...(v.trim() === '' ? { salaire_brut_mois: '' } : {}) })
    } else {
      onChange({ salaire_net: v,
                 ...(brut != null && taux ? {
                   salaire: texte(brut),
                   heures_mensuelles_agent: texte(heuresDepuisBrut(brut, {
                     tauxHoraire: taux.smig_horaire, plafond: taux.plafond_heures,
                     prixSup: prixSup(taux) })),
                 } : {}),
                 ...(v.trim() === '' ? { salaire: '' } : {}) })
    }
  }

  const brutTexte = mode === 'mois' ? valeurs.salaire_brut_mois : valeurs.salaire
  const netTexte = mode === 'mois' ? valeurs.salaire : valeurs.salaire_net
  const brut = lireNombre(brutTexte)
  const detail = taux && brut != null && brut > 0 ? netDepuisBrut(brut, taux) : null
  const verrou = mode === 'heure' && !modifiable

  return (
    <>
      {champ('Salaire brut (DH)', (
        <ChampDecimal value={brutTexte} onChange={brutTape} disabled={verrou}
                      className={`${inputCls} disabled:bg-slate-100`} placeholder="0" />
      ))}
      {champ('Salaire net à payer (DH)', (
        <ChampDecimal value={netTexte} onChange={netTape} disabled={verrou}
                      className={`${inputCls} disabled:bg-slate-100`} placeholder="0" />
      ), mode === 'mois'
        ? 'C’est le net qui est versé chaque mois, comme avant. Tapez le brut ou le net : l’autre se calcule.'
        : undefined)}
      {detail && (
        <p className="text-xs text-slate-500 sm:col-span-2">
          Brut {dh(detail.brut)} − C.N.S.S. {dh(detail.cnss)} ({taux!.taux_cnss} %)
          {' '}− A.M.O. {dh(detail.amo)} ({taux!.taux_amo} %)
          {/* I.R. à l'arrêt : il ne retient rien, on ne l'écrit pas. */}
          {taux!.ir_actif && <>{' '}− I.R. {dh(detail.ir)}{taux!.bareme.length === 0 ? ' (barème vide)' : ''}</>}
          {' '}= <strong className="text-slate-700">{dh(detail.net)} net</strong>
          {mode === 'heure' && lireNombre(valeurs.heures_mensuelles_agent) != null
            && ` · ${valeurs.heures_mensuelles_agent} h au taux de ${dh(taux!.smig_horaire)} DH`}
        </p>
      )}
    </>
  )
}
