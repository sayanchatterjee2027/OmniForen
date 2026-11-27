import { createFileRoute } from "@tanstack/react-router";
import { activitySchema, analyticsEnabled, recordActivity, sameOrigin } from "@/lib/admin-activity.server";

export const Route = createFileRoute("/api/activity")({
  server: { handlers: { POST: async ({ request }) => {
    if (!sameOrigin(request)) return new Response(null, { status: 403 });
    if (!analyticsEnabled() || request.headers.get("dnt") === "1" || request.headers.get("sec-gpc") === "1") return new Response(null, { status: 204 });
    if (Number(request.headers.get("content-length") || "0") > 1024) return new Response(null, { status: 413 });
    try {
      const body = await request.text();
      if (body.length > 1024) return new Response(null, { status: 413 });
      const data = activitySchema.parse(JSON.parse(body));
      await recordActivity(data, request);
      return new Response(null, { status: 204 });
    } catch { return new Response(null, { status: 400 }); }
  } } },
});
