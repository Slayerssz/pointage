import { supabase } from './supabase'
import { compressImage } from './image'

/**
 * LES PIÈCES JOINTES (BLOC 134) : une photo ou un PDF attaché à une note,
 * ou la photo d'un candidat. Bucket privé « pieces_notes » ; chacun dépose
 * dans son propre dossier (<compte>/<genre>/<fichier>), le bureau relit.
 */
export const BUCKET_PIECES = 'pieces_notes'

/** Une image en « data: » (photo réduite du téléphone) devient un fichier. */
export function dataUrlEnBlob(data: string): Blob {
  const [tete, corps] = data.split(',')
  const type = /data:([^;]+)/.exec(tete)?.[1] ?? 'image/jpeg'
  const brut = atob(corps)
  const octets = new Uint8Array(brut.length)
  for (let i = 0; i < brut.length; i++) octets[i] = brut.charCodeAt(i)
  return new Blob([octets], { type })
}

/** Dépose le fichier et rend son chemin. */
export async function deposerPiece(compte: string, genre: 'notes' | 'candidats',
                                   original: Blob, nom: string, compresser = false): Promise<string> {
  // PHOTOS COMPRESSÉES À L'ENVOI (option, liste 6) : seulement une image, et seulement si elle y gagne.
  let fichier = original
  if (compresser && original.type.startsWith('image/')) {
    try { const p = await compressImage(original); if (p.size < original.size) fichier = p } catch { /* l'originale */ }
  }
  const propre = nom.normalize('NFD').replace(/[^\w.-]+/g, '_').slice(-60) || 'piece'
  const chemin = `${compte}/${genre}/${Date.now()}-${propre}`
  const { error } = await supabase.storage.from(BUCKET_PIECES)
    .upload(chemin, fichier, { contentType: fichier.type || undefined, upsert: false })
  if (error) throw error
  return chemin
}

/** Un lien de dix minutes pour ouvrir la pièce. */
export async function ouvrirPiece(chemin: string): Promise<void> {
  const { data, error } = await supabase.storage.from(BUCKET_PIECES).createSignedUrl(chemin, 600)
  if (error || !data?.signedUrl) throw error ?? new Error('Pièce introuvable.')
  window.open(data.signedUrl, '_blank', 'noopener')
}
