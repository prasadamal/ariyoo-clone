// The browser's database worker: expo-sqlite's own, with two additions (metro.config.js puts this one in its place).
//  - An answer goes out only when what the call changed is really kept (keptVfs.js), so "saved" means saved.
//  - The page hears it when a newer window has taken over the diary.
import { keepChanges, NewerWindowError } from './keptVfs';

const answer = self.postMessage.bind(self);
self.postMessage = message => {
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
