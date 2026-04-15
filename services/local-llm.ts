import * as FileSystem from 'expo-file-system';
import { NativeModules, Platform } from 'react-native';

export type LocalModelSpec = {
  id: string;
  label: string;
  sizeMB: number;
  url: string;
  tokenizerUrl?: string;
  filename?: string;
  default?: boolean;
};

export type LocalLLMStatus = {
  ready: boolean;
  reason?: string;
  modelId?: string;
  modelPath?: string;
};

const MODELS_ROOT = `${FileSystem.documentDirectory}local-llm/`;

const BUILTIN_MODELS: LocalModelSpec[] = [
  {
    id: 'llama-3.2-1b-instruct-q4f16',
    label: 'Llama 3.2 1B (q4f16)',
    sizeMB: 950,
    url: 'https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC/resolve/main/Llama-3.2-1B-Instruct-q4f16_1-MLC-ctx4k-acc16k-q4f16_1-0220-MLC.mlcb',
    tokenizerUrl: 'https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC/resolve/main/tokenizer.json',
    filename: 'model.mlcb',
    default: true,
  },
  {
    id: 'llama-3.2-3b-instruct-q4f16',
    label: 'Llama 3.2 3B (q4f16)',
    sizeMB: 2400,
    url: 'https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC/resolve/main/Llama-3.2-3B-Instruct-q4f16_1-MLC-ctx4k-acc16k-q4f16_1-0220-MLC.mlcb',
    tokenizerUrl: 'https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC/resolve/main/tokenizer.json',
    filename: 'model.mlcb',
  },
  {
    id: 'deepseek-r1-1.5b-q4',
    label: 'DeepSeek-R1 distill 1.5B (q4)',
    sizeMB: 1600,
    url: 'https://huggingface.co/mlc-ai/DeepSeek-R1-Distill-Qwen-1.5B-4bit-MLC/resolve/main/DeepSeek-R1-Distill-Qwen-1.5B-4bit-MLC-ctx4k-q4f16_1-0220-MLC.mlcb',
    tokenizerUrl: 'https://huggingface.co/mlc-ai/DeepSeek-R1-Distill-Qwen-1.5B-4bit-MLC/resolve/main/tokenizer.json',
    filename: 'model.mlcb',
  },
];

type ErisLLMNativeModule = {
  loadModel: (params: { modelId: string; modelPath: string; tokenizerPath?: string }) => Promise<void>;
  generate: (params: { messages: { role: string; content: string }[]; maxTokens?: number; temperature?: number; topP?: number }) => Promise<string>;
  unload?: () => Promise<void>;
};

let loadedModelId: string | null = null;

const getNative = (): ErisLLMNativeModule | null => {
  const mod = (NativeModules as any)?.ErisLLM as ErisLLMNativeModule | undefined;
  return mod || null;
};

const ensureDir = async () => {
  const info = await FileSystem.getInfoAsync(MODELS_ROOT);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(MODELS_ROOT, { intermediates: true });
  }
};

const specById = (id: string) => BUILTIN_MODELS.find(m => m.id === id);

const buildPaths = (spec: LocalModelSpec) => {
  const dir = `${MODELS_ROOT}${spec.id}/`;
  const filename = spec.filename || spec.url.split('/').pop() || `${spec.id}.bin`;
  return {
    dir,
    modelPath: `${dir}${filename}`,
    tokenizerPath: spec.tokenizerUrl ? `${dir}tokenizer.json` : undefined,
  };
};

export const listBuiltinModels = (): LocalModelSpec[] => BUILTIN_MODELS;

export async function getLocalModelStatus(modelId: string): Promise<{ downloaded: boolean; path?: string }> {
  const spec = specById(modelId);
  if (!spec) return { downloaded: false };
  await ensureDir();
  const paths = buildPaths(spec);
  const info = await FileSystem.getInfoAsync(paths.modelPath);
  return { downloaded: info.exists, path: info.exists ? paths.modelPath : undefined };
}

export async function downloadLocalModel(modelId: string, onProgress?: (progress: number) => void): Promise<string> {
  const spec = specById(modelId);
  if (!spec) throw new Error(`Model ${modelId} není v seznamu.`);
  if (Platform.OS !== 'ios') throw new Error('Lokální modely podporujeme jen na iOS (Metal/MLX).');

  await ensureDir();
  const paths = buildPaths(spec);
  await FileSystem.makeDirectoryAsync(paths.dir, { intermediates: true });

  const downloadResumable = FileSystem.createDownloadResumable(
    spec.url,
    paths.modelPath,
    {},
    (progress) => {
      if (!onProgress) return;
      const pct = progress.totalBytesExpectedToWrite
        ? progress.totalBytesWritten / progress.totalBytesExpectedToWrite
        : 0;
      onProgress(Math.min(1, pct));
    }
  );

  await downloadResumable.downloadAsync();

  if (spec.tokenizerUrl) {
    try {
      await FileSystem.downloadAsync(spec.tokenizerUrl, paths.tokenizerPath!);
    } catch (e) {
      console.warn('Tokenizer download failed', e);
    }
  }

  return paths.modelPath;
}

export async function deleteLocalModel(modelId: string): Promise<void> {
  const spec = specById(modelId);
  if (!spec) return;
  const { dir } = buildPaths(spec);
  const info = await FileSystem.getInfoAsync(dir);
  if (info.exists) {
    await FileSystem.deleteAsync(dir, { idempotent: true });
  }
}

export async function prepareLocalLLM(modelId = 'llama-3.2-1b-instruct-q4f16'): Promise<LocalLLMStatus> {
  if (Platform.OS !== 'ios') {
    return { ready: false, reason: 'Lokální LLM je podporované jen na iOS (Metal/MLX).' };
  }

  const native = getNative();
  if (!native) {
    return { ready: false, reason: 'Chybí native modul ErisLLM (MLX bridge). Přidej Swift bridge a rebuild.' };
  }

  const spec = specById(modelId) || BUILTIN_MODELS[0];
  if (!spec) return { ready: false, reason: 'Nebyl nalezen žádný lokální model.' };

  const { modelPath, tokenizerPath } = buildPaths(spec);
  const info = await FileSystem.getInfoAsync(modelPath);
  if (!info.exists) {
    return { ready: false, reason: `Model ${spec.label} není stažený.` };
  }

  if (loadedModelId !== spec.id) {
    try {
      await native.loadModel({ modelId: spec.id, modelPath, tokenizerPath });
      loadedModelId = spec.id;
    } catch (e: any) {
      return { ready: false, reason: e?.message || String(e) };
    }
  }

  return { ready: true, modelId: spec.id, modelPath };
}

export async function generateLocalResponse(messages: { role: string; content: string | any[] }[], opts?: { maxTokens?: number; temperature?: number; topP?: number }): Promise<string> {
  const native = getNative();
  if (!native) throw new Error('Lokální LLM native modul není dostupný.');

  const normalized = messages.map(m => ({
    role: m.role,
    content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
  }));

  return native.generate({
    messages: normalized,
    maxTokens: opts?.maxTokens ?? 400,
    temperature: opts?.temperature ?? 0.7,
    topP: opts?.topP ?? 0.95,
  });
}
