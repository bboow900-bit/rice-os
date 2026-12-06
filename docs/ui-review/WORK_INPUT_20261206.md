# Work input notebook release review

Release: 20261205_ver340. Final verification: 2026-12-06 JST.

## Scope

- Apply the approved herbicide-notebook visual baseline to shared work input: new, edit, duplicate, off-field, group selection, optional settings and recent works.
- Approved mock: `work-input-20261205/approved-mock.png`.
- Actual browser captures: `work-input-20261205/actual-simple-390.png` and `actual-detail-390.png`.
- Dedicated scoped CSS replaces obsolete work-only overrides in app.css and materials-ledger.css.
- Existing form IDs, routes, saved payloads and historical snapshots are retained. No data migration.
- New watercolor header asset is included in the service-worker shell.

## Verification

- Main: Chrome on Windows, fresh disposable contexts, 360/390/412/1280px. 412px uses Pixel 7 emulation; this is not physical Android verification.
- Work notebook: field/group selection, folded sections, simple/detail retention, photo attach/clear, save failure/retry, edit, duplicate, off-field, complete/partial harvest and no data loss passed.
- Material ledger: 16 states plus shared work input at all four widths; navigation, popup actions, no overflow and no unexpected writes passed.
- 103 verify scripts and JavaScript syntax check passed.
- Earlier task checks passed for off-field work, seed preparation, tractor/transplanter snapshots, work timing/weather, harvest timing and back navigation.
- Real service-worker installation on localhost: simulated ver339 update, exact pre-update backup, new asset precache, offline reload, six tabs and unchanged records passed.
- Independent read-only reviewer checked CSS scope, saved payload preservation, photo summaries, status/error presentation and 360/390px layout. Found recent-work select at 40px; corrected to 44px before publication.

## Limits

- Physical Android Chrome, iPhone Safari, installed PWA and OS-specific save/share flows remain unverified. Desktop Chrome emulation is not a substitute.
- Legacy check_harvest_completion_mobile.cjs contains obsolete UI assertions for removed annual-results controls and legacy thermal metrics; it is not reported as passing. Focused complete/partial save and harvest-timing checks passed instead. App behavior was not changed to satisfy stale assertions.
- Unrelated Google Drive work, personal manuals and unattached images are excluded from this release.
