import { Platform } from 'react-native';
import { phoneWords } from './phoneWordsRules';

/** This phone's words (phoneWordsRules.ts). */
export const PHONE = phoneWords(Platform.OS);
