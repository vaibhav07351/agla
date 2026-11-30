import type { ReactNode } from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

const AMBER = '#FFB000';
const INK = '#15171A';

/**
 * The Agla mark: a line arriving at a station dot with a "next" chevron.
 * Fixed brand colours in every theme (it is the app icon, not UI chrome).
 */
export function BrandLogo({ size = 64 }: { size?: number }): ReactNode {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Agla">
      <Rect width={64} height={64} rx={14} fill={AMBER} />
      <Line x1={8} y1={32} x2={34} y2={32} stroke={INK} strokeWidth={6} strokeLinecap="round" />
      <Circle cx={40} cy={32} r={14} fill={INK} />
      <Path
        d="M36 25 L44 32 L36 39"
        fill="none"
        stroke={AMBER}
        strokeWidth={4.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
