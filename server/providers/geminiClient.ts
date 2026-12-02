import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { ThinkingTier } from '../types';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'The server has no GEMINI_API_KEY. Add it in Vercel → Project → Settings → Environment Variables, then redeploy.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export function mapThinkingLevel(modelId: string, tier: ThinkingTier): ThinkingLevel | undefined {
  const isGemini4 = modelId.startsWith('gemini-4-');
  const isFlashLite = modelId === 'gemini-3.1-flash-lite';

  if (isFlashLite) {
    if (tier === 'minimal') return ThinkingLevel.MINIMAL;
    if (tier === 'low') return ThinkingLevel.LOW;
    return ThinkingLevel.MEDIUM;
  }

  if (!isGemini4) {
    return undefined;
  }

  switch (tier) {
    case 'minimal':
    case 'low':
      return ThinkingLevel.LOW;
    case 'medium':
      return ThinkingLevel.MEDIUM;
    case 'high':
      return ThinkingLevel.HIGH;
    case 'xhigh':
      if (modelId === 'gemini-4-hydrogen' || modelId === 'gemini-4-neon') {
        return ThinkingLevel.XHIGH;
      }
      return ThinkingLevel.HIGH;
    default:
      return ThinkingLevel.HIGH;
  }
}

export function formatGeminiError(err: unknown, modelId: string): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return 'The AI service rejected the server\'s API key. The site owner needs to check GEMINI_API_KEY.';
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return `"${modelId}" is busy or its quota is used up right now. Tap Retry in a moment, or choose a different model.`;
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('overloaded')) {
    return 'The model is temporarily overloaded. Tap Retry in a moment.';
  }
  if (msg.includes('504') || msg.includes('DEADLINE') || msg.toLowerCase().includes('timeout')) {
    return 'The model took too long to answer. Tap Retry, or lower the thinking level for faster replies.';
  }
  return msg;
}

/** Short conversation title (2-6 words, same language as the user). Returns null on any problem. */
export async function generateChatTitle(userText: string, assistantText: string): Promise<string | null> {
  try {
    const ai = getGeminiClient();
    const prompt =
      'Write a short title (2 to 6 words) for this conversation, in the same language as the user\'s message. ' +
      'No quotes, no ending punctuation. Output only the title.\n\n' +
      `User: ${userText.slice(0, 500)}\nAssistant: ${assistantText.slice(0, 500)}`;
    const call = ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: prompt,
      config: { maxOutputTokens: 40, temperature: 0.3 },
    });
    const r = await Promise.race([call, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]);
    const t = (r.text || '').replace(/["“”*#\n]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.。]+$/, '');
    return t ? t.slice(0, 60) : null;
  } catch {
    return null;
  }
}
