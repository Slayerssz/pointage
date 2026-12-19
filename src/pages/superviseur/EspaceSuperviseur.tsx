import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Suspense, useEffect } from 'react'
import { Spinner } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { estSuperviseur } from '../../lib/superviseur'
import GardeFou from '../../components/GardeFou'
import { useMots } from '../../lib/langue'

/**
 * L'ESPACE SUPERVISEUR — FAIT POUR UN TÉLÉPHONE.
 *
 * Ce n'est pas l'écran de bureau rétréci : c'est un autre écran. Une
 * barre en bas, de grandes cibles, une seule colonne, rien à faire
 * glisser de côté. On s'en sert debout, d'une main, dans la lumière du
 * jour, sur un poste de garde.
 *
 * C'est aussi un groupe de routes à part : les écrans de bureau ne
 * savent rien de celui-ci, et celui-ci ne touche à aucun d'eux. Les
 * deux tournent en même temps sans se gêner.
 */
const BAS = [
  { to: 'accueil', cle: 'accueil', label: 'Accueil', icone: 'M3 11l9-8 9 8M5 10v10h14V10' },
  { to: 'demandes', cle: 'demandes', label: 'Demandes', icone: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9' },
  { to: 'historique', cle: 'historique', label: 'Historique', icone: 'M12 8v4l3 2M3 12a9 9 0 1 0 9-9 9 9 0 0 0-9 9ZM3 12H1m2 0 2-2' },
  { to: 'notes', cle: 'notes', label: 'Notes', icone: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 8h6M9 12h6M9 16h4' },
  { to: 'compte', cle: 'compte', label: 'Compte', icone: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z' },
]

export default function EspaceSuperviseur() {
  const { profile, session } = useAuth()
  const naviguer = useNavigate()
  const t = useMots()

  // LA PORTE EST FERMÉE À CLÉ, PAS SEULEMENT CACHÉE. Quelqu'un qui tape
  // l'adresse sans avoir le rôle est renvoyé — et la base lui refuserait
  // de toute façon la moindre lecture.
  useEffect(() => {
    if (session && profile && !estSuperviseur(profile.role)) naviguer('/', { replace: true })
  }, [session, profile, naviguer])

  if (!profile) return null
  if (!estSuperviseur(profile.role)) {
    return (
      <div className="mx-auto max-w-sm px-5 py-20 text-center">
        <p className="text-sm font-medium text-slate-700">
          {t('reserveSuperviseurs')}
        </p>
      </div>
    )
  }

  return (
    /* LE SENS DE LECTURE PORTE SUR TOUT L'ESPACE. Retourner quelques
       blocs seulement donnerait une page qui se lit dans les deux sens
       à la fois — pire que de ne rien traduire. Les marges, les
       alignements et l'ordre des colonnes suivent « dir ». */
    <div
      dir={t.rtl ? 'rtl' : 'ltr'}
      lang={t.langue}
      className="min-h-screen bg-slate-50 pb-20"
    >
      <main className="mx-auto w-full max-w-lg px-4 pt-4">
        <GardeFou nom="l’espace superviseur">
          <Suspense fallback={<Spinner />}>
            <Outlet />
          </Suspense>
        </GardeFou>
      </main>

      {/* La barre du bas : le pouce y arrive sans que la main se déplace. */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white">
        <ul className="mx-auto flex max-w-lg">
          {BAS.map((b) => (
            <li key={b.to} className="flex-1">
              <NavLink
                to={b.to}
                className={({ isActive }) =>
                  `flex min-h-[3.5rem] flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium ${
                    isActive ? 'text-emerald-700' : 'text-slate-500'
                  }`
                }
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                     strokeWidth="1.8" className="h-6 w-6">
                  <path d={b.icone} />
                </svg>
                {t(b.cle)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
