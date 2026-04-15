import { Buffer } from 'buffer';
import * as AuthSession from 'expo-auth-session';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { getSecureItem, setSecureItem } from './storage-safe';

WebBrowser.maybeCompleteAuthSession();

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GMAIL_BASE = 'https://gmail.googleapis.com/gmail/v1';
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
];

const ACCESS_TOKEN_KEY = 'OPENCLAW_GMAIL_ACCESS_TOKEN';
const REFRESH_TOKEN_KEY = 'OPENCLAW_GMAIL_REFRESH_TOKEN';
const EXPIRY_KEY = 'OPENCLAW_GMAIL_EXPIRY'; // epoch ms

function base64Url(input: string) {
  return input.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getRandomBytesSafe(size: number) {
  if (typeof (Crypto as any).getRandomBytes === 'function') {
    return (Crypto as any).getRandomBytes(size);
  }
  if (typeof (Crypto as any).getRandomBytesAsync === 'function') {
    return await (Crypto as any).getRandomBytesAsync(size);
  }
  throw new Error('expo-crypto getRandomBytes není dostupné (zkontroluj instalaci expo-crypto).');
}

async function createPKCE() {
  // 43-128 chars random verifier
  const randomBytes = await getRandomBytesSafe(32);
  const verifier = base64Url(Buffer.from(randomBytes).toString('base64'));
  const sha = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const challenge = base64Url(sha);
  return { verifier, challenge };
}

function getClientId() {
  const envId = (Constants?.expoConfig as any)?.extra?.googleClientId || process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  if (!envId) throw new Error('Chybí Google OAuth client ID (EXPO_PUBLIC_GOOGLE_CLIENT_ID nebo expo.extra.googleClientId).');
  return envId;
}

async function storeTokens(accessToken: string, refreshToken: string | undefined, expiresInSec: number | undefined) {
  const tasks: Promise<void>[] = [setSecureItem(ACCESS_TOKEN_KEY, accessToken)];
  if (refreshToken) tasks.push(setSecureItem(REFRESH_TOKEN_KEY, refreshToken));
  if (expiresInSec) {
    const expiryMs = Date.now() + expiresInSec * 1000 - 60_000; // refresh 1 min before expiry
    tasks.push(setSecureItem(EXPIRY_KEY, String(expiryMs)));
  }
  await Promise.all(tasks);
}

async function getStoredTokens() {
  const [accessToken, refreshToken, expiry] = await Promise.all([
    getSecureItem(ACCESS_TOKEN_KEY),
    getSecureItem(REFRESH_TOKEN_KEY),
    getSecureItem(EXPIRY_KEY),
  ]);
  return {
    accessToken: accessToken || undefined,
    refreshToken: refreshToken || undefined,
    expiry: expiry ? Number(expiry) : undefined,
  };
}

function isExpired(expiry?: number) {
  if (!expiry) return true;
  return Date.now() >= expiry;
}

export async function getGmailStatus() {
  const { accessToken, refreshToken, expiry } = await getStoredTokens();
  const connected = !!accessToken && !isExpired(expiry);
  return {
    connected,
    hasRefresh: !!refreshToken,
    expiresAt: expiry,
  };
}

export async function signInToGmail() {
  const clientId = getClientId();
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'openclawmobile' });
  const { verifier, challenge } = await createPKCE();

  const startAsync = (AuthSession as any).startAsync;
  if (typeof startAsync !== 'function') {
    throw new Error('AuthSession.startAsync není dostupné. Zkontroluj verzi expo-auth-session a build s pluginem expo-auth-session.');
  }

  const authUrl = `${AUTH_ENDPOINT}?` +
    `client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&response_type=code` +
    `&scope=${encodeURIComponent(SCOPES.join(' '))}` +
    `&access_type=offline` +
    `&prompt=consent` +
    `&code_challenge_method=S256` +
    `&code_challenge=${challenge}`;

  const result = await startAsync({ authUrl, returnUrl: redirectUri });
  if (result.type !== 'success' || !result.params?.code) {
    throw new Error('Přihlášení bylo zrušeno nebo selhalo.');
  }

  const tokenRes = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `code=${encodeURIComponent(result.params.code)}` +
      `&client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&grant_type=authorization_code` +
      `&code_verifier=${encodeURIComponent(verifier)}`,
  });

  if (!tokenRes.ok) {
    const msg = await tokenRes.text();
    throw new Error(`Token exchange failed: ${msg}`);
  }

  const tokenJson = await tokenRes.json();
  await storeTokens(tokenJson.access_token, tokenJson.refresh_token, tokenJson.expires_in);
  return tokenJson.access_token as string;
}

export async function ensureGmailAccessToken(): Promise<string> {
  const { accessToken, refreshToken, expiry } = await getStoredTokens();
  if (accessToken && !isExpired(expiry)) return accessToken;
  if (!refreshToken) throw new Error('Chybí refresh token – nejdřív se přihlas do Gmailu.');

  const clientId = getClientId();
  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `client_id=${encodeURIComponent(clientId)}` +
      `&grant_type=refresh_token` +
      `&refresh_token=${encodeURIComponent(refreshToken)}`,
  });

  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Refresh token selhal: ${msg}`);
  }

  const json = await res.json();
  await storeTokens(json.access_token, refreshToken, json.expires_in);
  return json.access_token as string;
}

export async function signOutGmail() {
  await Promise.all([
    setSecureItem(ACCESS_TOKEN_KEY, ''),
    setSecureItem(REFRESH_TOKEN_KEY, ''),
    setSecureItem(EXPIRY_KEY, ''),
  ]);
}

function decodeBody(data: string | undefined) {
  if (!data) return '';
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  try {
    return Buffer.from(normalized, 'base64').toString('utf-8');
  } catch {
    return '';
  }
}

function parseHeaders(payload: any): Record<string, string> {
  const out: Record<string, string> = {};
  const headers = payload?.headers || [];
  headers.forEach((h: any) => {
    if (h?.name && h?.value) out[h.name.toLowerCase()] = h.value;
  });
  return out;
}

export type GmailMessageSummary = {
  id: string;
  threadId: string;
  snippet: string;
  subject?: string;
  from?: string;
  date?: string;
};

export async function searchGmail(query: string, maxResults = 10): Promise<GmailMessageSummary[]> {
  const token = await ensureGmailAccessToken();
  const listRes = await fetch(`${GMAIL_BASE}/users/me/messages?q=${encodeURIComponent(query)}&maxResults=${maxResults}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!listRes.ok) {
    const msg = await listRes.text();
    throw new Error(`Gmail search failed: ${msg}`);
  }

  const listJson = await listRes.json();
  const messages = listJson.messages || [];
  if (!messages.length) return [];

  const details = await Promise.all(messages.map(async (m: any) => {
    const dRes = await fetch(`${GMAIL_BASE}/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!dRes.ok) return null;
    const dJson = await dRes.json();
    const headers = parseHeaders(dJson.payload);
    return {
      id: dJson.id,
      threadId: dJson.threadId,
      snippet: dJson.snippet,
      subject: headers['subject'],
      from: headers['from'],
      date: headers['date'],
    } as GmailMessageSummary;
  }));

  return details.filter(Boolean) as GmailMessageSummary[];
}

export async function getGmailMessage(id: string) {
  const token = await ensureGmailAccessToken();
  const res = await fetch(`${GMAIL_BASE}/users/me/messages/${id}?format=full`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Gmail message fetch failed: ${msg}`);
  }
  const json = await res.json();
  const headers = parseHeaders(json.payload);
  const bodyPart = json.payload?.parts?.find((p: any) => p.mimeType === 'text/plain') || json.payload?.body;
  const body = decodeBody(bodyPart?.data);
  return { headers, body, snippet: json.snippet };
}
