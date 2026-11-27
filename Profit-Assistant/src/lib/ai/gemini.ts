import "server-only";
import {
  GoogleGenAI,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from "@google/genai";
import { getServerEnv, requireEnv } from "@/lib/env";
import { AiUnavailableError } from "@/lib/errors";
import { isTransientAiError, withRetry } from "./retry";

let client: GoogleGenAI | undefined;

/** Một client Gemini dùng chung cho mọi agent. */
export function getGemini(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: requireEnv("GEMINI_API_KEY") });
  return client;
}

export function getGeminiModel(): string {
  return requireEnv("GEMINI_MODEL");
}

/**
 * Ngân sách thời gian: tối đa 4 lần gọi × 12 giây + thời gian chờ giữa các lần,
 * vẫn dưới giới hạn 60 giây của route.
 */
const REQUEST_TIMEOUT_MS = 12_000;
const PRIMARY_RETRY = { attempts: 2, baseDelayMs: 800 };
const FALLBACK_RETRY = { attempts: 2, baseDelayMs: 800 };

/**
 * Gọi Gemini, tự thử lại khi model quá tải (503), bị giới hạn lượt (429) hoặc quá thời gian.
 * Hết lượt thử thì chuyển sang GEMINI_FALLBACK_MODEL (nếu có), rồi mới báo AiUnavailableError.
 * Lỗi khác (sai tham số, sai key, model không tồn tại) được ném ra ngay.
 */
export async function generateContent(
  params: Omit<GenerateContentParameters, "model">,
): Promise<GenerateContentResponse> {
  const primary = getGeminiModel();
  const fallback = getServerEnv().GEMINI_FALLBACK_MODEL;
  const call = (model: string) => () =>
    getGemini().models.generateContent({
      ...params,
      model,
      config: {
        ...params.config,
        httpOptions: { ...params.config?.httpOptions, timeout: REQUEST_TIMEOUT_MS },
      },
    });

  try {
    return await withRetry(call(primary), PRIMARY_RETRY);
  } catch (primaryError) {
    if (!isTransientAiError(primaryError)) throw primaryError;
    if (!fallback || fallback === primary) throw new AiUnavailableError(primaryError);
    try {
      return await withRetry(call(fallback), FALLBACK_RETRY);
    } catch (fallbackError) {
      if (!isTransientAiError(fallbackError)) throw fallbackError;
      throw new AiUnavailableError(fallbackError);
    }
  }
}
