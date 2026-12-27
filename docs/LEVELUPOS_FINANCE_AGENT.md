# Weekly personal finance agent
The existing weekly ChatGPT finance task writes aggregated USD reports into public.levelupos_finance_reports (one row per signed-in owner's local report date). No extra worker or API key. The existing LevelUp finance ledger, budget and Plaid connections are unchanged.
- The dashboard API reads only the summary columns through the verified user session, with private/no-store response.
- /finance/agent shows up to 12 dated reports, category comparisons, source limitations and review actions.
- Grants: authenticated SELECT + RLS owner only; anonymous no access; service_role INSERT/UPDATE/SELECT. No public writer and no service credential in UI.
- Report amounts are nullable for unavailable values, with separate actual as-of dates. Partial or stale sources must be disclosed. Use comparable posted spend and avoid duplicating credit card payments/transfers. The reports are estimates of connected/tracked coverage, not live complete bank balances.
- All writes must be restricted to the intended owner and must not include raw transactions, account identifiers, institution or merchant names, credentials, or individual account balances.
- Preserve weekly schedule; same-day retries should not overwrite a better-quality report. Never execute financial actions.
- Run `node --experimental-strip-types scripts/test-finance-agent.mjs` for parser tests.
