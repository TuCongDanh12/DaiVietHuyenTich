export function DongSonBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(139,30,30,0.28),rgba(11,9,8,0.96)_70%)]" />
      <svg
        viewBox="0 0 600 600"
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[900px] h-[900px] opacity-[0.07] text-amber-400 animate-dong-son"
      >
        <g fill="none" stroke="currentColor">
          <circle cx="300" cy="300" r="280" strokeWidth="3" strokeDasharray="12 6" />
          <circle cx="300" cy="300" r="245" strokeWidth="2" />
          <circle cx="300" cy="300" r="205" strokeWidth="4" strokeDasharray="4 8" />
          <circle cx="300" cy="300" r="160" strokeWidth="2" />
          <circle cx="300" cy="300" r="115" strokeWidth="3" strokeDasharray="10 4" />
          <circle cx="300" cy="300" r="55" strokeWidth="2.5" />
          {Array.from({ length: 16 }).map((_, i) => {
            const angle = (i * 22.5 * Math.PI) / 180;
            return (
              <line
                key={i}
                x1={300 + Math.cos(angle) * 55}
                y1={300 + Math.sin(angle) * 55}
                x2={300 + Math.cos(angle) * 280}
                y2={300 + Math.sin(angle) * 280}
                strokeWidth="1.2"
              />
            );
          })}
          {Array.from({ length: 12 }).map((_, i) => {
            const angle = (i * 30 * Math.PI) / 180;
            const r = 182;
            const cx = 300 + Math.cos(angle) * r;
            const cy = 300 + Math.sin(angle) * r;
            return <circle key={`bird_${i}`} cx={cx} cy={cy} r="6" strokeWidth="1.5" />;
          })}
        </g>
      </svg>
    </div>
  );
}
