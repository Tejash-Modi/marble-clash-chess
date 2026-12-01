import type { ReactNode } from 'react'

interface AppShellProps {
  header: ReactNode
  viewport: ReactNode
  sidebar: ReactNode
}

/** Full-screen frame: header on top, viewport + sidebar below. */
export function AppShell({ header, viewport, sidebar }: AppShellProps) {
  return (
    <div className="app-shell">
      {header}
      <main className="app-main">
        {viewport}
        <aside className="app-sidebar" aria-label="Game and renderer information">
          {sidebar}
        </aside>
      </main>
    </div>
  )
}
