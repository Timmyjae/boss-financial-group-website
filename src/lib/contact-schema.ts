import { z } from "zod";

// Shared by the Contact form (browser) and the server-side save.
export const contactSchema = z.object({
  name: z.string().trim().min(1, "Please enter your full name.").max(100, "Name must be 100 characters or fewer."),
  email: z
    .string()
    .trim()
    .min(1, "Please enter your email address.")
    .email("Please enter a valid email address.")
    .max(255, "Email must be 255 characters or fewer."),
  subject: z.string().trim().max(150, "Subject must be 150 characters or fewer.").optional().or(z.literal("")),
  message: z
    .string()
    .trim()
    .min(1, "Please enter a message.")
    .max(2000, "Message must be 2,000 characters or fewer."),
});

export type ContactInput = z.infer<typeof contactSchema>;

/** What the server accepts: the form fields plus the hidden spam-trap field. */
export const contactRequestSchema = contactSchema.extend({ website: z.string().max(200).optional() });
export type ContactRequest = z.infer<typeof contactRequestSchema>;
