import { router } from 'expo-router';
import { IconButton } from 'react-native-paper';

/**
 * Browser only: a page opened by its address, or loaded again, has nothing to go back to, so its title bar had no arrow.
 * On the Home Screen of an iPhone there is no browser button either. This one leads to Journeys.
 */
export function HomeArrow() {
  return <IconButton icon="arrow-left" size={24} style={{ marginLeft: 4, marginRight: 0 }} accessibilityLabel="To Journeys" onPress={() => router.replace('/(tabs)')} />;
}
