import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { generateLLMResponse } from './llm';
import { logEvent } from './logger';
import { getSettings, type Personality } from './settings';
import { transcribeAudio } from './stt';

// Remove emojis, stars and collapse spaces so TTS nečte piktogramy nahlas
const sanitizeTts = (text: string) => text
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}]/gu, '')
    .replace(/\*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Native voice is tricky in Expo Go
let Voice: any = null;
try {
    Voice = require('@react-native-voice/voice').default;
} catch (e) {
    console.warn('[VoiceEngine] Native Voice module not available (expected in Expo Go)');
}

export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

class VoiceEngine {
    private static instance: VoiceEngine;
    private state: VoiceState = 'idle';
    private recording: any = null;
    private onStateChange: ((state: VoiceState) => void) | null = null;
    private onTranscript: ((text: string) => void) | null = null;
    private onResponse: ((text: string) => void) | null = null;
    private fullTranscript: string = '';
    private lastNativeResult: string = '';
    private nativeProcessing: boolean = false;
    private currentSound: any = null;
    private silenceStart: number = 0;
    private readonly SILENCE_THRESHOLD = -40; // dB
    private readonly SILENCE_DURATION = 1500; // ms

    // Ensure audio session is ready for recording after TTS playback
    private async ensureRecordingMode() {
        try {
            await (Audio as any).setAudioModeAsync({
                allowsRecordingIOS: true,
                interruptionModeIOS: (InterruptionModeIOS as any).DoNotMix,
                playsInSilentModeIOS: true,
                shouldDuckAndroid: true,
                interruptionModeAndroid: (InterruptionModeAndroid as any).DoNotMix,
                staysActiveInBackground: true,
            });
        } catch (err) {
            console.warn('[VoiceEngine] Failed to set recording audio mode', err);
        }
    }

    // Stop any ongoing TTS playback (system Speech or Azure sound)
    private async stopPlayback() {
        try {
            Speech.stop();
        } catch (err) {
            console.warn('[VoiceEngine] Failed to stop Speech', err);
        }

        if (this.currentSound) {
            try {
                await this.currentSound.stopAsync();
            } catch (err) {
                console.warn('[VoiceEngine] Failed to stop current sound', err);
            }
            try {
                await this.currentSound.unloadAsync();
            } catch (err) {
                console.warn('[VoiceEngine] Failed to unload current sound', err);
            }
            this.currentSound = null;
        }
    }

    private readonly VOICE_PERSONALITY_PROMPTS: Record<Personality, string> = {
        neutral: 'Buď neutrální, jasný a stručný.',
        'petr-ludwig': 'Mluv jako Petr Ludwig: věcný, klidný, evidence-based. Dej krátký praktický postup, upozorni na příčinu a jednoduché návyky.',
        saturnin: 'Mluv jako Saturnin: laskavě ironický, lehce sarkastický sluha s nadhledem. Stručně, vtipně a s jasnou radou.',
        'syndikat-saturnin': 'Mluv jako Saturnin v kyber/noir světě Syndikátu: suchý, ironický sluha. Stručné pointy, jasná akce, občas český kulturní odkaz.',
    };

    private constructor() {
        if (Voice) {
            Voice.onSpeechResults = this.onSpeechResults.bind(this);
            Voice.onSpeechPartialResults = this.onSpeechPartialResults.bind(this);
            Voice.onSpeechEnd = this.onSpeechEnd.bind(this);
            Voice.onSpeechError = this.onSpeechError.bind(this);
        }
    }

    static getInstance() {
        if (!VoiceEngine.instance) {
            VoiceEngine.instance = new VoiceEngine();
        }
        return VoiceEngine.instance;
    }

    private onSpeechResults(e: any) {
        if (e.value && e.value.length > 0) {
            this.lastNativeResult = e.value[0];
            console.log('[NativeSTT] Result:', this.lastNativeResult);
        }
    }

    private onSpeechPartialResults(e: any) {
        if (e.value && e.value.length > 0) {
            this.lastNativeResult = e.value[0];
            console.log('[NativeSTT] Partial:', this.lastNativeResult);
        }
    }

    private onSpeechEnd() {
        if (this.state !== 'listening' || this.nativeProcessing) return;

        const transcript = this.lastNativeResult;
        this.nativeProcessing = true;
        this.setState('thinking');

        Promise.resolve(Voice.stop())
            .catch((err: any) => {
                console.warn('[NativeSTT] Stop error after end', err);
                void logEvent('warn', 'voice_native_stop_after_end_failed', { error: String(err) });
            })
            .finally(() => {
                if (transcript && transcript.trim().length > 0) {
                    this.fullTranscript += `Uživatel: ${transcript}\n`;
                    if (this.onTranscript) this.onTranscript(transcript);
                    this.processText(transcript)
                        .catch((err) => {
                            console.error('[VoiceEngine] Process native text failed', err);
                            void logEvent('error', 'voice_process_native_failed', { error: String(err) });
                        })
                        .finally(() => { this.nativeProcessing = false; });
                } else {
                    this.nativeProcessing = false;
                    this.setState('idle');
                }
            });
    }

    private onSpeechError(e: any) {
        console.error('[NativeSTT] Error:', e.error);
        void logEvent('error', 'voice_native_error', { error: e?.error || String(e) });
        if (this.state === 'listening') {
            this.setState('idle');
        }
    }

    setState(state: VoiceState) {
        this.state = state;
        if (this.onStateChange) this.onStateChange(state);
    }

    getState() {
        return this.state;
    }

    setHandlers(callbacks: {
        onStateChange?: (state: VoiceState) => void;
        onTranscript?: (text: string) => void;
        onResponse?: (text: string) => void;
    }) {
        this.onStateChange = callbacks.onStateChange || null;
        this.onTranscript = callbacks.onTranscript || null;
        this.onResponse = callbacks.onResponse || null;
    }

    async startListening() {
        try {
            if (this.state === 'speaking') {
                await this.stopPlayback();
                this.setState('idle');
            }

            // Some TTS/playback sessions leave audio mode in playback-only; reset before mic start
            await this.ensureRecordingMode();

            const settings = await getSettings();

            if (settings.sttProvider === 'native' || settings.sttProvider === 'standard') {
                if (!Voice) {
                    console.warn('[VoiceEngine] Nativní STT není dostupný (Expo Go), přepínám na AI Engine (Whisper)');
                    await this.startWhisperListening();
                } else {
                    this.lastNativeResult = '';
                    this.nativeProcessing = false;
                    await Voice.start('cs-CZ');
                    this.setState('listening');
                }
            } else {
                // 'openai-whisper' nebo 'azure-whisper'
                await this.startWhisperListening();
            }
        } catch (err) {
            console.error('[VoiceEngine] Failed to start listening', err);
            await logEvent('error', 'voice_start_listening_failed', { error: String(err) });
            this.setState('idle');
            // If native failed, maybe show an alert or fallback
        }
    }

    private async startWhisperListening() {
        const { status } = await Audio.requestPermissionsAsync();
        if (status !== 'granted') return;

        // Cleanup any existing recording first to avoid "Only one Recording object" error
        if (this.recording) {
            try {
                await this.recording.stopAndUnloadAsync();
            } catch (e) {
                // Ignore errors during cleanup
            }
            this.recording = null;
        }

        await this.ensureRecordingMode();

        const settings = await getSettings();
        const options = (settings.sttProvider === 'azure-speech')
            ? {
                android: {
                    extension: '.wav',
                    outputFormat: (Audio as any).RECORDING_OPTION_ANDROID_OUTPUT_FORMAT_DEFAULT,
                    audioEncoder: (Audio as any).RECORDING_OPTION_ANDROID_AUDIO_ENCODER_DEFAULT,
                    sampleRate: 16000,
                    numberOfChannels: 1,
                    bitRate: 256000,
                },
                ios: {
                    extension: '.wav',
                    audioQuality: (Audio as any).RECORDING_OPTION_IOS_AUDIO_QUALITY_HIGH,
                    sampleRate: 16000,
                    numberOfChannels: 1,
                    bitRate: 256000,
                    linearPCMBitDepth: 16,
                    linearPCMIsBigEndian: false,
                    linearPCMIsFloat: false,
                },
            }
            : {
                ... (Audio as any).RecordingOptionsPresets.HIGH_QUALITY,
                ios: {
                    ...(Audio as any).RecordingOptionsPresets.HIGH_QUALITY.ios,
                    extension: '.m4a',
                },
            };

        const { recording } = await (Audio as any).Recording.createAsync({
            ...options,
            isMeteringEnabled: true,
        });

        this.recording = recording;
        this.silenceStart = Date.now();

        this.recording.setOnRecordingStatusUpdate((status: any) => {
            if (status.isRecording && status.metering !== undefined) {
                const now = Date.now();
                // metering je v dB, obvykle -160 až 0
                if (status.metering > this.SILENCE_THRESHOLD) {
                    this.silenceStart = now;
                } else if (now - this.silenceStart > this.SILENCE_DURATION) {
                    console.log(`[VoiceEngine] Detekováno ticho (${now - this.silenceStart}ms), ukončuji nahrávání...`);
                    this.stopListeningAndProcess();
                }
            }
        });

        this.setState('listening');
    }

    async stopListeningAndProcess() {
        const settings = await getSettings();

        if ((settings.sttProvider === 'native' || settings.sttProvider === 'standard') && Voice) {
            if (this.nativeProcessing) return; // already auto-processing
            try {
                this.setState('thinking');
                await Voice.stop();
                const transcript = this.lastNativeResult;
                if (transcript && transcript.trim().length > 0) {
                    this.fullTranscript += `Uživatel: ${transcript}\n`;
                    if (this.onTranscript) this.onTranscript(transcript);
                    await this.processText(transcript);
                } else {
                    this.setState('idle');
                }
            } catch (err) {
                console.error('[VoiceEngine] Native STT stop failed', err);
                await logEvent('error', 'voice_native_stop_failed', { error: String(err) });
                this.setState('idle');
            }
            return;
        }

        if (!this.recording) return;

        try {
            this.setState('thinking');
            const rec = this.recording;
            this.recording = null; // Clear immediately to avoid race conditions

            await rec.stopAndUnloadAsync();
            const uri = rec.getURI();

            if (uri) {
                const info: any = await FileSystem.getInfoAsync(uri);
                console.log(`[VoiceEngine] Nahrávání dokončeno. Soubor: ${uri}, Velikost: ${info.size || 'neznámá'} bytů`);

                if (info.exists && (info.size || 0) < 100) {
                    console.warn('[VoiceEngine] Soubor je příliš malý, možná ticho nebo chyba mikrofonu.');
                }

                const transcript = await transcribeAudio(uri);
                if (transcript.trim().length > 0) {
                    this.fullTranscript += `Uživatel: ${transcript}\n`;
                    if (this.onTranscript) this.onTranscript(transcript);
                    await this.processText(transcript);
                } else {
                    this.setState('idle');
                }
            } else {
                this.setState('idle');
            }
        } catch (err) {
            console.error('[VoiceEngine] Failed to stop recording/process', err);
            this.recording = null; // Ensure null even on catch
            await logEvent('error', 'voice_stop_recording_failed', { error: String(err) });
            this.setState('idle');
        }
    }

    async processText(text: string) {
        this.setState('thinking');
        try {
            const settings = await getSettings();
            const persona = this.VOICE_PERSONALITY_PROMPTS[settings.personality] || this.VOICE_PERSONALITY_PROMPTS.neutral;
            const futureLine = settings.futureMode
                ? ' Odpovídej z perspektivy blízké budoucnosti (5-7 let), kde je AI plně integrovaná.'
                : '';
            const systemPrompt = `Jsi hlasový asistent OpenClaw. Odpovídej přátelsky, stručně (max 2 věty) a k věci.${futureLine}\nOsobnost asistenta: ${persona}`;
            console.log('[VoiceEngine] System prompt (persona):', systemPrompt);

            const response = await generateLLMResponse([
                { role: 'system', content: systemPrompt },
                { role: 'user', content: text }
            ]);

            this.fullTranscript += `Agent: ${response}\n`;
            if (this.onResponse) this.onResponse(response);
            await this.speak(response);
        } catch (err) {
            console.error('[VoiceEngine] LLM Error', err);
            await logEvent('error', 'voice_llm_failed', { error: String(err) });
            this.setState('idle');
        }
    }

    async speak(text: string) {
        const settings = await getSettings();
        const cleaned = sanitizeTts(text);

        if (settings.ttsProvider === 'azure' && settings.azureTTSUrl) {
            console.log(`[VoiceEngine] Mluvím pomocí Azure Neural TTS (${settings.azureTTSUrl})`);
            return this.speakAzure(cleaned, settings);
        }

        console.log('[VoiceEngine] Mluvím pomocí Systémového hlasu');
        return this.speakSystem(cleaned);
    }

    private async speakAzure(text: string, settings: any) {
        this.setState('speaking');
        try {
            const ttsUrl = settings.azureTTSUrl.replace(/\/+$/, '');
            const finalTtsUrl = ttsUrl.includes('/cognitiveservices/v1')
                ? ttsUrl
                : `${ttsUrl}/cognitiveservices/v1`;

            const ssml = `
                <speak version='1.0' xml:lang='cs-CZ'>
                    <voice xml:lang='cs-CZ' xml:gender='Male' name='cs-CZ-AntoninNeural'>
                        ${text}
                    </voice>
                </speak>
            `;

            const response = await fetch(finalTtsUrl, {
                method: 'POST',
                headers: {
                    'Ocp-Apim-Subscription-Key': settings.azureSpeechKey || settings.apiKey,
                    'Content-Type': 'application/ssml+xml',
                    'X-Microsoft-OutputFormat': 'audio-16khz-128kbitrate-mono-mp3',
                    'User-Agent': 'OpenClawMobile'
                },
                body: ssml
            });

            if (!response.ok) {
                throw new Error(`Azure TTS Error: ${response.status}`);
            }

            const blob = await response.blob();
            const reader = new FileReader();

            const base64data = await new Promise<string>((resolve) => {
                reader.onloadend = () => {
                    const base64 = (reader.result as string).split(',')[1];
                    resolve(base64);
                };
                reader.readAsDataURL(blob);
            });

            const tempFile = `${(FileSystem as any).cacheDirectory}speech.mp3`;
            await (FileSystem as any).writeAsStringAsync(tempFile, base64data, {
                encoding: (FileSystem as any).EncodingType.Base64,
            });

            await (Audio as any).setAudioModeAsync({
                allowsRecordingIOS: false,
                interruptionModeIOS: (InterruptionModeIOS as any).DoNotMix,
                playsInSilentModeIOS: true,
                shouldDuckAndroid: true,
                interruptionModeAndroid: (InterruptionModeAndroid as any).DoNotMix,
                staysActiveInBackground: true,
            });

            const { sound } = await (Audio as any).Sound.createAsync(
                { uri: tempFile },
                { shouldPlay: true }
            );

            this.currentSound = sound;

            return new Promise<void>((resolve) => {
                sound.setOnPlaybackStatusUpdate((status: any) => {
                    if (status.didJustFinish) {
                        sound.unloadAsync();
                        this.currentSound = null;
                        this.setState('idle');
                        resolve();
                    }
                });
            });
        } catch (err) {
            console.error('[VoiceEngine] Azure TTS failed, falling back to System', err);
            await logEvent('error', 'voice_azure_tts_failed', { error: String(err) });
            return this.speakSystem(text);
        }
    }

    private async speakSystem(text: string) {
        this.setState('speaking');
        return new Promise<void>((resolve) => {
            Speech.speak(text, {
                language: 'cs-CZ',
                onDone: () => {
                    this.setState('idle');
                    resolve();
                },
                onError: (e) => {
                    console.error('[VoiceEngine] Speech error', e);
                    void logEvent('error', 'voice_speech_system_failed', { error: String(e) });
                    this.setState('idle');
                    resolve();
                }
            });
        });
    }

    async interrupt() {
        await this.stopPlayback();
        if (Voice) Voice.stop();
        this.setState('idle');
        this.startListening();
    }

    getConversationTranscript() {
        return this.fullTranscript;
    }

    resetTranscript() {
        this.fullTranscript = '';
    }

    async stopAll() {
        await this.stopPlayback();
        if (Voice) Voice.stop();
        if (this.recording) {
            this.recording.stopAndUnloadAsync().catch((e: any) => {
                console.error(e);
                void logEvent('error', 'voice_stop_recording_cleanup_failed', { error: String(e) });
            });
            this.recording = null;
        }
        this.setState('idle');
    }
}

export const voiceEngine = VoiceEngine.getInstance();
