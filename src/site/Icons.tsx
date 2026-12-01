import type { ReactElement } from 'react'

/** Line icons (stroke only, inherit colour): the product's own set, no emoji. */
type IconName = 'crown' | 'swords' | 'board' | 'shield' | 'eye' | 'undo' | 'dial' | 'players' | 'tower' | 'menu' | 'close' | 'diamond'

const PATHS: Record<IconName, ReactElement> = {
  crown: <path d="M3 18h18M4 18 3 7l5 4 4-7 4 7 5-4-1 11" />,
  swords: <path d="M4 4l9 9M20 4l-9 9M3 21l4-4m10 4-4-4M6 14l4 4M18 14l-4 4" />,
  board: <path d="M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18" />,
  shield: <path d="M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6z" />,
  eye: <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />,
  undo: <path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -4)" />,
  dial: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 3" />,
  players: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.5 2.7-6 6-6s6 2.5 6 6M17 10a2.5 2.5 0 1 0 0-5M16 14c3 0 6 2 6 6" />,
  tower: <path d="M6 21V10l-1-2V4h3v2h2V4h2v2h2V4h3v4l-1 2v11zM9 21v-5h6v5" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  close: <path d="M5 5l14 14M19 5 5 19" />,
  diamond: <path d="M12 2 22 12 12 22 2 12z" fill="currentColor" stroke="none" />,
}

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  )
}

/** Divider with a centred diamond. */
export function Ornament({ left = false }: { left?: boolean }) {
  return (
    <div className={left ? 'ornament ornament--left' : 'ornament'} aria-hidden="true">
      <Icon name="diamond" />
    </div>
  )
}
