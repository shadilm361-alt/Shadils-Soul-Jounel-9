import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
const genAI = new GoogleGenerativeAI(apiKey || "");

export type ModelType = 'grammar' | 'autocomplete';

interface ModelStatus {
  loaded: boolean;
  progress: number;
  model?: ModelType;
  error?: string;
}

// Keep this for backward compatibility in App.tsx but it will mostly be idle
let onProgressCallback: ((status: ModelStatus) => void) | null = null;

export const setAiProgressListener = (callback: (status: ModelStatus) => void) => {
  onProgressCallback = callback;
};

// Gemini doesn't need "loading", so we just simulate a "ready" state if anyone asks
const ensureModelReady = async (modelType: ModelType) => {
  if (!apiKey) {
    console.error("Gemini API Key is missing. Please add VITE_GEMINI_API_KEY to .env.local");
    if (onProgressCallback) {
      onProgressCallback({ loaded: false, progress: 0, model: modelType, error: "API Key Missing" });
    }
    throw new Error("API Key Missing");
  }
  
  if (onProgressCallback) {
    onProgressCallback({ loaded: true, progress: 100, model: modelType });
  }
};

export const fixGrammar = async (text: string): Promise<string> => {
  if (!text) return text;
  
  try {
    await ensureModelReady('grammar');
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-8b" });
    
    const prompt = `Fix the grammar and spelling of the following journal entry. Keep the tone personal and original, only correct errors. Respond ONLY with the corrected text:
    
    "${text}"`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text().trim();
  } catch (err) {
    console.error("[Gemini AI] Grammar fix failed:", err);
    return text;
  }
};

export const generateSuggestion = async (text: string): Promise<string> => {
  if (!text) return '';
  
  try {
    await ensureModelReady('autocomplete');
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-8b" });
    
    const prompt = `Given the following journal entry text, provide a short (max 10 words) continuation or completion for the current thought. Respond ONLY with the suggested text:
    
    "${text}"`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    let sug = response.text().trim();
    
    // Clean up any potential markdown or quotes Gemini might add
    sug = sug.replace(/^["']|["']$/g, '');
    
    return sug;
  } catch (err) {
    console.error("[Gemini AI] Suggestion failed:", err);
    return '';
  }
};
