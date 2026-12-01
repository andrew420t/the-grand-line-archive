import { useEffect, useState } from 'react'
import { Skull } from 'lucide-react'
import { getWantedPosterAvatar } from './wantedPosterAvatars'

export default function WantedPosterAvatar({ avatarKey, size = 'medium', className = '' }) {
  const avatar = getWantedPosterAvatar(avatarKey)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [avatar.key, avatar.imageUrl])

  return (
    <span className={`wanted-avatar wanted-avatar--${size} ${className}`} title={avatar.name}>
      <span className="wanted-avatar__fallback" aria-hidden="true">
        <Skull size={size === 'small' ? 16 : 22} />
        <small>{avatar.name}</small>
      </span>
      {!failed && avatar.imageUrl && (
        <img
          src={avatar.imageUrl}
          alt={`${avatar.name} wanted poster`}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}
