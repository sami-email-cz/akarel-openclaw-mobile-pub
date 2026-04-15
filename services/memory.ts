import { callLLMAPI } from './llm-base';
import { logEvent } from './logger';
import { getSettings } from './settings';
import { getSecureItem, setSecureItem } from './storage-safe';

export interface MemoryEntry {
    content: string;
    timestamp: number;
    embedding?: number[];
    importance: number; // 1-10
}

const MEMORY_STORAGE_KEY = 'OPENCLAW_SEMANTIC_MEMORY';

class MemoryService {
    private static instance: MemoryService;
    private memories: MemoryEntry[] = [];

    private constructor() {
        this.loadMemories();
    }

    static getInstance() {
        if (!MemoryService.instance) {
            MemoryService.instance = new MemoryService();
        }
        return MemoryService.instance;
    }

    private async loadMemories() {
        try {
            const data = await getSecureItem(MEMORY_STORAGE_KEY);
            if (data) {
                this.memories = JSON.parse(data);
            }
        } catch (e) {
            console.error('[Memory] Failed to load memories', e);
            await logEvent('error', 'memory_load_failed', { error: String(e) });
        }
    }

    private async saveMemories() {
        try {
            await setSecureItem(MEMORY_STORAGE_KEY, JSON.stringify(this.memories));
        } catch (e) {
            console.error('[Memory] Failed to save memories', e);
            await logEvent('error', 'memory_save_failed', { error: String(e) });
        }
    }

    async addMemory(content: string, importance: number = 5) {
        if (content.length < 5) return;

        const entry: MemoryEntry = {
            content,
            timestamp: Date.now(),
            importance
        };

        try {
            entry.embedding = await this.getEmbedding(content);
        } catch (e) {
            console.warn('[Memory] Could not get embedding', e);
            await logEvent('warn', 'memory_embedding_failed', { error: String(e) });
        }

        this.memories.push(entry);
        await this.saveMemories();
    }

    private async getEmbedding(text: string): Promise<number[]> {
        const settings = await getSettings();
        if (!settings.apiKey) throw new Error('No API Key');

        let url = 'https://api.openai.com/v1/embeddings';
        let headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${settings.apiKey}`
        };
        let body: any = {
            input: text,
            model: 'text-embedding-3-small'
        };

        if (settings.provider === 'azure') {
            const baseUrl = settings.apiUrl.replace(/\/+$/, '').replace(/\/openai\/chat\/completions$/, '');
            const deployment = settings.azureEmbeddingDeployment;
            url = `${baseUrl}/openai/deployments/${deployment}/embeddings?api-version=${settings.azureApiVersion}`;
            headers = {
                'Content-Type': 'application/json',
                'api-key': settings.apiKey
            };
            body = { input: text };
        }

        const response = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            const errBody = await response.text();
            throw new Error(`Embedding API Error: ${response.status} - ${errBody.substring(0, 100)}`);
        }
        const data = await response.json();
        return data.data[0].embedding;
    }

    private cosineSimilarity(vecA: number[], vecB: number[]): number {
        let dotProduct = 0;
        let normA = 0;
        let normB = 0;
        for (let i = 0; i < vecA.length; i++) {
            dotProduct += vecA[i] * vecB[i];
            normA += vecA[i] * vecA[i];
            normB += vecB[i] * vecB[i];
        }
        return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
    }

    async findRelevantMemories(query: string, limit: number = 3): Promise<string[]> {
        if (this.memories.length === 0) return [];

        try {
            const queryEmbedding = await this.getEmbedding(query);

            const scored = this.memories
                .filter(m => m.embedding)
                .map(m => ({
                    content: m.content,
                    score: this.cosineSimilarity(queryEmbedding, m.embedding!)
                }))
                .sort((a, b) => b.score - a.score);

            return scored.slice(0, limit).map(s => s.content);
        } catch (e) {
            console.error('[Memory] Search failed', e);
            await logEvent('error', 'memory_search_failed', { error: String(e), query });
            return this.memories.slice(-limit).map(m => m.content);
        }
    }

    async extractMemoriesFromText(text: string) {
        try {
            const prompt = `Z následující konverzace extrahuj důležitá fakta o uživateli (jméno, preference, zájmy, rodina, práce, minulé události). 
Každé faktum napiš na nový řádek jako samostatnou větu v první osobě z pohledu uživatele (např. "Mám rád kávu bez cukru").
Pokud v textu nejsou žádná nová fakta, neodpovídej ničím.

TEXT KONVERZACE:
${text}`;

            const extractedMessage = await callLLMAPI([
                { role: 'system', content: 'Jsi analytický procesor paměti.' },
                { role: 'user', content: prompt }
            ]);

            const extracted = extractedMessage?.content;

            if (extracted && extracted.trim().length > 0) {
                const lines = extracted.split('\n').filter((l: string) => l.trim().length > 10);
                for (const line of lines) {
                    console.log('[Memory] Extrahováno nové faktum:', line);
                    await this.addMemory(line.trim(), 5);
                }
            }
        } catch (e) {
            console.error('[Memory] Extraction failed', e);
            await logEvent('error', 'memory_extraction_failed', { error: String(e) });
        }
    }

    getMemories() {
        return this.memories;
    }

    async clearMemories() {
        this.memories = [];
        await this.saveMemories();
    }
}

export const memoryService = MemoryService.getInstance();

/**
 * Backward compatibility wrappers for older components
 */
export async function getMemory(): Promise<string> {
    const memories = memoryService.getMemories();
    if (memories.length === 0) return '';
    return memories.map(m => m.content).join('\n');
}

export async function summarizeAndSave(messages: { role: string; content: string }[]) {
    const text = messages.map(m => `${m.role}: ${m.content}`).join('\n');
    return memoryService.extractMemoriesFromText(text);
}
