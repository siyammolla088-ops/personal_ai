/** Personal AI mark: a twelve-ray clay-orange burst. Pure SVG, no image files. */
export function CloseAiLogo({ className = 'h-8 w-8' }: { className?: string }) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label="Personal AI" fill="none">
      <g stroke="#D97757" strokeLinecap="round" strokeWidth="3.4" transform="translate(24 24)">
        {rays.map((deg) => (
          <line key={deg} x1="0" y1={deg % 60 === 0 ? -8 : -9.5} x2="0" y2={deg % 60 === 0 ? -20 : -17} transform={`rotate(${deg})`} />
        ))}
      </g>
    </svg>
  );
}
