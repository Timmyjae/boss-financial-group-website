import { z } from "zod";
import { contactPage } from "@/content/site";

// Shared by the Contact form (browser) and the server-side save.
export const contactSchema = z.object({
  name: z.string().trim().min(1, "Please enter your full name.").max(100, "Name must be 100 characters or fewer."),
  email: z
    .string()
    .trim()
    .min(1, "Please enter your email address.")
    .email("Please enter a valid email address.")
    .max(255, "Email must be 255 characters or fewer."),
  company: z.string().trim().min(1, "Please enter your company.").max(150, "Company must be 150 characters or fewer."),
  projectType: z.string().refine((value) => contactPage.projectTypes.some((option) => option === value), "Please select a project type."),
  budgetRange: z.string().refine((value) => value === "" || contactPage.budgetRanges.some((option) => option === value), "Please select a valid budget range.").optional(),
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
