# Annual history integration

Scope: remove the two standalone Water History buttons and their handler.
Promote existing All / Farm work / Growth / Water category controls to a visible
four-way switch in the existing field-year timeline.
Photo-only and Other remain supplementary filters.

No new record store, migration, inferred event or input workflow is introduced.
Timeline rows and existing record detail/edit/delete paths remain unchanged.
Water management entry and its history ledger remain accessible through existing
record-entry flows; the annual review no longer adds a special parallel entry.

Release: 20261215_ver348. Isolated Chrome checks passed at 360/390px for
visible categories, filtering, detail/Back and zero data writes.
Simulated ver347 update preserved the exact backup and registered records;
Service Worker offline reload passed. Android/iPhone physical devices unverified.
