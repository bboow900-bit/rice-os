# Machine maintenance notebook UI

## Reference and scope

- Approved mock: `maintenance-input-20261212/approved-mock.png`.
- User-selected baseline: the approved harvest/shipping notebook UI.
- New header illustration: `assets/images/maintenance-input/maintenance-notebook.png`, matching the approved oil-can/wrench/notebook watercolor.
- Covered states: machine list, detail, machine new/edit, maintenance new/edit, optional custom items, management information, next-due values and memo, retired machine detail and historical editing.
- User-authorized release target: `20261212_ver344`, combined with harvest/shipping UI.

## Preserved contracts

- Machine and maintenance IDs, saved fields, storage schema and historical values are unchanged.
- Current hours remain the maximum of the manual machine baseline and valid recorded maintenance hours. Correcting/deleting maintenance still recomputes the same value.
- Next-due date/hours remain user-entered reference values, not an automatic warning, countdown or prescription.
- No machine deletion feature is introduced. Retiring a machine retains historical records.
- Retired machine details no longer offer new-maintenance buttons; existing historical edit remains available.
- Four prominent category-specific maintenance items appear first; the remaining template and custom items remain under a fold.
- An existing maintenance memo opens for editing. Other optional information is folded without removing any form fields.
- Save, edit, delete, failure retention, discard refusal and common Back follow existing contracts.

## Verification

| Check | Method / outcome |
| --- | --- |
| New UI family | `check_maintenance_notebook.cjs`, fresh isolated desktop Chrome touch/mobile contexts, 360x844 and 390x844 |
| Artwork | `check_machine_heading_art.cjs`, image decode, 138x102px art and real text-area separation, widths 360/390/412/1280 |
| Meter corrections | `check_maintenance_meter_mobile.cjs`, 360/390: correction, manual baseline, failure, delete and reload |
| Data protection | No unintended changes to field work/growth/water/milling/shipping; cancellation is a no-op |
| Optional information | Custom item, next-due and saved memo values retained |
| Retired machine | No new maintenance entry; saved history opens for editing |
| Independent review | Separate read-only reviewer reproduced flows and checked screenshots against mock; no blocking findings |

- `verify_*.js`: 104 scripts passed during this task.
- Main screenshot evidence is in `maintenance-input-20261212/final/`. Header image decode is awaited before capture.
- Test fixtures are isolated at `http://127.0.0.1:4182/index.html`; screenshots are not the user's production records.
- Android Chrome and iPhone Safari physical devices are unavailable. Desktop emulation is not physical-device or Safari certification.
- Version 344 precaches the new styles/art. Desktop Chrome Android emulation passed the simulated 343-to-344 update, exact backup and offline reload, including nonempty machine/maintenance/harvest/shipment records. This is not physical-device or OS-share certification.
