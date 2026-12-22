import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * LE BROUILLON D'UNE FICHE (option « Brouillon de la fiche employé »).
 *
 * Ce qui est tapé dans une fiche se garde sur ce poste (stockage du
 * navigateur) tant qu'il n'est pas enregistré. Si la fenêtre se ferme
 * avant — un clic à côté, Échap, une coupure —, la saisie revient à la
 * prochaine ouverture de la même fiche, avec un bandeau pour repartir de
 * la fiche enregistrée. Rien ne part en base : un brouillon n'est qu'une
 * aide sur l'ordinateur qui l'a tapé, et il s'efface à l'enregistrement.
 *
 * Un brouillon de plus de 7 jours est jeté.
 */
const PREFIXE = 'pointage-brouillon:'
const DUREE = 7 * 24 * 3600 * 1000

interface Garde<T> { form: T; le: number }

export function useBrouillon<T>(
  actif: boolean,
  cle: string,
  form: T,
  initial: T,
  setForm: (f: T) => void,
) {
  const [repris, setRepris] = useState<string | null>(null)
  const verifie = useRef(false)
  const nom = PREFIXE + cle

  // À l'ouverture : un brouillon de cette fiche revient.
  useEffect(() => {
    if (!actif || verifie.current) return
    verifie.current = true
    try {
      const brut = localStorage.getItem(nom)
      if (!brut) return
      const garde = JSON.parse(brut) as Garde<T>
      if (!garde?.form || Date.now() - garde.le > DUREE) { localStorage.removeItem(nom); return }
      if (JSON.stringify(garde.form) === JSON.stringify(initial)) { localStorage.removeItem(nom); return }
      setForm({ ...initial, ...garde.form })
      const d = new Date(garde.le)
      setRepris(`saisi le ${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`)
    } catch { /* stockage indisponible : on fait sans */ }
  }, [actif, nom, initial, setForm])

  // À chaque frappe : on garde (un peu après, pour ne pas écrire à chaque lettre).
  useEffect(() => {
    if (!actif || !verifie.current) return
    const t = setTimeout(() => {
      try {
        if (JSON.stringify(form) === JSON.stringify(initial)) localStorage.removeItem(nom)
        else localStorage.setItem(nom, JSON.stringify({ form, le: Date.now() } satisfies Garde<T>))
      } catch { /* plein ou interdit : tant pis */ }
    }, 400)
    return () => clearTimeout(t)
  }, [actif, nom, form, initial])

  const effacer = useCallback(() => {
    try { localStorage.removeItem(nom) } catch { /* rien */ }
  }, [nom])

  const abandonner = useCallback(() => {
    effacer()
    setForm(initial)
    setRepris(null)
  }, [effacer, initial, setForm])

  return { repris, effacer, abandonner }
}
