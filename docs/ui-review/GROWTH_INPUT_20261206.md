# Growth input notebook

## Approved design

Reference: `growth-input-20261206/approved-mock.png`.
The three presentation modes share the existing growth form and record collection.
No schema migration or growth-stage calculation change is included.

## Screen and state map

| Entry or state | Presentation | Existing behavior retained |
| --- | --- | --- |
| Home / record sheet: growth | Observation, simple/detail | Date, targets, observed stage, leaf/tiller values |
| Record sheet: panicle/heading | Panicle, then heading tab if needed | Individual, group and selected-field targets |
| Heading schedule completion | Heading | Source schedule and explicit heading confirmation |
| Panicle schedule completion | Panicle | Source schedule and measured length |
| Observation | Measurement details folded | Stage choice alone never creates a heading date |
| Panicle | Length and historical reference | Existing recorded fields excluded from bulk entry |
| Heading | Field-wide confirmation and memo | Photo is not offered for heading-only new save |
| Existing mixed record edit | Correct entry tab; other values folded | Original photo, measurements, evidence and legacy values preserved |
| Heading confirmation | Shared confirmation sheet | Approve, not-yet and cancel |
| Entry-mode switch | Unsaved discard confirmation | Decline retains inputs and active mode |
| Timeline | Closed by default, filters/latest/comparison inside | Edit/delete actions and filter values |
| Delete from editor | Existing handler exposed by button | Confirmation, failed/no-op preservation, original return route |

## Implementation boundaries

- index.html: existing IDs retained exactly once; input modes, header, folded content and editor delete button.
- growth-input-watercolor.css: scoped notebook presentation and heading confirmation styling.
- growth.js: presentation state, explicit target visibility, safe mode switching and stale photo-read protection. Existing record payload and state persistence APIs reused.
- Bulk target resolution also covers selections that do not exactly match a master group. An explicit field selection clears the prior group/bulk selection.
- service-worker.js: precache the additional stylesheet. Existing watercolor assets are reused.
- verify_record_form_safety.js: isolated listener harness updated for the new presentation reset variables; existing safety assertions retained.
- check_growth_notebook.cjs: disposable browser fixtures; never uses the user's stored browser data.

## Verification and limits

- Main browser checks cover 360/390/412/1280px in Windows Chrome; Pixel 7 configuration is used at 412px, not physical-device verification.
- Independent read-only review covers data meaning, target visibility and 360/390px layouts. Target-switch findings are converted into regression checks.
- Group panicle save, failure/retry, manual-stage semantics, heading approval/cancel, mixed-record edit, delete/cancel, schedule links, arbitrary selected targets and stale image reads are explicit regression cases.
- Common back navigation and service-worker/offline regression checks are separate checks.
- 103 verify scripts passed, including growth evidence, schedule links and record-form cancellation/failure safety.
- Common back audit passed at 360/390/412/1280px. Localhost service-worker update/backup/offline reload and six-tab record invariance passed.
- Independent 360/390px recheck cleared target ambiguity and stale-group restoration findings. It also verified arbitrary selected-field targets, recorded-target exclusion, 44px controls and the single-line edit heading.
- Actual 390px screenshots for observation, panicle, heading, detail, photo/memo, timeline, mixed edit and confirmation are in `growth-input-20261206/actual-*-390.png`. They contain disposable test records, not the user's records.
- Android Chrome and iPhone Safari physical devices, installed-PWA behavior and OS-specific file sharing remain unverified.
- Publication authorized: 2026-12-06 JST. Release: 20261206_ver341; previous release: 20261205_ver340. No saved-data migration.
