import React from 'react';
import { SpacecraftSpec } from '../types/spacecraft';

interface VesselSvgProps {
  vessel: SpacecraftSpec;
  stroke: string;
  dimCol: string;
  accent: string;
  isCad: boolean;
  muted: string;
  highlightedPart: string | null;
  onSelectComp: (idx: number) => void;
}

/**
 * True archetype-specific Hero Profile schematic so every vessel in the fleet
 * displays its own unmistakable silhouette (Kestrel nosecone + solar wings,
 * Meridian open hex-truss, Helios centrifuge frigate, Boreal vertical lander,
 * Valence spherical cryo tanker, Vesper magnetic mirror courier, Bastion heavy
 * industrial dreadnought).
 */
export const ArchetypeHeroSvg: React.FC<{
  vessel: SpacecraftSpec;
  stroke: string;
  dimCol: string;
  isCad: boolean;
}> = ({ vessel, stroke, dimCol, isCad }) => {
  const accent = vessel.accentHex;
  const a = vessel.archetype;

  if (a === 'heavy_cruiser') {
    return (
      <g>
        <ellipse cx="-212" cy="0" rx="46" ry="34" fill="url(#cyanAura)" opacity="0.7" />
        <rect x="-188" y="-38" width="68" height="76" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <rect x="-204" y="-48" width="84" height="14" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.1" />
        <rect x="-192" y="36" width="70" height="12" fill={isCad ? '#0f172a' : '#94a3b8'} stroke={stroke} strokeWidth="1.1" />
        {[-18, 18].map((ey) => (
          <g key={`hc-e-${ey}`}>
            <rect x="-206" y={ey - 13} width="24" height="26" fill={isCad ? '#091420' : '#334155'} stroke={accent} strokeWidth="1.1" />
            <ellipse cx="-204" cy={ey} rx="6" ry="11" fill={accent} filter="url(#glowSoft)" />
            <ellipse cx="-204" cy={ey} rx="3" ry="6.5" fill="#ecfeff" />
          </g>
        ))}
        <rect x="-120" y="-32" width="168" height="64" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        {[-106, -86, -66, -46, -26, -6, 14, 34].map((rx) => (
          <rect key={`rib-${rx}`} x={rx} y="-35" width="4" height="70" fill={isCad ? '#0f172a' : '#475569'} stroke={stroke} strokeWidth="0.6" opacity="0.85" />
        ))}
        <line x1="-118" y1="-18" x2="46" y2="-18" stroke={stroke} strokeWidth="1.6" opacity="0.65" />
        <line x1="-118" y1="18" x2="46" y2="18" stroke={stroke} strokeWidth="1.6" opacity="0.65" />
        <g transform="translate(-44, 0)">
          <polygon points="-18,-18 18,-18 24,-6 24,6 18,18 -18,18 -24,6 -24,-6" fill={isCad ? '#0c1522' : '#475569'} stroke={stroke} strokeWidth="1.2" />
          <circle cx="0" cy="0" r="11" fill="none" stroke={accent} strokeWidth="2.8" filter="url(#glowSoft)" />
          <circle cx="0" cy="0" r="4.5" fill={accent} />
        </g>
        <rect x="-92" y="-54" width="76" height="22" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.2" />
        <rect x="-78" y="-72" width="48" height="18" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.2" />
        <rect x="-70" y="-82" width="30" height="10" fill={isCad ? '#1e293b' : '#64748b'} stroke={stroke} strokeWidth="1.1" />
        <rect x="-71" y="-79" width="32" height="3.5" fill={accent} filter="url(#glowSoft)" />
        <path d="M -56 -82 L -56 -96 M -68 -96 A 12 10 0 0 1 -44 -96" fill="none" stroke={stroke} strokeWidth="1.3" />
        {[-82, -74, -64, -48, -36, -28, -22].map((mx, i) => (
          <line key={`mast-${mx}`} x1={mx} y1="-54" x2={mx} y2={-98 - (i % 3) * 14} stroke={stroke} strokeWidth="0.9" opacity="0.85" />
        ))}
        <polygon points="48,-30 144,-26 164,-18 164,18 144,26 48,30" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <rect x="64" y="-12" width="66" height="2.6" fill={accent} opacity="0.7" />
        <rect x="58" y="10" width="42" height="2.2" fill={accent} opacity="0.55" />
        <rect x="150" y="-12" width="12" height="24" fill={isCad ? '#06111c' : '#1e293b'} stroke={accent} strokeWidth="1" />
        <line x1="164" y1="-8" x2="188" y2="-8" stroke={stroke} strokeWidth="1.8" />
        <line x1="164" y1="14" x2="184" y2="14" stroke={stroke} strokeWidth="2.1" />
      </g>
    );
  }

  if (a === 'crew_transport') {
    return (
      <g>
        <ellipse cx="-186" cy="0" rx="34" ry="22" fill="url(#cyanAura)" opacity="0.55" />
        {/* Solar array wings silhouette */}
        <rect x="-78" y="-76" width="26" height="52" fill={isCad ? 'rgba(56,189,248,0.14)' : 'rgba(2,132,199,0.16)'} stroke={dimCol} strokeWidth="1.1" />
        <rect x="-78" y="24" width="26" height="52" fill={isCad ? 'rgba(56,189,248,0.14)' : 'rgba(2,132,199,0.16)'} stroke={dimCol} strokeWidth="1.1" />
        {/* Aft engine bells */}
        <polygon points="-148,-24 -180,-30 -180,-10 -148,-14" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.2" />
        <polygon points="-148,24 -180,30 -180,10 -148,14" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.2" />
        <polygon points="-148,-10 -188,-16 -188,16 -148,10" fill={isCad ? '#0c1624' : '#334155'} stroke={accent} strokeWidth="1.2" />
        {/* Aft propulsion cylinder */}
        <rect x="-148" y="-30" width="96" height="60" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <rect x="-108" y="-32" width="26" height="64" fill="rgba(245,158,11,0.32)" stroke="#f59e0b" strokeWidth="1" />
        {/* Forward crew capsule ogive */}
        <path d="M -52 -30 L 82 -28 Q 144 -20 158 -8 L 158 8 Q 144 20 82 28 L -52 30 Z" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <rect x="-24" y="-14" width="110" height="4" fill={accent} />
        {/* Cockpit visor */}
        <polygon points="88,-16 128,-12 128,-2 88,-2" fill={accent} opacity="0.85" filter="url(#glowSoft)" />
        {/* UDC-18 docking collar */}
        <rect x="158" y="-10" width="14" height="20" fill={isCad ? '#1e293b' : '#64748b'} stroke={accent} strokeWidth="1.2" />
      </g>
    );
  }

  if (a === 'cargo_tug') {
    return (
      <g>
        <ellipse cx="-204" cy="0" rx="34" ry="28" fill="url(#cyanAura)" opacity="0.5" />
        {/* Quad booster cluster */}
        {[-26, 0, 26].map((ey) => (
          <polygon key={`ct-e-${ey}`} points={`-166,${ey - 9} -196,${ey - 13} -196,${ey + 13} -166,${ey + 9}`} fill="url(#hullShade)" stroke={ey === 0 ? accent : stroke} strokeWidth="1.2" />
        ))}
        {/* Aft reactor & power block */}
        <rect x="-166" y="-34" width="64" height="68" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        {/* Open hex truss spine */}
        <line x1="-102" y1="-22" x2="108" y2="-22" stroke={stroke} strokeWidth="2.2" />
        <line x1="-102" y1="22" x2="108" y2="22" stroke={stroke} strokeWidth="2.2" />
        {[-90, -50, -10, 30, 70].map((tx) => (
          <g key={`tr-${tx}`}>
            <line x1={tx} y1="-22" x2={tx + 34} y2="22" stroke={dimCol} strokeWidth="1.1" />
            <line x1={tx} y1="22" x2={tx + 34} y2="-22" stroke={dimCol} strokeWidth="1.1" />
          </g>
        ))}
        {/* Modular freight pods */}
        {[-76, -24, 28, 68].map((px, i) => (
          <rect key={`pod-${px}`} x={px} y={i % 2 === 0 ? -38 : 10} width="34" height="28" fill={isCad ? '#1e293b' : '#cbd5e1'} stroke={accent} strokeWidth="1.1" />
        ))}
        {/* Forward grapple tug bridge */}
        <rect x="108" y="-28" width="64" height="56" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <rect x="150" y="-16" width="16" height="12" fill={accent} opacity="0.8" />
        <rect x="172" y="-10" width="12" height="20" fill={isCad ? '#0f172a' : '#64748b'} stroke={stroke} strokeWidth="1" />
      </g>
    );
  }

  if (a === 'science_frigate') {
    return (
      <g>
        <ellipse cx="-204" cy="0" rx="40" ry="26" fill="url(#cyanAura)" opacity="0.65" />
        {/* Radiator wings */}
        <rect x="-152" y="-68" width="84" height="32" fill="rgba(56,189,248,0.12)" stroke={dimCol} strokeWidth="1" />
        <rect x="-152" y="36" width="84" height="32" fill="rgba(56,189,248,0.12)" stroke={dimCol} strokeWidth="1" />
        {/* Tri-nozzle NTR drive */}
        <polygon points="-164,-20 -198,-26 -198,-4 -164,-8" fill="url(#hullShade)" stroke={accent} strokeWidth="1.1" />
        <polygon points="-164,20 -198,26 -198,4 -164,8" fill="url(#hullShade)" stroke={accent} strokeWidth="1.1" />
        <rect x="-164" y="-26" width="80" height="52" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        {/* Central spine */}
        <rect x="-84" y="-12" width="190" height="24" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        {/* Rotating Centrifuge Hab Ring */}
        <ellipse cx="32" cy="0" rx="18" ry="68" fill="none" stroke={stroke} strokeWidth="8" />
        <ellipse cx="32" cy="0" rx="18" ry="68" fill="none" stroke={accent} strokeWidth="1.8" />
        <line x1="32" y1="-64" x2="32" y2="64" stroke={stroke} strokeWidth="2" />
        {/* Forward observatory & Ka-band dish */}
        <path d="M 106 -22 L 154 -18 Q 178 -10 184 0 Q 178 10 154 18 L 106 22 Z" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <path d="M 122 -22 L 122 -38 M 108 -38 A 14 10 0 0 1 136 -38" fill="none" stroke={accent} strokeWidth="1.4" />
        <rect x="148" y="-10" width="18" height="6" fill={accent} filter="url(#glowSoft)" />
      </g>
    );
  }

  if (a === 'lunar_lander') {
    return (
      <g transform="translate(0, 6)">
        <ellipse cx="0" cy="48" rx="36" ry="18" fill="url(#cyanAura)" opacity="0.55" />
        {/* 4-leg landing gear truss */}
        <line x1="-26" y1="6" x2="-82" y2="54" stroke={stroke} strokeWidth="3.2" />
        <line x1="26" y1="6" x2="82" y2="54" stroke={stroke} strokeWidth="3.2" />
        <line x1="-58" y1="34" x2="58" y2="34" stroke={dimCol} strokeWidth="1.5" />
        <rect x="-94" y="50" width="24" height="6" fill={stroke} />
        <rect x="70" y="50" width="24" height="6" fill={stroke} />
        {/* Descent stage & cryo spheres */}
        <rect x="-42" y="-4" width="84" height="32" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <circle cx="-26" cy="12" r="11" fill="rgba(245,158,11,0.3)" stroke="#f59e0b" strokeWidth="1" />
        <circle cx="26" cy="12" r="11" fill="rgba(245,158,11,0.3)" stroke="#f59e0b" strokeWidth="1" />
        {/* Descent nozzles */}
        {[-18, 0, 18].map((ex) => (
          <polygon key={`ll-e-${ex}`} points={`${ex - 6},28 ${ex - 9},44 ${ex + 9},44 ${ex + 6},28`} fill={isCad ? '#0c1624' : '#334155'} stroke={accent} strokeWidth="1.1" />
        ))}
        {/* Vertical pressurized ascent cabin */}
        <path d="M -32 -4 L -32 -52 Q -32 -76 0 -80 Q 32 -76 32 -52 L 32 -4 Z" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.4" />
        <rect x="-18" y="-56" width="36" height="12" fill={accent} filter="url(#glowSoft)" />
        {/* Side solar wings */}
        <rect x="-98" y="-46" width="60" height="14" fill={isCad ? 'rgba(56,189,248,0.16)' : 'rgba(2,132,199,0.18)'} stroke={dimCol} strokeWidth="1" />
        <rect x="38" y="-46" width="60" height="14" fill={isCad ? 'rgba(56,189,248,0.16)' : 'rgba(2,132,199,0.18)'} stroke={dimCol} strokeWidth="1" />
        {/* Top UDC-18 hatch */}
        <rect x="-14" y="-92" width="28" height="12" fill={isCad ? '#1e293b' : '#64748b'} stroke={accent} strokeWidth="1.2" />
      </g>
    );
  }

  if (a === 'cryo_tanker') {
    return (
      <g>
        <ellipse cx="-192" cy="0" rx="28" ry="20" fill="url(#cyanAura)" opacity="0.55" />
        {/* Hall thruster ring */}
        <rect x="-186" y="-26" width="24" height="52" fill="url(#hullShade)" stroke={accent} strokeWidth="1.4" />
        {/* Twin cryo cooler solar wings */}
        <rect x="-146" y="-76" width="24" height="48" fill={isCad ? 'rgba(52,211,153,0.14)' : 'rgba(16,185,129,0.18)'} stroke={accent} strokeWidth="1" />
        <rect x="-146" y="28" width="24" height="48" fill={isCad ? 'rgba(52,211,153,0.14)' : 'rgba(16,185,129,0.18)'} stroke={accent} strokeWidth="1" />
        {/* Spine */}
        <rect x="-162" y="-8" width="290" height="16" fill={isCad ? '#0f172a' : '#64748b'} stroke={stroke} strokeWidth="1.2" />
        {/* Six spherical zero-boiloff cryo tanks (3 pairs visible in side view) */}
        {[-92, -26, 40].map((tx) => (
          <g key={`tank-${tx}`}>
            <circle cx={tx} cy="-22" r="24" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
            <circle cx={tx} cy="22" r="24" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
            <circle cx={tx} cy="-22" r="14" fill="none" stroke={accent} strokeWidth="0.9" strokeDasharray="4 3" />
            <circle cx={tx} cy="22" r="14" fill="none" stroke={accent} strokeWidth="0.9" strokeDasharray="4 3" />
          </g>
        ))}
        {/* Sunshield forward baffle & control pod */}
        <rect x="88" y="-44" width="8" height="88" fill={accent} opacity="0.65" />
        <rect x="96" y="-20" width="66" height="40" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
        <rect x="162" y="-10" width="16" height="20" fill={isCad ? '#1e293b' : '#64748b'} stroke={accent} strokeWidth="1.2" />
      </g>
    );
  }

  // Default: fusion_courier (Vesper)
  return (
    <g>
      <ellipse cx="-204" cy="0" rx="46" ry="30" fill="url(#cyanAura)" opacity="0.72" />
      {/* Magnetic mirror nozzle */}
      <polygon points="-168,-20 -202,-32 -202,32 -168,20" fill={isCad ? '#091420' : '#334155'} stroke={accent} strokeWidth="1.3" />
      {/* Glowing fusion chamber & HTS coils */}
      <rect x="-168" y="-12" width="68" height="24" fill={accent} opacity="0.45" filter="url(#glowSoft)" />
      {[-158, -138, -118, -98].map((cx) => (
        <ellipse key={`coil-${cx}`} cx={cx} cy="0" rx="6" ry="26" fill="none" stroke={accent} strokeWidth="2.4" />
      ))}
      {/* Liquid metal radiator wings */}
      <rect x="-120" y="-66" width="82" height="28" fill="rgba(244,114,182,0.12)" stroke={accent} strokeWidth="1" />
      <rect x="-120" y="38" width="82" height="28" fill="rgba(244,114,182,0.12)" stroke={accent} strokeWidth="1" />
      {/* Central spine & vault */}
      <rect x="-96" y="-8" width="218" height="16" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.2" />
      <rect x="-32" y="-22" width="64" height="44" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
      {/* Dual-spoke centrifuge ring */}
      <ellipse cx="68" cy="0" rx="18" ry="68" fill="none" stroke={stroke} strokeWidth="8" />
      <ellipse cx="68" cy="0" rx="18" ry="68" fill="none" stroke={accent} strokeWidth="1.8" />
      <line x1="68" y1="-64" x2="68" y2="64" stroke={stroke} strokeWidth="2" />
      {/* Sleek forward nosecone */}
      <path d="M 114 -18 L 154 -16 Q 186 -8 198 0 Q 186 8 154 16 L 114 18 Z" fill="url(#hullShade)" stroke={stroke} strokeWidth="1.3" />
      <rect x="148" y="-12" width="22" height="5" fill={accent} filter="url(#glowSoft)" />
    </g>
  );
};

/**
 * Dynamic Axial Exploded Assembly Diagram mapping directly to the active vessel's
 * real components so clicking any module highlights and inspects it in sync.
 */
export const DynamicExplodedSvg: React.FC<VesselSvgProps> = ({
  vessel,
  stroke,
  dimCol,
  accent,
  isCad,
  muted,
  highlightedPart,
  onSelectComp,
}) => {
  const comps = vessel.components.slice(0, 5);
  const count = Math.max(comps.length, 1);
  const spacing = count > 1 ? 372 / (count - 1) : 0;

  return (
    <g>
      <line x1="-238" y1="6" x2="238" y2="6" stroke={accent} strokeWidth="0.9" strokeDasharray="8 4 2 4" opacity="0.65" />
      {comps.map((c, idx) => {
        const cx = count > 1 ? -186 + idx * spacing : 0;
        const isTower = /tower|bridge|lidar|dish|mast/i.test(c.name);
        const cy = isTower ? -66 : idx % 2 === 1 && count > 4 ? 14 : 6;
        const active = highlightedPart === c.code;
        const boxW = Math.max(46, Math.min(82, (c.dimensionsM.x / Math.max(vessel.dimensionsM.length, 1)) * 220 + 36));
        const boxH = Math.max(36, Math.min(62, (c.dimensionsM.y / Math.max(vessel.dimensionsM.height, 1)) * 86 + 24));
        const isProp = c.subsystem === 'Propulsion';
        const isRing = /ring|centrifuge|coil|cryo/i.test(c.name);

        return (
          <g
            key={`dyn-exp-${c.id}`}
            className="cursor-pointer"
            transform={`translate(${cx}, ${cy})`}
            onClick={() => onSelectComp(idx)}
          >
            {isTower && (
              <line x1="0" y1={boxH * 0.5} x2="0" y2={72} stroke={accent} strokeWidth="0.8" strokeDasharray="4 3" opacity="0.6" />
            )}
            {isRing ? (
              <>
                <ellipse cx="0" cy="0" rx={boxW * 0.34} ry={boxH * 0.65} fill={isCad ? '#0c1624' : '#cbd5e1'} stroke={active ? accent : stroke} strokeWidth={active ? 2.2 : 1.4} />
                <ellipse cx="0" cy="0" rx={boxW * 0.18} ry={boxH * 0.38} fill="none" stroke={accent} strokeWidth="1.5" />
              </>
            ) : isProp ? (
              <>
                <rect x={-boxW * 0.42} y={-boxH * 0.5} width={boxW * 0.84} height={boxH} fill="url(#hullShade)" stroke={active ? accent : stroke} strokeWidth={active ? 2.0 : 1.3} />
                <ellipse cx={-boxW * 0.44} cy={-boxH * 0.2} rx="6" ry="9" fill={accent} filter="url(#glowSoft)" />
                <ellipse cx={-boxW * 0.44} cy={boxH * 0.2} rx="6" ry="9" fill={accent} filter="url(#glowSoft)" />
              </>
            ) : (
              <>
                <rect x={-boxW * 0.5} y={-boxH * 0.5} width={boxW} height={boxH} fill="url(#hullShade)" stroke={active ? accent : stroke} strokeWidth={active ? 2.0 : 1.3} />
                <line x1={-boxW * 0.35} y1={-boxH * 0.5} x2={-boxW * 0.35} y2={boxH * 0.5} stroke={stroke} strokeWidth="0.8" opacity="0.5" />
                <line x1={boxW * 0.35} y1={-boxH * 0.5} x2={boxW * 0.35} y2={boxH * 0.5} stroke={stroke} strokeWidth="0.8" opacity="0.5" />
                {isTower && <rect x={-boxW * 0.3} y={-boxH * 0.3} width={boxW * 0.6} height="4" fill={accent} />}
              </>
            )}
            <text
              x="0"
              y={isTower ? -boxH * 0.5 - 8 : boxH * 0.5 + 16}
              fill={active ? accent : dimCol}
              fontSize="8.5"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
            >
              {c.code}
            </text>
            <text
              x="0"
              y={isTower ? -boxH * 0.5 - 19 : boxH * 0.5 + 27}
              fill={muted}
              fontSize="7"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
            >
              {c.subsystem.toUpperCase()}
            </text>
          </g>
        );
      })}
    </g>
  );
};
