# UX improvement cycle 2: Finance and shared shell

## Evidence and scope

The preceding isolated authenticated audit (2026-12-30 09:23 UTC, deployment `847ce849052e20e61a027258ccb8ff3f2df50cb4`) passed 176/176 route checks, 172 design observations and 2/2 Chief of Staff interactions at mobile and desktop widths. This is **baseline evidence only**, not a test of this candidate. The inventory has 117 page patterns: 87 static authenticated, 11 record-specific and 19 alternate/guest/auth states. Record-specific and alternate states need suitable synthetic fixtures before full coverage can be claimed.

The baseline identified Finance navigation/control density, cramped layouts, lengthy content and nested scroll areas. Resume's unnamed inputs were the high-severity accessibility signal. Sales queue work is tracked independently in PR #83.

## Candidate changes

- Shared shell: remove inadvertent horizontal scroll container and reduce redundant outer header spacing.
- Finance and Markets navigation: keep primary destinations visible on all widths, reveal secondary destinations via a labelled More disclosure; active secondary route remains identifiable.
- Finance overview: secondary transaction totals are available in a disclosure; forms and recent activity use natural page scroll.
- Accounts: prioritize net worth and spendable money, expose the liquidity breakdown on demand, make bank/manual actions usable, use document scrolling, add accessible month/breakdown controls and a mobile account-detail jump.
- Transactions: compact responsive period controls, prominent add/bulk actions, account-first bank-statement import disclosure and natural bulk-form scrolling.
- Financial plan: move category edit into the page actions; improve responsive period controls and category dialog.
- Reports: replace control-chip overload with date-range and grouping selects; keep all report ranges, custom dates, transfer option and report data; remove trapped vertical table scrolling.
- Transaction review: eliminate redundant links to destinations already in shared navigation; retain a clear link back to the ledger.
- Bank integrations: keep workflows, summarize sync and categorization guidance, expose implementation details on demand, adapt connected-account actions to small screens.
- Resume: label file upload, job description, template selectors and editing controls.

No new database migration, paid AI requests, financial calculation changes, production account operations, or outbound email sends are required. New component tests assert primary/secondary navigation behavior, selected-page labels, and Markets destinations. Existing route tests remain.

## Release gate

1. All CI tests and lint/build checks pass (existing warning baseline may be documented).
2. Deploy exact candidate head to an isolated QA preview, using only the synthetic QA account and disabled integrations.
3. Run trusted full authenticated route suite at mobile and desktop widths. Compare the design output with the baseline; check Finance and Resume changes and all relevant interactions.
4. Review remaining dynamic/alternate fixture coverage explicitly. Do not claim it was tested unless evidence exists.
5. Only then merge the reviewed SHA and verify production deployment/public login without production-data mutation.

Candidate verification and production release are pending; no test or deployment success is asserted here.
