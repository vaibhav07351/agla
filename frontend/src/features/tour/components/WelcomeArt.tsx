import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { BrandLogo } from '@/features/brand/components/BrandLogo';
import { usePalette } from '@/theme/ThemeProvider';

export type WelcomeArtKind = 'welcome' | 'map' | 'underground' | 'share';

const SIZE = 220;

/** One illustration per welcome slide, drawn from the active palette. */
export function WelcomeArt({ kind }: { kind: WelcomeArtKind }): ReactNode {
  if (kind === 'welcome') {
    return (
      <View style={styles.box}>
        <BrandLogo size={128} />
      </View>
    );
  }
  return (
    <View
      style={styles.box}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={SIZE} height={SIZE} viewBox="0 0 220 220">
        {kind === 'map' ? <MapArt /> : null}
        {kind === 'underground' ? <UndergroundArt /> : null}
        {kind === 'share' ? <ShareArt /> : null}
      </Svg>
    </View>
  );
}

const STOPS = [30, 70, 110, 150, 190];

/** A line with stations; the destination carries a flag, the stop before it a bell. */
function MapArt(): ReactNode {
  const c = usePalette();
  return (
    <G>
      <Line
        x1={110}
        y1={30}
        x2={110}
        y2={190}
        stroke={c.track}
        strokeWidth={12}
        strokeLinecap="round"
      />
      <Line
        x1={110}
        y1={30}
        x2={110}
        y2={70}
        stroke={c.trackDone}
        strokeWidth={12}
        strokeLinecap="round"
      />
      {STOPS.map((y) => (
        <Circle key={y} cx={110} cy={y} r={9} fill={c.bg} stroke={c.text} strokeWidth={3} />
      ))}
      <Rect x={99} y={57} width={22} height={26} rx={6} fill={c.text} />
      <Rect x={103} y={62} width={14} height={7} rx={2} fill={c.primary} />
      <Path d="M140 150 h22 l-6 7 l6 7 h-22 z" fill={c.primary} stroke={c.text} strokeWidth={2} />
      <Line x1={140} y1={150} x2={140} y2={180} stroke={c.text} strokeWidth={3} />
      <Path d="M70 110 c0 -14 6 -18 10 -18 c4 0 10 4 10 18 z" fill={c.text} />
      <Rect x={66} y={110} width={28} height={4} rx={2} fill={c.text} />
    </G>
  );
}

/** Ground level above, a dashed tunnel below with the train counting stops. */
function UndergroundArt(): ReactNode {
  const c = usePalette();
  return (
    <G>
      <Rect x={10} y={40} width={200} height={6} rx={3} fill={c.trackDone} />
      <Rect
        x={10}
        y={90}
        width={200}
        height={100}
        rx={24}
        fill={c.card}
        stroke={c.border}
        strokeWidth={2}
      />
      <Line
        x1={30}
        y1={140}
        x2={190}
        y2={140}
        stroke={c.track}
        strokeWidth={10}
        strokeDasharray="16 10"
        strokeLinecap="round"
      />
      {[50, 110, 170].map((x) => (
        <Circle key={x} cx={x} cy={140} r={8} fill={c.bg} stroke={c.text} strokeWidth={3} />
      ))}
      <Rect x={96} y={126} width={28} height={28} rx={7} fill={c.text} />
      <Rect x={101} y={132} width={18} height={8} rx={2} fill={c.primary} />
      <Path
        d="M150 70 l10 -14 l10 14"
        fill="none"
        stroke={c.estimated}
        strokeWidth={3}
        strokeDasharray="4 4"
      />
    </G>
  );
}

/** Two people linked by the route: the rider moving, the person waiting at the end. */
function ShareArt(): ReactNode {
  const c = usePalette();
  return (
    <G>
      <Line
        x1={40}
        y1={170}
        x2={180}
        y2={50}
        stroke={c.track}
        strokeWidth={10}
        strokeLinecap="round"
      />
      <Circle cx={70} cy={144} r={26} fill={c.primarySoft} />
      <Circle cx={70} cy={144} r={18} fill={c.text} />
      <Circle cx={180} cy={50} r={20} fill={c.primary} stroke={c.bg} strokeWidth={4} />
      <Path
        d="M172 50 l6 6 l11 -12"
        fill="none"
        stroke={c.onPrimary}
        strokeWidth={4}
        strokeLinecap="round"
      />
    </G>
  );
}

const styles = StyleSheet.create({
  box: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
