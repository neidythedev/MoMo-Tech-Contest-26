import "server-only";
import { GoogleGenAI } from "@google/genai";
import { requireEnv } from "@/lib/env";

let client: GoogleGenAI | undefined;

/** Một client Gemini dùng chung cho mọi agent. */
export function getGemini(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: requireEnv("GEMINI_API_KEY") });
  return client;
}

export function getGeminiModel(): string {
  return requireEnv("GEMINI_MODEL");
}
