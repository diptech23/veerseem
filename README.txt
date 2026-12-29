VEERSEEM BHMS STUDY HUB

Upload all HTML pages, style.css, robots.txt, sitemap.xml, and other required assets to the root of a GitHub Pages repository.
GitHub: Settings > Pages > Deploy from a branch > main / (root).
Once your site is live, verify it in Google Search Console and request indexing.
For a custom domain, configure it in GitHub Pages and your DNS provider.
Online accounts use Supabase Auth and Postgres. Run supabase-schema.sql in Supabase SQL Editor, configure the Supabase Site URL and allowed redirect URLs for your deployed site, and keep only the project URL and publishable key in supabase-config.js. Never add a service_role key or other secret to the site.
Create and confirm the owner's account, sign in once, then promote that profile in SQL Editor with:
update public.profiles set role = 'admin' where email = 'owner@example.com';
Replace the example email with the exact owner email. The admin view lists registered visitors and the latest 100 signed-in page visits and doubts, and allows replies and announcement updates. Anonymous page views are not recorded by the site application. The site does not intentionally collect IP addresses; hosting and third-party providers may process connection data under their own policies. Do not request sensitive medical or personal details in doubts.
Without an initialized Supabase project, data remains browser-local and is not an online account. Signed-in cloud users can access their notes and doubts across devices after setup. Back up important material.
Study units and YouTube search links are not verified textbook chapter mappings or vetted lectures. Confirm editions, curriculum, and links before presenting any resource as prescribed or chapter-aligned material.
Before public release, review all medical educational content for accuracy and clinical currency.
See privacy.html for data handling details. Accessibility helpers are present, but no formal WCAG conformance claim is made.
