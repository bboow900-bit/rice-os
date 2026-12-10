# Water management notebook UI

Implementation began 2026-12-06; resumed and verified 2026-12-11 JST.
Approved mock: `water-input-20261206/approved-mock.png`.
Actual Chrome screenshots: `water-input-20261206/actual-*-390.png`.

## Scope and states

| State | UI and behavior |
| --- | --- |
| Input | Existing individual/group/selected-field targets and record date; focused and active management first |
| Other types | Collapsed inactive types; original start/end and schedule commands retained |
| Daily movement | Flood/drain/wait inside intermittent or saturated parent period; wait prominently displayed |
| Group | Mixed status stated explicitly; individual status fold and representative graph label |
| History list | Year, target and management-type filters retained across input/history tab switching |
| Detail | Read-only period, proportional movement bar, dated intervals and memo |
| Edit | Existing record ID, dates and memo; readonly movement fold; save/cancel/delete |
| Reopen period | Confirmation before clearing an actual end date; decline preserves draft and saved data |
| Delete | Shared recordActions confirmation; verify record removal before leaving editor, including failed saves |
| Legacy | Existing date-review/adoption path retained; source work records not deleted |
| Harvest auto-end | Memo ownership and explicit same-date end override retained |
| Back | Existing origin routing; dirty edit guard and internal detail/list return preserved |

## Boundaries

- No schema, migration, master-setting or forecast changes.
- Existing state persistence APIs and record payloads reused. Legacy adoption now accepts reviewed dates/memo in one mutation. Daily legacy actions use a readonly preview and transient command metadata so adoption links and all changed group records commit in the same batch. The transient key is not stored in saved records.
- Mixed group phase operation now excludes unchanged same-phase fields before date validation. A genuinely invalid changed target still prevents the entire batch from saving.
- Input/history tabs remain above content in all states. Additional CSS is scoped to the irrigation screen.
- New watercolor header is included in the service-worker shell with the new stylesheet.
- Unrelated Drive implementation, personal manuals and unapproved images are not part of this task.

## Verification

- Main: Windows Chrome, disposable contexts, 360/390/412/1280px. 412px uses Pixel 7 emulation, not a physical Android device.
- The notebook fixture fixes the display date to 2026-07-21 and uses isolated sample records. Screenshot dates are not the user's current records.
- `check_water_notebook.cjs`: wait state, bar-day proportions, all views, filter retention, save/delete failure, memo-only preservation, saturated parent end and mixed group operations passed at all four widths.
- `check_water_schedule_mobile.cjs`: dry/irrigation reopen confirmation, start-link preservation, delete cancellation, automatic completion rollback and manually completed schedule preservation passed at 360/390px.
- 104 verify scripts passed. The isolated harvest-override test DOM was updated for the relocated manual-end button and now also checks declined reopen confirmation.
- New atomic legacy tests verify invalid dates, write failure, retry, single-commit notifications, preserved photos/memo, unchanged source work and independent group fields for editor adoption and daily end/phase batches.
- The existing-record merge path used by annual review now shares correctly scoped carryover data instead of referencing an out-of-scope variable. Regression checks preserve the existing ID/photo, merge both source memos without adding a period, and leave everything unchanged after failed writes.
- Legacy-ledger, harvest-closure, common-back and offline tests passed. The legacy-ledger browser test also rejects invalid dates and injects write failure before retrying adoption.
- Android Chrome and iPhone Safari physical devices, installed-PWA and OS-specific sharing remain unverified.
- Independent read-only audit cleared the legacy transaction and existing-record merge issues. Independent image review covered all six states at 360/390px; it is not reported as physical-device or full independent user-path execution.
- Full-page captures place the fixed bottom bar inside the captured content. Additional 360/390px viewport captures (`scrolled-actions-*.png`) verify that scrolling exposes input-end/detail-edit actions. The main browser check verified center-point hit targets and opened the correct editor with a real click.
- Publication authorized on 2026-12-11 JST. Release: 20261211_ver342; previous public release: 20261206_ver341.

## Header art

Asset: `assets/images/water-input/water-notebook.png`.
Generated with the built-in image tool from the approved water UI mock.
Prompt: a small landscape watercolor of young green rice in shallow paddy water, a concrete irrigation inlet gently admitting water, and a small secondary field notebook and pencil; visible brush grain and feathered pigment edges fading into true transparency; readable at 132x108px; no frame, text, glossy water drops, mature golden ears, machines or sun. Match the approved mock's watercolor brushwork.

## Changed files

- `index.html`, `assets/css/water-input-watercolor.css`, `assets/js/screens/irrigation.js`: all water input/list/detail/edit states.
- `assets/js/core/state.js`: atomic legacy adoption/action batches and existing-record carryover merge.
- `service-worker.js`, `assets/images/water-input/water-notebook.png`: offline assets and header art.
- `tools/check_water_notebook.cjs`, `check_water_ledger_mobile.cjs`, `check_water_schedule_mobile.cjs`, `check_harvest_water_mobile.cjs`: current UI paths, failure/cancel, legacy and harvest regression coverage.
- `tools/verify_irrigation_harvest_override.js`, `verify_legacy_water_adoption_atomic.js`: isolated reset/override and transaction contracts.
- This review document and `water-input-20261206/`: approved design and actual screenshots.
