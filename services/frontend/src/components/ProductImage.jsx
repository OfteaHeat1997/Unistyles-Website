import { useState } from 'react'

const placeholder = '/images/photo-pending.svg'

// Older carts and CMS records may still contain the former, product-specific placeholder.
function usableImage(url) {
  return typeof url === 'string' && url.trim() &&
    !/(?:^|\/)images\/(?:placeholder\.jpg|photo-pending\.svg)(?:[?#]|$)/i.test(url)
}

export default function ProductImage({ product, src, artworkFallback, ...props }) {
  // Never substitute another product or a legacy path for a missing CMS photo.
  const candidates = [...new Set([src, product?.image, artworkFallback].filter(usableImage)), placeholder]
  return <ImageSequence key={JSON.stringify(candidates)} candidates={candidates} {...props} />
}

function ImageSequence({ candidates, ...props }) {
  const [index, setIndex] = useState(0)
  return <img {...props} src={candidates[index]} onError={() =>
    setIndex(i => Math.min(i + 1, candidates.length - 1))} />
}
