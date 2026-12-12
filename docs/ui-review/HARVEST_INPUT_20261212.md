# Harvest and shipping notebook UI

## Reference and scope

- User-approved reference: `harvest-input-20261212/approved-mock.png`.
- Illustration baseline: the approved calendar input notebook UI. New header art is `assets/images/harvest-input/harvest-notebook.png`.
- Covered family: harvest/shipping overview, shipment list/detail/new/edit, household/gift variants, price settings, milling list/detail/new/edit, shipment issue list/detail/edit, legacy result list/edit, harvest performance and its expanded forms.
- Shared six-tab navigation and existing common Back contract are retained.
- User-authorized release target: `20261212_ver344`, combined with maintenance UI. No schema migration or persisted-data initialization.

## Display decisions

- Annual all-variety sales and selected-variety sales remain visibly separate.
- Reference stock keeps its original scope and exclusions, including white rice, incomplete quantities and missing variety warnings.
- Bag counts, kg and 60kg bales are explicitly distinguished. Sales stay calculated using the recorded per-60kg rate.
- Gift and household records do not become zero-value sales. Household details say household allocation, not missing recipient.
- Readonly details have edit/delete; forms have save/cancel. Editing keeps existing data, including legacy attributes.
- Optional shipment attributes and memo are folded; a milling record with an existing memo opens that memo for editing.
- Existing year/category navigation and exclusions require more vertical space than the idealized four-screen mock. They have not been removed to force every field into one viewport.
- The performance detail action remains directly available alongside its section heading.
- The four harvest-family screens reserve a fixed 58px app-header region so the common Back button cannot cover scrolled form controls. Other tabs' headers are unchanged.

## Verification matrix

| Surface | Verification |
| --- | --- |
| Overview | Annual sales/selected sales/remaining stock and scope checked against isolated fixture |
| Shipment detail/new/edit | Actual navigation, year/variety propagation, readonly vs editor, discard refusal/approval |
| Household input | Recipient and price hidden; no change to recorded data on cancellation |
| Milling detail/new/edit | Bag quantity plus loose kg, target scope, existing record identity and cancellation |
| Price settings | Expanded UI captured; existing price controls retained |
| Performance | Entry plus expanded evaluation/plans captured; underlying calculations unchanged |
| Shipment issues | List/detail/edit routes and amount display; existing failure/delete tests retained |
| Legacy result | List/editor captured; no conversion to inventory |

## Evidence and methods

- Fresh isolated desktop Chrome contexts, touch/mobile settings, 360x844 and 390x844; fixture origin `http://127.0.0.1:4182/index.html`.
- `check_harvest_notebook.cjs`: real entry through management, child routes, screenshots, no horizontal overflow, cancellation, unchanged saved JSON.
- `check_harvest_ledger_mobile.cjs`: registration/edit/delete/cancel, legacy snapshots and unknown attributes, inventory exclusions, reload. Updated only to open folded inputs through their summaries.
- `check_results_ledger_mobile.cjs`: all three ledger families, save failure and input retention, stable IDs, deletion failure/cancel and unrelated farm data protection. Updated to use the current harvest entry route and folded memo controls.
- Independent reviewer separately executed the same user paths without editing app files, and inspected the actual mobile screenshots against the approved reference.
- Existing `verify_*.js` suite checked; only the obsolete rice-sack asset expectation changed for the approved new header.
- Android Chrome and iPhone Safari physical devices are unavailable. Chrome viewport/touch emulation is not physical-device or Safari verification.
- Release preparation includes both new CSS files and watercolor images in precache. Simulated 343-to-344 update, exact pre-update backup and offline reload passed with registered harvest/shipment/maintenance records. OS share and physical-device behavior remain unverified.
