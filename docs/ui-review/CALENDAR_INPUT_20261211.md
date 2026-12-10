# Calendar day and schedule notebook UI

## Scope and reference

- Approved mock: `calendar-input-20261211/approved-mock.png`.
- Existing monthly grid, month navigation, display filters and six bottom tabs remain unchanged.
- Selected-day list, shared record sheet, schedule form and fertilizer completion use the current water/growth notebook styling.
- Existing work notebook/calendar watercolor assets are reused. No new illustration family.
- Release target after user approval: `20261211_ver343`; new calendar input CSS is included in the offline app shell.

## State and route coverage

| State | Result |
| --- | --- |
| Selected day, planned/all, field/group/off-field | Existing filters and selection retained; plans and actuals separated |
| Schedule registration | Four frequent presets; remaining presets folded; existing field cards and scope selector retained |
| Schedule editing from calendar or shared sheet | Same full form; exact schedule ID/date and saved target IDs retained |
| Edit archived/missing field targets | Selected targets remain visible and fixed; not replaced with active fields |
| Schedule cancel/close/common Back | Dirty draft requires confirmation; refusal retains values and selection |
| Schedule save failure | Form stays open; input and existing saved records retained |
| Fertilizer completion | Planned rate separate from actual rate; growth context and memo/bag count folded |
| Fertilizer cancel/Back/save failure | Draft retained on refusal/failure; successful save alone completes the plan |
| Panicle/heading/work/water completion | Existing actual input routes retained; stage choice is not heading confirmation |
| Water confirmation-only schedule | Confirmation remains separate from water start/end actuals |
| Shipment and actual-record routes | Existing details/edit routes retained |
| Monthly movement, today, return from input | Existing month/date/filter behavior verified |

## Verification

- Main: fresh isolated desktop Chrome mobile emulation at 360x844 and 390x844, touch enabled; local fixture origin `http://127.0.0.1:4182/index.html`.
- Independent reviewer: read-only code/data/route review, separate fresh-context Playwright reproduction at both widths, then comparison of approved mock and actual screenshots.
- `check_calendar_input_notebook.cjs`: edit, fixed targets, failed save, rejected discard, Back, off-field save, planned10/actual8 fertilizer separation, successful completion.
- `check_calendar_mobile.cjs`: grid labels, planned/all, month/today, complete/back, no display-only data writes.
- `check_calendar_routes_mobile.cjs`: group save/edit/delete/cancel, target filters, shipment detail/back.
- `check_calendar_completion_mobile.cjs`: measured panicle/heading vs manual stage, work, water start/end, reload, deletion cancellation and confirmation-only behavior.
- Screenshots include both top and lower action states; bottom navigation does not cover the add/save/cancel controls.
- Existing verification scripts were updated only where the approved visible title or edit entry changed.

## Preserved data and limitations

- No DB/schema migration, record initialization, deletion of user data, or changes to actual-save calculations.
- Legacy schedules without an explicit crop year remain unset unless the user changes it.
- The existing group-create path still saves one schedule per field sequentially. Cross-field atomic rollback on storage failure is a pre-existing limitation and is not claimed as fixed by this UI task.
- Android Chrome and iPhone Safari physical-device checks are not available. Desktop mobile emulation is not physical-device or Safari certification.
- This task does not change or certify Service Worker updates, offline mode, OS share/download or JSON backup behavior.
