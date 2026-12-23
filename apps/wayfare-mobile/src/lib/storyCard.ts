import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { neverAnswered } from './syncRules';
import { uploadFile } from './upload';

/**
 * The wide link card (1200 x 630 JPEG) that chats like WhatsApp show for a trip link. The phone
 * draws it from the journey's cover (StoryCardMaker) and keeps it at story-cards/<share id>.jpg,
 * a public picture: chat apps fetch it without signing in. ariyoo.app's link-preview program points
 * the story page's preview at it. It goes when the link is turned off.
 */
export const STORY_CARD_BUCKET = 'story-cards';
export const STORY_CARD_WIDTH = 1200;
export const STORY_CARD_HEIGHT = 630;

const key = (shareId: string) => `wayfare.storyCard.${shareId}`;
const cardPath = (shareId: string) => `${shareId}.jpg`;

/** Whether the card in the cloud already shows this (same title, place and photos). */
export async function storyCardIsCurrent(shareId: string, signature: string): Promise<boolean> {
  return (await AsyncStorage.getItem(key(shareId)).catch(() => null)) === signature;
}

/** Puts the card in the cloud, replacing the old one, and notes what it shows. */
export async function uploadStoryCard(shareId: string, fileUri: string, signature: string): Promise<void> {
  await uploadFile({ bucket: STORY_CARD_BUCKET, path: cardPath(shareId), localUri: fileUri, contentType: 'image/jpeg', upsert: true });
  await AsyncStorage.setItem(key(shareId), signature).catch(() => undefined);
}

/**
 * Removes a link's card. It only stays possible while the cloud has the journey, so no answer from
 * the server is an error (to try again); a refusal isn't, there is nothing left to do then.
 */
export async function deleteStoryCard(shareId: string): Promise<void> {
  await AsyncStorage.removeItem(key(shareId)).catch(() => undefined);
  if (!supabase) return;
  const { error } = await supabase.storage.from(STORY_CARD_BUCKET).remove([cardPath(shareId)]);
  if (neverAnswered(error)) throw new Error(error?.message);
}

/** Forgets which link cards this phone uploaded (when the journals are removed from the phone). */
export async function clearStoryCardNotes(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith('wayfare.storyCard.'));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}
