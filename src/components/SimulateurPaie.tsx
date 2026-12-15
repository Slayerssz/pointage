import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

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
  mode: 'mois' | 'heure' | 'jour'
  heuresParJour: string
  jours: string
  companyId?: string
}

interface Taux {
  smig_horaire: number
  smig_journalier: number
  taux_cnss: number
  taux_amo: number
}

const dh = (n: number) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function SimulateurPaie({ mode, heuresParJour, jours, companyId }: Props) {
  const parametres = useQuery({
    queryKey: ['taux-paie', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('parametres_paie')
        .select('smig_horaire, smig_journalier, taux_cnss, taux_amo')
        .eq('company_id', companyId)
        .maybeSingle()
      if (error) throw error
      return (data ?? {
        smig_horaire: 17.92, smig_journalier: 143.36, taux_cnss: 4.48, taux_amo: 2.26,
      }) as Taux
    },
  })

  const [sh, setSh] = useState('')
  const [sj, setSj] = useState('')
  const [h, setH] = useState('')
  const [j, setJ] = useState('')

  const t = parametres.data
  const nombre = (v: string, defaut: number) => {
    const n = Number(String(v).replace(',', '.'))
    return Number.isFinite(n) && v.trim() !== '' ? n : defaut
  }

  const calcul = useMemo(() => {
    if (!t || mode === 'mois') return null
    const smigH = nombre(sh, Number(t.smig_horaire))
    const smigJ = nombre(sj, Number(t.smig_journalier))
    const nbH = nombre(h, Number(heuresParJour.replace(',', '.')) || 8)
    const nbJ = nombre(j, Number(jours.replace(',', '.')) || 26)

    const brut = mode === 'heure'
      ? Math.round(nbH * nbJ * smigH * 100) / 100
      : Math.round(nbJ * smigJ * 100) / 100
    // Chaque retenue arrondie AVANT la soustraction : c'est ainsi
    // qu'elles se déclarent, et c'est ce qui donne les centimes justes.
    const cnss = Math.round(brut * Number(t.taux_cnss)) / 100
    const amo = Math.round(brut * Number(t.taux_amo)) / 100
    return { brut, cnss, amo, net: Math.round((brut - cnss - amo) * 100) / 100,
             nbH, nbJ, smigH, smigJ }
  }, [t, mode, sh, sj, h, j, heuresParJour, jours])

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
            disabled={mode !== 'heure'}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100"
          />
        </label>
        <label className="text-xs text-slate-600">
          Nombre de jours
          <input
            value={j} onChange={(e) => setJ(e.target.value)}
            placeholder={jours || '26'}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs text-slate-600">
          SMIG horaire
          <input
            value={sh} onChange={(e) => setSh(e.target.value)}
            placeholder={t ? String(t.smig_horaire) : '17.92'}
            disabled={mode !== 'heure'}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100"
          />
        </label>
        <label className="text-xs text-slate-600">
          SMIG journalier
          <input
            value={sj} onChange={(e) => setSj(e.target.value)}
            placeholder={t ? String(t.smig_journalier) : '143.36'}
            disabled={mode !== 'jour'}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100"
          />
        </label>
      </div>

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
            {mode === 'heure'
              ? `${dh(calcul.nbH * calcul.nbJ)} h × ${dh(calcul.smigH)} DH`
              : `${dh(calcul.nbJ)} j × ${dh(calcul.smigJ)} DH`}
            {' '}· les taux modifiés ici ne sont pas enregistrés.
          </p>
        </>
      )}
    </div>
  )
}
