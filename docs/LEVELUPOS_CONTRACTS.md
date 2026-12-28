# Government Contracting Agent

Read-only research pipeline at /levelupos/contracts; dashboard previews through the existing authenticated endpoint. Scheduled ChatGPT research writes private rows and run summaries through the connected Supabase project; no paid API or autonomous bid submission. Owner RLS, service write access to research columns only, owner review status updates. Stable key by buyer/notice ID, not title. When refreshing use UPDATE excluding review_status/discovered_on; do not replace saved or dismissed rows. 

All federal sources are market intelligence only, regardless of fit or notice type. RFI, sources-sought and presolicitation are not active paid solicitations. State and local notices are candidates requiring independent ethics and eligibility review; no action is bid-ready. Never assume certifications, registration, PE/other license, clearance, staffing, capacity or award values. Recheck deadlines/amendments, distinguish published ceilings from guaranteed revenue, mark coverage incomplete when sources cannot be reached. Use public information only. Agent Context contracting scope is editable, and suggestions require owner review. 

Run `node --experimental-strip-types scripts/test-contract-agent.mjs` on Node >=22.6.
