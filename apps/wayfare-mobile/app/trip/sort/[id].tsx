import { useLocalSearchParams } from 'expo-router';
import { SortMoments } from '../../../src/features/trip/SortMoments';

/** Photos of several times, sorted into moments (opened from the moment box). */
export default function SortPhotosScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SortMoments tripId={String(id)} />;
}
