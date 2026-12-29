# VeerSeem BHMS Study Hub

VeerSeem is a static, bilingual study hub hosted on GitHub Pages. Open `index.html` for the subject reader and use `subjects.html`, `syllabus.html`, `resources.html`, `about.html`, and `privacy.html` for the supporting pages.

## Online accounts and data

The site uses Supabase Auth and Postgres for online visitor accounts, private notes and doubts, signed-in page visit records, administrator replies, and the visitor announcement. The Supabase URL and publishable key in `supabase-config.js` are browser-visible settings; never put a `service_role` key or other secret in the site.

To configure a Supabase project:

1. In Supabase, run the complete `supabase-schema.sql` script in **SQL Editor**.
2. Set the Supabase Auth **Site URL** to the deployed site origin. Add the deployed origin (and local development origin, if used) to the allowed redirect URLs. Choose whether email confirmation is required.
3. Keep `supabase-config.js` configured with the project URL and publishable key only. Deploy all site files together.
4. Create an account through the visitor sign-up. Confirm the email if required, then sign in once so its profile is created.
5. Promote only the site owner's confirmed profile to administrator in SQL Editor, replacing the email with the exact owner email:

   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'owner@example.com';
   ```

   The browser cannot grant itself administrator access. The admin view lists registered visitors, the latest 100 signed-in page visits and doubts, and allows replies and announcement updates. Anonymous page views are not recorded by the site application. The site does not intentionally collect IP addresses; hosting and third-party providers may process connection data under their own policies. Do not request sensitive medical or personal details in doubts.

Without a configured and initialized Supabase project, sign-up data stays in that browser and is not an online account. Signed-in cloud users can access their notes and doubts across devices after setup. Back up important material; the browser-based app does not provide account recovery or a managed backup service.

## Study content

Study units in the reader group concepts; they are not verified textbook chapter numbers. Match resources to the exact editions and syllabus prescribed by the college before presenting them as chapter-aligned. YouTube actions open search results, not vetted lecture playlists.

Educational material is for study only. Review medical content against current curriculum and clinical references before publication.

## Accessibility, privacy, and content quality

The site includes keyboard skip links, visible focus indicators, responsive layouts, and reduced-motion styles. These are practical accessibility measures, not a claim of formal WCAG conformance; continue testing with keyboard-only navigation, screen readers, zoom, and contrast tools.

See `privacy.html` for the current browser-storage, Supabase, administrator-access, and external-service behavior. Study content should distinguish historical concepts from current evidence and must not replace clinical guidelines, qualified supervision, or emergency care.
