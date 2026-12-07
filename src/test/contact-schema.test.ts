import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { contactSchema, contactRequestSchema } from "@/lib/contact-schema";
import { notificationContent, saveEnquiry, sendNotification } from "@/lib/contact.server";

const ok = { name: "Jane Doe", email: "jane@example.com", subject: "Planning advice", message: "Hello" };
beforeEach(() => { vi.stubEnv("NETLIFY", "true"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("contact form rules", () => {
  it("requires full name", () => expect(contactSchema.safeParse({ ...ok, name: " " }).success).toBe(false));
  it("requires a valid email address", () => expect(contactSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false));
  it("accepts an empty subject", () => expect(contactSchema.parse({ ...ok, subject: "" }).subject).toBe(""));
  it("accepts an omitted subject", () => { const { subject, ...withoutSubject } = ok; expect(contactRequestSchema.safeParse(withoutSubject).success).toBe(true); });
  it("limits subject to 150 characters", () => expect(contactSchema.safeParse({ ...ok, subject: "a".repeat(151) }).success).toBe(false));
  it("requires a message", () => expect(contactSchema.safeParse({ ...ok, message: "" }).success).toBe(false));
  it("does not forward removed fields", () => {
    const parsed = contactRequestSchema.parse({ ...ok, company: "Example", projectType: "Other", budgetRange: "$50,000+" });
    expect(parsed).not.toHaveProperty("company");
    expect(parsed).not.toHaveProperty("projectType");
    expect(parsed).not.toHaveProperty("budgetRange");
  });
});

describe("email notification", () => {
  it("includes all four values in plain text and escaped HTML", () => {
    const input = { ...ok, name: "A&B <Name>", subject: "R&D <Planning>", message: "<script>test</script>" };
    const content = notificationContent(input);
    for (const value of Object.values(input)) expect(content.text).toContain(value);
    expect(content.html).toContain("A&amp;B &lt;Name&gt;");
    expect(content.html).toContain("R&amp;D &lt;Planning&gt;");
    expect(content.html).toContain(input.email);
    expect(content.html).toContain("&lt;script&gt;test&lt;/script&gt;");
    expect(content.subject).toBe("Website enquiry: R&D <Planning>");
  });
  it("marks an empty subject as no subject", () => {
    const content = notificationContent({ ...ok, subject: "" });
    expect(content.text).toContain("Subject: (no subject)");
    expect(content.subject).toBe("Website enquiry: (no subject)");
  });
  it("records not_configured when the email key is missing", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await sendNotification(ok)).toBe("not_configured");
  });
  it("sends the four-field payload and reply address", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key"); vi.stubEnv("NOTIFY_TO_EMAIL", "owner@example.com");
    const mock = vi.fn(async () => new Response('{"id":"test"}', { status: 200 }));
    vi.stubGlobal("fetch", mock);
    expect(await sendNotification(ok)).toBe("sent");
    const call = mock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit] | undefined;
    expect(call).toBeDefined();
    if (!call) throw new Error("Email request missing");
    const payload = JSON.parse(String(call[1].body));
    expect(payload).toMatchObject({ ...notificationContent(ok), reply_to: "jane@example.com", to: ["owner@example.com"] });
    expect(String(call[0])).toBe("https://api.resend.com/emails");
    expect(new Headers(call[1].headers).has("X-Connection-Api-Key")).toBe(false);
  });
  it("routes preview through the connector with the confirmed recipient and a per-enquiry idempotency key", async () => {
    vi.stubEnv("NETLIFY", "false");
    vi.stubEnv("NETLIFY_DEPLOYMENT", "false");
    vi.stubEnv("RESEND_API_KEY", "test-connection-key");
    vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
    vi.stubEnv("NOTIFY_TO_EMAIL", "adedoyinjuwon@gmail.com");
    const mock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response('{"id":"test-message"}'));
    vi.stubGlobal("fetch", mock);
    expect(await sendNotification(ok, 1000, "test-enquiry")).toBe("sent");
    const call = mock.mock.calls[0];
    if (!call) throw new Error("Missing notification request");
    expect(call[0]).toBe("https://connector-gateway.lovable.dev/resend/emails");
    const headers = new Headers(call[1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-gateway-key");
    expect(headers.get("X-Connection-Api-Key")).toBe("test-connection-key");
    expect(headers.get("Idempotency-Key")).toBe("contact-test-enquiry");
    expect(JSON.parse(String(call[1]?.body))).toMatchObject({ to: ["adedoyinjuwon@gmail.com"], from: "BOSS Website <onboarding@resend.dev>" });
  });
  it("never falls back to the direct API when preview gateway credentials are absent", async () => {
    vi.stubEnv("NETLIFY", "false"); vi.stubEnv("NETLIFY_DEPLOYMENT", "false");
    vi.stubEnv("LOVABLE_API_KEY", ""); vi.stubEnv("RESEND_API_KEY", "connection-key"); vi.stubEnv("NOTIFY_TO_EMAIL", "adedoyinjuwon@gmail.com");
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    expect(await sendNotification(ok)).toBe("not_configured");
    expect(mock).not.toHaveBeenCalled();
  });
  it("uses direct Resend on a Netlify build even without NETLIFY at runtime", async () => {
    vi.stubEnv("NETLIFY", ""); vi.stubEnv("NETLIFY_DEPLOYMENT", "true");
    vi.stubEnv("LOVABLE_API_KEY", ""); vi.stubEnv("RESEND_API_KEY", "raw-test-key"); vi.stubEnv("NOTIFY_TO_EMAIL", "adedoyinjuwon@gmail.com");
    const mock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response('{"id":"netlify-test"}'));
    vi.stubGlobal("fetch", mock);
    expect(await sendNotification(ok)).toBe("sent");
    const call = mock.mock.calls[0];
    if (!call) throw new Error("Missing direct notification request");
    expect(call[0]).toBe("https://api.resend.com/emails");
    expect(new Headers(call[1]?.headers).get("Authorization")).toBe("Bearer raw-test-key");
    expect(new Headers(call[1]?.headers).has("X-Connection-Api-Key")).toBe(false);
  });
  it("fails safely on timeout while not logging credentials or provider bodies", async () => {
    vi.stubEnv("RESEND_API_KEY", "private-test-key"); vi.stubEnv("NOTIFY_TO_EMAIL", "adedoyinjuwon@gmail.com");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => { throw new Error("private-test-key"); });
    expect(await sendNotification(ok)).toBe("failed");
    expect(log).toHaveBeenCalledWith("Contact notification request failed");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-test-key");
    log.mockRestore();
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
    expect(await saveEnquiry({ ...ok, subject: "" })).toEqual({ saved: true, notification });
    expect(calls[0]?.body).toMatchObject({ full_name: ok.name, email: ok.email, subject: null, message: ok.message });
    expect(calls[0]?.body).not.toHaveProperty("company");
    expect(calls[0]?.body).not.toHaveProperty("project_type");
    expect(calls[0]?.body).not.toHaveProperty("budget_range");
    expect(calls.some((call) => call.url.includes("api.resend.com"))).toBe(notification === "failed");
    expect(calls.at(-1)?.body["_status"]).toBe(notification);
    expect(calls[0]?.url).toContain("contact_submissions");
  });
});
