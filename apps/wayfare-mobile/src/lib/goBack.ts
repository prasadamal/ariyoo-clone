import { router } from 'expo-router';

/**
 * A page that has done its work closes: back to the page it was opened from, or to Journeys when there is none. Replacing
 * it with Journeys put a second Journeys on top of the one already open: Android's Back then showed Journeys again
 * instead of leaving the app, once more for every journey deleted and every photo shared into Wayfare, and all of them
 * stayed in memory.
 */
export const goBackOrHome = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

/** The same for a page of a journey. On the web a page that was refreshed, or opened from its link, has nothing behind it. */
export const goBackOrJourney = (tripId: string) => (router.canGoBack() ? router.back() : router.replace({ pathname: '/trip/[id]', params: { id: tripId } }));
