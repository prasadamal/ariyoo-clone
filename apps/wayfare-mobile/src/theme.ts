import { MD3DarkTheme, MD3LightTheme, useTheme } from 'react-native-paper';

/** Brand: ember orange (journeys), glacier teal (places), violet (community), warm stone neutrals. */
const lightColors = {
  ...MD3LightTheme.colors,
  primary: '#6a01a3',
  onPrimary: '#ffffff',
  primaryContainer: '#f1e4f9',
  onPrimaryContainer: '#3f0263',
  secondary: '#fe9f41',
  onSecondary: '#1c1917',
  // Selected chips and switches use the brand's warm tint, so selection looks the same everywhere.
  secondaryContainer: '#fff1e0',
  onSecondaryContainer: '#7a3e00',
  tertiary: '#8b2fc9',
  onTertiary: '#ffffff',
  tertiaryContainer: '#f1e4f9',
  onTertiaryContainer: '#4c1d95',
  background: '#ffffff',
  onBackground: '#1c1917',
  surface: '#ffffff',
  onSurface: '#1c1917',
  surfaceVariant: '#f2f2f4',
  onSurfaceVariant: '#4b4b52',
  outline: '#d6d3d1',
  outlineVariant: '#e5e5ea',
  inverseSurface: '#292524',
  inverseOnSurface: '#fafaf9',
  inversePrimary: '#c77dff',
  error: '#b91c1c',
  errorContainer: '#fee2e2',
  onErrorContainer: '#7f1d1d',
  backdrop: 'rgba(28, 25, 23, 0.4)',
  elevation: {
    level0: 'transparent',
    level1: '#fdfbf9',
    level2: '#faf6f2',
    level3: '#f7f1ec',
    level4: '#f6efe9',
    level5: '#f4ece5',
  },
  // Semantic extras
  secondaryText: '#b45309', // words in the brand's orange: on white the orange itself reads at 2:1
  success: '#15803d',
  warning: '#b45309',
  info: '#0369a1',
  muted: '#71717a',
  subtle: '#a1a1aa',
  border: '#e5e5ea',
  tierTraveler: '#57534e',
  tierHardcore: '#fe9f41',
  tierLegendary: '#7c3aed',
  bubbleMine: '#6a01a3',
  onBubbleMine: '#ffffff',
  bubbleTheirs: '#f0eeec',
  onBubbleTheirs: '#1c1917',
  // The purple account card in Settings (white text), and dark text on a white button on top of it.
  card: '#6a01a3',
  onWhite: '#3f0263',
  heroStart: '#7a14b8',
  heroEnd: '#3f0263',
  tealStart: '#8b2fc9',
  tealEnd: '#3f0263',
  violetStart: '#7c3aed',
  violetEnd: '#4c1d95',
  danger: '#dc2626',
  onDanger: '#ffffff',
};

const darkColors: typeof lightColors = {
  ...MD3DarkTheme.colors,
  primary: '#c77dff',
  onPrimary: '#2a0045',
  primaryContainer: '#4a0a6b',
  onPrimaryContainer: '#f1e4f9',
  secondary: '#ffb366',
  onSecondary: '#3d1f00',
  secondaryContainer: '#4d2a00',
  onSecondaryContainer: '#ffe2c2',
  tertiary: '#b57cf0',
  onTertiary: '#2e1065',
  tertiaryContainer: '#4c1d95',
  onTertiaryContainer: '#ede9fe',
  background: '#0c0a09',
  onBackground: '#fafaf9',
  surface: '#1c1917',
  onSurface: '#fafaf9',
  surfaceVariant: '#292524',
  onSurfaceVariant: '#a8a29e',
  outline: '#44403c',
  outlineVariant: '#292524',
  inverseSurface: '#f5f5f4',
  inverseOnSurface: '#1c1917',
  inversePrimary: '#6a01a3',
  error: '#f87171',
  onError: '#450a0a',
  errorContainer: '#7f1d1d',
  onErrorContainer: '#fee2e2',
  backdrop: 'rgba(0, 0, 0, 0.6)',
  elevation: {
    level0: 'transparent',
    level1: '#1f1b18',
    level2: '#24201c',
    level3: '#29231f',
    level4: '#2b2521',
    level5: '#2f2823',
  },
  secondaryText: '#ffb366',
  success: '#4ade80',
  warning: '#fbbf24',
  info: '#38bdf8',
  muted: '#a8a29e',
  subtle: '#78716c',
  border: '#292524',
  tierTraveler: '#d6d3d1',
  tierHardcore: '#ffb366',
  tierLegendary: '#c4b5fd',
  bubbleMine: '#7a14b8', // white text at 5.2:1 (was 3.6:1)
  onBubbleMine: '#ffffff',
  bubbleTheirs: '#292524',
  onBubbleTheirs: '#fafaf9',
  card: '#5a0a8f',
  onWhite: '#3f0263',
  heroStart: '#5a0a8f',
  heroEnd: '#2a0045',
  tealStart: '#0f766e',
  tealEnd: '#042f2e',
  violetStart: '#6d28d9',
  violetEnd: '#2e1065',
  danger: '#ef4444',
  onDanger: '#1a0505', // dark text on the bright red reads at 5.2:1 (white was 3.8:1)
};

export const wayfareLightTheme = {
  ...MD3LightTheme,
  roundness: 4,
  colors: lightColors,
};

export const wayfareDarkTheme: typeof wayfareLightTheme = {
  ...MD3DarkTheme,
  roundness: 4,
  colors: darkColors,
};

export type AppTheme = typeof wayfareLightTheme;
export type AppColors = AppTheme['colors'];

export const useAppTheme = () => useTheme<AppTheme>();

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
