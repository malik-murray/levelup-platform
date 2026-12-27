# Opportunities review workspace
Open **LevelUpOS → Opportunities** while signed in. The demo data is fictional, and demo drafts cannot be approved.

1. Review each category and check the items you want. Selections carry across categories.
2. Choose **Prepare selected drafts**. This opens editable starter text; it does not call an AI API or operate an application portal.
3. Edit the draft and fill the intended destination, channel and attachment names. Once placeholders are resolved, approval marks this version ready for handoff only. Editing any of those fields resets approval.
4. Download the review copy if you want to keep it. The page does not persist or transmit report or draft contents; draft state is lost on refresh or navigation. Do not enter sensitive identifiers or documents.

## Report import
The daily Dot automation is not connected. The import panel includes a complete sample. For an external report, paste an object with an `items` array (at most 50 entries). Each item needs a unique `id`, `category` (`benefits`, `automation`, `hardware`, `education`, `other`, or `prospects`), numeric `rank` (1 is highest), `title`, `fit`, `outlook`, `reason`, `blocker`, and an HTTPS `source` link. Optional strings: `recipient`, `channel`, `deadline`. Set `demo: true` for test reports.

Live report sync would need a private ingestion path and durable, user-isolated storage; do not put real report contents or drafts in a public repository. No sending or submission integration is included.
