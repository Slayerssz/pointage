import { mot, langueDuPoste } from '../lib/mots'
import { useEffect, useState, type ReactNode } from 'react'
import { frappeAcceptable } from '../lib/nombreSaisi'
import { useOption } from '../lib/options'
import { dateRapide } from '../lib/verifications'

export function Spinner({ label }: { label?: string }) {
  // CHARGEMENT SANS SAUTS (option, liste 7) : des lignes grises gardent la
  // place de la page, qui ne bouge plus quand les données arrivent.
  if (typeof document !== 'undefined' && document.documentElement.dataset.sansSauts === 'oui') {
    return (
      <div className="min-h-[60vh] space-y-3 py-4" data-testid="chargement-sans-sauts" role="status">
        <div className="h-9 w-1/3 animate-pulse rounded-lg bg-slate-200/80" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="flex h-14 items-center gap-3 rounded-xl border border-slate-100 bg-white px-4">
            <div className="h-8 w-8 animate-pulse rounded-full bg-slate-200/80" />
            <div className="h-3 animate-pulse rounded bg-slate-200/80" style={{ width: `${30 + ((i * 17) % 40)}%` }} />
          </div>
        ))}
        <p className="sr-only">{label ?? 'Chargement…'}</p>
      </div>
    )
  }
  // CHARGEMENT MODERNE (option, BLOC 121) : l'interrupteur est posé sur la
  // page par le cadre de l'application.
  if (typeof document !== 'undefined' && document.documentElement.dataset.chargement === 'moderne') {
    return (
      <div className="chargement-moderne flex flex-col items-center justify-center gap-4 py-12" data-testid="chargement-moderne" role="status">
        <div className="cm-anneau"><span className="cm-coche" /></div>
        <div className="w-56 space-y-2" aria-hidden>
          <div className="cm-ligne" /><div className="cm-ligne w-4/5" /><div className="cm-ligne w-3/5" />
        </div>
        <p className="text-sm text-slate-500">{label ?? 'Chargement…'}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-slate-500">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  )
}

type ChipTone = 'slate' | 'green' | 'amber' | 'red' | 'blue'

const chipTones: Record<ChipTone, string> = {
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
}

export function Chip({
  tone = 'slate',
  children,
  title,
}: {
  tone?: ChipTone
  children: ReactNode
  title?: string
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${chipTones[tone]}`}
    >
      {children}
    </span>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-slate-500">{children}</p>
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {children}
    </div>
  )
}

/** Convertit jj/mm/aaaa → yyyy-mm-dd ; null si invalide. */
function parseFrDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!m) return null
  const [, d, mo, y] = m
  const day = Number(d)
  const month = Number(mo)
  const year = Number(y)
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  const p = (n: number) => String(n).padStart(2, '0')
  return `${year}-${p(month)}-${p(day)}`
}

function isoToFr(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/**
 * Champ de date au format français jj/mm/aaaa, quel que soit le réglage
 * du navigateur (les <input type="date"> s'affichent dans la langue du
 * navigateur, souvent mm/dd/yyyy).
 * `value` reste au format ISO (yyyy-mm-dd) ou '' si vide.
 */
export function DateInputFr({
  value,
  onChange,
  className,
  erreur,
}: {
  value: string
  onChange: (iso: string) => void
  className?: string
  /** Un refus à montrer en rouge sous le champ, dès la saisie. */
  erreur?: string | null
}) {
  const [text, setText] = useState(value ? isoToFr(value) : '')
  const [invalid, setInvalid] = useState(false)
  // DATES RAPIDES (option) : « 151226 » ou « 15/12/26 » → 15/12/2026.
  const rapides = useOption('opt_dates_rapides')

  useEffect(() => {
    setText(value ? isoToFr(value) : '')
    setInvalid(false)
  }, [value])

  const handleChange = (raw: string) => {
    // Six ou huit chiffres collés d'un coup : la date se pose tout de suite.
    if (rapides && /^\s*\d{6}(\d{2})?\s*$/.test(raw)) {
      const fr = dateRapide(raw)
      const iso = fr ? parseFrDate(fr) : null
      if (fr && iso) { setText(fr); setInvalid(false); onChange(iso); return }
    }
    // N'accepter que chiffres et /, et insérer les / automatiquement
    let t = raw.replace(/[^\d/]/g, '')
    if (/^\d{2}$/.test(t) && text.length < t.length) t = t + '/'
    else if (/^\d{2}\/\d{2}$/.test(t) && text.length < t.length) t = t + '/'
    t = t.slice(0, 10)
    setText(t)

    if (t === '') {
      setInvalid(false)
      onChange('')
      return
    }
    const iso = parseFrDate(t)
    if (iso) {
      setInvalid(false)
      onChange(iso)
    }
  }

  const handleBlur = () => {
    if (rapides && text !== '' && parseFrDate(text) === null) {
      // « 15/12/26 » (les barres posées à la frappe) ou « 151226 ».
      const fr = dateRapide(text.replace(/\//g, ''))
      const iso = fr ? parseFrDate(fr) : null
      if (fr && iso) { setText(fr); setInvalid(false); onChange(iso); return }
    }
    setInvalid(text !== '' && parseFrDate(text) === null)
  }

  return (
    <div>
      <input
        type="text"
        inputMode="numeric"
        placeholder={rapides ? 'jj/mm/aaaa ou 151226' : 'jj/mm/aaaa'}
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={handleBlur}
        aria-invalid={invalid || Boolean(erreur)}
        className={`${className ?? ''} ${invalid || erreur ? '!border-red-500 bg-red-50 !text-red-700' : ''}`}
      />
      {invalid && (
        <p className="mt-1 text-xs text-red-600">{mot('dateInvalide', langueDuPoste())}</p>
      )}
      {!invalid && erreur && (
        <p className="mt-1 text-xs font-medium text-red-600">{erreur}</p>
      )}
    </div>
  )
}

/**
 * LE COMPTEUR DE RÉSULTATS (option « Compteur de résultats »).
 * « 142 agents », et « sur 708 » quand un filtre en cache une partie.
 * Option éteinte : rien ne s'affiche, l'écran est celui d'avant.
 */
export function Compteur({
  n, sur, singulier, pluriel,
}: { n: number | null | undefined; sur?: number | null; singulier: string; pluriel: string }) {
  const actif = useOption('opt_compteur')
  if (!actif || n == null) return null
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200"
          aria-live="polite">
      {n.toLocaleString('fr-FR')} {n > 1 ? pluriel : singulier}
      {sur != null && sur !== n && (
        <span className="font-normal text-slate-500">sur {sur.toLocaleString('fr-FR')}</span>
      )}
    </span>
  )
}

export function Pagination({
  page,
  pageCount,
  onPage,
}: {
  page: number
  pageCount: number
  onPage: (p: number) => void
}) {
  if (pageCount <= 1) return null
  return (
    <div className="flex items-center justify-between gap-2 py-3 text-sm">
      <button
        onClick={() => onPage(page - 1)}
        disabled={page <= 1}
        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40"
      >
        ← Précédent
      </button>
      <span className="text-slate-500">
        Page {page} / {pageCount}
      </span>
      <button
        onClick={() => onPage(page + 1)}
        disabled={page >= pageCount}
        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40"
      >
        Suivant →
      </button>
    </div>
  )
}

/**
 * UN CHAMP DE NOMBRE À VIRGULE.
 *
 * Pas un `<input type="number">` : celui-ci escamote la virgule au lieu
 * de la refuser. Taper « 3000,50 » y laissait « 300050 » — un bulletin
 * de trois mille dirhams devenu trois cent mille, en silence.
 *
 * Ici le champ est du texte, la frappe est filtrée au caractère près, et
 * la virgule est acceptée comme le point. La valeur reste la chaîne
 * tapée ; c'est `lireNombre` qui la convertit au moment de s'en servir.
 */
export function ChampDecimal({
  value,
  onChange,
  className,
  placeholder,
  autoFocus,
  disabled,
  onBlur,
  id,
}: {
  value: string
  onChange: (v: string) => void
  className?: string
  placeholder?: string
  autoFocus?: boolean
  disabled?: boolean
  onBlur?: () => void
  id?: string
}) {
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoFocus={autoFocus}
      disabled={disabled}
      onBlur={onBlur}
      value={value}
      placeholder={placeholder}
      className={className}
      onChange={(e) => {
        // Ce qui n'est pas une frappe de nombre est ignoré : le champ
        // garde ce qu'il avait, plutôt que d'accueillir une lettre.
        if (frappeAcceptable(e.target.value)) onChange(e.target.value)
      }}
    />
  )
}
