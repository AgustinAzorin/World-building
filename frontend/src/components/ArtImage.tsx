import { artUrl, type ArtKind } from '../lib/api'
import { findArt, useArt } from '../lib/rules'

interface Props {
  kind: ArtKind
  refId: string
  name: string
  className?: string
}

/** Ilustración subida por el DM; si todavía no hay, un marco con la inicial. */
export function ArtImage({ kind, refId, name, className = '' }: Props) {
  const art = findArt(useArt().data, kind, refId)
  if (art) {
    return <img src={artUrl(art)} alt="" loading="lazy" className={`object-cover ${className}`} />
  }
  return (
    <div
      aria-hidden="true"
      className={`grid place-items-center bg-[radial-gradient(circle_at_50%_30%,#3a2d1d,#1a140e)] font-display text-4xl text-ember/40 ${className}`}
    >
      {name.charAt(0)}
    </div>
  )
}
