import { useState } from 'react'
import { recoveredImages } from '../data/recoveredImages'

export default function ProductImage({ product, src, ...props }) {
  const placeholder = '/images/photo-pending.svg'
  const recovered = recoveredImages[product.slug]
  const candidates = [...new Set([src, product.image, product.legacyImage,
    recovered && recovered + '?v=92fc678'].filter(url => url && url !== placeholder)), placeholder]
  return <ImageSequence key={JSON.stringify(candidates)} candidates={candidates} {...props} />
}

function ImageSequence({ candidates, ...props }) {
  const [index, setIndex] = useState(0)
  return <img {...props} src={candidates[index]} onError={() =>
    setIndex(i => Math.min(i + 1, candidates.length - 1))} />
}
