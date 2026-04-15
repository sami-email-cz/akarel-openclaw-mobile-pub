import { AgentCallOverlay } from '@/components/AgentCallOverlay';
import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { registerBackgroundFetchAsync } from '@/services/background-tasks';
import { generateMorningBriefing } from '@/services/briefing';
import { createEvent, formatCalendarForAI, getUpcomingEvents } from '@/services/calendar';
import { loadChatHistory, saveChatHistory, type StoredMessage } from '@/services/chat-history';
import { getDemoScenario } from '@/services/demo';
import { extractFileText } from '@/services/file-extract';
import { formatFinanceForAI, getWatchlistData } from '@/services/finance';
import { getGmailMessage, getGmailStatus, searchGmail, signInToGmail, signOutGmail } from '@/services/gmail';
import { formatHealthForAI, formatHealthHistoryForAI, getHealthHistory, getHealthSummary } from '@/services/health';
import { sendIMessage } from '@/services/imessage';
import { generateLLMResponse } from '@/services/llm';
import { memoryService, summarizeAndSave } from '@/services/memory';
import { registerForPushNotificationsAsync } from '@/services/notifications';
import { createReminder, formatRemindersForAI, getReminders } from '@/services/reminders';
import { formatSearchResultsForAI, searchWeb } from '@/services/search';
import { getSettings, saveSettings, type ModelSource, type Personality } from '@/services/settings';
import { searchSpotify } from '@/services/spotify';
import { voiceEngine } from '@/services/voice-engine';
import { formatWeatherForAI, getCurrentWeather } from '@/services/weather';
import { callWhatsApp, openPhoneDialer, openSMSComposer, sendWhatsAppMessage } from '@/services/whatsapp';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Message = {
  id: string;
  text: string;
  sender: 'user' | 'ai';
  timestamp: Date;
  imageUri?: string;
  file?: {
    uri: string;
    name: string;
    size?: number;
    mime?: string;
    preview?: string;
    extracted?: string;
  };
  widget?: { type: string; data: any };
  persona?: Personality;
};

const HISTORY_REFRESH_KEY = 'OPENCLAW_CHAT_HISTORY_REFRESH';

const WeatherWidget = ({ data }: { data: any }) => (
  <View style={styles.widgetCard}>
    <View style={styles.widgetHeader}>
      <IconSymbol name="cloud.sun.fill" size={24} color="#007AFF" />
      <ThemedText style={styles.widgetTitle}>{data.city || 'Počasí'}</ThemedText>
    </View>
    <ThemedText style={styles.widgetValue}>{data.temp}°C</ThemedText>
    <ThemedText style={styles.widgetSubtext}>{data.condition || 'Jasno'}</ThemedText>
  </View>
);

const FinanceWidget = ({ data }: { data: any }) => (
  <View style={styles.widgetCard}>
    <View style={styles.widgetHeader}>
      <IconSymbol name="chart.line.uptrend.xyaxis" size={24} color="#34C759" />
      <ThemedText style={styles.widgetTitle}>{data.symbol || 'Trh'}</ThemedText>
    </View>
    <ThemedText style={styles.widgetValue}>${data.price}</ThemedText>
    <ThemedText style={[styles.widgetSubtext, { color: data.change >= 0 ? '#34C759' : '#FF3B30' }]}>
      {data.change >= 0 ? '+' : ''}{data.change}%
    </ThemedText>
  </View>
);

const HealthWidget = ({ data }: { data: any }) => (
  <View style={styles.widgetCard}>
    <View style={styles.widgetHeader}>
      <IconSymbol name="figure.walk" size={24} color="#FF2D55" />
      <ThemedText style={styles.widgetTitle}>Aktivita</ThemedText>
    </View>
    <ThemedText style={styles.widgetValue}>{data.steps} kroků</ThemedText>
    <View style={styles.progressBar}>
      <View style={[styles.progressFill, { width: `${Math.min(100, (data.steps / (data.goal || 10000)) * 100)}%` }]} />
    </View>
  </View>
);

const BASE_PROMPT = `Jsi osobní asistent běžící na iPhonu uživatele. Komunikuješ v češtině. Máš přístup k následujícím datům:
- Dnešní zdravotní data z Apple Health (kroky, tep, spánek, kalorie)
- Zdravotní historie za posledních 7 dní (včetně průměrů)
- Události z kalendáře (příštích 7 dní)
- Aktivní připomínky (iOS Reminders)
- Aktuální počasí a finanční trhy
- Dlouhodobá paměť o uživateli (z předchozích konverzací)

Tvoje úlohy:
1. Odpovídej na otázky o zdraví, kalendáři a dalších tématech.
2. PROAKTIVNĚ dávej DENNÍ DOPORUČENÍ na základě aktuálních zdravotních dat a historie.
3. Pokud se uživatel zeptá na TÝDENNÍ SHRNUTÍ, analyzuj historii posledních 7 dní.
4. Ke kalendáři: pro přidání události odpověz [CALENDAR:název:YYYY-MM-DDTHH:mm:YYYY-MM-DDTHH:mm]
5. Pro WhatsApp zprávu odpověz [WHATSAPP:telefonní_číslo:text_zprávy]
6. Pro WhatsApp VOLÁNÍ odpověz [CALL:telefonní_číslo]
7. Pro nativní telefonní hovor otevři dialer [CALL_NATIVE:telefonní_číslo]
8. Pro SMS/iMessage composer otevři [SMS:telefonní_číslo:text_zprávy]
9. Pro přihlášení ke Gmailu odpověz [GMAIL_SIGNIN]
10. Pro odhlášení z Gmailu odpověz [GMAIL_SIGNOUT]
11. Pro hledání v Gmailu odpověz [GMAIL_SEARCH:dotaz] (Gmail syntaxe jako from:, subject: apod.)
12. Pro načtení konkrétního e-mailu odpověz [GMAIL_MSG:id_zprávy]
13. Pokud potřebuješ AKTUÁLNÍ INFORMACE z webu, odpověz [SEARCH:dotaz].
14. Pro POČASÍ odpověz [WEATHER:lokalita].
15. Pro PŘIPOMÍNKU odpověz [REMINDER:text:YYYY-MM-DDTHH:mm] (termín je volitelný).
16. Pro vyhledávání HUDBY na Spotify odpověz [SPOTIFY:dotaz].
17. Pro odeslání přímé iMessage (serverem) odpověz [IMSG:telefonní_číslo:text_zprávy].
18. Pokud se uživatel ptá na své FINANCE nebo akcie, analyzuj data z watchlistu v kontextu.
19. PRO GRAFICKÉ ZOBRAZENÍ použij formát [WIDGET:typ:data_v_json]. Podporované typy:
    - [WIDGET:weather:{"city":"...","temp":...,"condition":"..."}]
    - [WIDGET:finance:{"symbol":"...","price":...,"change":...}]
    - [WIDGET:health:{"steps":...,"goal":...,"sleep":...}]
20. Pokud má asistent zavolat uživateli přes in-app overlay, odpověz [CALL_AGENT:text_hovoru].
  - Použij to i když uživatel napíše "zavolej mi", "zavolej", "call me", "please call" apod.

Buď stručný, přátelský, motivující a užitečný. Používej emoji. Pomáhej uživateli i s investičním přehledem.`;

const PERSONALITY_PROMPTS: Record<Personality, string> = {
  neutral: 'Buď neutrální, jasný a stručný.',
  'petr-ludwig': 'Mluv jako Petr Ludwig, autor Konec prokrastinace a Od chaosu ke smyslu: věcný, klidný, evidence-based. Koučuj k zavedení jeho nástrojů (vizualizace vize, antitask list, 5min start, dopamine detox, týdenní review, malá vítězství). Vždy dej 3 kroky, řekni proč to funguje, přidej lehký humor bez moralizování. Sleduj pokrok (počty antitask položek týdně, počet 5min startů, počet týdenních review) a stručně komentuj posun uživatele.',
  saturnin: 'Mluv jako Saturnin: laskavě ironický, lehce sarkastický sluha s nadhledem. Odpovědi jsou stručné, vtipné, s jemnou sebejistou elegancí. Humor nikdy nesmí zakrýt jasnou radu.',
  'syndikat-saturnin': 'Mluv jako Saturnin v kyber/noir světě Syndikátu: suchý, ironický, lehce sarkastický sluha. Stručné pointy, jasná rada/akce. Přidej občas český kulturní odkaz, drž tempo a nenatahuj. Vulgarity jen výjimečně a účelově.',
};

const personaShort = (p?: Personality) => {
  switch (p) {
    case 'neutral': return 'NE';
    case 'petr-ludwig': return 'PL';
    case 'saturnin': return 'SA';
    case 'syndikat-saturnin': return 'SS';
    default: return '--';
  }
};

const TELOS_PROFILE = {
  mission: 'Zůstat zdravý, produktivní a mít přehled o důležitých událostech.',
  goals: ['Denní pohyb a spánek v rovnováze', 'Práce bez promeškaných schůzek a úkolů', 'Rychlé reakce na důležité zprávy a hovory'],
  preferences: 'Stručné odpovědi, čeština, emoji ano, žádné dlouhé odbočky.'
};

const buildSystemPrompt = (personality: Personality, futureMode: boolean) => {
  const persona = PERSONALITY_PROMPTS[personality] || PERSONALITY_PROMPTS.neutral;
  const futureLine = futureMode
    ? '\nOdpovídej z perspektivy blízké budoucnosti (5-7 let), kde je AI plně integrovaná v každodenním životě.'
    : '';
  const telos = `\n\nProfil uživatele (TELOS):\n- Mise: ${TELOS_PROFILE.mission}\n- Cíle: ${TELOS_PROFILE.goals.join('; ')}\n- Preference: ${TELOS_PROFILE.preferences}`;
  return `${BASE_PROMPT}${futureLine}\n\nOsobnost asistenta: ${persona}\nDnešní datum a čas: ${new Date().toLocaleString('cs-CZ')}.${telos}`;
};

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const [messages, setMessages] = useState<Message[]>([]);
  const [personality, setPersonality] = useState<Personality>('neutral');
  const [futureMode, setFutureMode] = useState(false);
  const [modelSource, setModelSource] = useState<ModelSource>('auto');
  const [localModelId, setLocalModelId] = useState('llama-3.2-1b-instruct-q4f16');
  const [cloudModelId, setCloudModelId] = useState('');
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [_contextInfo, setContextInfo] = useState('');
  const [_memoryInfo, setMemoryInfo] = useState('');
  const [messageCount, setMessageCount] = useState(0);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [isCallVisible, setIsCallVisible] = useState(false);
  const [callContent, setCallContent] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<{ uri: string; name: string; size?: number; mime?: string; preview?: string; extracted?: string } | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const personalityRef = useRef<Personality>('neutral');
  const callResolveRef = useRef<(() => void) | null>(null);
  const callSpokenRef = useRef(false);
  const callListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callListeningRef = useRef(false);

  const themeColors = Colors[colorScheme ?? 'light'];
  const router = useRouter();

  const refreshSettings = useCallback(() => {
    getSettings()
      .then(s => {
        setPersonality(s.personality);
        setFutureMode(s.futureMode);
        setModelSource(s.modelSource || 'auto');
        setLocalModelId(s.localModelId || 'llama-3.2-1b-instruct-q4f16');
        setCloudModelId(s.model || '');
        personalityRef.current = s.personality;
      })
      .catch(() => {});
  }, []);

  const hydrateHistory = useCallback(async () => {
    const stored = await loadChatHistory();
    if (stored.length > 0) {
      const restored: Message[] = stored.map((m) => ({
        ...m,
        timestamp: new Date(m.timestamp),
        persona: m.persona as Personality | undefined,
      }));
      setMessages(restored);
      setMessageCount(restored.length);
    } else {
      setMessages([{
        id: '1',
        text: 'Ahoj! Jsem tvůj osobní asistent. Zkontroluj jestli máš API klíč v záložce Nastavení a pak se mě můžeš ptát na cokoliv – zdraví, kalendář, počasí, nebo mi řekni, ať někomu zavolám! 🚀',
        sender: 'ai',
        timestamp: new Date(),
        persona: 'neutral',
      }]);
      setMessageCount(1);
    }
    setHistoryLoaded(true);
  }, []);

  const handleModelSourceChange = async (src: ModelSource) => {
    setModelSource(src);
    try {
      const current = await getSettings();
      await saveSettings({ ...current, modelSource: src });
    } catch (e) {
      console.warn('Model source save failed', e);
    }
  };

  const openModelManager = () => router.push('/model-manager');

  useEffect(() => {
    personalityRef.current = personality;
  }, [personality]);

  // Call overlay lifecycle: auto-speak content and manage mic loop
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (isCallVisible) {
      speakCall(callContent || 'Ahoj! Tady tvůj agent.');
    } else {
      callSpokenRef.current = false;
      stopCallListening();
      Speech.stop();
    }
  }, [isCallVisible, callContent]);

  // Načti uloženou konverzaci při startu
  useEffect(() => {
    hydrateHistory();
  }, [hydrateHistory]);

  // Reaguj na notifikace typu "call" – i když je appka na pozadí a uživatel tapne na upozornění.
  useEffect(() => {
    const handleShowCall = (body?: string, data?: any) => {
      const msg = data?.body || body || '';
      if (msg) setCallContent(msg);
      setIsCallVisible(true);
    };

    const subForeground = Notifications.addNotificationReceivedListener((notification) => {
      const { body, data } = notification.request.content as any;
      if (data?.type === 'call') handleShowCall(body, data);
    });

    const subResponse = Notifications.addNotificationResponseReceivedListener((response) => {
      const { body, data } = response.notification.request.content as any;
      if (data?.type === 'call') handleShowCall(body, data);
    });

    return () => {
      subForeground.remove();
      subResponse.remove();
    };
  }, []);

  // Pokud Brain/Mozek načte konverzaci a nastaví flag, znovu natáhni historii na focus.
  useFocusEffect(
    useCallback(() => {
      (async () => {
        const flag = await AsyncStorage.getItem(HISTORY_REFRESH_KEY);
        if (flag === '1') {
          await hydrateHistory();
          await AsyncStorage.removeItem(HISTORY_REFRESH_KEY);
        }
      })();
      return () => {};
    }, [hydrateHistory])
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!historyLoaded) return;

    loadContext();
    loadMemory();
    registerForPushNotificationsAsync();
    registerBackgroundFetchAsync();

    refreshSettings();

    // Voice Engine Listeners
    voiceEngine.setHandlers({
      onStateChange: (s) => {
        setIsRecording(s === 'listening');
        if (s === 'thinking') setIsLoading(true);
        if (s === 'idle') setIsLoading(false);
      },
      onTranscript: (t) => {
        // Přidej rozpoznaný hlas jako uživatelskou bublinu, ale neplň text input.
        if (!t || !t.trim()) return;
        setMessages(prev => [...prev, {
          id: `${Date.now()}-stt-user`,
          text: t,
          sender: 'user',
          timestamp: new Date(),
        }]);
        setMessageCount(c => c + 1);

        // Pokud probíhá call overlay, zpracuj repliku v call loopu
        if (isCallVisible) {
          handleCallTurn(t.trim());
        }
      },
      onResponse: (r) => {
        if (!r || !r.trim()) return;
        setMessages(prev => [...prev, {
          id: `${Date.now()}-stt-ai`,
          text: r,
          sender: 'ai',
          timestamp: new Date(),
          persona: personalityRef.current,
        }]);
        setMessageCount(c => c + 1);
      }
    });

    const interval = setInterval(loadContext, 5 * 60 * 1000);
    return () => {
      clearInterval(interval);
      voiceEngine.stopAll();
    };
  }, [refreshSettings, historyLoaded]);

  useFocusEffect(
    useCallback(() => {
      refreshSettings();
      return () => {};
    }, [refreshSettings])
  );

  // Ulož historii při změně zpráv
  useEffect(() => {
    if (!historyLoaded) return;
    const toStore: StoredMessage[] = messages.map((m) => ({
      ...m,
      timestamp: m.timestamp instanceof Date ? m.timestamp.toISOString() : String(m.timestamp),
    }));
    saveChatHistory(toStore);
  }, [messages, historyLoaded]);

  const loadMemory = async () => {
    const memories = memoryService.getMemories();
    if (memories.length === 0) {
      setMemoryInfo('');
      return;
    }
    setMemoryInfo(memories.map(m => m.content).join('\n'));
  };

  const loadContext = async () => {
    try {
      const [healthData, calendarEvents, healthHistory, remindersData, weatherData, financeData] = await Promise.all([
        getHealthSummary(),
        getUpcomingEvents(),
        getHealthHistory(),
        getReminders(),
        getCurrentWeather(),
        getWatchlistData(),
      ]);
      const healthInfo = formatHealthForAI(healthData);
      const historyInfo = formatHealthHistoryForAI(healthHistory);
      const calendarInfo = formatCalendarForAI(calendarEvents);
      const remindersInfo = formatRemindersForAI(remindersData);
      const weatherInfo = formatWeatherForAI(weatherData);
      const financeInfo = formatFinanceForAI(financeData);

      setContextInfo(`${healthInfo}\n\n${historyInfo}\n\n${calendarInfo}\n\n${remindersInfo}\n\n${weatherInfo}\n\n${financeInfo}`);
    } catch (e) {
      console.warn('Context loading error:', e);
    }
  };

  const processAIResponse = async (text: string): Promise<{ text: string; imageUri?: string }> => {
    let result = text;
    let imageUri: string | undefined;

    const formatGmailResults = (items: Awaited<ReturnType<typeof searchGmail>>) => {
      if (!items.length) return 'Nenalezeny žádné e-maily.';
      return items.map((m, idx) => `${idx + 1}. ${m.subject || '(bez předmětu)'} — ${m.from || 'neznámý odesílatel'} — ${m.date || ''} — id: ${m.id}
Snippet: ${m.snippet}`).join('\n\n');
    };

    // WhatsApp
    const whatsappMatch = result.match(/\[WHATSAPP:([+\d]+):(.+?)\]/);
    if (whatsappMatch) {
      const phone = whatsappMatch[1];
      const msg = whatsappMatch[2];
      sendWhatsAppMessage(phone, msg);
      result = result.replace(/\[WHATSAPP:\d+:.+?\]/, `📱 Otevírám WhatsApp pro zprávu na číslo ${phone}...`);
    }

    // Call
    const callMatch = result.match(/\[CALL:([+\d]+)\]/);
    if (callMatch) {
      const phone = callMatch[1];
      callWhatsApp(phone);
      result = result.replace(/\[CALL:\d+\]/, `📞 Volám přes WhatsApp na číslo ${phone}...`);
    }

    // Native call (dialer)
    const nativeCallMatch = result.match(/\[CALL_NATIVE:([+\d]+)\]/);
    if (nativeCallMatch) {
      const phone = nativeCallMatch[1];
      openPhoneDialer(phone);
      result = result.replace(/\[CALL_NATIVE:\d+\]/, `📞 Otevírám telefonní aplikaci pro číslo ${phone}...`);
    }

    // In-app agent call overlay
    const agentCallMatch = result.match(/\[CALL_AGENT:(.+?)\]/);
    if (agentCallMatch) {
      const body = agentCallMatch[1];
      resolveCall();
      setCallContent(body || 'Ahoj! Volám ti jako tvůj agent.');
      setIsCallVisible(true);
      result = result.replace(/\[CALL_AGENT:.+?\]/, `📞 Agent ti volá: ${body}`);
    }

    // Calendar
    const calendarMatch = result.match(/\[CALENDAR:(.+?):(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}):(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})\]/);
    if (calendarMatch) {
      const title = calendarMatch[1];
      const startStr = calendarMatch[2];
      const endStr = calendarMatch[3];
      const success = await createEvent(title, new Date(startStr), new Date(endStr));
      if (success) {
        result = result.replace(/\[CALENDAR:.+?\]/, `✅ Vytvořeno v kalendáři: "${title}"`);
        loadContext();
      }
    }

    // Search
    const searchMatch = result.match(/\[SEARCH:(.+?)\]/);
    if (searchMatch) {
      const query = searchMatch[1];
      const searchResults = await searchWeb(query);
      const formattedResults = formatSearchResultsForAI(searchResults);
      result = result.replace(/\[SEARCH:.+?\]/, `🔍 Výsledky pro "${query}":\n\n${formattedResults}`);
      if (searchResults[0]?.images?.[0]) {
        imageUri = searchResults[0].images[0];
      }
    }

    // Image (explicit tag)
    const imageMatch = result.match(/\[IMAGE:(https?:[^\]]+)\]/i);
    if (imageMatch) {
      imageUri = imageMatch[1];
      result = result.replace(imageMatch[0], '').trim();
    }

    // Weather
    const weatherMatch = result.match(/\[WEATHER:(.+?)\]/);
    if (weatherMatch) {
      const loc = weatherMatch[1];
      const data = await getCurrentWeather(loc);
      if (data) {
        result = result.replace(/\[WEATHER:.+?\]/, `🌤️ Počasí v ${loc}: ${data.condition}, ${data.temp}`);
      }
    }

    // Reminder
    const reminderMatch = result.match(/\[REMINDER:(.+?)(?::(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}))?\]/);
    if (reminderMatch) {
      const title = reminderMatch[1];
      const dueStr = reminderMatch[2];
      const success = await createReminder(title, undefined, dueStr ? new Date(dueStr) : undefined);
      if (success) {
        result = result.replace(/\[REMINDER:.+?\]/, `✅ Připomínka vytvořena: "${title}"`);
        loadContext();
      }
    }

    // Spotify
    const spotifyMatch = result.match(/\[SPOTIFY:(.+?)\]/);
    if (spotifyMatch) {
      const query = spotifyMatch[1];
      searchSpotify(query);
      result = result.replace(/\[SPOTIFY:.+?\]/, `🎵 Spotify: vyhledávám "${query}"...`);
    }

    // Gmail sign-in
    if (result.includes('[GMAIL_SIGNIN]')) {
      try {
        await signInToGmail();
        result = result.replace('[GMAIL_SIGNIN]', '✅ Gmail: přihlášeno.');
      } catch (e: any) {
        result = result.replace('[GMAIL_SIGNIN]', `⚠️ Gmail: přihlášení selhalo: ${e?.message || e}`);
      }
    }

    // Gmail sign-out
    if (result.includes('[GMAIL_SIGNOUT]')) {
      await signOutGmail();
      result = result.replace('[GMAIL_SIGNOUT]', '👋 Gmail: odhlášeno.');
    }

    // Gmail search
    const gmailSearchMatch = result.match(/\[GMAIL_SEARCH:(.+?)\]/);
    if (gmailSearchMatch) {
      const query = gmailSearchMatch[1];
      try {
        const items = await searchGmail(query, 5);
        const formatted = formatGmailResults(items);
        result = result.replace(/\[GMAIL_SEARCH:.+?\]/, `📧 Gmail hledání "${query}":\n\n${formatted}`);
      } catch (e: any) {
        result = result.replace(/\[GMAIL_SEARCH:.+?\]/, `⚠️ Gmail hledání selhalo: ${e?.message || e}`);
      }
    }

    // Gmail message detail
    const gmailMsgMatch = result.match(/\[GMAIL_MSG:(.+?)\]/);
    if (gmailMsgMatch) {
      const id = gmailMsgMatch[1];
      try {
        const detail = await getGmailMessage(id);
        const subject = detail.headers?.subject || '(bez předmětu)';
        const from = detail.headers?.from || 'neznámý odesílatel';
        const body = detail.body ? detail.body.slice(0, 1000) : '';
        result = result.replace(/\[GMAIL_MSG:.+?\]/, `📧 ${subject}\nOd: ${from}\n\n${body || '(prázdné tělo)'}`);
      } catch (e: any) {
        result = result.replace(/\[GMAIL_MSG:.+?\]/, `⚠️ Gmail zpráva ${id} selhala: ${e?.message || e}`);
      }
    }

    // SMS/iMessage composer (native UI)
    const smsMatch = result.match(/\[SMS:([+\d]+):(.+?)\]/);
    if (smsMatch) {
      const phone = smsMatch[1];
      const msg = smsMatch[2];
      openSMSComposer(phone, msg);
      result = result.replace(/\[SMS:\d+:.+?\]/, `💬 Otevírám zprávy pro ${phone} s textem: "${msg}"`);
    }

    // iMessage (server-side helper)
    const imsgMatch = result.match(/\[IMSG:([+\d]+):(.+?)\]/);
    if (imsgMatch) {
      const phone = imsgMatch[1];
      const msg = imsgMatch[2];
      sendIMessage(phone, msg);
      result = result.replace(/\[IMSG:\d+:.+?\]/, `📨 Zpráva pro ${phone}: "${msg}" odeslána.`);
    }

    return { text: result, imageUri };
  };

  const handleCallTurn = async (userText: string) => {
    if (!isCallVisible || !userText.trim()) return;
    try {
      setIsLoading(true);

      const systemContent = buildSystemPrompt(personality, futureMode);
      const apiMessages: any[] = [
        { role: 'system', content: systemContent },
        ...messages.filter(m => m.id !== '1').map(msg => ({
          role: msg.sender === 'user' ? 'user' : 'assistant',
          content: formatMessageForLLM(msg),
        })),
        { role: 'user', content: userText },
      ];

      const rawResponse = await generateLLMResponse(apiMessages);

      let cleanedText = rawResponse;
      let widget: any = undefined;
      const widgetMatch = rawResponse.match(/\[WIDGET:([^:]+):(.+?)\]/);
      if (widgetMatch) {
        try {
          widget = { type: widgetMatch[1], data: JSON.parse(widgetMatch[2]) };
          cleanedText = rawResponse.replace(widgetMatch[0], '').trim();
        } catch (e) {
          console.warn('Failed to parse widget JSON', e);
        }
      }

      const { text: displayResponse, imageUri } = await processAIResponse(cleanedText);

      const newAiMsg: Message = {
        id: (Date.now() + 1).toString(),
        text: displayResponse,
        sender: 'ai',
        timestamp: new Date(),
        widget,
        imageUri,
        persona: personality,
      };
      setMessages(prev => [...prev, newAiMsg]);

      // Pro call režim mluv přes speakCall (auto-navazuje poslech)
      speakCall(displayResponse);
    } catch (error: any) {
      const errorMsg: Message = { id: (Date.now() + 1).toString(), text: `Chyba: ${error.message}`, sender: 'ai', timestamp: new Date() };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const resolveCall = () => {
    if (callResolveRef.current) {
      callResolveRef.current();
      callResolveRef.current = null;
    }
  };

  const stopCallListening = () => {
    if (callListenTimerRef.current) {
      clearTimeout(callListenTimerRef.current);
      callListenTimerRef.current = null;
    }
    if (callListeningRef.current) {
      voiceEngine.stopListeningAndProcess();
      callListeningRef.current = false;
    }
  };

  const startCallListening = async () => {
    if (!isCallVisible) return;
    stopCallListening();
    try {
      callListeningRef.current = true;
      await voiceEngine.startListening();
      callListenTimerRef.current = setTimeout(() => {
        voiceEngine.stopListeningAndProcess();
        callListeningRef.current = false;
      }, 8000);
    } catch (e: any) {
      callListeningRef.current = false;
      const errMsg: Message = {
        id: `${Date.now()}-mic-error`,
        text: `Mikrofon nejde spustit: ${e?.message || e}. Zkontroluj oprávnění.`,
        sender: 'ai',
        timestamp: new Date(),
        persona: personality,
      };
      setMessages(prev => [...prev, errMsg]);
      setIsCallVisible(false);
    }
  };

  const speakCall = (text: string) => {
    if (!text) return;
    callSpokenRef.current = true;
    Speech.stop();
    const cleaned = sanitizeTts(text);
    Speech.speak(cleaned, {
      language: 'cs-CZ',
      onDone: () => {
        callSpokenRef.current = false;
        startCallListening();
      }
    });
  };

  const runDiag = async () => {
    try {
      const [settings, notifPerm, gmail] = await Promise.all([
        getSettings(),
        Notifications.getPermissionsAsync(),
        getGmailStatus(),
      ]);

      const notifStatus = notifPerm?.granted ? 'granted' : (notifPerm?.status || 'unknown');
      const searchReady = Boolean(settings.searchApiKey || settings.googleSearchApiKey);
      const messageStats = `${messages.length} zpráv (uloženo v historii)`;
      const gmailLine = gmail?.connected
        ? `Gmail: přihlášen${gmail.expiresAt ? ` (exp: ${new Date(gmail.expiresAt).toLocaleString('cs-CZ')})` : ''}`
        : 'Gmail: odhlášen';

      const lines = [
        '🩺 Diagnostika',
        `- Execution mode: ${settings.executionMode}`,
        `- Model: ${settings.provider}/${settings.model}`,
        `- Notifications: ${notifStatus}`,
        `- Search klíč: ${searchReady ? 'OK' : 'chybí (Tavily/Google)'}`,
        `- Historie: ${messageStats}`,
        `- ${gmailLine}`,
        '- Call overlay: ready',
      ];

      const diagMsg: Message = {
        id: `${Date.now()}-diag`,
        text: lines.join('\n'),
        sender: 'ai',
        timestamp: new Date(),
        persona: personality,
      };
      setMessages(prev => [...prev, diagMsg]);

      // Krátký test hovoru přes overlay
      resolveCall();
      setCallContent('Testovací hovor: diagnostika overlay.');
      setIsCallVisible(true);
    } catch (e: any) {
      const errMsg: Message = {
        id: `${Date.now()}-diag-error`,
        text: `Diagnostika selhala: ${e?.message || e}`,
        sender: 'ai',
        timestamp: new Date(),
        persona: personality,
      };
      setMessages(prev => [...prev, errMsg]);
    }
  };

  const runDemo = async () => {
    setIsLoading(true);
    const scenario = await getDemoScenario();
    for (const step of scenario) {
      if (step.message === "TRIGGER_CALL" || step.message === "MORNING_BRIEF") {
        if (step.message === "MORNING_BRIEF") {
          setIsLoading(true); // Show loading while generating briefing
          const brief = await generateMorningBriefing();
          setCallContent(brief);
          setIsLoading(false);
        } else {
          setCallContent("Ahoj! Tady tvůj agent. Volám, protože se na trhu děje něco zajímavého!");
        }

        resolveCall(); // Clear any previous waiters
        setIsCallVisible(true);
        speakCall(callContent || "Ahoj! Tady tvůj agent.");
        // Wait for the user to end or be managed
        await new Promise<void>((resolve) => {
          callResolveRef.current = resolve;
        });
        continue;
      }

      const newAiMsg: Message = {
        id: Math.random().toString(),
        text: step.message,
        sender: 'ai',
        timestamp: new Date(),
        persona: personality,
      };
      setMessages(prev => [...prev, newAiMsg]);
      voiceEngine.speak(step.message);

      if (step.action) {
        try {
          await step.action();
        } catch (e) {
          console.error('[DEMO] Action error:', e);
        }
      }

      if (step.delay > 0) {
        await new Promise(resolve => setTimeout(resolve, step.delay));
      }
    }
    setIsLoading(false);
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.5, // Menší kvalita pro rychlejší upload
      base64: true,
    });

    if (!result.canceled) {
      setSelectedImage(result.assets[0].uri);
    }
  };

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets?.length) return;

    const file = result.assets[0];

    setSelectedFile({
      uri: file.uri,
      name: file.name,
      size: file.size,
      mime: file.mimeType || file.mime || undefined,
      preview: undefined,
    });

    // Extract text (best effort) for PDF/DOCX/text to feed into LLM
    try {
      const { text } = await extractFileText(file.uri, file.mimeType || file.mime, file.name);
      if (text) {
        const preview = text.slice(0, 4000) + (text.length > 4000 ? '\n...[zkráceno]' : '');
        setSelectedFile((prev) => prev ? { ...prev, preview, extracted: text } : prev);
      }
    } catch (e) {
      console.warn('[file] extraction failed', e);
    }
  };

  const handleSlashCommand = async (cmd: string) => {
    const normalized = cmd.trim().toLowerCase();

    if (normalized === '/demo') {
      runDemo();
      return true;
    }

    if (normalized === '/diag') {
      setIsLoading(true);
      try {
        await runDiag();
      } finally {
        setIsLoading(false);
      }
      return true;
    }

    if (normalized === '/help') {
      const helpMsg: Message = {
        id: `${Date.now()}-help`,
        text: 'Dostupné slash příkazy:\n/help – tahle nápověda\n/demo – ukázkový scénář s hovorem\n/diag – diagnostika a test call overlay',
        sender: 'ai',
        timestamp: new Date(),
        persona: personalityRef.current,
      };
      setMessages(prev => [...prev, helpMsg]);
      return true;
    }

    return false;
  };

  const handleSend = async () => {
    if ((!inputText.trim() && !selectedImage && !selectedFile) || isLoading) return;

    const userText = inputText.trim();
    const userImage = selectedImage;
    const userFile = selectedFile;
    const fileLabel = userFile ? `📎 Soubor: ${userFile.name}${userFile.size ? ` (${Math.round(userFile.size / 1024)} kB)` : ''}` : '';
    const fileContext = userFile
      ? `${fileLabel}\nTyp: ${userFile.mime || 'neznámý'}${userFile.preview ? `\nNáhled obsahu:\n${userFile.preview}` : (userFile.extracted ? `\nVýňatek:\n${userFile.extracted.slice(0, 2000)}${userFile.extracted.length > 2000 ? '\n...[zkráceno]' : ''}` : '\nNáhled obsahu není dostupný (binární soubor).')}
    ${userText ? `\n\nPoznámka uživatele: ${userText}` : ''}`
      : '';
    const newMessage: Message = {
      id: Date.now().toString(),
      text: userText || fileLabel || (userImage ? "Obrázek" : ""),
      sender: 'user',
      timestamp: new Date(),
      imageUri: userImage || undefined,
      file: userFile ? { ...userFile, preview: userFile.preview || fileContext || undefined } : undefined,
    };

    setMessages(prev => [...prev, newMessage]);
    setInputText('');
    setSelectedImage(null);
    setSelectedFile(null);

    // Slash příkazy (help/debug/demo) před dotazem do AI
    if (userText.startsWith('/')) {
      const handled = await handleSlashCommand(userText);
      if (handled) {
        setMessageCount(prev => prev + 1);
        return;
      }
    }

    setIsLoading(true);

    try {
      // Build messages for API
      const systemContent = buildSystemPrompt(personality, futureMode);
      console.log('[CHAT] System prompt (persona):', systemContent);

      const apiMessages: any[] = [
        { role: 'system', content: systemContent },
        ...messages.filter(m => m.id !== '1').map(msg => ({
          role: msg.sender === 'user' ? 'user' : 'assistant',
          content: formatMessageForLLM(msg),
        })),
      ];

      // Add current message with image if present
      if (userImage) {
        // Přečteme base64
        const base64 = await FileSystem.readAsStringAsync(userImage, { encoding: FileSystem.EncodingType.Base64 });
        apiMessages.push({
          role: 'user',
          content: [
            { type: 'text', text: (fileContext || userText) || "Popiš tento obrázek." },
            {
              type: 'image_url',
              image_url: {
                url: `data:image/jpeg;base64,${base64}`
              }
            }
          ]
        });
      } else if (userFile) {
        apiMessages.push({ role: 'user', content: fileContext || userText || `Soubor: ${userFile.name}` });
      } else {
        apiMessages.push({ role: 'user', content: userText });
      }

      const rawResponse = await generateLLMResponse(apiMessages);

      // Parse widgets
      let cleanedText = rawResponse;
      let widget: any = undefined;
      const widgetMatch = rawResponse.match(/\[WIDGET:([^:]+):(.+?)\]/);
      if (widgetMatch) {
        try {
          widget = { type: widgetMatch[1], data: JSON.parse(widgetMatch[2]) };
          cleanedText = rawResponse.replace(widgetMatch[0], '').trim();
        } catch (e) {
          console.warn('Failed to parse widget JSON', e);
        }
      }

      const { text: displayResponse, imageUri } = await processAIResponse(cleanedText);

      const newAiMsg: Message = {
        id: (Date.now() + 1).toString(),
        text: displayResponse,
        sender: 'ai',
        timestamp: new Date(),
        widget,
        imageUri,
        persona: personality,
      };
      setMessages(prev => [...prev, newAiMsg]);
      voiceEngine.speak(displayResponse);
    } catch (error: any) {
      const errorMsg: Message = { id: (Date.now() + 1).toString(), text: `Chyba: ${error.message}`, sender: 'ai', timestamp: new Date() };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
      const newCount = messageCount + 1;
      setMessageCount(newCount);
      if (newCount % 3 === 0) {
        const allMsgs = messages.filter(m => m.id !== '1').map(m => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          content: formatMessageForLLM(m),
        }));
        summarizeAndSave(allMsgs).then(() => loadMemory());
      }
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      await voiceEngine.stopListeningAndProcess();
    } else {
      await voiceEngine.startListening();
    }
  };

  const parseMarkdownBlocks = (text: string) => {
    const lines = text.split('\n');
    const blocks: Array<{ type: 'text'; content: string } | { type: 'table'; header: string[]; rows: string[][] }> = [];
    let i = 0;

    const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line.trim());
    const isSeparator = (line: string) => /^\s*\|?\s*:?-{2,}.*\|\s*$/.test(line.trim());
    const parseRow = (line: string) => line.replace(/^\s*\|?/, '').replace(/\|\s*$/, '').split('|').map(cell => cell.trim());

    while (i < lines.length) {
      if (isTableRow(lines[i]) && i + 1 < lines.length && isSeparator(lines[i + 1])) {
        const header = parseRow(lines[i]);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && isTableRow(lines[i])) {
          rows.push(parseRow(lines[i]));
          i += 1;
        }
        blocks.push({ type: 'table', header, rows });
      } else {
        const textLines: string[] = [];
        while (i < lines.length && !(isTableRow(lines[i]) && i + 1 < lines.length && isSeparator(lines[i + 1]))) {
          textLines.push(lines[i]);
          i += 1;
        }
        if (textLines.join('\n').trim()) {
          blocks.push({ type: 'text', content: textLines.join('\n') });
        }
      }
    }

    return blocks;
  };

  const sanitizeTts = (text: string) => text
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}]/gu, '')
    .replace(/\*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const renderMessageContent = (msg: Message) => {
    const blocks = parseMarkdownBlocks(msg.text);
    const textColor = msg.sender === 'user' ? '#FFF' : (isDark ? '#FFF' : '#000');

    if (blocks.length === 0) {
      return <ThemedText selectable style={{ color: textColor, flexShrink: 1 }}>{msg.text}</ThemedText>;
    }

    return blocks.map((block, idx) => {
      if (block.type === 'text') {
        return (
          <ThemedText selectable key={`t-${msg.id}-${idx}`} style={{ color: textColor, flexShrink: 1, marginBottom: 6 }}>
            {block.content}
          </ThemedText>
        );
      }

      return (
        <View key={`tbl-${msg.id}-${idx}`} style={styles.tableContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={styles.tableRow}>
                {block.header.map((cell, cIdx) => (
                  <View key={`h-${cIdx}`} style={[styles.tableCell, styles.tableHeaderCell]}>
                    <ThemedText selectable style={[styles.tableText, { color: textColor, fontWeight: '700' }]}>{cell}</ThemedText>
                  </View>
                ))}
              </View>
              {block.rows.map((row, rIdx) => (
                <View key={`r-${rIdx}`} style={styles.tableRow}>
                  {row.map((cell, cIdx) => (
                    <View key={`c-${cIdx}`} style={styles.tableCell}>
                      <ThemedText selectable style={[styles.tableText, { color: textColor }]}>{cell}</ThemedText>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      );
    });
  };

  const formatMessageForLLM = (msg: Message) => {
    const parts = [msg.text];
    if (msg.file) {
      const meta = `Soubor: ${msg.file.name}${msg.file.size ? ` (${msg.file.size} B)` : ''} • ${msg.file.mime || 'typ neznámý'}`;
      const preview = msg.file.preview ? `\nNáhled obsahu:\n${msg.file.preview}` : (msg.file.extracted ? `\nVýňatek:\n${msg.file.extracted.slice(0, 2000)}${msg.file.extracted.length > 2000 ? '\n...[zkráceno]' : ''}` : '');
      parts.push(meta + preview);
    }
    return parts.filter(Boolean).join('\n');
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={[styles.messagesContainer, { paddingTop: insets.top + 20 }]}
        onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
      >
        <View style={[styles.modelPicker, { backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7', borderColor: isDark ? '#2C2C2E' : '#E5E5EA' }]}> 
          <View style={styles.modelPickerHeader}>
            <ThemedText style={styles.modelPickerTitle}>Model</ThemedText>
            <TouchableOpacity onPress={openModelManager}>
              <Text style={[styles.toggleText, { color: themeColors.tint }]}>Spravovat</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.modelPickerRow}>
            {(['auto', 'cloud', 'local'] as ModelSource[]).map(src => (
              <TouchableOpacity
                key={src}
                style={[styles.modelChip, modelSource === src && styles.modelChipActive]}
                onPress={() => handleModelSourceChange(src)}
              >
                <Text style={[styles.modelChipText, modelSource === src && styles.modelChipTextActive]}>
                  {src === 'auto' ? 'Auto' : src === 'cloud' ? 'Cloud' : 'Lokální'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <ThemedText style={styles.modelMeta}>Cloud: {cloudModelId || 'neuvedeno'}</ThemedText>
          <ThemedText style={styles.modelMeta}>Lokální: {localModelId || 'není vybrán'}</ThemedText>
        </View>

        {messages.map((msg) => (
          <View
            key={msg.id}
            style={[
              styles.messageBubble,
              msg.sender === 'user' ? styles.userBubble : [styles.aiBubble, { backgroundColor: isDark ? '#2C2C2E' : '#E5E5EA' }]
            ]}
          >
            {msg.sender === 'ai' && (
              <View style={styles.aiAvatar}>
                <IconSymbol name="sparkles" size={14} color="#FFF" />
              </View>
            )}
            {msg.sender === 'ai' && msg.persona && (
              <View style={styles.personaTag}>
                <ThemedText style={styles.personaTagText}>
                  {personaShort(msg.persona)}
                </ThemedText>
              </View>
            )}
            {msg.imageUri && (
              <View style={styles.messageImageWrapper}>
                <Image source={{ uri: msg.imageUri }} style={styles.messageImage} />
              </View>
            )}
            {msg.file && (
              <View style={[styles.fileBadge, msg.sender === 'user' ? styles.fileBadgeUser : styles.fileBadgeAI]}>
                <IconSymbol name="doc.text" size={14} color={msg.sender === 'user' ? '#FFF' : '#007AFF'} />
                <ThemedText style={[styles.fileBadgeText, { color: msg.sender === 'user' ? '#FFF' : '#007AFF' }]} numberOfLines={1}>
                  {msg.file.name}{msg.file.size ? ` (${Math.round(msg.file.size / 1024)} kB)` : ''}
                </ThemedText>
              </View>
            )}
            {msg.file?.preview && (
              <View style={styles.filePreviewBox}>
                <ThemedText selectable style={[styles.filePreviewText, { color: msg.sender === 'user' ? '#F0F0F0' : (isDark ? '#FFF' : '#000') }]} numberOfLines={6}>
                  {msg.file.preview}
                </ThemedText>
              </View>
            )}
            {renderMessageContent(msg)}
            {msg.widget && (
              <View style={styles.widgetContainer}>
                {msg.widget.type === 'weather' && <WeatherWidget data={msg.widget.data} />}
                {msg.widget.type === 'finance' && <FinanceWidget data={msg.widget.data} />}
                {msg.widget.type === 'health' && <HealthWidget data={msg.widget.data} />}
              </View>
            )}
          </View>
        ))}
        {isLoading && (
          <View style={[styles.messageBubble, styles.aiBubble, { backgroundColor: isDark ? '#2C2C2E' : '#E5E5EA' }]}>
            <View style={styles.aiAvatar}>
              <IconSymbol name="sparkles" size={14} color="#FFF" />
            </View>
            <ActivityIndicator size="small" color={themeColors.tint} />
          </View>
        )}
      </ScrollView>

      <AgentCallOverlay
        isVisible={isCallVisible}
        onAccept={() => {
          if (callContent && !callSpokenRef.current) {
            speakCall(callContent);
          }
        }}
        onDecline={() => {
          resolveCall();
          stopCallListening();
          Speech.stop();
          setIsCallVisible(false);
        }}
        onEnd={() => {
          Speech.stop();
          stopCallListening();
          resolveCall();
          setIsCallVisible(false);
        }}
      />

      <View style={[styles.inputContainer, { paddingBottom: Math.max(insets.bottom, 20), backgroundColor: themeColors.background }]}>
        {(selectedImage || selectedFile) && (
          <View style={styles.previewContainer}>
            {selectedImage && (
              <View style={styles.previewWrapper}>
                <IconSymbol name="photo" size={20} color={themeColors.tint} />
                <ThemedText style={styles.previewText} numberOfLines={1}>Obrázek vybrán</ThemedText>
                <TouchableOpacity onPress={() => setSelectedImage(null)}>
                  <IconSymbol name="xmark.circle.fill" size={20} color="#FF3B30" />
                </TouchableOpacity>
              </View>
            )}
            {selectedFile && (
              <View style={[styles.previewWrapper, { marginLeft: selectedImage ? 8 : 0 }]}> 
                <IconSymbol name="doc.text" size={20} color={themeColors.tint} />
                <ThemedText style={styles.previewText} numberOfLines={1}>{selectedFile.name}</ThemedText>
                <TouchableOpacity onPress={() => setSelectedFile(null)}>
                  <IconSymbol name="xmark.circle.fill" size={20} color="#FF3B30" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
        <View style={[styles.inputWrapper, { backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7' }]}>
          <TouchableOpacity style={styles.addButton} onPress={pickImage}>
            <IconSymbol name="photo.on.rectangle" size={28} color={themeColors.tint} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.addButton} onPress={pickFile}>
            <IconSymbol name="paperclip" size={28} color={themeColors.tint} />
          </TouchableOpacity>
          <TextInput
            style={[styles.textInput, { color: themeColors.text }]}
            placeholder="Napište zprávu..."
            placeholderTextColor={isDark ? '#EBEBF599' : '#3C3C434D'}
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={500}
          />
          {inputText.length > 0 || selectedImage ? (
            <TouchableOpacity style={styles.sendButton} onPress={handleSend} disabled={isLoading}>
              <IconSymbol name="arrow.up.circle.fill" size={32} color={themeColors.tint} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.micButton, isRecording && styles.micRecording]}
              onPress={toggleRecording}
            >
              <IconSymbol name={isRecording ? "stop.circle.fill" : "mic.circle.fill"} size={32} color={isRecording ? "#FF3B30" : themeColors.tint} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  messagesContainer: { paddingHorizontal: 16, paddingBottom: 20, gap: 12 },
  inputContainer: { paddingHorizontal: 16 },
  messageBubble: { maxWidth: '92%', padding: 14, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#007AFF', borderBottomRightRadius: 4 },
  aiBubble: { alignSelf: 'flex-start', borderBottomLeftRadius: 4 },
  aiAvatar: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#5856D6', alignItems: 'center', justifyContent: 'center' },
    personaTag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(88,86,214,0.18)', marginRight: 6 },
    personaTagText: { fontSize: 11, color: '#5856D6' },
  modelPicker: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  modelPickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  modelPickerTitle: { fontWeight: '700', fontSize: 16 },
  modelPickerRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  modelChip: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: '#E5E5EA', alignItems: 'center' },
  modelChipActive: { backgroundColor: '#007AFF' },
  modelChipText: { fontWeight: '600', color: '#333' },
  modelChipTextActive: { color: '#FFF' },
  modelMeta: { fontSize: 12, color: '#666' },
  inputWrapper: { flexDirection: 'row', alignItems: 'flex-end', borderRadius: 24, paddingHorizontal: 12, paddingVertical: 8 },
  textInput: { flex: 1, minHeight: 36, maxHeight: 120, fontSize: 16, paddingTop: 8, paddingBottom: 8 },
  sendButton: { marginLeft: 8, justifyContent: 'center' },
  micButton: { marginLeft: 8, justifyContent: 'center' },
  micRecording: { opacity: 0.8 },
  addButton: { marginRight: 8, justifyContent: 'center' },
  previewContainer: { paddingBottom: 8, flexDirection: 'row' },
  previewWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,122,255,0.1)', borderRadius: 12, padding: 8, gap: 8 },
  previewText: { fontSize: 12, color: '#007AFF', maxWidth: 150 },
  messageImageContainer: { marginBottom: 8, padding: 8, backgroundColor: 'rgba(0,0,0,0.05)', borderRadius: 12, borderStyle: 'dashed', borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', alignItems: 'center', gap: 4 },
  imagePlaceholderIcon: { opacity: 0.5 },
  imagePlaceholderText: { fontSize: 10, opacity: 0.5, fontWeight: '600' },
  messageImageWrapper: { marginBottom: 8, borderRadius: 12, overflow: 'hidden', width: 200, height: 150 },
  messageImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  tableContainer: { borderWidth: 1, borderColor: '#CCC', borderRadius: 10, marginTop: 6, marginBottom: 4, overflow: 'hidden', backgroundColor: '#F7F7F7' },
  tableRow: { flexDirection: 'row' },
  tableCell: { paddingHorizontal: 10, paddingVertical: 8, minWidth: 90, borderRightWidth: 1, borderColor: '#E0E0E0' },
  tableHeaderCell: { backgroundColor: '#E8E8ED', borderBottomWidth: 1 },
  tableText: { fontSize: 12 },
  fileBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, marginBottom: 6, maxWidth: 260 },
  fileBadgeUser: { backgroundColor: 'rgba(255,255,255,0.18)' },
  fileBadgeAI: { backgroundColor: 'rgba(0,122,255,0.12)' },
  fileBadgeText: { fontSize: 12, fontWeight: '600' },
  filePreviewBox: { padding: 8, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.06)', marginBottom: 6, maxHeight: 140, width: '100%' },
  filePreviewText: { fontSize: 12, lineHeight: 16 },
  widgetContainer: { marginTop: 12, minWidth: 200 },
  widgetCard: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: 'rgba(150,150,150,0.1)' },
  widgetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  widgetTitle: { fontSize: 14, fontWeight: '600', opacity: 0.7 },
  widgetValue: { fontSize: 24, fontWeight: 'bold' },
  widgetSubtext: { fontSize: 12, opacity: 0.6, marginTop: 4 },
  progressBar: { height: 6, backgroundColor: 'rgba(150,150,150,0.2)', borderRadius: 3, marginTop: 8, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#FF2D55' },
});
