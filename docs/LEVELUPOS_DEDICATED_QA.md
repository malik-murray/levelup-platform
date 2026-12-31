# Dedicated workstream QA
The original Level Up QA workflow, qa-preview and qa-production remain available unchanged. Dedicated workstream QA is a separate trusted-main manual workflow, with fixed environment names and isolated concurrency groups. No paid AI calls. The runner uses the existing read-only request guard and exact deployment SHA verification, with no screenshots or private payloads retained.
 
| Scope | GitHub environment |
|---|---|
| Chief / Development Work Registry | qa-registry |
| Sales email review | qa-sales-review |
| Sales queue replenishment | qa-sales-refill |
| App-wide design and UX | qa-ux |
| Finance | qa-finance |
| Fitness | qa-fitness |
 
For each environment, restrict deployments to main only before adding any secrets. Configure the five variables and four secrets described in LEVELUPOS_AUTOMATED_QA.md independently; never change the original qa-preview configuration. Each target must have its own branch-specific Vercel preview, exact reviewed deployment URL, synthetic-only QA owner identity, and isolated fixture names. The same already-isolated non-production Supabase free project may be reused with distinct owner-scoped test accounts and no provider credentials. No shared fixture mutation or production access. If a dedicated preview or secret is missing, fail closed and do not dispatch. Retain Vercel deployment protection; use only an authorized preview bypass credential in an encrypted environment secret. Never copy non-revealable secret values out of another environment or weaken deployment restrictions.
 
Select the candidate's environment on Dedicated workstream QA, main only, exact 40-character SHA. For non-registry work use registry_state=none. For registry use empty before seeding, then populated-stale after seeding only synthetic owner rows (title QA registry synthetic stale work, stale lease qa:registry-fixture); do not touch another owner's fixtures. The runner checks both Chief and Development at each of 390x844 and 1440x900, including explicit empty/stale rendering, data availability, approval disclaimer, link and overflow. Failure is recorded rather than inferred from CI. The fixed assertion tests cover refusal on error, mismatch and overflow; a real server-side error fixture requires a separately isolated test setup, not revoking permissions on the shared QA database.
 
Each successful run must contain both sanitized reports, exact SHA, complete=true, zero failure, 54/30 legacy coverage and full static coverage, with four registry checks per state when applicable. Recheck actual feature-specific behavior independently. The QA workflow never merges, deploys, writes, approves or sends. Do not use synthetic tests as live evidence. Record run URLs, tested candidates, fixture state, and caveats before releasing. Existing agent schedules remain unchanged.
