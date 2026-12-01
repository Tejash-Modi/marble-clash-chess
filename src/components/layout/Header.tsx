export function Header({ onLeave }: { onLeave?: () => void }) {
  return (
    <header className="app-header">
      <h1 className="brand">MARBLE CLASH CHESS</h1>
      <span className="header-spacer" />
      {onLeave && (
        <button type="button" className="header-leave" onClick={onLeave}>
          Lobby
        </button>
      )}
    </header>
  )
}
