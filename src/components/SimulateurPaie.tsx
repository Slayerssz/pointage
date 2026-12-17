import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'

/**
 * LE SIMULATEUR DE PAIE.
 *
 * « Combien touchera-t-il ? » se posait avant chaque embauche, et l'on
 * répondait à la calculette — en oubliant une fois sur deux les
 * retenues. Ici on tourne les boutons, et le net apparaît.
 *
 * ON NE CALCULE RIEN DEUX FOIS. Les mêmes règles que la paie, à la
 * même source : les taux viennent des Paramètres Paie, et les
 * arrondis sont ceux de la base. Deux calculs du même salaire à deux
 * endroits finissent toujours par diverger — et c'est l'agent qui
 * s'en aperçoit le premier.
 *
 * LES TAUX SE MODIFIENT ICI SANS RIEN ENREGISTRER : on essaie « et
 * si le SMIG montait ? » sans toucher aux paramètres de la société.
 */
interface Props {
  mode: 'mois' | 'heure'
  heuresParJour: string
  jours: string
  companyId?: string
  /** L'agent dont on pose les champs. Absent à la création : on ne
      valide que sur une fiche qui existe déjà. */
  employeeId?: string
  /** Ce que le simulateur vient de poser : l'écran s'en sert pour
      remplir les cinq champs sans attendre un aller-retour en base. */
  onValide?: (pose: {
    brut: number; net: number; heures: number; nbH: number; nbJ: number
  }) => void
}

interface Taux {
  smig_horaire: number
  taux_cnss: number
  taux_amo: number
  plafond_heures: number
  /** La majoration des heures AU-DELÀ du plafond, en pour-cent. */
  majoration_heures_sup: number
  /** Le samedi suit-il ses propres heures ? */
  samedi_actif: boolean
  samedi_heures: number
}

const dh = (n: number) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function SimulateurPaie({
  mode, heuresParJour, jours, companyId, employeeId, onValide,
}: Props) {
  const [confirme, setConfirme] = useState(false)
  const parametres = useQuery({
    queryKey: ['taux-paie', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('parametres_paie')
        .select('smig_horaire, taux_cnss, taux_amo, plafond_heures, '
              + 'majoration_heures_sup, samedi_actif, samedi_heures')
        .eq('company_id', companyId)
        .maybeSingle()
      if (error) throw error
      const defauts: Taux = {
        smig_horaire: 17.92, taux_cnss: 4.48, taux_amo: 2.26, plafond_heures: 191,
        majoration_heures_sup: 0, samedi_actif: false, samedi_heures: 0,
      }
      return data ? { ...defauts, ...(data as Partial<Taux>) } : defauts
    },
  })

  const [sh, setSh] = useState('')
  const [h, setH] = useState('')
  const [j, setJ] = useState('')
  const [total, setTotal] = useState('')
  /* La majoration se modifie ici sans rien enregistrer, comme le taux
     horaire : on essaie « et si on payait 25 % de plus ? » sans
     toucher aux paramètres de la société. */
  const [mj, setMj] = useState('')

  /** Vider le simulateur : après une validation, il ne doit plus
      rien proposer — sinon on revalide par mégarde les chiffres
      d'avant, en croyant poser les nouveaux. */
  const vider = () => { setSh(''); setH(''); setJ(''); setTotal(''); setMj('') }

  const t = parametres.data
  const nombre = (v: string, defaut: number) => {
    const n = Number(String(v).replace(',', '.'))
    return Number.isFinite(n) && v.trim() !== '' ? n : defaut
  }

  const calcul = useMemo(() => {
    if (!t || mode !== 'heure') return null
    const smigH = nombre(sh, Number(t.smig_horaire))
    const plafond = Number(t.plafond_heures) || 191

    /* DEUX FAÇONS DE TROUVER LE TOTAL : un total donné à la main, ou
       le rythme. Le samedi, quand il a ses propres heures, remplace
       le dernier jour de la semaine. */
    const nbH = nombre(h, Number(heuresParJour.replace(',', '.')) || 8)
    const nbJ = nombre(j, Number(jours.replace(',', '.')) || 5.5)
    const saisi = total.trim() ? nombre(total, 0) : null
    const semaine = t.samedi_actif && Number(t.samedi_heures) > 0 && nbJ >= 1
      ? Math.max(nbJ - 1, 0) * nbH + Number(t.samedi_heures)
      : nbJ * nbH
    const parRythme = Math.round(semaine * 52 / 12 * 100) / 100
    const heures = saisi ?? parRythme

    /* LE PLAFOND NE COUPE PLUS : IL SÉPARE. Les heures jusqu'au
       plafond sont au taux normal, celles au-delà sont majorées.
       Avant, tout ce qui dépassait était simplement jeté — et l'agent
       qui avait fait 199 heures en voyait payer 191. */
    const maj = nombre(mj, Number(t.majoration_heures_sup) || 0)
    const hNormales = Math.min(heures, plafond)
    const hSup = Math.max(heures - plafond, 0)
    const brut = Math.round(
      (hNormales * smigH + hSup * smigH * (1 + maj / 100)) * 100) / 100
    // Chaque retenue arrondie AVANT la soustraction : c'est ainsi
    // qu'elles se déclarent, et c'est ce qui donne les centimes justes.
    const cnss = Math.round(brut * Number(t.taux_cnss)) / 100
    const amo = Math.round(brut * Number(t.taux_amo)) / 100
    return { brut, cnss, amo, net: Math.round((brut - cnss - amo) * 100) / 100,
             heures, smigH, plafond, nbH, nbJ, hNormales, hSup, maj,
             samedi: t.samedi_actif && Number(t.samedi_heures) > 0
               ? Number(t.samedi_heures) : null }
  }, [t, mode, sh, h, j, total, mj, heuresParJour, jours])

  const valider = useMutation({
    mutationFn: async () => {
      if (!employeeId || !calcul) return
      const { error } = await supabase.rpc('valider_simulation', {
        p_employee: employeeId,
        p_heures_par_jour: calcul.nbH,
        p_jours_par_semaine: calcul.nbJ,
        p_heures_mensuelles: calcul.heures,
        p_salaire_brut: calcul.brut,
        p_salaire_net: calcul.net,
      })
      if (error) throw error
      return { brut: calcul.brut, net: calcul.net, heures: calcul.heures,
               nbH: calcul.nbH, nbJ: calcul.nbJ }
    },
    /* ON RESTE DANS LA FENÊTRE. Elle se fermait, et l'on ne voyait
       jamais le résultat de ce qu'on venait de valider : il fallait
       rouvrir la fiche pour vérifier. Les cinq champs se remplissent
       sous les yeux, et le simulateur se vide. */
    onSuccess: (pose) => {
      setConfirme(true)
      vider()
      if (pose) onValide?.(pose)
    },
  })

  if (mode === 'mois') {
    return (
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Au mois, le salaire saisi ci-dessus est le <strong>net à payer</strong> :
        il n’y a rien à simuler, et la colonne « brut » affichera « — ».
      </p>
    )
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Simulateur de paie
      </p>

      <div className="grid gap-2 sm:grid-cols-5">
        <label className="text-xs text-slate-600">
          Heures / jour
          <input
            value={h} onChange={(e) => setH(e.target.value)}
            placeholder={heuresParJour || '8'}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs text-slate-600">
          Jours / semaine
          <input
            value={j} onChange={(e) => setJ(e.target.value)}
            placeholder={jours || '5,5'}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs text-slate-600">
          Ou total d’heures
          <input
            value={total} onChange={(e) => setTotal(e.target.value)}
            placeholder="facultatif"
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs text-slate-600">
          Taux horaire
          <input
            value={sh} onChange={(e) => setSh(e.target.value)}
            placeholder={t ? String(t.smig_horaire) : '17.92'}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs text-slate-600">
          Majoration (%)
          <input
            value={mj} onChange={(e) => setMj(e.target.value)}
            placeholder={t ? String(t.majoration_heures_sup) : '0'}
            title="S'applique aux heures au-delà du plafond. Vient des Paramètres de paie."
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
      </div>

      {/* VALIDER : le simulateur pose les quatre champs de la fiche.
          Ils ne se tapent plus — quatre nombres qui doivent s'accorder
          entre eux, et taper le brut sans retoucher les heures donnait
          un bulletin où le brut ne correspondait à rien. */}
      {calcul && employeeId && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!calcul.heures || calcul.heures <= 0 || valider.isPending}
            onClick={() => valider.mutate()}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300"
          >
            Valider
          </button>
          <span className="text-xs text-slate-500">
            Écrit le net, le brut, les heures par jour, les jours par semaine et le
            total mensuel sur la fiche. Le simulateur se vide ensuite.
          </span>
          {confirme && (
            <span className="text-xs font-medium text-emerald-700">Enregistré.</span>
          )}
          {valider.error && (
            <span className="text-xs text-red-700">
              {messageErreur(valider.error as Error)}
            </span>
          )}
        </div>
      )}

      {calcul && (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-slate-500">Brut</dt>
              <dd className="font-semibold tabular-nums text-slate-900">{dh(calcul.brut)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">C.N.S.S. ({t?.taux_cnss} %)</dt>
              <dd className="tabular-nums text-slate-700">− {dh(calcul.cnss)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">A.M.O. ({t?.taux_amo} %)</dt>
              <dd className="tabular-nums text-slate-700">− {dh(calcul.amo)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Net à payer</dt>
              <dd className="text-base font-bold tabular-nums text-emerald-700">
                {dh(calcul.net)}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] text-slate-500">
            {calcul.hSup > 0 ? (
              <>
                {dh(calcul.hNormales)} h × {dh(calcul.smigH)} DH
                {' + '}
                <span className="font-medium text-amber-700">
                  {dh(calcul.hSup)} h supplémentaires
                  {calcul.maj > 0 ? ` majorées de ${dh(calcul.maj)} %` : ' au taux normal'}
                </span>
              </>
            ) : (
              <>{dh(calcul.heures)} h × {dh(calcul.smigH)} DH</>
            )}
            {calcul.samedi != null && (
              <> · samedi compté {dh(calcul.samedi)} h</>
            )}
            {' '}· les taux modifiés ici ne sont pas enregistrés.
          </p>
        </>
      )}
    </div>
  )
}
