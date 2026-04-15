import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { openAppSettings } from '@/services/device-control';
import { getGmailStatus, signInToGmail, signOutGmail } from '@/services/gmail';
import { cancelMovementNotifications, registerForPushNotificationsAsync, scheduleDailyCallNotification, scheduleDailyMovementNotifications } from '@/services/notifications';
import { cancelAgentJob, listAgentJobs, type ScheduledJob } from '@/services/scheduler';
import { getSettings, saveSettings, type ModelSource, type Personality, type Provider, type STTProvider, type TTSProvider, type VoiceEngineType } from '@/services/settings';
import { estimateCost, getAllUsage, type DayUsage } from '@/services/usage';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const themeColors = Colors[colorScheme ?? 'light'];
  const router = useRouter();

  const [provider, setProvider] = useState<Provider>('openai');
  const [apiUrl, setApiUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [azureDeployment, setAzureDeployment] = useState('');
  const [azureApiVersion, setAzureApiVersion] = useState('');
  const [model, setModel] = useState('');
  const [searchApiKey, setSearchApiKey] = useState('');
  const [googleSearchApiKey, setGoogleSearchApiKey] = useState('');
  const [executionMode, setExecutionMode] = useState<'local_only' | 'hybrid' | 'cloud_only'>('hybrid');
  const [watchlist, setWatchlist] = useState('');
  const [voiceEngineType, setVoiceEngineType] = useState<VoiceEngineType>('advanced');
  const [azureEmbeddingDeployment, setAzureEmbeddingDeployment] = useState('');
  const [azureSTTDeployment, setAzureSTTDeployment] = useState('');
  const [sttProvider, setSttProvider] = useState<STTProvider>('openai-whisper');
  const [azureSTTUrl, setAzureSTTUrl] = useState('');
  const [azureTTSUrl, setAzureTTSUrl] = useState('');
  const [azureSpeechKey, setAzureSpeechKey] = useState('');
  const [ttsProvider, setTtsProvider] = useState<TTSProvider>('native');
  const [personality, setPersonality] = useState<Personality>('neutral');
  const [futureMode, setFutureMode] = useState(false);
  const [rohlikEmail, setRohlikEmail] = useState('');
  const [rohlikPassword, setRohlikPassword] = useState('');
  const [usageStats, setUsageStats] = useState<DayUsage[]>([]);
  const [gmailConnected, setGmailConnected] = useState(false);
  const [gmailHasRefresh, setGmailHasRefresh] = useState(false);
  const [scheduledJobs, setScheduledJobs] = useState<ScheduledJob[]>([]);
  const [callScheduled, setCallScheduled] = useState(false);
  const [movementScheduled, setMovementScheduled] = useState(false);
  const [iphoneDemo, setIphoneDemo] = useState(false);
  const [localLLMEnabled, setLocalLLMEnabled] = useState(false);
  const [modelSource, setModelSource] = useState<ModelSource>('auto');
  const [localModelId, setLocalModelId] = useState('llama-3.2-1b-instruct-q4f16');
  const prevManualValues = useRef({
    provider: 'openai' as Provider,
    apiKey: '',
    apiUrl: '',
    azureDeployment: '',
    searchApiKey: '',
    voiceEngineType: 'advanced' as VoiceEngineType,
    sttProvider: 'openai-whisper' as STTProvider,
    ttsProvider: 'native' as TTSProvider,
  });

  useEffect(() => {
    (async () => {
      const s = await getSettings();
      setProvider(s.provider);
      setApiUrl(s.apiUrl);
      setApiKey(s.apiKey);
      setAzureDeployment(s.azureDeployment);
      setAzureApiVersion(s.azureApiVersion);
      setModel(s.model);
      setSearchApiKey(s.searchApiKey);
      setGoogleSearchApiKey(s.googleSearchApiKey);
      setExecutionMode(s.executionMode || 'hybrid');
      setWatchlist(s.watchlist);
      setVoiceEngineType(s.voiceEngineType);
      setAzureEmbeddingDeployment(s.azureEmbeddingDeployment);
      setAzureSTTDeployment(s.azureSTTDeployment);
      setSttProvider(s.sttProvider);
      setAzureSTTUrl(s.azureSTTUrl);
      setAzureTTSUrl(s.azureTTSUrl);
      setAzureSpeechKey(s.azureSpeechKey);
      setTtsProvider(s.ttsProvider);
      setPersonality(s.personality);
      setFutureMode(s.futureMode);
      setRohlikEmail(s.rohlikEmail);
      setRohlikPassword(s.rohlikPassword);
      setLocalLLMEnabled(Boolean(s.localLLMEnabled));
      setModelSource(s.modelSource || 'auto');
      setLocalModelId(s.localModelId || 'llama-3.2-1b-instruct-q4f16');

      const stats = await getAllUsage();
      setUsageStats(stats);
      await refreshGmailStatus();
      await refreshJobs();

      // zjisti, jestli máme naplánovanou notifikaci typu call
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      setCallScheduled(scheduled.some(n => n.content.data?.type === 'call'));
      setMovementScheduled(scheduled.some(n => n.content.data?.type === 'movement-tip'));
    })();
  }, []);

  const handleSave = async () => {
    try {
      await saveSettings({
        provider, apiUrl, apiKey, azureDeployment, azureApiVersion,
        model, searchApiKey, googleSearchApiKey, executionMode, watchlist, voiceEngineType,
        azureEmbeddingDeployment, azureSTTDeployment, sttProvider,
        azureSTTUrl, azureTTSUrl, azureSpeechKey, ttsProvider,
        personality, futureMode,
        rohlikEmail, rohlikPassword,
        localLLMEnabled,
        localModelId,
        modelSource,
      });
      Alert.alert('Úspěch', 'Nastavení bylo uloženo.');
    } catch (_e) {
      Alert.alert('Chyba', 'Nepodařilo se uložit nastavení.');
    }
  };

  const inputStyle = (extra?: object) => [
    styles.input,
    { color: themeColors.text, borderColor: isDark ? '#444' : '#CCC' },
    extra,
  ];

  const refreshGmailStatus = async () => {
    try {
      const status = await getGmailStatus();
      setGmailConnected(status.connected);
      setGmailHasRefresh(status.hasRefresh);
    } catch (_e) {
      setGmailConnected(false);
      setGmailHasRefresh(false);
    }
  };

  const handleGmailSignIn = async () => {
    try {
      await signInToGmail();
      await refreshGmailStatus();
      Alert.alert('Gmail', 'Přihlášení proběhlo úspěšně. Povolený scope: gmail.readonly.');
    } catch (e: any) {
      Alert.alert('Gmail', `Přihlášení selhalo: ${e?.message || e}`);
    }
  };

  const handleGmailSignOut = async () => {
    await signOutGmail();
    await refreshGmailStatus();
    Alert.alert('Gmail', 'Odhlášeno a tokeny odstraněny.');
  };

  const refreshJobs = async () => {
    try {
      const jobs = await listAgentJobs();
      setScheduledJobs(jobs);
    } catch {
      setScheduledJobs([]);
    }
  };

  const handleScheduleCall = async () => {
    try {
      await registerForPushNotificationsAsync();
      await scheduleDailyCallNotification('Ranní přehled je připraven. Tapni pro hovor.', 7, 0);
      setCallScheduled(true);
      Alert.alert('Naplánováno', 'Denní simulovaný hovor byl naplánován na 7:00.');
    } catch (_e) {
      Alert.alert('Chyba', 'Notifikaci se nepodařilo naplánovat.');
    }
  };

  const handleCancelCall = async () => {
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      const ids = scheduled.filter(n => n.content.data?.type === 'call').map(n => n.identifier);
      await Promise.all(ids.map(id => Notifications.cancelScheduledNotificationAsync(id)));
      setCallScheduled(false);
      Alert.alert('Zrušeno', 'Denní simulovaný hovor byl zrušen.');
    } catch (_e) {
      Alert.alert('Chyba', 'Nepodařilo se zrušit notifikaci.');
    }
  };

  const handleScheduleMovement = async () => {
    try {
      await registerForPushNotificationsAsync();
      await cancelMovementNotifications();
      await scheduleDailyMovementNotifications();
      setMovementScheduled(true);
      Alert.alert('Naplánováno', 'Pohybové notifikace (ráno/poledne/večer) jsou aktivní.');
    } catch (_e) {
      Alert.alert('Chyba', 'Notifikace se nepodařilo naplánovat.');
    }
  };

  const handleCancelMovement = async () => {
    try {
      await cancelMovementNotifications();
      setMovementScheduled(false);
      Alert.alert('Zrušeno', 'Pohybové notifikace byly zrušeny.');
    } catch (_e) {
      Alert.alert('Chyba', 'Nepodařilo se zrušit notifikace.');
    }
  };

  const handleCancelJob = async (jobId: string) => {
    await cancelAgentJob(jobId);
    await refreshJobs();
  };

  const demoSecrets = {
    apiKey: process.env.EXPO_AZURE_OPENAI_API_KEY || '',
    apiUrl: process.env.EXPO_AZURE_OPENAI_ENDPOINT || '',
    azureDeployment: process.env.EXPO_AZURE_OPENAI_DEPLOYMENT || '',
    searchApiKey: process.env.EXPO_TAVILY_API_KEY || '',
  };

  const enableIphoneDemo = () => {
    prevManualValues.current = {
      provider,
      apiKey,
      apiUrl,
      azureDeployment,
      searchApiKey,
      voiceEngineType,
      sttProvider,
      ttsProvider,
    };

    setProvider('azure');
    setVoiceEngineType('native');
    setSttProvider('native');
    setTtsProvider('native');
    setApiKey(demoSecrets.apiKey || apiKey);
    setApiUrl(demoSecrets.apiUrl || apiUrl);
    setAzureDeployment(demoSecrets.azureDeployment || azureDeployment);
    setSearchApiKey(demoSecrets.searchApiKey || searchApiKey);
    setAzureApiVersion((prev) => prev || '2024-02-15-preview');
  };

  const disableIphoneDemo = () => {
    const previous = prevManualValues.current;
    setProvider(previous.provider);
    setVoiceEngineType(previous.voiceEngineType);
    setSttProvider(previous.sttProvider);
    setTtsProvider(previous.ttsProvider);
    setApiKey(previous.apiKey);
    setApiUrl(previous.apiUrl);
    setAzureDeployment(previous.azureDeployment);
    setSearchApiKey(previous.searchApiKey);
  };

  const handleIphoneDemoToggle = (value: boolean) => {
    if (value === iphoneDemo) return;
    setIphoneDemo(value);
    if (value) {
      enableIphoneDemo();
    } else {
      disableIphoneDemo();
    }
  };

  const lockedInputStyle = iphoneDemo ? styles.inputDisabled : undefined;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: themeColors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 40 }]}>
        <ThemedText type="title" style={styles.title}>Nastavení AI</ThemedText>

        {/* iPhone demo preset */}
        <View style={[styles.card, { borderColor: isDark ? '#444' : '#DDD', borderWidth: 1 }]}> 
          <View style={styles.cardHeaderRow}>
            <ThemedText style={styles.label}>iPhone demo</ThemedText>
            <View style={[styles.toggleRow, { marginBottom: 0, flex: 0 }]}> 
              <TouchableOpacity
                style={[styles.toggleBtn, !iphoneDemo && styles.toggleActive]}
                onPress={() => handleIphoneDemoToggle(false)}
              >
                <Text style={[styles.toggleText, !iphoneDemo && styles.toggleTextActive]}>Vypnuto</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleBtn, iphoneDemo && styles.toggleActive]}
                onPress={() => handleIphoneDemoToggle(true)}
              >
                <Text style={[styles.toggleText, iphoneDemo && styles.toggleTextActive]}>Zapnuto</Text>
              </TouchableOpacity>
            </View>
          </View>
          <ThemedText style={styles.hint}>
            Zapne nativní hlas/STT na iPhonu a předvyplní Azure + Tavily klíče z build prostředí. Při zapnutí jsou pole zamčená a nejdou kopírovat.
          </ThemedText>
        </View>

        {/* Local LLM (beta) */}
        <View style={[styles.card, { borderColor: isDark ? '#444' : '#DDD', borderWidth: 1 }]}> 
          <View style={styles.cardHeaderRow}>
            <ThemedText style={styles.label}>Lokální LLM (MLC, beta)</ThemedText>
            <ThemedText style={[styles.hint, { color: localLLMEnabled ? '#34C759' : '#888' }]}>
              {localLLMEnabled ? 'Zapnuto' : 'Vypnuto'}
            </ThemedText>
          </View>
          <ThemedText style={styles.hint}>
            Vyžaduje iOS build + modul @mlc-ai/react-native a stažený model Llama 3.2 1B (kvantizace q4f16). Pokud model není dostupný, spadne se zpět na cloud.
          </ThemedText>
          <View style={styles.toggleRow}>
            <TouchableOpacity
              style={[styles.toggleBtn, localLLMEnabled && styles.toggleActive]}
              onPress={() => setLocalLLMEnabled(true)}
            >
              <Text style={[styles.toggleText, localLLMEnabled && styles.toggleTextActive]}>Zapnout</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, !localLLMEnabled && styles.toggleActive]}
              onPress={() => setLocalLLMEnabled(false)}
            >
              <Text style={[styles.toggleText, !localLLMEnabled && styles.toggleTextActive]}>Vypnout</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Model manager */}
        <View style={[styles.card, { borderColor: isDark ? '#444' : '#DDD', borderWidth: 1 }]}> 
          <View style={styles.cardHeaderRow}>
            <ThemedText style={styles.label}>Správa modelů</ThemedText>
            <TouchableOpacity onPress={() => router.push('/model-manager')}>
              <Text style={[styles.toggleText, { color: themeColors.tint }]}>Otevřít</Text>
            </TouchableOpacity>
          </View>
          <ThemedText style={styles.hint}>
            Přepínej mezi cloudem a lokálním MLX modelem. Stahování a volba modelu je na dedikované stránce.
          </ThemedText>
          <ThemedText style={[styles.label, { marginTop: 10 }]}>Preferovaný zdroj</ThemedText>
          <View style={styles.toggleRow}>
            {(['auto', 'cloud', 'local'] as ModelSource[]).map(src => (
              <TouchableOpacity
                key={src}
                style={[styles.toggleBtn, modelSource === src && styles.toggleActive]}
                onPress={() => setModelSource(src)}
              >
                <Text style={[styles.toggleText, modelSource === src && styles.toggleTextActive]}>
                  {src === 'auto' ? 'Auto' : src === 'cloud' ? 'Cloud' : 'Lokální'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <ThemedText style={styles.hint}>Aktivní lokální model: {localModelId || 'není vybrán'}.</ThemedText>
        </View>

        {/* Provider Toggle */}
        <ThemedText style={styles.label}>Poskytovatel:</ThemedText>
        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[styles.toggleBtn, provider === 'openai' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setProvider('openai'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, provider === 'openai' && styles.toggleTextActive]}>OpenAI / Jiné</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, provider === 'azure' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setProvider('azure'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, provider === 'azure' && styles.toggleTextActive]}>Azure OpenAI</Text>
          </TouchableOpacity>
        </View>

        {/* Voice Engine Toggle */}
        <ThemedText style={styles.label}>Hlasový Engine:</ThemedText>
        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[styles.toggleBtn, voiceEngineType === 'advanced' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setVoiceEngineType('advanced'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, voiceEngineType === 'advanced' && styles.toggleTextActive]}>AI Engin (Whisper)</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, voiceEngineType === 'native' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setVoiceEngineType('native'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, voiceEngineType === 'native' && styles.toggleTextActive]}>iPhone Native</Text>
          </TouchableOpacity>
        </View>

        {/* Personality Selection */}
        <ThemedText style={styles.label}>Osobnost asistenta:</ThemedText>
        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[styles.toggleBtn, personality === 'neutral' && styles.toggleActive]}
            onPress={() => setPersonality('neutral')}
          >
            <Text style={[styles.toggleText, personality === 'neutral' && styles.toggleTextActive]}>Neutrální</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, personality === 'petr-ludwig' && styles.toggleActive]}
            onPress={() => setPersonality('petr-ludwig')}
          >
            <Text style={[styles.toggleText, personality === 'petr-ludwig' && styles.toggleTextActive]}>Petr Ludwig</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.toggleRow, { marginTop: 8 }]}
        >
          <TouchableOpacity
            style={[styles.toggleBtn, personality === 'saturnin' && styles.toggleActive]}
            onPress={() => setPersonality('saturnin')}
          >
            <Text style={[styles.toggleText, personality === 'saturnin' && styles.toggleTextActive]}>Saturnin</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, personality === 'syndikat-saturnin' && styles.toggleActive]}
            onPress={() => setPersonality('syndikat-saturnin')}
          >
            <Text style={[styles.toggleText, personality === 'syndikat-saturnin' && styles.toggleTextActive]}>Syndikát Saturnin</Text>
          </TouchableOpacity>
        </View>

        {/* Blízká budoucnost mód */}
        <ThemedText style={styles.label}>Režim blízké budoucnosti (5–7 let):</ThemedText>
        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[styles.toggleBtn, futureMode && styles.toggleActive]}
            onPress={() => setFutureMode(true)}
          >
            <Text style={[styles.toggleText, futureMode && styles.toggleTextActive]}>Zapnout</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, !futureMode && styles.toggleActive]}
            onPress={() => setFutureMode(false)}
          >
            <Text style={[styles.toggleText, !futureMode && styles.toggleTextActive]}>Vypnout</Text>
          </TouchableOpacity>
        </View>
        <ThemedText style={{ fontSize: 12, opacity: 0.6, marginTop: -15, marginBottom: 15 }}>
          Globální přepínač režimu. Pro detailní výběr STT/TTS použijte sekce níže.
        </ThemedText>

        {/* STT Provider Selection */}
        <ThemedText style={styles.label}>STT Engine (Přepis hlasu):</ThemedText>
        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[styles.toggleBtn, sttProvider === 'openai-whisper' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setSttProvider('openai-whisper'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, sttProvider === 'openai-whisper' && styles.toggleTextActive, { fontSize: 11 }]}>OpenAI Whisper</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, sttProvider === 'azure-whisper' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setSttProvider('azure-whisper'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, sttProvider === 'azure-whisper' && styles.toggleTextActive, { fontSize: 11 }]}>Azure Whisper</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.toggleRow, { marginTop: 8 }]}>
          <TouchableOpacity
            style={[styles.toggleBtn, sttProvider === 'azure-speech' && styles.toggleActive]}
              onPress={() => { if (iphoneDemo) return; setSttProvider('azure-speech'); }}
              activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, sttProvider === 'azure-speech' && styles.toggleTextActive, { fontSize: 11 }]}>Azure Speech</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, sttProvider === 'native' && styles.toggleActive]}
              onPress={() => { if (iphoneDemo) return; setSttProvider('native'); }}
              activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, sttProvider === 'native' && styles.toggleTextActive, { fontSize: 11 }]}>iPhone Native</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.toggleRow, { marginTop: 8 }]}>
          <TouchableOpacity
            style={[styles.toggleBtn, sttProvider === 'standard' && styles.toggleActive]}
              onPress={() => { if (iphoneDemo) return; setSttProvider('standard'); }}
              activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, sttProvider === 'standard' && styles.toggleTextActive, { fontSize: 11 }]}>Standardní</Text>
          </TouchableOpacity>
        </View>

        {/* TTS Provider Selection */}
        <ThemedText style={styles.label}>TTS Engine (Hlas agenta):</ThemedText>
        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[styles.toggleBtn, ttsProvider === 'native' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setTtsProvider('native'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, ttsProvider === 'native' && styles.toggleTextActive]}>Systémový</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, ttsProvider === 'azure' && styles.toggleActive]}
            onPress={() => { if (iphoneDemo) return; setTtsProvider('azure'); }}
            activeOpacity={iphoneDemo ? 1 : 0.7}
          >
            <Text style={[styles.toggleText, ttsProvider === 'azure' && styles.toggleTextActive]}>Azure Neural</Text>
          </TouchableOpacity>
        </View>

        {/* Rohlik.cz MCP přihlášení */}
        <View style={[styles.card, { borderColor: isDark ? '#444' : '#DDD', borderWidth: 1 }]}> 
          <View style={styles.cardHeaderRow}>
            <ThemedText style={styles.label}>Rohlík.cz (MCP server)</ThemedText>
          </View>
          <ThemedText style={styles.hint}>
            Přihlašovací údaje se uloží do zabezpečeného úložiště. MCP server: https://www.rohlik.cz/stranka/mcp-server.
          </ThemedText>
          <View style={styles.inputGroup}>
            <ThemedText style={styles.label}>E-mail</ThemedText>
            <TextInput
              style={inputStyle()}
              value={rohlikEmail}
              onChangeText={setRohlikEmail}
              placeholder="uzivatel@rohlik.cz"
              placeholderTextColor={isDark ? '#888' : '#AAA'}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
            />
          </View>
          <View style={styles.inputGroup}>
            <ThemedText style={styles.label}>Heslo</ThemedText>
            <TextInput
              style={inputStyle()}
              value={rohlikPassword}
              onChangeText={setRohlikPassword}
              placeholder="••••••••"
              placeholderTextColor={isDark ? '#888' : '#AAA'}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>

        {/* Denní simulovaný hovor */}
        <View style={[styles.card, { borderColor: isDark ? '#444' : '#DDD', borderWidth: 1 }]}> 
          <View style={styles.cardHeaderRow}>
            <ThemedText style={styles.label}>Ranní hovor (simulovaná notifikace)</ThemedText>
            <ThemedText style={styles.hint}>{callScheduled ? 'Naplánováno' : 'Nenaplánováno'}</ThemedText>
          </View>
          <ThemedText style={styles.hint}>
            V 7:00 pošle lokální notifikaci s tagem call; po tapnutí se otevře AgentCallOverlay a můžeš mluvit o trzích.
          </ThemedText>
          <View style={styles.toggleRow}>
            <TouchableOpacity style={[styles.toggleBtn, styles.primaryBtnFilled]} onPress={handleScheduleCall}>
              <Text style={[styles.toggleText, styles.primaryBtnFilledText]}>Naplánovat 7:00</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.toggleBtn, { borderColor: '#FF3B30', borderWidth: 1 }]} onPress={handleCancelCall}>
              <Text style={[styles.toggleText, { color: '#FF3B30' }]}>Zrušit</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Pohybové notifikace */}
        <View style={[styles.card, { borderColor: isDark ? '#444' : '#DDD', borderWidth: 1 }]}> 
          <View style={styles.cardHeaderRow}>
            <ThemedText style={styles.label}>Pohyb & zdraví (3× denně)</ThemedText>
            <ThemedText style={styles.hint}>{movementScheduled ? 'Naplánováno' : 'Nenaplánováno'}</ThemedText>
          </View>
          <ThemedText style={styles.hint}>
            Ráno, v poledne a večer ti pošleme vtipnou připomínku k pohybu. Tapnutím jen otevřeš notifikaci.
          </ThemedText>
          <View style={styles.toggleRow}>
            <TouchableOpacity style={[styles.toggleBtn, styles.primaryBtnFilled]} onPress={handleScheduleMovement}>
              <Text style={[styles.toggleText, styles.primaryBtnFilledText]}>Zapnout</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.toggleBtn, { borderColor: '#FF3B30', borderWidth: 1 }]} onPress={handleCancelMovement}>
              <Text style={[styles.toggleText, { color: '#FF3B30' }]}>Vypnout</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Common: API Key */}
        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>API Klíč:</ThemedText>
          <TextInput
            style={inputStyle(lockedInputStyle)}
            value={apiKey}
            onChangeText={setApiKey}
            placeholder={provider === 'azure' ? 'Váš Azure API klíč' : 'sk-...'}
            placeholderTextColor={isDark ? '#888' : '#AAA'}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!iphoneDemo}
            selectTextOnFocus={!iphoneDemo}
            contextMenuHidden={iphoneDemo}
          />
        </View>

        {provider === 'azure' ? (
          <>
            {/* Azure: Resource URL */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Azure Resource URL:</ThemedText>
              <TextInput
                style={inputStyle(lockedInputStyle)}
                value={apiUrl}
                onChangeText={setApiUrl}
                placeholder="https://muj-resource.openai.azure.com"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!iphoneDemo}
                selectTextOnFocus={!iphoneDemo}
                contextMenuHidden={iphoneDemo}
              />
              <ThemedText style={styles.hint}>
                Pouze základní URL vašeho Azure resource (bez /openai/deployments/...).
              </ThemedText>
            </View>

            {/* Azure: Deployment */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Deployment Name:</ThemedText>
              <TextInput
                style={inputStyle(lockedInputStyle)}
                value={azureDeployment}
                onChangeText={setAzureDeployment}
                placeholder="gpt-4o-mini"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!iphoneDemo}
                selectTextOnFocus={!iphoneDemo}
                contextMenuHidden={iphoneDemo}
              />
              <ThemedText style={styles.hint}>
                Název vašeho deploymentu v Azure OpenAI Studio.
              </ThemedText>
            </View>

            {/* Azure: API Version */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>API Verze:</ThemedText>
              <TextInput
                style={inputStyle(lockedInputStyle)}
                value={azureApiVersion}
                onChangeText={setAzureApiVersion}
                placeholder="2024-02-01"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!iphoneDemo}
                selectTextOnFocus={!iphoneDemo}
                contextMenuHidden={iphoneDemo}
              />
            </View>

            {/* Azure: Embedding Deployment */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Embedding Deployment:</ThemedText>
              <TextInput
                style={inputStyle()}
                value={azureEmbeddingDeployment}
                onChangeText={setAzureEmbeddingDeployment}
                placeholder="text-embedding-3-small"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <ThemedText style={styles.hint}>
                Název vašeho deploymentu pro embeddings v Azure.
              </ThemedText>
            </View>

            {/* Azure: STT Deployment */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Whisper Deployment:</ThemedText>
              <TextInput
                style={inputStyle()}
                value={azureSTTDeployment}
                onChangeText={setAzureSTTDeployment}
                placeholder="whisper"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <ThemedText style={styles.hint}>
                Název vašeho deploymentu pro Whisper v Azure.
              </ThemedText>
            </View>

            <View style={[styles.divider, { backgroundColor: isDark ? '#333' : '#222', height: 0.5, marginVertical: 10 }]} />
            <ThemedText style={[styles.sectionTitle, { fontSize: 14, opacity: 0.7 }]}>Azure Speech Service (STT/TTS)</ThemedText>

            {/* Azure Speech: Key */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Speech API Klíč:</ThemedText>
              <TextInput
                style={inputStyle()}
                value={azureSpeechKey}
                onChangeText={setAzureSpeechKey}
                placeholder="Azure Speech API Key"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                secureTextEntry
                autoCapitalize="none"
              />
              <ThemedText style={styles.hint}>
                Klíč pro Azure Speech Cognitive Service (pokud se liší od OpenAI klíče).
              </ThemedText>
            </View>

            {/* Azure STT: Custom Endpoint */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Azure STT URL (Endpoint):</ThemedText>
              <TextInput
                style={inputStyle()}
                value={azureSTTUrl}
                onChangeText={setAzureSTTUrl}
                placeholder="https://region.stt.speech.microsoft.com/speech/recognition/..."
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
              />
              <ThemedText style={styles.hint}>
                Pro Azure Speech REST API: https://[region].stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=cs-CZ
              </ThemedText>
            </View>

            {/* Azure TTS: Custom Endpoint */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Azure TTS URL (Endpoint):</ThemedText>
              <TextInput
                style={inputStyle()}
                value={azureTTSUrl}
                onChangeText={setAzureTTSUrl}
                placeholder="https://region.tts.speech.microsoft.com/cognitiveservices/v1"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
              />
            </View>
          </>
        ) : (
          <>
            {/* OpenAI: Endpoint URL */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>API Endpoint:</ThemedText>
              <TextInput
                style={inputStyle()}
                value={apiUrl}
                onChangeText={setApiUrl}
                placeholder="https://api.openai.com/v1/chat/completions"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <ThemedText style={styles.hint}>
                Pro lokální server (OpenClaw apod.) zadejte např. http://192.168.1.XX:8080/v1/chat/completions
              </ThemedText>
            </View>

            {/* OpenAI: Model */}
            <View style={styles.inputGroup}>
              <ThemedText style={styles.label}>Model:</ThemedText>
              <TextInput
                style={inputStyle()}
                value={model}
                onChangeText={setModel}
                placeholder="gpt-3.5-turbo"
                placeholderTextColor={isDark ? '#888' : '#AAA'}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </>
        )}

        <View style={[styles.divider, { backgroundColor: isDark ? '#333' : '#EEE' }]} />

        {/* Search API Key */}
        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>Tavily Search API Klíč:</ThemedText>
          <TextInput
            style={inputStyle(lockedInputStyle)}
            value={searchApiKey}
            onChangeText={setSearchApiKey}
            placeholder="tvly-..."
            placeholderTextColor={isDark ? '#888' : '#AAA'}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!iphoneDemo}
            selectTextOnFocus={!iphoneDemo}
            contextMenuHidden={iphoneDemo}
          />
          <ThemedText style={styles.hint}>
            Potřebné pro vyhledávání aktuálních zpráv na webu.
          </ThemedText>
        </View>

        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>Google Search API Klíč (SerpAPI):</ThemedText>
          <TextInput
            style={inputStyle()}
            value={googleSearchApiKey}
            onChangeText={setGoogleSearchApiKey}
            placeholder="serp_api_key"
            placeholderTextColor={isDark ? '#888' : '#AAA'}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          <ThemedText style={styles.hint}>
            Volitelný fallback pro web search, pokud Tavily není k dispozici.
          </ThemedText>
        </View>

        {/* Gmail přihlášení */}
        <View style={[styles.inputGroup, { marginTop: 4 }]}
        >
          <ThemedText style={styles.label}>Gmail integrace:</ThemedText>
          <ThemedText style={styles.hint}>
            Přihlášení přes Google OAuth (scope gmail.readonly). Povolit přístup k e-mailům pro čtení/hledání.
          </ThemedText>
          <ThemedText style={[styles.hint, { marginTop: 4, color: gmailConnected ? '#34C759' : '#888' }]}>Stav: {gmailConnected ? 'Přihlášen' : 'Odhlášen'}{gmailHasRefresh ? ' (refresh token uložen)' : ''}</ThemedText>
          <View style={styles.toggleRow}>
            <TouchableOpacity
              style={[styles.toggleBtn, gmailConnected && styles.toggleActive]}
              onPress={handleGmailSignIn}
            >
              <Text style={[styles.toggleText, gmailConnected && styles.toggleTextActive]}>Přihlásit Gmail</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, !gmailConnected && styles.toggleActive]}
              onPress={handleGmailSignOut}
            >
              <Text style={[styles.toggleText, !gmailConnected && styles.toggleTextActive]}>Odhlásit Gmail</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Otevřít Nastavení iOS pro appku */}
        <View style={[styles.inputGroup, { marginTop: 4 }]}>
          <ThemedText style={styles.label}>Systémová oprávnění:</ThemedText>
          <ThemedText style={styles.hint}>Otevři Nastavení iOS pro tuto aplikaci a zkontroluj notifikace, polohu a mikrofon.</ThemedText>
          <TouchableOpacity style={[styles.saveBtn, { marginTop: 10, backgroundColor: '#5856D6' }]} onPress={openAppSettings}>
            <Text style={styles.saveBtnText}>Otevřít Nastavení</Text>
          </TouchableOpacity>
        </View>

        {/* Plánované úlohy (scheduler) */}
        <View style={[styles.inputGroup, { marginTop: 8 }]}>
          <View style={[styles.rowBetween, { marginBottom: 6 }]}>
            <ThemedText style={styles.label}>Plánované úlohy (cron):</ThemedText>
            <TouchableOpacity onPress={refreshJobs}>
              <Text style={[styles.toggleText, { color: themeColors.tint }]}>Obnovit</Text>
            </TouchableOpacity>
          </View>
          {scheduledJobs.length === 0 ? (
            <ThemedText style={styles.hint}>Žádné naplánované úlohy.</ThemedText>
          ) : scheduledJobs.map(job => (
            <View key={job.id} style={[styles.jobRow, { borderColor: isDark ? '#333' : '#DDD' }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.jobTitle, { color: themeColors.text }]} numberOfLines={1}>{job.title}</Text>
                <Text style={[styles.jobMeta, { color: themeColors.text }]} numberOfLines={2}>
                  {job.agentId} • {job.interval} • next {new Date(job.nextRunAt).toLocaleString('cs-CZ')}
                </Text>
              </View>
              <TouchableOpacity onPress={() => handleCancelJob(job.id)}>
                <IconSymbol name="trash" size={18} color="#FF3B30" />
              </TouchableOpacity>
            </View>
          ))}
        </View>

        {/* Watchlist */}
        <View style={styles.inputGroup}>
          <ThemedText style={styles.label}>Finanční Watchlist:</ThemedText>
          <TextInput
            style={inputStyle()}
            value={watchlist}
            onChangeText={setWatchlist}
            placeholder="např. S&P 500, BTC, AAPL, Tesla"
            placeholderTextColor={isDark ? '#888' : '#AAA'}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <ThemedText style={styles.hint}>
            Symboly nebo indexy, které chcete sledovat (oddělené čárkou).
          </ThemedText>
        </View>

        <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
          <Text style={styles.saveBtnText}>Uložit nastavení</Text>
        </TouchableOpacity>

        <View style={[styles.divider, { backgroundColor: isDark ? '#333' : '#EEE' }]} />

        {/* Statistics Section */}
        <ThemedText type="subtitle" style={styles.sectionTitle}>Statistiky využití (30 dní)</ThemedText>

        {usageStats.length === 0 ? (
          <ThemedText style={styles.emptyText}>Zatím žádná data o využití.</ThemedText>
        ) : (
          <View style={[styles.statsContainer, { backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7' }]}>
            <View style={styles.statsHeader}>
              <Text style={[styles.statsHeaderText, { color: isDark ? '#AAA' : '#666' }]}>Datum</Text>
              <Text style={[styles.statsHeaderText, { color: isDark ? '#AAA' : '#666', textAlign: 'right' }]}>Tokeny (In/Out)</Text>
              <Text style={[styles.statsHeaderText, { color: isDark ? '#AAA' : '#666', textAlign: 'right' }]}>Odhad</Text>
            </View>
            {usageStats.map((day, idx) => (
              <View key={day.date} style={[styles.statsRow, idx === usageStats.length - 1 && { borderBottomWidth: 0 }]}>
                <Text style={[styles.statsText, { color: themeColors.text }]}>{day.date}</Text>
                <View style={{ flex: 1, alignItems: 'flex-end', paddingRight: 10 }}>
                  <Text style={[styles.statsText, { color: themeColors.text }]}>
                    {(day.inputTokens ?? 0).toLocaleString()} / {(day.outputTokens ?? 0).toLocaleString()}
                  </Text>
                </View>
                <Text style={[styles.statsCost, { color: themeColors.tint }]}>{estimateCost(day)}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView >
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  title: {
    marginBottom: 24,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#E5E5EA',
    alignItems: 'center',
  },
  toggleActive: {
    backgroundColor: '#007AFF',
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  toggleTextActive: {
    color: '#FFF',
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    marginBottom: 6,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
  },
  inputDisabled: {
    opacity: 0.65,
  },
  hint: {
    marginTop: 4,
    fontSize: 12,
    color: '#888',
  },
  saveBtn: {
    marginTop: 12,
    backgroundColor: '#007AFF',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 20,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  emptyText: {
    opacity: 0.6,
    fontStyle: 'italic',
  },
  statsContainer: {
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
  },
  statsHeader: {
    flexDirection: 'row',
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(150, 150, 150, 0.3)',
    marginBottom: 8,
  },
  statsHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  statsRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(150, 150, 150, 0.2)',
    alignItems: 'center',
  },
  statsText: {
    fontSize: 14,
    flex: 1,
  },
  statsCost: {
    fontSize: 14,
    fontWeight: '600',
    width: 60,
    textAlign: 'right',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  jobTitle: {
    fontWeight: '700',
    fontSize: 14,
  },
  jobMeta: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 2,
  },
  primaryBtnFilled: {
    backgroundColor: '#007AFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  primaryBtnFilledText: {
    color: '#fff',
    fontWeight: '600',
  },
  card: {
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
