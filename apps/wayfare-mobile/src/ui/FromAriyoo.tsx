import { Image } from 'expo-image';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../theme';

const ARIYOO_LOGO = require('../../assets/ariyoo-logo.png');

/** "from Ariyoo": Wayfare is made by Ariyoo, the company behind TwoTickets and the Ariyoo app. */
export function FromAriyoo({ style, ink, muted }: { style?: ViewStyle; ink?: string; muted?: string }) {
  // ink/muted: for screens with their own fixed colours (the paper-style welcome), whatever the theme.
  const { colors } = useAppTheme();
  return (
    <View style={[styles.row, style]} accessible accessibilityLabel="Wayfare is from Ariyoo">
      <Text style={{ color: muted ?? colors.muted, fontSize: 13 }}>from</Text>
      {/* A white tile keeps the purple logo readable in the dark theme too. */}
      <View style={[styles.tile, { borderColor: colors.border }]}>
        <Image source={ARIYOO_LOGO} style={styles.logo} contentFit="contain" />
      </View>
      <Text style={{ color: ink ?? colors.onBackground, fontSize: 15, fontWeight: '800', letterSpacing: -0.2 }}>Ariyoo</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  tile: { width: 22, height: 22, borderRadius: 6, backgroundColor: '#ffffff', borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 16, height: 16 },
});
