import { describe, it, expect } from "vitest";
import { contactSchema } from "@/lib/contact-schema";

const ok = { name: "Jane Doe", email: "jane@example.com", subject: "", message: "Hello" };
describe("contact form rules", () => {
  it("accepts a valid enquiry with no subject", () => expect(contactSchema.safeParse(ok).success).toBe(true));
  it("requires full name", () => expect(contactSchema.safeParse({ ...ok, name: " " }).success).toBe(false));
  it("requires a valid email", () => expect(contactSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false));
  it("requires a message", () => expect(contactSchema.safeParse({ ...ok, message: "" }).success).toBe(false));
});

import { sendNotification } from "@/lib/contact.server";
describe("email notification", () => {
  it("is recorded as not_configured when the email key is missing", async () => {
    delete process.env["RESEND_API_KEY"];
    expect(await sendNotification(ok)).toBe("not_configured");
  });
  it("is recorded as failed when the email service rejects it", async () => {
    process.env["RESEND_API_KEY"] = "re_invalid";
    process.env["NOTIFY_TO_EMAIL"] = "owner@example.com";
    const orig = globalThis.fetch;
    globalThis.fetch = (async () => new Response("bad key", { status: 401 })) as typeof fetch;
    try { expect(await sendNotification(ok)).toBe("failed"); } finally { globalThis.fetch = orig; delete process.env["RESEND_API_KEY"]; }
  });
});
