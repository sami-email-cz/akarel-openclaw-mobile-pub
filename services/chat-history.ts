import AsyncStorage from '@react-native-async-storage/async-storage';

export type StoredMessage<T = any> = {
  id: string;
  text: string;
  sender: 'user' | 'ai';
  timestamp: string; // ISO
  imageUri?: string;
  widget?: T;
  persona?: string;
};

const CHAT_HISTORY_KEY = 'OPENCLAW_CHAT_HISTORY_V1';
const MAX_MESSAGES = 50;

export async function saveChatHistory(messages: StoredMessage[]): Promise<void> {
  try {
    const trimmed = messages.slice(-MAX_MESSAGES);
    await AsyncStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(trimmed));
  } catch (e) {
    console.warn('[chat-history] save failed', e);
  }
}

export async function loadChatHistory(): Promise<StoredMessage[]> {
  try {
    const raw = await AsyncStorage.getItem(CHAT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch (e) {
    console.warn('[chat-history] load failed', e);
    return [];
  }
}

export async function clearChatHistory(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CHAT_HISTORY_KEY);
  } catch (e) {
    console.warn('[chat-history] clear failed', e);
  }
}
