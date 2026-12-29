import { useEffect, useState } from 'react';

/**
 * A text box in a panel or a question keeps what is typed into it itself.
 *
 * Panels and questions are drawn through a portal, and a portal hands on what the screen says one step late. React Native
 * compares the box with the screen at every step: "P" had just been typed and the screen still said "", so it put the box
 * back to "" and a moment later to "P" again. It did that for every letter, and one typed in that moment could get lost
 * ("Prking").
 *
 * So the box shows what was typed and tells the screen. From the screen it takes only what is the screen's own: a time that
 * got its colon, a title emptied by another kind of note, an amount without the minus sign.
 */
export type Typed = {
  /** What the box shows. */
  text: string | undefined;
  /** What the screen said last. */
  screen: string | undefined;
  /** Typed here and told to the screen, but not come back from it yet. */
  onTheWay: string[];
};

/**
 * So long the screen has to answer, once nothing more is typed, and all the work of the app has to be done too. After that
 * its word counts, also when it stays the same.
 */
export const ANSWER_MS = 100;

/**
 * Once the app has nothing left to do. A timer goes before the drawing that still waits: on a busy phone the time was up
 * while the screen's answer was among it, the box was put back to the text before, and the keyboard wrote its word a second
 * time behind it ("BenBengaluru").
 */
function whenAllIsDone(then: () => void): () => void {
  if (typeof requestIdleCallback !== 'function') {
    then();
    return () => {};
  }
  const waiting = requestIdleCallback(then);
  return () => cancelIdleCallback(waiting);
}

export function fromScreen(value: string | undefined): Typed {
  return { text: value, screen: value, onTheWay: [] };
}

export function typedHere(box: Typed, text: string): Typed {
  return { ...box, text, onTheWay: [...box.onTheWay, text] };
}

/** What the screen says now: the echo of something typed here, or a text of its own. */
export function screenSays(box: Typed, value: string | undefined): Typed {
  if (value === box.screen) return box;
  const echo = box.onTheWay.findIndex(t => t === value);
  if (echo < 0 || value === box.text) return fromScreen(value);
  return { ...box, screen: value, onTheWay: box.onTheWay.slice(echo + 1) };
}

/** The value and the listener for a text box in a panel or a question, from those the screen gives it. */
export function useTypedText(value: string | undefined, onChangeText: ((text: string) => void) | undefined) {
  const [box, setBox] = useState(() => fromScreen(value));
  const now = screenSays(box, value);
  if (now !== box) setBox(now);
  useEffect(() => {
    if (now.text === value) return;
    let stop = () => {};
    // Typed on in the meantime: that comes first, and gets its own time.
    const wait = setTimeout(() => {
      stop = whenAllIsDone(() => setBox(b => (b.text === now.text ? fromScreen(value) : b)));
    }, ANSWER_MS);
    return () => {
      clearTimeout(wait);
      stop();
    };
  }, [now.text, value]);
  return {
    value: now.text,
    onChangeText: (text: string) => {
      setBox(b => typedHere(b, text));
      onChangeText?.(text);
    },
  };
}
