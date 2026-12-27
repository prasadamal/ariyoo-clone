/** How long a message stays, in milliseconds: long enough to read it, also for somebody who reads slowly or in a second language. */
export const readingTime = (message: string, withButton: boolean) => Math.max(withButton ? 7000 : 3500, 1500 + 60 * message.length);
