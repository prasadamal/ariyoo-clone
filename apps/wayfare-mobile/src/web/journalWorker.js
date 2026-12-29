// The browser's database worker: expo-sqlite's own, with two additions (metro.config.js puts this one in its place).
//  - An answer goes out only when what the call changed is really kept (keptVfs.js), so "saved" means saved.
//  - The page hears it when a newer window has taken over the diary.
//  - What really went wrong is told. Putting away a statement that failed repeats its failure (that is how SQLite works; it is
//    put away all the same), and expo-sqlite then answered with a bare "Error finalizing statement" in place of the reason.
import { keepChanges, NewerWindowError } from './keptVfs';

const answer = self.postMessage.bind(self);
self.postMessage = message => {
  if (message?.error?.message === 'Error finalizing statement') message = { id: message.id, error: null };
  keepChanges().then(
    () => answer(message),
    error => {
      if (error instanceof NewerWindowError) answer({ wayfare: 'newer-window' });
      // Worded for people: screens show it when a save fails.
      const full = error?.name === 'QuotaExceededError';
      answer({ id: message.id, error: full ? new Error('This phone or browser has no room left for Wayfare. Free some space, then try again.') : error });
    }
  );
};

require('../../node_modules/expo-sqlite/web/worker');
