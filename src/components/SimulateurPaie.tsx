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
  onValide?: () => void
}

interface Taux {
  smig_horaire: number
  taux_cnss: number
  taux_amo: number
  plafond_heures: number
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
        .select('smig_horaire, taux_cnss, taux_amo, plafond_heures')
        .eq('company_id', companyId)
        .maybeSingle()
      if (error) throw error
      return (data ?? {
        smig_horaire: 17.92, taux_cnss: 4.48, taux_amo: 2.26, plafond_heures: 191,
      }) as Taux
    },
  })

  const [sh, setSh] = useState('')
  const [h, setH] = useState('')
  const [j, setJ] = useState('')
  const [total, setTotal] = useState('')

  const t = parametres.data
  const nombre = (v: string, defaut: number) => {
    const n = Number(String(v).replace(',', '.'))
    return Number.isFinite(n) && v.trim() !== '' ? n : defaut
  }

  const calcul = useMemo(() => {
    if (!t || mode !== 'heure') return null
    const smigH = nombre(sh, Number(t.smig_horaire))
    const plafond = Number(t.plafond_heures) || 191

    /* LES TROIS FAÇONS, dans le même ordre qu'à la paie : un total
       donné à la main, sinon le rythme (heures/jour × jours/semaine
       × 52 ÷ 12, arrondi à l'heure entière). Et toujours le plafond
       en dernier. */
    const nbH = nombre(h, Number(heuresParJour.replace(',', '.')) || 8)
    const nbJ = nombre(j, Number(jours.replace(',', '.')) || 5.5)
    const saisi = total.trim() ? nombre(total, 0) : null
    const parRythme = Math.round(nbH * nbJ * 52 / 12)
    const heures = Math.min(saisi ?? parRythme, plafond)

    const brut = Math.round(heures * smigH * 100) / 100
    // Chaque retenue arrondie AVANT la soustraction : c'est ainsi
    // qu'elles se déclarent, et c'est ce qui donne les centimes justes.
    const cnss = Math.round(brut * Number(t.taux_cnss)) / 100
    const amo = Math.round(brut * Number(t.taux_amo)) / 100
    return { brut, cnss, amo, net: Math.round((brut - cnss - amo) * 100) / 100,
             heures, smigH, plafond, nbH, nbJ,
             plafonne: (saisi ?? parRythme) > plafond }
  }, [t, mode, sh, h, j, total, heuresParJour, jours])

  const valider = useMutation({
    mutationFn: async () => {
      if (!employeeId || !calcul) return
      const { error } = await supabase.rpc('valider_simulation', {
        p_employee: employeeId,
        p_heures_par_jour: calcul.nbH,
        p_jours_par_semaine: calcul.nbJ,
        p_heures_mensuelles: calcul.heures,
        p_salaire_brut: calcul.brut,
      })
      if (error) throw error
    },
    onSuccess: () => { setConfirme(true); onValide?.() },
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

      <div className="grid gap-2 sm:grid-cols-4">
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
            Écrit le salaire brut, les heures par jour, les heures mensuelles et les
            jours par semaine sur la fiche.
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
            {dh(calcul.heures)} h × {dh(calcul.smigH)} DH
            {calcul.plafonne && (
              <span className="text-amber-700">
                {' '}· ramené au plafond de {calcul.plafond} h — au-delà, c’est de
                l’heure supplémentaire, qui ne se paie pas ici
              </span>
            )}
            {' '}· les taux modifiés ici ne sont pas enregistrés.
          </p>
        </>
      )}
    </div>
  )
}
