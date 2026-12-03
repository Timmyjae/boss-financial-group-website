<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- All site copy lives in `src/content/site.ts` (leaders in `src/components/site/leaders.ts`); pages import it rather than hard-coding text, so content edits happen in one place.
- Images are bundled from `src/assets/` (not Lovable CDN asset pointers) because the site is deployed on Netlify, where `/__l5e/` asset URLs do not resolve.
- Deployment target is Netlify: `netlify()` plugin and disabled Cloudflare packaging apply only when `process.env.NETLIFY` is set, so the Lovable preview stays unchanged.
- A leader without an approved photo renders an initials monogram; adding `photo`/`photoAlt` in `leaders.ts` is the only change needed later.
- Service detail copy is keyed by the existing service slugs separately from Home summaries; this preserves reviewed Home content while keeping cross-page anchors stable.
- Contact enquiries are saved and status-marked with the publishable key only: insert-only RLS plus the `mark_contact_notification` function gated by a one-time server-generated token. Lovable Cloud's service role key cannot be exported to Netlify, so no admin key is used.
- Contact email uses the Resend connector gateway in Lovable and a separate direct `RESEND_API_KEY` on Netlify; a non-secret build marker selects the deployment so connector credentials never reach the direct API. Missing config or provider failure never undoes the saved enquiry; return a safe notification-failure state without logging raw provider data.
- Contact dropdown choices live in site content and are validated by the shared schema; additive nullable database columns preserve historical enquiries and compatibility with older deployments.
