# Water history bars

Presentation-only addition to irrigation history rows.
Input, storage schema, saved records and existing detail/edit/delete routes remain unchanged.

Movement widths use recorded elapsed days. Open intervals stop at today;
completed records stop at the actual end date. No predicted segments are drawn.
Future/planned/legacy records do not fabricate actual bars.
Missing, invalid, unknown, overlapping or gapped movements display a check notice.
Non-movement management types show a single labelled period strip.
Short/many segments retain proportional widths, with accessible interval descriptions.

Main verification:
- ledger bars test passed at 360/390px: ratios, 30 segments, invalid/future/gap/overlap
  guards, ongoing/end cutoff, unchanged saved payload, detail/edit routes.
- Existing movement, status-as-of, harvest closure, annual lane and schedule-link tests passed.
- Existing water notebook input/edit/cancel/failure/deletion regression run separately.

Isolated desktop Chrome contexts only, fixture data, service workers blocked.
Android/iPhone physical devices and PWA lifecycle remain unverified.
No push performed.
