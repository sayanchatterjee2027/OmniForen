import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/model-health")({
  server: {
    handlers: {
      GET: async () => {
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
          return Response.json({ status: ok ? "ready" : "unavailable", checkpoints_present: data.checkpoints_present === true }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
        } catch {
          return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});
