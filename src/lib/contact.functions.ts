import { createServerFn } from "@tanstack/react-start";
import { contactRequestSchema } from "./contact-schema";
import { saveEnquiry } from "./contact.server";

export const submitContact = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => contactRequestSchema.parse(d))
  .handler(async ({ data }): Promise<{ status: "saved" | "error" }> => {
    const { website, ...input } = data;
    // Spam trap: bots fill the hidden field. Pretend success, store nothing.
    if (website) return { status: "saved" };
    const res = await saveEnquiry(input);
    return { status: res.saved ? "saved" : "error" };
  });
