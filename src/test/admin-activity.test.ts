import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalysisResult } from "@/lib/analysis-types";
import { scanActivity } from "@/lib/activity";
import { activitySchema, adminStats, adminLogin, analyticsEnabled, sameOrigin } from "@/lib/admin-activity.server";

const result = (v:number, a:number) => ({
  file: { kind:"video", name:"private.mp4", sha256:"private-hash" },
  visual:{fake:v},audio:{fake:a},processingMs:2345,
}) as AnalysisResult;

afterEach(()=>vi.unstubAllEnvs());
describe("admin analytics privacy and access", ()=>{
  it.each([[5,5,"real","authentic","agreement"],[95,90,"fake","audiovisual","agreement"],[5,95,"fake","audio","disagreement"],[95,5,"fake","visual","disagreement"]] as const)("records only categorical metadata for %s and %s",(v,a,verdict,manipulation,agreement)=>{
    expect(scanActivity(result(v,a))).toEqual({event:"scan",media:"video",verdict,manipulation,agreement,processing_ms:2345});
  });
  it("rejects payloads containing arbitrary personal or media fields",()=>{
    expect(activitySchema.safeParse({...scanActivity(result(5,95)),fileName:"private.mp4"}).success).toBe(false);
    expect(activitySchema.safeParse({event:"page_view",source:"direct",sessionStart:true,ip:"192.0.2.1"}).success).toBe(false);
  });
  it("requires a same-origin browser request for writes",()=>{
    expect(sameOrigin(new Request("https://example.test/api/activity",{headers:{origin:"https://example.test"}}))).toBe(true);
    expect(sameOrigin(new Request("https://example.test/api/activity",{headers:{origin:"https://other.test"}}))).toBe(false);
    expect(sameOrigin(new Request("https://example.test/api/activity"))).toBe(false);
  });
  it("fails closed without configuration",async()=>{
    vi.stubEnv("SUPABASE_URL","");
    vi.stubEnv("DEEPSENTRY_ANALYTICS_ENABLED","true");
    expect(analyticsEnabled()).toBe(false);
    expect((await adminLogin("admin@example.test","test")).status).toBe(503);
    expect((await adminStats("test",7)).status).toBe(503);
  });
});
