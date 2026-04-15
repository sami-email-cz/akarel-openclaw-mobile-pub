import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StoredMessage } from './chat-history';

export type ChatSession = {
  id: string;
  title: string;
  timestamp: number; // epoch ms
  messages: StoredMessage[];
};

const SESSION_HISTORY_KEY = 'OPENCLAW_SESSION_HISTORY_V1';
const MAX_SESSIONS = 20;

async function loadAll(): Promise<ChatSession[]> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as ChatSession[];
  } catch (e) {
    console.warn('[session-history] load failed', e);
    return [];
  }
}

async function saveAll(sessions: ChatSession[]) {
  try {
    await AsyncStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
  } catch (e) {
    console.warn('[session-history] save failed', e);
  }
}

function buildTitle(messages: StoredMessage[]): string {
  const firstUser = messages.find(m => m.sender === 'user' && m.text?.trim());
  const fallback = new Date().toLocaleString('cs-CZ');
  if (!firstUser) return `Konverzace ${fallback}`;
  const text = firstUser.text.trim().replace(/\s+/g, ' ');
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

export async function addSessionFromMessages(messages: StoredMessage[]): Promise<ChatSession | null> {
  if (!messages || messages.length === 0) return null;
  const existing = await loadAll();
  const session: ChatSession = {
    id: `${Date.now()}`,
    title: buildTitle(messages),
    timestamp: Date.now(),
    messages,
  };
  const updated = [session, ...existing].slice(0, MAX_SESSIONS);
  await saveAll(updated);
  return session;
}

export async function getSessions(): Promise<ChatSession[]> {
  return loadAll();
}

export async function deleteSession(id: string): Promise<void> {
  const sessions = await loadAll();
  const filtered = sessions.filter(s => s.id !== id);
  await saveAll(filtered);
}

export async function clearSessions(): Promise<void> {
  await saveAll([]);
}
