import * as TaskManager from 'expo-task-manager';

/** What the phone hands every new position to, while a route is being recorded or a live link is on. */
export const WAYFARE_LOCATION_TASK = 'wayfare-trip-tracking';

/**
 * index.js loads this file at every start, also at one without any screen: when Android has ended Wayfare off the screen,
 * it starts it again by itself for the next position. The screens' files (app/_layout.tsx too) aren't loaded then. Until
 * December 2026 this task was known only from there, so the position waited until somebody opened Wayfare.
 * What takes a position in, with the diary and the server, is loaded with the first one: Android starts Wayfare without a
 * screen for the home-screen widgets too, and those don't need it.
 */
TaskManager.defineTask(WAYFARE_LOCATION_TASK, body => (require('./locationTask') as typeof import('./locationTask')).takePositionsIn(body));
