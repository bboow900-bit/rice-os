# Tractor settings - recipe visual baseline

- User-approved baseline: current cultivation-recipe UI. Keep imagery minimal; one existing 65x51px watercolor tractor beside the page title, no new image assets.
- Preserve list/detail/editor separation and every existing operation. List previews show up to three registered values, falling back to other registered fields rather than wrongly saying unregistered.
- Replace the detail's slash-separated settings paragraph with aligned label/value rows. Common settings, detailed implement settings, conditions and memo remain separately readable. Numeric zero is a value, not an empty record.
- Mincho headings, Gothic operations, serif numeric highlights, thin green rules and small gold section accents match the recipe page. Phone inputs/operations retain 44px targets, long labels wrap, and the page header remains horizontal and compact.
- Runtime changes: `assets/js/screens/tractor-settings.js`, new `assets/css/tractor-watercolor.css`, and index/SW asset references. No save/bind/back/core/storage/snapshot implementation changes.
- Primary UI checks passed at 360/390/412/1280 with isolated fixtures: list/detail/edit, long names and implement text, zero, read-only persistence, draft/cancel/save, Back, and non-primary-field-only fallback.
- Existing tractor workflow passed at 360/390: create/copy/edit/delete, failed-write preservation, group-work settings and historical snapshot immutability.
- All 103 pure-JS verification suites, JS syntax and whitespace checks passed. Android-profile offline check confirms the new stylesheet is cached.
- These are Windows Chrome viewport tests and Pixel 7 emulation at 412px, not physical Android/iPhone verification. No commit or push is included in this checkpoint.
- Independent review covered all three work types and found a display-only leading-zero issue in text fields. Numeric formatting is now limited to schema numeric fields; main gear `02` and implement model `00123` retain their exact text. The UI regression includes both examples.
- Final independent replay passed all four widths after that fix, including exact leading-zero text. No required findings remain in the reviewed scope.
