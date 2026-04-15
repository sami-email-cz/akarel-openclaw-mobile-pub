import { getSecureItem, setSecureItem } from './storage-safe';

const PROVIDER_KEY = 'OPENCLAW_PROVIDER';
const API_URL_KEY = 'OPENCLAW_API_URL';
const API_KEY_KEY = 'OPENCLAW_API_KEY';
const AZURE_DEPLOYMENT_KEY = 'OPENCLAW_AZURE_DEPLOYMENT';
const AZURE_API_VERSION_KEY = 'OPENCLAW_AZURE_API_VERSION';
const MODEL_KEY = 'OPENCLAW_MODEL';
const SEARCH_API_KEY_KEY = 'OPENCLAW_SEARCH_API_KEY';
const GOOGLE_SEARCH_API_KEY_KEY = 'OPENCLAW_GOOGLE_SEARCH_API_KEY';
const EXECUTION_MODE_KEY = 'OPENCLAW_EXECUTION_MODE';
const WATCHLIST_KEY = 'OPENCLAW_WATCHLIST';
const VOICE_ENGINE_TYPE_KEY = 'OPENCLAW_VOICE_ENGINE_TYPE';
const AZURE_EMBEDDING_DEPLOYMENT_KEY = 'OPENCLAW_AZURE_EMBEDDING_DEPLOYMENT';
const AZURE_STT_DEPLOYMENT_KEY = 'OPENCLAW_AZURE_STT_DEPLOYMENT';
const STT_PROVIDER_KEY = 'OPENCLAW_STT_PROVIDER';
const AZURE_STT_URL_KEY = 'OPENCLAW_AZURE_STT_URL';
const AZURE_TTS_URL_KEY = 'OPENCLAW_AZURE_TTS_URL';
const AZURE_SPEECH_KEY_KEY = 'OPENCLAW_AZURE_SPEECH_KEY';
const TTS_PROVIDER_KEY = 'OPENCLAW_TTS_PROVIDER';
const PERSONALITY_KEY = 'OPENCLAW_PERSONALITY';
const FUTURE_MODE_KEY = 'OPENCLAW_FUTURE_MODE';
const ROHLIK_EMAIL_KEY = 'OPENCLAW_ROHLIK_EMAIL';
const ROHLIK_PASSWORD_KEY = 'OPENCLAW_ROHLIK_PASSWORD';
const LOCAL_LLM_ENABLED_KEY = 'OPENCLAW_LOCAL_LLM_ENABLED';
const LOCAL_MODEL_ID_KEY = 'OPENCLAW_LOCAL_MODEL_ID';
const MODEL_SOURCE_KEY = 'OPENCLAW_MODEL_SOURCE';

const DEFAULT_OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_AZURE_API_VERSION = '2024-02-01';
const DEFAULT_MODEL = 'gpt-3.5-turbo';
const DEFAULT_AZURE_EMBEDDING_DEPLOYMENT = 'text-embedding-3-small';
const DEFAULT_AZURE_STT_DEPLOYMENT = 'whisper';

export type Provider = 'openai' | 'azure';
export type STTProvider = 'openai-whisper' | 'azure-whisper' | 'native' | 'standard' | 'azure-speech';
export type TTSProvider = 'native' | 'azure';
export type VoiceEngineType = 'native' | 'advanced';
export type Personality = 'neutral' | 'petr-ludwig' | 'saturnin' | 'syndikat-saturnin';
export type ExecutionMode = 'local_only' | 'hybrid' | 'cloud_only';
export type ModelSource = 'auto' | 'cloud' | 'local';

const DEFAULT_MODEL_SOURCE: ModelSource = 'auto';

export type Settings = {
    provider: Provider;
    apiUrl: string;
    apiKey: string;
    azureDeployment: string;
    azureApiVersion: string;
    model: string;
    searchApiKey: string;
    googleSearchApiKey: string;
    executionMode: ExecutionMode;
    watchlist: string;
    voiceEngineType: VoiceEngineType;
    azureEmbeddingDeployment: string;
    azureSTTDeployment: string;
    sttProvider: STTProvider;
    azureSTTUrl: string;
    azureTTSUrl: string;
    azureSpeechKey: string;
    ttsProvider: TTSProvider;
    personality: Personality;
    futureMode: boolean;
    rohlikEmail: string;
    rohlikPassword: string;
    localLLMEnabled: boolean;
    localModelId: string;
    modelSource: ModelSource;
};

async function getItem(key: string): Promise<string | null> {
    try {
        return await getSecureItem(key);
    } catch {
        return null;
    }
}

async function setItem(key: string, value: string): Promise<void> {
    await setSecureItem(key, value);
}

export async function getSettings(): Promise<Settings> {
    const [
        provider, url, key, deployment, version, model, searchApiKey, watchlist,
        googleSearchApiKey, executionMode, voiceType, embedDeployment, sttDeployment, sttProv,
        sttUrl, ttsUrl, speechKey, ttsProv, personality, futureMode, rohlikEmail, rohlikPassword, localLLMEnabled,
        localModelId, modelSource,
    ] = await Promise.all([
        getItem(PROVIDER_KEY),
        getItem(API_URL_KEY),
        getItem(API_KEY_KEY),
        getItem(AZURE_DEPLOYMENT_KEY),
        getItem(AZURE_API_VERSION_KEY),
        getItem(MODEL_KEY),
        getItem(SEARCH_API_KEY_KEY),
        getItem(GOOGLE_SEARCH_API_KEY_KEY),
        getItem(EXECUTION_MODE_KEY),
        getItem(WATCHLIST_KEY),
        getItem(VOICE_ENGINE_TYPE_KEY),
        getItem(AZURE_EMBEDDING_DEPLOYMENT_KEY),
        getItem(AZURE_STT_DEPLOYMENT_KEY),
        getItem(STT_PROVIDER_KEY),
        getItem(AZURE_STT_URL_KEY),
        getItem(AZURE_TTS_URL_KEY),
        getItem(AZURE_SPEECH_KEY_KEY),
        getItem(TTS_PROVIDER_KEY),
        getItem(PERSONALITY_KEY),
        getItem(FUTURE_MODE_KEY),
        getItem(ROHLIK_EMAIL_KEY),
        getItem(ROHLIK_PASSWORD_KEY),
        getItem(LOCAL_LLM_ENABLED_KEY),
        getItem(LOCAL_MODEL_ID_KEY),
        getItem(MODEL_SOURCE_KEY),
    ]);
    return {
        provider: (provider as Provider) || 'openai',
        apiUrl: url || DEFAULT_OPENAI_URL,
        apiKey: key || '',
        azureDeployment: deployment || '',
        azureApiVersion: version || DEFAULT_AZURE_API_VERSION,
        model: model || DEFAULT_MODEL,
        searchApiKey: searchApiKey || '',
        googleSearchApiKey: googleSearchApiKey || '',
        executionMode: (executionMode as ExecutionMode) || 'hybrid',
        watchlist: watchlist || 'S&P 500, BTC, AAPL',
        voiceEngineType: (voiceType as VoiceEngineType) || 'advanced',
        azureEmbeddingDeployment: embedDeployment || DEFAULT_AZURE_EMBEDDING_DEPLOYMENT,
        azureSTTDeployment: sttDeployment || DEFAULT_AZURE_STT_DEPLOYMENT,
        sttProvider: (sttProv as STTProvider) || 'openai-whisper',
        azureSTTUrl: sttUrl || '',
        azureTTSUrl: ttsUrl || '',
        azureSpeechKey: speechKey || '',
        ttsProvider: (ttsProv as TTSProvider) || 'native',
        personality: (personality as Personality) || 'neutral',
        futureMode: futureMode === 'true',
        rohlikEmail: rohlikEmail || '',
        rohlikPassword: rohlikPassword || '',
        localLLMEnabled: localLLMEnabled === 'true',
        localModelId: localModelId || 'llama-3.2-1b-instruct-q4f16',
        modelSource: (modelSource as ModelSource) || DEFAULT_MODEL_SOURCE,
    };
}

export async function saveSettings(settings: Settings): Promise<void> {
    await Promise.all([
        setItem(PROVIDER_KEY, settings.provider),
        setItem(API_URL_KEY, settings.apiUrl),
        setItem(API_KEY_KEY, settings.apiKey),
        setItem(AZURE_DEPLOYMENT_KEY, settings.azureDeployment),
        setItem(AZURE_API_VERSION_KEY, settings.azureApiVersion),
        setItem(MODEL_KEY, settings.model),
        setItem(SEARCH_API_KEY_KEY, settings.searchApiKey),
        setItem(GOOGLE_SEARCH_API_KEY_KEY, settings.googleSearchApiKey),
        setItem(EXECUTION_MODE_KEY, settings.executionMode),
        setItem(WATCHLIST_KEY, settings.watchlist),
        setItem(VOICE_ENGINE_TYPE_KEY, settings.voiceEngineType),
        setItem(AZURE_EMBEDDING_DEPLOYMENT_KEY, settings.azureEmbeddingDeployment),
        setItem(AZURE_STT_DEPLOYMENT_KEY, settings.azureSTTDeployment),
        setItem(STT_PROVIDER_KEY, settings.sttProvider),
        setItem(AZURE_STT_URL_KEY, settings.azureSTTUrl),
        setItem(AZURE_TTS_URL_KEY, settings.azureTTSUrl),
        setItem(AZURE_SPEECH_KEY_KEY, settings.azureSpeechKey),
        setItem(TTS_PROVIDER_KEY, settings.ttsProvider),
        setItem(PERSONALITY_KEY, settings.personality),
        setItem(FUTURE_MODE_KEY, settings.futureMode ? 'true' : 'false'),
        setItem(ROHLIK_EMAIL_KEY, settings.rohlikEmail),
        setItem(ROHLIK_PASSWORD_KEY, settings.rohlikPassword),
        setItem(LOCAL_LLM_ENABLED_KEY, settings.localLLMEnabled ? 'true' : 'false'),
        setItem(LOCAL_MODEL_ID_KEY, settings.localModelId),
        setItem(MODEL_SOURCE_KEY, settings.modelSource),
    ]);
}
