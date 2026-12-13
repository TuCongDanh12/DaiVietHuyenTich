import type { CardDefinition, ElementType } from '@dvht/shared-engine';

const ELEMENT_GRADIENTS: Record<ElementType, [string, string, string]> = {
  KIM: ['#fef08a', '#ca8a04', '#422006'],
  MOC: ['#6ee7b7', '#059669', '#022c22'],
  THUY: ['#7dd3fc', '#0284c7', '#082f49'],
  HOA: ['#fca5a5', '#dc2626', '#450a0a'],
  THO: ['#fcd34d', '#b45309', '#451a03'],
  THAN: ['#fef9c3', '#eab308', '#713f12'],
  MA: ['#d8b4fe', '#7e22ce', '#2e1065'],
};

function getGradientPalette(card: CardDefinition): [string, string, string] {
  if (card.element) return ELEMENT_GRADIENTS[card.element];
  if (card.category === 'SPELL') return ['#5eead4', '#0f766e', '#042f2e'];
  return ['#fda4af', '#be123c', '#4c0519'];
}

function getEmblemKind(card: CardDefinition): string {
  if (card.category === 'SPELL') {
    if (card.subType === 'EQUIP') return 'EQUIP';
    if (card.subType === 'FIELD') return 'FIELD';
    return 'SPELL';
  }
  if (card.category === 'TRAP') return 'TRAP';
  if (card.tags.includes('THAN_THOAI') || card.tags.includes('RONG') || card.tags.includes('TIEN')) {
    return 'MYTH';
  }
  if (card.tags.includes('ANH_HUNG') || card.tags.includes('DANH_TUONG')) {
    return 'HERO';
  }
  if (card.tags.includes('YEU_MA') || card.tags.includes('TA_THAN') || card.tags.includes('AC_NHAN')) {
    return 'DEMON';
  }
  if (card.tags.includes('LINH_THU')) {
    return 'BEAST';
  }
  return 'SAGE';
}

export function ProceduralSvgArt({ card, className = '' }: { card: CardDefinition; className?: string }) {
  const [c1, c2, c3] = getGradientPalette(card);
  const gradId = `grad_${card.id}`;
  const glowId = `glow_${card.id}`;
  const kind = getEmblemKind(card);

  return (
    <svg
      viewBox="0 0 200 200"
      className={`w-full h-full select-none ${className}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id={gradId} cx="50%" cy="42%" r="65%">
          <stop offset="0%" stopColor={c1} stopOpacity="0.95" />
          <stop offset="48%" stopColor={c2} stopOpacity="0.95" />
          <stop offset="100%" stopColor={c3} stopOpacity="1" />
        </radialGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Background lacquer gradient */}
      <rect width="200" height="200" fill={`url(#${gradId})`} />

      {/* Traditional Dong Son bronze drum concentric rings */}
      <g opacity="0.22" stroke="#fef3c7" fill="none">
        <circle cx="100" cy="100" r="88" strokeWidth="1.5" strokeDasharray="6 4" />
        <circle cx="100" cy="100" r="72" strokeWidth="1" />
        <circle cx="100" cy="100" r="54" strokeWidth="1.5" strokeDasharray="3 5" />
        <circle cx="100" cy="100" r="34" strokeWidth="1" />
        {Array.from({ length: 12 }).map((_, i) => {
          const angle = (i * 30 * Math.PI) / 180;
          const x2 = 100 + Math.cos(angle) * 88;
          const y2 = 100 + Math.sin(angle) * 88;
          return <line key={i} x1="100" y1="100" x2={x2} y2={y2} strokeWidth="0.7" />;
        })}
      </g>

      {/* Element atmospheric motif */}
      {card.element === 'THUY' && (
        <path
          d="M0,155 Q35,140 70,155 T140,155 T200,155 L200,200 L0,200 Z"
          fill="#0c4a6e"
          opacity="0.45"
        />
      )}
      {card.element === 'HOA' && (
        <path
          d="M30,190 Q55,130 80,175 Q100,115 125,175 Q150,130 175,190 Z"
          fill="#fef08a"
          opacity="0.25"
        />
      )}
      {(card.element === 'THO' || card.element === 'MOC') && (
        <path
          d="M0,180 L45,130 L85,165 L130,118 L175,162 L200,145 L200,200 L0,200 Z"
          fill="#1c1917"
          opacity="0.35"
        />
      )}
      {card.element === 'MA' && (
        <circle cx="100" cy="95" r="60" fill="#1e1b4b" opacity="0.4" />
      )}

      {/* Center aura */}
      <circle cx="100" cy="96" r="56" fill={`url(#${glowId})`} />

      {/* Center Emblem */}
      <g transform="translate(100, 96)">
        {kind === 'MYTH' && (
          <g fill="#fef08a" stroke="#78350f" strokeWidth="2.5" strokeLinejoin="round">
            <path d="M-42,18 L-34,-26 L-14,-4 L0,-40 L14,-4 L34,-26 L42,18 Z" />
            <rect x="-42" y="22" width="84" height="12" rx="3" fill="#f59e0b" />
            <circle cx="0" cy="-12" r="6" fill="#ef4444" />
          </g>
        )}
        {kind === 'HERO' && (
          <g stroke="#fef3c7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="-34" y1="34" x2="34" y2="-34" strokeWidth="6" stroke="#fde68a" />
            <line x1="34" y1="34" x2="-34" y2="-34" strokeWidth="6" stroke="#fde68a" />
            <path d="M-18,-44 L18,-44 L12,-14 L0,-4 L-12,-14 Z" fill="#dc2626" />
            <circle cx="0" cy="0" r="10" fill="#f59e0b" />
          </g>
        )}
        {kind === 'SAGE' && (
          <g stroke="#fef3c7" strokeWidth="2.5">
            <path d="M-38,14 Q0,-36 38,14 L0,28 Z" fill="#fef3c7" fillOpacity="0.85" />
            <rect x="-22" y="-34" width="44" height="52" rx="4" fill="#92400e" fillOpacity="0.85" />
            <line x1="-12" y1="-18" x2="12" y2="-18" stroke="#fde68a" />
            <line x1="-12" y1="-6" x2="12" y2="-6" stroke="#fde68a" />
            <line x1="-12" y1="6" x2="8" y2="6" stroke="#fde68a" />
          </g>
        )}
        {kind === 'BEAST' && (
          <g fill="#fef08a" stroke="#451a03" strokeWidth="2.5">
            <path d="M-28,28 Q-42,-16 -12,-34 Q0,-18 12,-34 Q42,-16 28,28 Q0,42 -28,28 Z" />
            <circle cx="-12" cy="-4" r="4.5" fill="#dc2626" />
            <circle cx="12" cy="-4" r="4.5" fill="#dc2626" />
            <path d="M-14,16 L0,8 L14,16" fill="none" stroke="#451a03" strokeWidth="3" />
          </g>
        )}
        {kind === 'DEMON' && (
          <g>
            <path
              d="M-36,-18 Q-46,-48 -20,-34 L0,-24 L20,-34 Q46,-48 36,-18 Q36,28 0,40 Q-36,28 -36,-18 Z"
              fill="#3b0764"
              stroke="#e879f9"
              strokeWidth="2.5"
            />
            <ellipse cx="-14" cy="-4" rx="7" ry="4" fill="#f43f5e" />
            <ellipse cx="14" cy="-4" rx="7" ry="4" fill="#f43f5e" />
            <path d="M-16,18 L-8,12 L0,20 L8,12 L16,18" fill="none" stroke="#fef3c7" strokeWidth="2.5" />
          </g>
        )}
        {kind === 'SPELL' && (
          <g>
            <circle cx="0" cy="0" r="38" fill="none" stroke="#99f6e4" strokeWidth="2.5" strokeDasharray="6 3" />
            <polygon points="0,-32 28,16 -28,16" fill="none" stroke="#5eead4" strokeWidth="2.5" />
            <polygon points="0,32 28,-16 -28,-16" fill="none" stroke="#fef08a" strokeWidth="2" />
            <circle cx="0" cy="0" r="8" fill="#ccfbf1" />
          </g>
        )}
        {kind === 'EQUIP' && (
          <g stroke="#fef3c7" strokeWidth="2.5">
            <path d="M0,-38 L32,-20 L26,18 L0,38 L-26,18 L-32,-20 Z" fill="#0f766e" fillOpacity="0.85" />
            <line x1="0" y1="-26" x2="0" y2="24" stroke="#fde047" strokeWidth="4" />
            <line x1="-14" y1="-6" x2="14" y2="-6" stroke="#fde047" strokeWidth="4" />
          </g>
        )}
        {kind === 'FIELD' && (
          <g stroke="#fef3c7" strokeWidth="2">
            <path d="M-44,24 L-18,-26 L8,16 L24,-14 L44,24 Z" fill="#134e4a" fillOpacity="0.9" />
            <circle cx="24" cy="-28" r="10" fill="#fde047" />
          </g>
        )}
        {kind === 'TRAP' && (
          <g>
            <polygon points="0,-38 36,24 -36,24" fill="#881337" stroke="#fda4af" strokeWidth="2.5" />
            <circle cx="0" cy="4" r="10" fill="#fef08a" />
            <line x1="0" y1="-16" x2="0" y2="18" stroke="#4c0519" strokeWidth="3" />
          </g>
        )}
      </g>

      {/* Corner lacquer ornaments */}
      <g stroke="#fde68a" strokeWidth="1.5" opacity="0.55" fill="none">
        <path d="M8,22 L8,8 L22,8" />
        <path d="M178,8 L192,8 L192,22" />
        <path d="M8,178 L8,192 L22,192" />
        <path d="M178,192 L192,192 L192,178" />
      </g>
    </svg>
  );
}
