import { useCallback, useEffect, useRef, useState } from 'react'
import { EVENEMENT_AVANT_MAJ } from './miseAJourSite'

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
 *
 * LA MISE À JOUR OBLIGATOIRE (23 déc. 2026, demande d'AYOUB) : juste avant
 * la fenêtre « Mise à jour obligatoire », l'événement « pointage-avant-maj »
 * fait garder la fiche ouverte tout de suite, MÊME option éteinte (marquée
 * « maj »). À la prochaine ouverture de la fiche, ce brouillon-là revient
 * lui aussi option éteinte, puis la marque s'efface. C'est la seule saisie
 * à garder : les cases du pointage partent en base à chaque clic.
 */
const PREFIXE = 'pointage-brouillon:'
const DUREE = 7 * 24 * 3600 * 1000

interface Garde<T> { form: T; le: number; maj?: boolean }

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

  // À l'ouverture : un brouillon de cette fiche revient (option allumée,
  // ou brouillon gardé avant une mise à jour).
  useEffect(() => {
    if (verifie.current) return
    try {
      const brut = localStorage.getItem(nom)
      if (!brut) { if (actif) verifie.current = true; return }
      const garde = JSON.parse(brut) as Garde<T>
      if (!actif && !garde?.maj) return
      verifie.current = true
      if (!garde?.form || Date.now() - garde.le > DUREE) { localStorage.removeItem(nom); return }
      if (JSON.stringify(garde.form) === JSON.stringify(initial)) { localStorage.removeItem(nom); return }
      setForm({ ...initial, ...garde.form })
      // La marque « maj » a servi : option allumée, le brouillon redevient
      // ordinaire ; éteinte, il n'a plus à rester sur le poste.
      if (garde.maj) {
        if (actif) localStorage.setItem(nom, JSON.stringify({ form: garde.form, le: garde.le } satisfies Garde<T>))
        else localStorage.removeItem(nom)
      }
      const d = new Date(garde.le)
      setRepris(`saisi le ${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`)
    } catch { /* stockage indisponible : on fait sans */ }
  }, [actif, nom, initial, setForm])

  // Avant une mise à jour obligatoire : on garde tout de suite, option ou pas.
  useEffect(() => {
    const garder = () => {
      try {
        if (JSON.stringify(form) !== JSON.stringify(initial))
          localStorage.setItem(nom, JSON.stringify({ form, le: Date.now(), maj: true } satisfies Garde<T>))
      } catch { /* plein ou interdit : tant pis */ }
    }
    window.addEventListener(EVENEMENT_AVANT_MAJ, garder)
    return () => window.removeEventListener(EVENEMENT_AVANT_MAJ, garder)
  }, [nom, form, initial])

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
