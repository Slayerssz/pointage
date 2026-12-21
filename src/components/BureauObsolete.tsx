import { useEffect } from 'react'
import { lienInstallation, type EtatBureau } from '../lib/versionBureau'

/**
 * Écran plein qui remplace TOUT Pointage quand l'application de bureau
 * est trop ancienne (voir lib/versionBureau.ts). Rien d'autre ne se
 * charge derrière : ni connexion, ni données.
 */
export default function BureauObsolete({ etat }: { etat: EtatBureau }) {
  const auto = etat === 'obsolete-maj-auto'
  const lien = lienInstallation(navigator.userAgent)

  useEffect(() => {
    document.title = 'Pointage'
    // Les versions qui savent se mettre à jour : on leur demande de
    // vérifier tout de suite (adresse interceptée par l'application,
    // la page ne bouge pas).
    if (auto) window.location.href = 'https://maj-pointage.invalid/verifier'
  }, [auto])

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 2147483000, display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: '2rem',
        background: '#0f172a', color: '#e2e8f0', textAlign: 'center',
        fontFamily: '-apple-system, "Segoe UI", system-ui, sans-serif',
      }}
    >
      <div style={{ maxWidth: '30rem' }}>
        <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" style={{ marginBottom: '1.5rem' }}>
          <rect width="64" height="64" rx="14" fill="#1e293b" />
          <path d="M32 16v24m0 0l-9-9m9 9l9-9M18 48h28" fill="none" stroke="#34d399"
            strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h1 style={{ fontSize: '1.3rem', fontWeight: 600, margin: '0 0 .75rem' }}>
          Une nouvelle version de l’application est disponible
        </h1>
        {auto ? (
          <p style={{ color: '#94a3b8', lineHeight: 1.6, margin: '0 0 1.75rem' }}>
            Cette version de Pointage n’est plus utilisable. La nouvelle version se
            télécharge en ce moment : cliquez sur « Redémarrer maintenant » dans la
            fenêtre en bas à droite dès qu’elle apparaît.
          </p>
        ) : (
          <p style={{ color: '#94a3b8', lineHeight: 1.6, margin: '0 0 1.75rem' }}>
            Cette version de Pointage n’est plus utilisable. Téléchargez la nouvelle
            version, ouvrez le fichier pour l’installer, puis rouvrez Pointage. Vos
            données ne bougent pas : tout est sur le serveur. Ensuite, les mises à
            jour se feront toutes seules.
          </p>
        )}
        <a
          href={lien}
          style={{
            display: 'inline-block', background: auto ? 'transparent' : '#059669',
            color: auto ? '#94a3b8' : '#fff', border: auto ? '1px solid #334155' : '0',
            borderRadius: '.6rem', padding: '.75rem 1.5rem', fontWeight: 600,
            textDecoration: 'none', fontSize: '.95rem',
          }}
        >
          {auto ? 'Télécharger à la main' : 'Télécharger la nouvelle version'}
        </a>
        <p style={{ color: '#64748b', fontSize: '.8rem', marginTop: '1.5rem', lineHeight: 1.6 }}>
          Si le téléchargement ne démarre pas, ouvrez cette adresse dans votre navigateur :
          <br />
          <span style={{ userSelect: 'all', color: '#94a3b8' }}>{lien}</span>
        </p>
      </div>
    </div>
  )
}
