/** Decorative marks that echo Indian government IDs — not official reproductions. */

export function TricolorBar() {
  return (
    <div className="cf-tri" aria-hidden="true">
      <i /><i /><i />
    </div>
  );
}

export function AshokaEmblem({ light = false }: { light?: boolean }) {
  const stroke = light ? '#f5e6c8' : '#0a3d91';
  const fill = light ? '#f5e6c8' : '#0a3d91';
  return (
    <svg className="cf-ashoka" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="none" stroke={stroke} strokeWidth="1.4" />
      <circle cx="20" cy="20" r="3.2" fill={fill} />
      {Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
        return (
          <line
            key={i}
            x1={20 + Math.cos(a) * 4.2}
            y1={20 + Math.sin(a) * 4.2}
            x2={20 + Math.cos(a) * 16}
            y2={20 + Math.sin(a) * 16}
            stroke={stroke}
            strokeWidth="0.65"
          />
        );
      })}
      <path
        d="M11 27c2-4 5-6 9-6s7 2 9 6"
        fill="none"
        stroke={stroke}
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path d="M13 26l2-3 2 2 2-3 2 3 2-2 2 3" fill="none" stroke={stroke} strokeWidth="0.9" strokeLinejoin="round" />
    </svg>
  );
}

export function UidaiMark() {
  return (
    <div className="cf-uidai-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48" className="cf-uidai-sun">
        <circle cx="24" cy="24" r="10" fill="#ea580c" />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <line
              key={i}
              x1={24 + Math.cos(a) * 12}
              y1={24 + Math.sin(a) * 12}
              x2={24 + Math.cos(a) * 22}
              y2={24 + Math.sin(a) * 22}
              stroke="#ea580c"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <span className="cf-uidai-word">
        <b>आधार</b>
        <small>Aadhaar</small>
      </span>
    </div>
  );
}

export function MrzBand() {
  return (
    <div className="cf-mrz" aria-hidden="true">
      <i /><i /><i />
    </div>
  );
}

export function PanHolo() {
  return <div className="cf-pan-holo" aria-hidden="true" />;
}