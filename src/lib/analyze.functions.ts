import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { AIResponse } from "./analysis-types";
import { analyzeWithCustomBackend } from "./custom-backend.server";

const inputSchema = z.object({
  kind: z.enum(["image", "video", "audio"]),
  frames: z.array(z.string().startsWith("data:image/jpeg;base64,").max(1_500_000)).max(30).default([]),
  audio: z.string().max(2_500_000).nullable().default(null),
}).superRefine((data, ctx) => {
  const count = data.kind === "image" ? 1 : data.kind === "video" ? 30 : 0;
  if (data.frames.length !== count || (data.kind === "audio" && !data.audio) || (data.kind === "image" && data.audio !== null)) {
    ctx.addIssue({ code: "custom", message: "Invalid model input for this modality" });
  }
});

export const analyzeWithAI = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<AIResponse> => {
    const customUrl = process.env["CUSTOM_BACKEND_URL"] || (process.env["DEEPSENTRY_INTERNAL_URL"] ? new URL("/analyze/sampled", process.env["DEEPSENTRY_INTERNAL_URL"]).href : undefined);
    if (!customUrl) {
      return { visual: null, audio: null, notice: "The trained detection backend is not configured. No model verdict is available." };
    }
    try {
      return await analyzeWithCustomBackend(customUrl, process.env["CUSTOM_BACKEND_API_KEY"], data);
    } catch (error) {
      console.error("Trained backend error", error);
      return { visual: null, audio: null, notice: "The trained detection backend could not complete this scan. No model verdict is available." };
    }
  });


const compatibilityReply = z.object({
  duration: z.number().positive().max(60),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  frames: z.array(z.object({ t: z.number().nonnegative(), image: z.string().startsWith("data:image/png;base64,") })).length(30),
  audio: z.string().nullable(),
  audioSampleRate: z.number().positive().nullable(),
});

export const decodeVideoOnServer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ video: z.string().max(2796204) }).parse(data))
  .handler(async ({ data }) => {
    const base = process.env["DEEPSENTRY_INTERNAL_URL"] || process.env["CUSTOM_BACKEND_URL"];
    if (!base) throw new Error("Compatibility decoder is not configured.");
    const res = await fetch(new URL("/analyze/decode-video", base), {
      method: "POST", headers: { "content-type": "application/json",
        ...(process.env["CUSTOM_BACKEND_API_KEY"] ? { authorization: `Bearer ${process.env["CUSTOM_BACKEND_API_KEY"]}` } : {}) },
      body: JSON.stringify(data), signal: AbortSignal.timeout(90000), redirect: "manual",
    });
    if (!res.ok) throw new Error("Compatibility decoding failed. Try H.264 MP4; fallback supports files up to 2 MiB and 60 seconds within the evidence transfer limit.");
    return compatibilityReply.parse(await res.json());
  });
