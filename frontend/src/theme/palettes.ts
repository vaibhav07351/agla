/**
 * Colour palettes. Every UI colour comes from a Palette via `useStyles` / `usePalette`,
 * so a theme switch repaints the whole app. Metro line colours are data (the city pack),
 * not theme tokens: a Blue Line is blue in every theme.
 *
 * Token meanings:
 * - bg / bgElevated: screen background / headers, sheets
 * - card / cardRaised / cardHighlight: panels, pressed or raised panels, brand-tinted panel
 * - text / textMuted / textFaint: body copy, secondary copy, hints and placeholders
 * - primary / primarySoft / onPrimary: brand fill (buttons, train marker), its tint, text on it
 * - primaryText: brand colour for TEXT on the page (amber itself is too light to read on white)
 * - track / trackDone: the route line ahead / the part already travelled
 * - estimated: "no signal, estimated" labels and dashed outlines
 * - live: "live now" indicator
 */
export type ThemeId = 'daylight' | 'night' | 'midnight';

export interface Palette {
  id: ThemeId;
  name: string;
  isDark: boolean;
  bg: string;
  bgElevated: string;
  card: string;
  cardRaised: string;
  cardHighlight: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  primaryText: string;
  accent: string;
  track: string;
  trackDone: string;
  estimated: string;
  live: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  info: string;
  overlay: string;
  /** Heavy dim behind a spotlight (app tour): the lit element must be the only thing to read. */
  scrim: string;
  chartTrack: string;
  /** Metro lines that are not part of the planned route (drawn behind it). */
  mapMutedLine: string;
  /** Categorical series colours for charts, in order. */
  chart: readonly string[];
}

const BRAND_AMBER = '#FFB000';
const INK = '#15171A';

const daylight: Palette = {
  id: 'daylight',
  name: 'Daylight',
  isDark: false,
  bg: '#FFFFFF',
  bgElevated: '#FFFFFF',
  card: '#F5F6F8',
  cardRaised: '#ECEEF1',
  cardHighlight: 'rgba(255, 176, 0, 0.14)',
  border: 'rgba(21, 23, 26, 0.12)',
  borderStrong: 'rgba(21, 23, 26, 0.35)',
  text: INK,
  textMuted: '#555A62',
  textFaint: '#5F646C',
  primary: BRAND_AMBER,
  primarySoft: '#FFF3D6',
  onPrimary: INK,
  // Deep amber: readable as text on white and on cards (WCAG AA).
  primaryText: '#855600',
  accent: '#2F6BFF',
  track: BRAND_AMBER,
  trackDone: '#C9CCD1',
  estimated: '#5F646C',
  live: '#D7263D',
  success: '#1B8F5A',
  successSoft: 'rgba(27, 143, 90, 0.12)',
  danger: '#C8321F',
  dangerSoft: 'rgba(200, 50, 31, 0.10)',
  warning: '#A86400',
  info: '#2F6BFF',
  overlay: 'rgba(10, 12, 16, 0.45)',
  scrim: 'rgba(10, 12, 16, 0.72)',
  chartTrack: 'rgba(21, 23, 26, 0.10)',
  mapMutedLine: '#9CA3AF',
  chart: ['#FFB000', '#2F6BFF', '#1B8F5A', '#D7263D', '#7A4FD8', '#0E9AA7'],
};

const night: Palette = {
  id: 'night',
  name: 'Night',
  isDark: true,
  bg: '#111315',
  bgElevated: '#181B1F',
  card: 'rgba(255, 255, 255, 0.05)',
  cardRaised: 'rgba(255, 255, 255, 0.09)',
  cardHighlight: 'rgba(255, 176, 0, 0.14)',
  border: 'rgba(255, 255, 255, 0.10)',
  borderStrong: 'rgba(255, 176, 0, 0.5)',
  text: '#F2F3F5',
  textMuted: '#A6ABB3',
  textFaint: '#80868F',
  primary: BRAND_AMBER,
  primarySoft: 'rgba(255, 176, 0, 0.18)',
  onPrimary: INK,
  primaryText: '#FFC44D',
  accent: '#7EA6FF',
  track: BRAND_AMBER,
  trackDone: '#3A3F45',
  estimated: '#9097A0',
  live: '#FF5A5F',
  success: '#3DCB8A',
  successSoft: 'rgba(61, 203, 138, 0.14)',
  danger: '#FF6B5C',
  dangerSoft: 'rgba(255, 107, 92, 0.14)',
  warning: '#FFB020',
  info: '#7EA6FF',
  overlay: 'rgba(0, 0, 0, 0.6)',
  scrim: 'rgba(0, 0, 0, 0.82)',
  chartTrack: 'rgba(255, 255, 255, 0.10)',
  mapMutedLine: 'rgba(255, 176, 0, 0.5)',
  chart: ['#FFB000', '#7EA6FF', '#3DCB8A', '#FF5A5F', '#B8A6FF', '#4FD1C5'],
};

const midnight: Palette = {
  ...night,
  id: 'midnight',
  name: 'Midnight Blue',
  bg: '#0B1220',
  bgElevated: '#111A2C',
  border: 'rgba(160, 190, 255, 0.14)',
  text: '#EEF2FA',
  textMuted: '#9DA9C0',
  textFaint: '#76829A',
  trackDone: '#2A3550',
  overlay: 'rgba(3, 8, 18, 0.65)',
  scrim: 'rgba(2, 6, 14, 0.84)',
};

export const PALETTES: Record<ThemeId, Palette> = { daylight, night, midnight };

/** The one light palette; the others are the dark styles a person can pick from. */
export const LIGHT_THEME_ID = 'daylight' satisfies ThemeId;

export type DarkThemeId = Exclude<ThemeId, typeof LIGHT_THEME_ID>;

export const DARK_THEME_ORDER: readonly DarkThemeId[] = ['night', 'midnight'];

export const DEFAULT_DARK_THEME_ID: DarkThemeId = 'night';

export function isDarkThemeId(value: unknown): value is DarkThemeId {
  return typeof value === 'string' && (DARK_THEME_ORDER as readonly string[]).includes(value);
}
