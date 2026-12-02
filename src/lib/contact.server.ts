import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ContactInput } from "./contact-schema";

export type NotificationStatus = "sent" | "failed" | "not_configured";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

/** Publishable-key client only: visitors' rights (insert + one-time status update). No admin key is used. */
function publicClient() {
  const url = env("SUPABASE_URL") ?? env("VITE_SUPABASE_URL");
  const key = env("SUPABASE_PUBLISHABLE_KEY") ?? env("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) throw new Error("Lovable Cloud address or public key is not configured");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export function notificationContent(input: ContactInput) {
  const budget = input.budgetRange || "Not provided";
  const html = `<h2>New website enquiry</h2>
<p><strong>Name:</strong> ${esc(input.name)}</p>
<p><strong>Email:</strong> ${esc(input.email)}</p>
<p><strong>Company:</strong> ${esc(input.company)}</p>
<p><strong>Project type:</strong> ${esc(input.projectType)}</p>
<p><strong>Budget range:</strong> ${esc(budget)}</p>
<p><strong>Message:</strong></p><p style="white-space:pre-wrap">${esc(input.message)}</p>`;
  const text = `New website enquiry\n\nName: ${input.name}\nEmail: ${input.email}\nCompany: ${input.company}\nProject type: ${input.projectType}\nBudget range: ${budget}\n\nMessage:\n${input.message}`;
  return { subject: `Website enquiry: ${input.projectType}`, html, text };
}

export async function sendNotification(input: ContactInput, timeoutMs = 10_000): Promise<NotificationStatus> {
  const apiKey = env("RESEND_API_KEY");
  const to = env("NOTIFY_TO_EMAIL");
  const from = env("NOTIFY_FROM_EMAIL") ?? "BOSS Website <onboarding@resend.dev>";
  if (!apiKey || !to) return "not_configured";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: to.split(",").map((s) => s.trim()).filter(Boolean),
        reply_to: input.email,
        ...notificationContent(input),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.error(`Resend failed [${res.status}]: ${await res.text()}`);
      return "failed";
    }
    return "sent";
  } catch (err) {
    console.error("Resend request error", err);
    return "failed";
  }
}

/** 1. save (only failure the visitor sees) → 2. try email → 3. record result. */
export async function saveEnquiry(input: ContactInput): Promise<{ saved: boolean; notification?: NotificationStatus }> {
  let db;
  try {
    db = publicClient();
  } catch (err) {
    console.error(err);
    return { saved: false };
  }
  const id = crypto.randomUUID();
  const token = crypto.randomUUID();
  const { error } = await db.from("contact_submissions").insert({
    id,
    notify_token: token,
    full_name: input.name,
    email: input.email,
    company: input.company,
    project_type: input.projectType,
    budget_range: input.budgetRange || null,
    message: input.message,
  });
  if (error) {
    console.error("Saving enquiry failed", error.message);
    return { saved: false };
  }
  const notification = await sendNotification(input);
  const { error: markError } = await db.rpc("mark_contact_notification", { _id: id, _token: token, _status: notification });
  if (markError) console.error("Recording notification status failed (enquiry stays pending)", markError.message);
  return { saved: true, notification };
}
