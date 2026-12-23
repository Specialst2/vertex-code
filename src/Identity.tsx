export function Vertex({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" fill="currentColor">
      <path d="M1 12 14 4.5 32 15 50 4.5 63 12 32 30Z" />
      <path opacity=".62" d="M1 15.5 30.5 32.5 30.5 60 1 43V32L20 43V37L1 26Z" />
      <path opacity=".88" d="M63 15.5 33.5 32.5 33.5 60 63 43V32L44 43V37L63 26Z" />
    </svg>
  )
}

export function SidebarGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      aria-hidden="true"
    >
      <rect x="1.7" y="2.9" width="16.6" height="14.2" rx="3.3" />
      <path d="M7.35 3.2v13.6" />
    </svg>
  )
}
