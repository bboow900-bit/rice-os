# Annual reflection and closure integration

Approved reference: approved-mock.png. Existing watercolor art is reused.

Entry: Annual review -> This year's reflection / next-year carryover.
Modes: field, variety, global. Sources remain field season notes/carryover,
harvest work observations, saved variety plans and global next-season ideas.
Viewing is derived and read-only; no source records are merged or migrated.

Normal closure entry uses the existing four-step wizard. Direct duplicate close
controls are removed; reopen/reclose, backups and selective settings carryover remain.
Wizard step 3 links to existing notes and retains its note/step during excursions.
Source excursions restore reflection mode and selection on Back.

Checks: isolated desktop Chrome mobile emulation at 360/390px, real-schema fixtures.
Source filtering/year isolation, source/Back, wizard note/step retention and zero
storage writes on viewing passed. All verify scripts passed.
Existing mobile closure regression additionally covers close/cancel/reclose/backup.
Physical Android/iPhone and Safari are unverified.

Release target: 20261215_ver349. Simulated update from ver348 preserves the
exact pre-update backup and registered records; new stylesheet is precached.

## Follow-up review (local, after ver349)

Use the same watercolor headers, Mincho section titles, Gothic controls, and
thin dividers in review lists, record details, notes and closing steps.
The common back control returns one level; the explicit return to the closing
wizard is a separate shortcut. Keep the field memo and next-year settings
copy actions separate. No record migration or change to crop calculations.

| Route exercised | Expected result | Check |
| --- | --- | --- |
| Field year / materials / comparison | Same header geometry, per-view year, no dead menu | annual_reflection_primary, annual_hub_mobile |
| Materials group / record / field switch / back | Group, context and position restored | annual_reflection_primary, independent touch review |
| Field / record categories / record / back | Field, category and year retained; only one back arrow | annual_history_categories, annual_reflection_primary |
| Field / water record / long press / edit / cancel | Existing irrigation screen; no writes | touch review |
| Field / notes and carryover | Filter while editing, refuse discard, add, edit, cancel and reload | annual_reflection_hub, harvest_followup_mobile, touch review |
| Field / materials and herbicide results | Scope, tabs, editor, save, delete and guard behavior | material_review_mobile |
| Comparison / water / switch fields / detail / back | Both years and selected filter remain; correct period title | annual_reflection_hub, annual_work_timing_mobile, independent touch review |
| Reflection / field, variety, global / original record | Correct target and return scope; global ideas use one editor | annual_reflection_hub |
| Close / step 3 / notes or comparison / back | No skipped step or lost draft; cancel does not write | annual_reflection_hub |
| Close 2025 / performance 2026 / field or evidence / back | Browse 2026, then resume 2025 and its draft | annual_reflection_hub |
| Closing / save, failure, reopen, settings carryover | Preserve failure state and check year boundaries | crop_year_closure_mobile, year_end_workflow_mobile |
| Harvest recap / details / return | Operator review, yield, thermal snapshot and cancellations | harvest_reflection_primary, harvest_followup_mobile |
| Harvest ledger / milling or shipment / edit / cancel / back | Direct return, calendar year when different, quantities preserved | harvest_ledger_mobile, independent touch review |

Check names above correspond to tools/check_<name>.cjs. Isolated Windows
Chrome browser contexts at 360 and 390 CSS px; selected routes also at
1280 px. Touch checks used Pixel 5 (360x800) and iPhone 13 (390x844)
profiles in Chrome, not Safari. No physical device, OS gestures, installed
PWA, update or offline checks in this pass. No release performed.
