import type { ReactNode } from 'react';
import { Circle, G, Text as SvgText } from 'react-native-svg';

import type { HubNode, LabelCandidate } from '@/features/map/utils/map-geometry';
import type { Palette } from '@/theme/tokens';

export interface StationNodeState {
  readonly isOrigin: boolean;
  readonly isDest: boolean;
  readonly isAlarm: boolean;
  readonly isCurrent: boolean;
  readonly onRoute: boolean;
  /** A route is planned and this station is not on it: draw it muted. */
  readonly muted: boolean;
}

interface StationNodeProps {
  readonly hub: HubNode;
  readonly state: StationNodeState;
  readonly label: LabelCandidate | undefined;
  readonly fontSize: number;
  readonly palette: Palette;
}

function radiusFor(hub: HubNode, s: StationNodeState): number {
  if (s.isOrigin || s.isDest || s.isCurrent) return 7.5;
  if (s.onRoute) return 4.6;
  return hub.isInterchange ? 4.4 : 2.8;
}

function fillFor(s: StationNodeState, c: Palette): string {
  if (s.isCurrent) return c.text;
  if (s.isDest) return c.primary;
  if (s.isOrigin) return c.success;
  return c.bgElevated;
}

function strokeFor(hub: HubNode, s: StationNodeState, c: Palette): string {
  if (s.isAlarm) return c.danger;
  if (s.isOrigin || s.isDest || s.isCurrent) return c.text;
  if (s.muted) return c.mapMutedLine;
  return hub.isInterchange ? c.text : hub.color;
}

function strokeWidthFor(s: StationNodeState): number {
  if (s.isAlarm) return 3;
  if (s.isOrigin || s.isDest || s.isCurrent) return 2.2;
  return s.onRoute ? 2 : 1.4;
}

/** One station (or interchange hub) on the schematic map: its dot and, if placed, its label. */
export function StationNode({ hub, state, label, fontSize, palette }: StationNodeProps): ReactNode {
  const pinned = state.isOrigin || state.isDest || state.isCurrent;
  const fontWeight = pinned ? 'bold' : 'normal';

  return (
    <G>
      <Circle
        cx={hub.x}
        cy={hub.y}
        r={radiusFor(hub, state)}
        fill={fillFor(state, palette)}
        stroke={strokeFor(hub, state, palette)}
        strokeWidth={strokeWidthFor(state)}
      />
      {hub.isInterchange && !pinned ? (
        <Circle
          cx={hub.x}
          cy={hub.y}
          r={1.8}
          fill={state.muted ? palette.mapMutedLine : palette.text}
        />
      ) : null}
      {label ? (
        <G>
          {/* Halo first, so the label stays readable over the lines behind it. */}
          <SvgText
            x={hub.x + label.dx}
            y={hub.y + label.dy}
            fontSize={fontSize}
            fontWeight={fontWeight}
            textAnchor={label.anchor}
            fill={palette.bg}
            stroke={palette.bg}
            strokeWidth={3.5}
          >
            {hub.label}
          </SvgText>
          <SvgText
            x={hub.x + label.dx}
            y={hub.y + label.dy}
            fontSize={fontSize}
            fontWeight={fontWeight}
            textAnchor={label.anchor}
            fill={state.muted ? palette.textMuted : palette.text}
          >
            {hub.label}
          </SvgText>
        </G>
      ) : null}
    </G>
  );
}
