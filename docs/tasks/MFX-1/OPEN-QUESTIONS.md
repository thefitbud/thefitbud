# MFX-1 open questions (need Firoz)

These do not block the start-now tasks. Each has a default the agents use unless Firoz answers differently before the task starts. Behaviour or scope only; design calls are in `DECISIONS.md`.

## Q1 · Trainer: Progress inside client details

**What Firoz asked:** "We can add a progress page inside client details page so trainer could see progress on mobiles too."

**Question:** Should MFX-1 add a Progress surface on the trainer's client details page (weight graph, measurements, recent check-ins), read-only, using the existing progress summary API?

**Recommendation:** Yes, but as a **follow-up after this batch** (not a start-now task). Build 8 should ship the bugs first. The follow-up would add a Progress tab or section on `ClientStatusScreen`, reuse the trainee progress summary (graph, measurements, last check-ins), trainer-web client Progress as the behaviour source, first names only, and no new write actions on mobile. It needs a new EAS build of its own if it misses build 8.

**Why it is not a start-now task:** it is a new feature, not a bug on build 7, and it needs a deliberate layout on a screen that is already full. D-MFX1-20.

## Q2 · Trainer: resolve issues in batches on Attention

**What Firoz asked:** "Allowing Trainer to resolve issues in batches (Suggestion)."

**Question:** Should the trainer app gain a "Resolve several" flow on Attention, like trainer web (TWF-2 / TWF2-1 on `BulkPanel`)?

**Recommendation:** Not in this batch. Ship it later, after TWF-2 lands the web pattern, and copy that flow (select several compatible items, one resolve, per-item results). Default: do not start a mobile batch-resolve task in MFX-1.

**Why it is not a start-now task:** Firoz called it a suggestion; web is still mid-redesign; Attention is already in TW-LAT TWL-M1's follow-up (one socket) and should not gain a large UX change in the same build as the bug fixes. D-MFX1-20.

**Answered (26 Dec 2026):** asked for directly by the product manager, so F-MFX1-2 is built. Decisions: [`docs/qa/F-MFX1-2/README.md`](../../qa/F-MFX1-2/README.md).

## Q3 · Check-in photo uploads

**What Firoz asked:** Add-picture buttons inside the check-in flow are not working. The tiles show a stick figure and a check, not a photo.

**Question:** If the API only stores `photo_intent` (noted / not) and has no upload slot for front/side/back on a check-in, should this batch invent a contract and API for real photo uploads?

**Recommendation:** No. D-MFX1-12: if an upload path already exists, wire it; if not, ship an honest "I'll add a photo / Noted" control and leave real uploads as a follow-up that can include an additive contract. Agents stop rather than invent a contract (same rule as TWF-2).

**Default if unanswered:** follow D-MFX1-12 as written.
