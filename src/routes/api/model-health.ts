import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/model-health")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const external = process.env["CUSTOM_BACKEND_URL"];
        const internal = process.env["DEEPSENTRY_INTERNAL_URL"];
        if (!external && !internal) return Response.json({ status: "not_configured" }, { status: 503 });
        try {
          const url = new URL("/health", external || internal);
          const key = process.env["CUSTOM_BACKEND_API_KEY"];
          const response = await fetch(url, {
            headers: key ? { authorization: `Bearer ${key}` } : {},
            signal: AbortSignal.timeout(20_000),
            redirect: "error",
          });
          const data = await response.json();
          const ok = response.ok && data.checkpoints_present === true;
          // Preview-only fixed diagnostics. No arbitrary media or secrets are
          // returned, and the detector's single inference slot limits concurrency.
          const check = new URL(request.url).searchParams.get("check");
          if (check && ["image", "video", "audio"].includes(check)) {
            if (process.env["VERCEL_ENV"] !== "preview" || !internal || !key || !ok) {
              return Response.json({ status: "diagnostic_unavailable" }, { status: 503 });
            }
            const fixtureResponse = await fetch(new URL("/internal/diagnostic-fixture", internal), {
              headers: { authorization: `Bearer ${key}` }, redirect: "error",
              signal: AbortSignal.timeout(10_000),
            });
            if (!fixtureResponse.ok) return Response.json({ status: "fixture_failed", backend_status: fixtureResponse.status }, { status: 502 });
            const fixture = await fixtureResponse.json();
            const frames = check === "audio" ? [] : Array(check === "video" ? 30 : 1).fill(fixture.frame);
            const inference = await fetch(new URL("/analyze/sampled", internal), {
              method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
              body: JSON.stringify({ kind: check, frames, audio: check === "image" ? null : fixture.audio }),
              redirect: "error", signal: AbortSignal.timeout(120_000),
            });
            if (!inference.ok) return Response.json({ status: "inference_failed", backend_status: inference.status }, { status: 502 });
            const result = await inference.json();
            const valid = (score: any) => score && typeof score.fake === "number" && typeof score.real === "number" && Math.abs(score.fake + score.real - 1) < 0.00001 && score.label === (score.fake >= 0.5 ? "DEEPFAKE" : "REAL");
            const passed = (check === "audio" || valid(result.visual)) && (check === "image" || valid(result.audio)) && !("final" in result) && (check === "audio" || typeof result.gradcam === "string");
            return Response.json({ status: passed ? "passed" : "invalid_model_reply", kind: check, visual: result.visual, audio: result.audio, gradcam_present: typeof result.gradcam === "string" }, { status: passed ? 200 : 502, headers: { "Cache-Control": "no-store" } });
          }
          return Response.json({ status: ok ? "ready" : "unavailable", checkpoints_present: data.checkpoints_present === true }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
        } catch {
          return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});
