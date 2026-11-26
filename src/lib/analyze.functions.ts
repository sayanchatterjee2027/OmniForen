import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { AIResponse } from "./analysis-types";
import { detectAudio, detectVisual, friendlyAIError } from "./ai-detect.server";
import { analyzeWithCustomBackend } from "./custom-backend.server";

const inputSchema = z.object({
  kind: z.enum(["image", "video", "audio"]),
  frames: z
    .array(z.string().startsWith("data:image/").max(1_500_000))
    .max(30)
    .default([]),
  audio: z.string().max(2_500_000).nullable().default(null),
});

export const analyzeWithAI = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<AIResponse> => {
    const notices: string[] = [];
    const visualKind = data.kind === "video" ? "video" : "image";

    // Team's own backend (ResNet-50 + LSTM + AASIST-L) takes priority when configured.
    const customUrl = process.env["CUSTOM_BACKEND_URL"];
    if (customUrl) {
      try {
        return await analyzeWithCustomBackend(customUrl, process.env["CUSTOM_BACKEND_API_KEY"], {
          kind: data.kind,
          frames: data.frames,
          audio: data.audio,
        });
      } catch (e) {
        console.error("Custom backend error", e);
        return { visual: null, audio: null, notice: "The trained detection backend could not complete this scan. Showing on-device checks only." };
      }
    }
    const reviewFrames = data.frames.length > 8
      ? Array.from({ length: 8 }, (_, i) => data.frames[Math.round(i * (data.frames.length - 1) / 7)]!)
      : data.frames;
    const [visual, audio] = await Promise.all([
      reviewFrames.length
        ? detectVisual(reviewFrames, visualKind).catch((e: unknown) => {
            notices.push(friendlyAIError(e));
            return null;
          })
        : Promise.resolve(null),
      data.audio
        ? detectAudio(data.audio).catch((e: unknown) => {
            notices.push(friendlyAIError(e));
            return null;
          })
        : Promise.resolve(null),
    ]);
    return { visual, audio, notice: notices[0] ?? null };
  });
