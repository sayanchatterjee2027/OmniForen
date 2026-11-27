import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { adminLogin, adminStats, sameOrigin } from "@/lib/admin-activity.server";
const login = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(256) }).strict();
const reply = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
export const Route = createFileRoute("/api/admin-stats")({
  server: { handlers: {
    POST: async ({ request }) => {
      if (!sameOrigin(request)) return reply({ error: "Access denied." }, 403);
      if (Number(request.headers.get("content-length") || "0") > 2048) return reply({ error: "Invalid request." }, 413);
      try {
        const raw = await request.text();
        if (raw.length > 2048) return reply({ error: "Invalid request." }, 413);
        const parsed = login.safeParse(JSON.parse(raw));
        if (!parsed.success) return reply({ error: "Invalid credentials." }, 400);
        const result = await adminLogin(parsed.data.email, parsed.data.password);
        return reply(result.body, result.status);
      } catch { return reply({ error: "Sign-in unavailable." }, 503); }
    },
    GET: async ({ request }) => {
      const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1] || "";
      if (!token) return reply({ error: "Sign in first." }, 401);
      const days = Number(new URL(request.url).searchParams.get("days") || 7);
      try {
        const result = await adminStats(token, [1,7,30].includes(days) ? days : 7);
        return reply(result.body, result.status);
      } catch { return reply({ error: "Dashboard unavailable." }, 503); }
    },
  } },
});
