import type { StyleProp, TextStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { openLink } from '../lib/openLink';
import { useAppTheme } from '../theme';

/**
 * The credit each free data service asks for in return, as a link, next to where its data shows:
 * - weather: open-meteo.com/en/licence
 * - rates: exchangerate-api.com/docs/free (this exact link text)
 * - towns: geonames.org (CC BY 4.0), the positions of the places a journey can go to (src/content/worldPlaces.ts), and the browser version's
 *   list for naming a place without signal (scripts/make-towns.mjs)
 * - map: the map itself shows its credit behind ⓘ; this one is for Settings.
 */
const CREDITS = {
  weather: { text: 'Weather data by Open-Meteo.com', url: 'https://open-meteo.com/' },
  rates: { text: 'Rates By Exchange Rate API', url: 'https://www.exchangerate-api.com' },
  map: { text: 'Maps by OpenFreeMap © OpenMapTiles, data from OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
  towns: { text: 'Places and town names by GeoNames', url: 'https://www.geonames.org/' },
} as const;

/** One credit line. Small and quiet: a tap opens the service's site. */
export function DataCredit({ of, style }: { of: keyof typeof CREDITS; style?: StyleProp<TextStyle> }) {
  const { colors } = useAppTheme();
  const { text, url } = CREDITS[of];
  return (
    <Text accessibilityRole="link" onPress={() => void openLink(url)} style={[{ color: colors.muted, fontSize: 11, lineHeight: 16, textDecorationLine: 'underline' }, style]}>
      {text}
    </Text>
  );
}
