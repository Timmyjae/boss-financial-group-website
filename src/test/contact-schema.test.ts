import { afterEach, describe, it, expect, vi } from "vitest";
import { contactSchema, contactRequestSchema } from "@/lib/contact-schema";
import { notificationContent, saveEnquiry, sendNotification } from "@/lib/contact.server";

const ok = { name: "Jane Doe", email: "jane@example.com", company: "Example Company", projectType: "CRM Implementation", budgetRange: "", message: "Hello" };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("contact form rules", () => {
  it("requires name", () => expect(contactSchema.safeParse({ ...ok, name: " " }).success).toBe(false));
  it("requires a valid email", () => expect(contactSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false));
  it("requires company", () => expect(contactSchema.safeParse({ ...ok, company: " " }).success).toBe(false));
  it("limits company to 150 characters", () => expect(contactSchema.safeParse({ ...ok, company: "a".repeat(151) }).success).toBe(false));
  it("requires project type", () => expect(contactSchema.safeParse({ ...ok, projectType: "" }).success).toBe(false));
  it.each(["CRM Implementation", "AI & Workflow Automation", "monday.com Development", "Airtable Systems", "AI Content Creation", "Digital Operations", "Other"])("accepts requested project type %s", (projectType) => expect(contactRequestSchema.parse({ ...ok, projectType }).projectType).toBe(projectType));
  it("rejects unknown project types on the server", () => expect(contactRequestSchema.safeParse({ ...ok, projectType: "Unknown" }).success).toBe(false));
  it("accepts an unanswered budget", () => expect(contactSchema.parse(ok).budgetRange).toBe(""));
  it("accepts an omitted budget", () => { const { budgetRange, ...withoutBudget } = ok; expect(contactRequestSchema.safeParse(withoutBudget).success).toBe(true); });
  it.each(["Under $5,000", "$5,000–$10,000", "$10,000–$25,000", "$25,000–$50,000", "$50,000+"])("accepts budget %s", (budgetRange) => expect(contactRequestSchema.parse({ ...ok, budgetRange }).budgetRange).toBe(budgetRange));
  it("rejects invalid budget ranges", () => expect(contactRequestSchema.safeParse({ ...ok, budgetRange: "Unknown" }).success).toBe(false));
  it("requires a message", () => expect(contactSchema.safeParse({ ...ok, message: "" }).success).toBe(false));
  it("does not forward the retired subject", () => expect(contactRequestSchema.parse({ ...ok, subject: "old" })).not.toHaveProperty("subject"));
});

describe("email notification", () => {
  it("includes all six values in plain text and escaped HTML", () => {
    const input = { ...ok, company: "A&B <Company>", projectType: "AI & Workflow Automation", budgetRange: "$10,000–$25,000", message: "<script>test</script>" };
    const content = notificationContent(input);
    for (const value of Object.values(input)) expect(content.text).toContain(value);
    expect(content.html).toContain("A&amp;B &lt;Company&gt;");
    expect(content.html).toContain("AI &amp; Workflow Automation");
    expect(content.html).toContain("$10,000–$25,000");
    expect(content.html).toContain(input.name);
    expect(content.html).toContain(input.email);
    expect(content.html).toContain("&lt;script&gt;test&lt;/script&gt;");
    expect(content.subject).toBe("Website enquiry: AI & Workflow Automation");
  });
  it("marks an unanswered budget as not provided", () => expect(notificationContent(ok).text).toContain("Budget range: Not provided"));
  it("records not_configured when the email key is missing", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await sendNotification(ok)).toBe("not_configured");
  });
  it("sends the six-field payload and reply address", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key"); vi.stubEnv("NOTIFY_TO_EMAIL", "owner@example.com");
    const mock = vi.fn(async () => new Response('{"id":"test"}', { status: 200 }));
    vi.stubGlobal("fetch", mock);
    expect(await sendNotification(ok)).toBe("sent");
    const call = mock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit] | undefined;
    expect(call).toBeDefined();
    if (!call) throw new Error("Email request missing");
    const payload = JSON.parse(String(call[1].body));
    expect(payload).toMatchObject({ ...notificationContent(ok), reply_to: "jane@example.com", to: ["owner@example.com"] });
  });
});

describe("save before email", () => {
  it.each(["failed", "not_configured"] as const)("keeps the enquiry saved when notification is %s", async (notification) => {
    vi.stubEnv("SUPABASE_URL", "https://example.invalid"); vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubEnv("RESEND_API_KEY", notification === "failed" ? "test-key" : ""); vi.stubEnv("NOTIFY_TO_EMAIL", "owner@example.com");
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
      if (String(url).includes("api.resend.com")) return new Response("rejected", { status: 401 });
      if (String(url).includes("rpc/")) return new Response("true", { headers: { "Content-Type": "application/json" } });
      return new Response(null, { status: 201 });
    });
    expect(await saveEnquiry(ok)).toEqual({ saved: true, notification });
    expect(calls[0]?.body).toMatchObject({ full_name: ok.name, email: ok.email, company: ok.company, project_type: ok.projectType, budget_range: null, message: ok.message });
    expect(calls[0]?.body).not.toHaveProperty("subject");
    expect(calls.at(-1)?.body["_status"]).toBe(notification);
    expect(calls[0]?.url).toContain("contact_submissions");
  });
});
