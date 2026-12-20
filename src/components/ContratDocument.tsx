import type { ModeleContrat } from '../lib/contratsModeles'

/**
 * LE CONTRAT, TEL QU'IL S'IMPRIME.
 *
 * Ni logo ni en-tête : ces contrats partent chez le notaire, et c'est la
 * signature légalisée qui les authentifie, pas un bandeau de couleur.
 *
 * Un champ non rempli reste en pointillés — le document sort alors comme
 * le formulaire papier, prêt à être complété à la main.
 */
export default function ContratDocument({
  modele,
  valeurs,
  echelle = 1,
  actif,
  zones = false,
}: {
  modele: ModeleContrat
  valeurs: Record<string, string>
  /** Réduction pour l'aperçu à l'écran ; l'impression reste à 1. */
  echelle?: number
  /**
   * LE CHAMP EN COURS DE SAISIE, SURLIGNÉ SUR LA PAGE. On voit où va
   * ce qu'on tape avant de le taper. Écran seulement : la vue
   * d'impression ne le passe jamais.
   */
  actif?: string | null
  /**
   * TOUTES LES ZONES EN JAUNE PÂLE, pour voir d'un coup d'œil ce qui se
   * remplit sur la page. Écran seulement, comme « actif ».
   */
  zones?: boolean
}) {
  const arabe = modele.langue === 'ar'
  const t = (s: string) => rendre(s, valeurs, arabe, actif ?? null, zones)

  return (
    <article
      className="contrat-imprimable bg-white"
      dir={arabe ? 'rtl' : 'ltr'}
      lang={arabe ? 'ar' : 'fr'}
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '20mm 18mm',
        color: '#000',
        fontSize: arabe ? '11.5pt' : '10.5pt',
        lineHeight: arabe ? 1.9 : 1.55,
        fontFamily: arabe
          ? '"Noto Naskh Arabic", "Geeza Pro", "Times New Roman", serif'
          : '"Times New Roman", Times, serif',
        textAlign: 'justify',
        transform: echelle === 1 ? undefined : `scale(${echelle})`,
        transformOrigin: 'top left',
      }}
    >
      <h1
        data-bloc="t"
        className="font-bold"
        style={{
          textAlign: 'center',
          fontSize: arabe ? '14pt' : '13pt',
          textDecoration: 'underline',
          marginBottom: '10mm',
        }}
      >
        {t(modele.titre)}
      </h1>

      {modele.blocs.map((b, i) => {
        if (b.type === 'espace') return <div key={i} style={{ height: '4mm' }} />
        if (b.type === 'titre') {
          return (
            <h2 key={i} data-bloc={i} className="font-bold" style={{ textAlign: 'center', margin: '4mm 0' }}>
              {t(b.texte)}
            </h2>
          )
        }
        if (b.type === 'section') {
          return (
            <h3 key={i} data-bloc={i} className="font-bold" style={{ margin: '4mm 0 1.5mm', textAlign: 'start' }}>
              {t(b.texte)}
            </h3>
          )
        }
        if (b.type === 'puces') {
          return (
            <ul key={i} data-bloc={i} style={{ margin: '1.5mm 0', paddingInlineStart: '8mm', listStyle: 'disc' }}>
              {b.items.map((it, j) => (
                <li key={j} data-item={j} style={{ marginBottom: '1mm' }}>{t(it)}</li>
              ))}
            </ul>
          )
        }
        return (
          <p key={i} data-bloc={i} style={{ margin: '0 0 2mm' }}>
            {t(b.texte)}
          </p>
        )
      })}

      {/* Les deux signatures, en pied de la dernière page */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: '20mm',
          marginTop: '16mm',
          breakInside: 'avoid',
        }}
      >
        {modele.gauche && (
          <div style={{ width: '70mm' }}>
            <p className="font-bold">{modele.gauche}</p>
          </div>
        )}
        {modele.droite && (
          <div style={{ width: '70mm', textAlign: 'end' }}>
            <p className="font-bold">{modele.droite}</p>
            {modele.mentionSignature && (
              <p style={{ fontSize: '9pt', marginTop: '2mm' }}>{modele.mentionSignature}</p>
            )}
          </div>
        )}
      </div>

      {/* À l'impression, une seule marge : celle du contrat. @page n'en a
          plus — c'est ainsi que le navigateur perd la place où il imprimait
          la date et le titre de la page. Le contrat porte donc la sienne,
          plus serrée qu'à l'écran : 20 mm par-dessus les 12 mm du navigateur
          faisaient près de 3 cm de chaque côté, et trois pages au lieu de deux. */}
      <style>{`@media print {
        @page { size: A4 portrait; margin: 0; }
        .contrat-imprimable { padding: 14mm 16mm !important; }
      }`}</style>
    </article>
  )
}

/**
 * Remplace chaque jeton par sa valeur, en isolant les valeurs UNE À UNE.
 *
 * L'isolement compte sur le contrat arabe : le C.I.N., les dates et les
 * montants y restent en caractères latins, et sans <bdi> autour de chacun
 * le navigateur les recompose au mauvais bout de la ligne. Encadrer le
 * paragraphe entier ne servirait à rien — c'est la valeur qu'il faut
 * isoler de son voisinage, pas la phrase.
 *
 * Un champ vide ressort en pointillés, comme sur le formulaire vierge.
 */
function rendre(texte: string, valeurs: Record<string, string>, arabe: boolean,
                actif: string | null, zones: boolean) {
  /* Chaque morceau porte sa place dans le texte d'origine : c'est ainsi
     qu'une sélection faite à l'écran retrouve où poser une zone
     (« zonesDocument »). Une zone déjà posée se marque « data-zone ». */
  let pos = 0
  return texte.split(/(\{\{\w+\}\})/g).map((morceau, i) => {
    const debut = pos
    pos += morceau.length
    const jeton = /^\{\{(\w+)\}\}$/.exec(morceau)
    if (!jeton) return <span key={i} data-debut={debut} data-fin={pos}>{morceau}</span>
    const reperes = { 'data-debut': debut, 'data-fin': pos, 'data-zone': jeton[1] }

    const valeur = (valeurs[jeton[1]] ?? '').trim()
    const surligne = actif === jeton[1]
      ? { background: '#fde68a', borderRadius: '2px', boxShadow: '0 0 0 2px #fde68a', cursor: 'pointer' }
      : zones
        ? { background: '#fef3c7', borderRadius: '2px', cursor: 'pointer' }
        : undefined
    if (!valeur) {
      return (
        <span key={i} {...reperes} style={{ letterSpacing: '0.05em', color: '#555', ...surligne }}>
          ……………………
        </span>
      )
    }
    return arabe
      ? <bdi key={i} {...reperes} style={surligne}>{valeur}</bdi>
      : <span key={i} {...reperes} style={surligne}>{valeur}</span>
  })
}
