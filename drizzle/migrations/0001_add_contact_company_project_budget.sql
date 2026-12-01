ALTER TABLE public.contact_submissions
  ADD COLUMN company text,
  ADD COLUMN project_type text,
  ADD COLUMN budget_range text;
ALTER TABLE public.contact_submissions
  ADD CONSTRAINT contact_submissions_company_check CHECK (company IS NULL OR char_length(btrim(company)) BETWEEN 1 AND 150),
  ADD CONSTRAINT contact_submissions_project_type_check CHECK (project_type IS NULL OR project_type IN ('CRM Implementation', 'AI & Workflow Automation', 'monday.com Development', 'Airtable Systems', 'AI Content Creation', 'Digital Operations', 'Other')),
  ADD CONSTRAINT contact_submissions_budget_range_check CHECK (budget_range IS NULL OR budget_range IN ('Under $5,000', '$5,000–$10,000', '$10,000–$25,000', '$25,000–$50,000', '$50,000+'));
COMMENT ON COLUMN public.contact_submissions.subject IS 'DEPRECATED: no longer collected by the Contact form; retained to preserve historical enquiries.';