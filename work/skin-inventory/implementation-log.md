# Implementation Log — Skin Inventory + Per-Duck Equip

> Revision note: sections 1–7 describe the first implementation, which allowed
> multiple equipped skins per duck. Section 8 changed that to one equipped skin
> per duck. Section 9 removes the legacy `notes.skins` field entirely. Sections
> 8 and 9 are the current behaviour.

## 2026-12-07

### 1. Explored the existing system

- `user.skins` was `ObjectId[]` (one entry per assigned skin, no quantity).
- Duck skin choices lived in `duck.notes.skins` and were re-exposed as a
  top-level `duck.skins` array by `decorateDucksWithOwnersAndSkins`.
- Admin users UI used checkboxes.
- Dashboard used checkboxes and only checked that the user owned a skin, not how
  many copies.

### 2. Data model decisions

- `user.skins` is now an array of:
  ```json
  { "skin_id": "...", "name": "Santa Hat", "quantity": 1 }
  ```
  Quantity is the number of physical copies owned.
- `duck.skin_equiped` is persisted and is an **array** of
  `{ "skin_id": "...", "name": "..." }`.
  - This keeps the existing "multiple skins on one duck" behaviour.
  - The singular example in the request matches each array element.
  - The field name is kept exactly as requested (`skin_equiped`).
- `duck.available_skins` is derived from the owner's inventory on read. It is
  not stored, because storing it would recreate the redundancy the old
  `notes.skins` + `skins` pair had.
- `duck.notes` stays in the schema, but `notes.skins` is always written as `[]`.

### 3. Backend changes

- Added `src/services/skinInventoryService.ts`:
  - Normalizes legacy ObjectId arrays and new quantity objects.
  - Serializes inventory and equipped skins with current catalogue names.
  - Validates admin payloads and quantities.
  - Counts equipped copies across ducks.
  - Enforces per-user quantity limits and clears stale notes.
- Updated `src/models/user.ts` and `src/models/duck.ts`.
- Updated `src/interfaces/userInfo.ts` and `src/interfaces/duckInfo.ts`.
- Rewrote duck decoration in `src/services/userService.ts` to return
  `skin_equiped` + derived `available_skins` and no top-level `skins`.
- Updated `src/controllers/user.ts`:
  - `PUT /api/me/ducks/:duckId/skins` validates total copies across all ducks.
  - `PATCH /api/users/:id` accepts `{ skin_id, quantity }` entries.
  - User list/detail/me responses expose normalized inventory.
- Updated `src/controllers/duck.ts` to reject client-supplied skin fields.
- Updated `src/controllers/skin.ts` to cascade renames/deletes into inventory
  and `skin_equiped`.

### 4. Migration / repair

- Added `src/scripts/migrate-skin-inventory.ts`:
  - Legacy `user.skins` ObjectId arrays → quantity entries (duplicates summed).
  - Legacy `duck.notes.skins` → `duck.skin_equiped` when needed.
  - Ensures every duck has `skin_equiped: []` and `notes.skins: []`.
  - Enforces limits after conversion.
- Rewrote `src/scripts/repair-user-links.ts` for the new model.
- Added `npm run migrate:skin-inventory`.
- Documented the migration in `docs/user-skins-migration.md`.

### 5. UI changes

- `public/admin-users/app.js`: number inputs per skin instead of checkboxes;
  table chips show `Name ×quantity`.
- `public/dashboard/app.js`: shows owned quantities, disables a skin when all
  copies are in use elsewhere, and shows live `in use / owned` counts.
- `public/admin-review/app.js` and `public/admin-aprove/app.js`: read
  `duck.skin_equiped`.
- `public/admin-skins/app.js`: shows total copies owned alongside user count.
- `public/styles.css`: number input sizing.

### 6. Verification performed

- `npm run build` passes.
- Runtime sanity check of normalization:
  - Legacy duplicate ids sum to quantity 2.
  - A single object for `skin_equiped` normalizes to a one-element array.
  - New quantity payloads combine duplicates correctly.
- `npm run migrate:skin-inventory -- --dry-run` against `dev`:
  - 2 users, 42 ducks, 1 legacy note skin detected.
- `npm run migrate:skin-inventory -- --apply` against `dev` succeeded.
- `npm run repair:user-links` dry run afterwards:
  - 0 users needing repair, 0 ducks needing repair, 0 invalid refs.
- Spot-checked migrated dev data:
  - `user.skins`: `[{ skin_id, name: "Santa Hat", quantity: 1 }]`.
  - Equipped duck: `skin_equiped: [{ skin_id, name: "Santa Hat" }]`,
    `notes: { skins: [] }`.
  - Another duck: `skin_equiped: []`, `notes: { skins: [] }`.

### 7. Known follow-ups / notes

- Run `npm run migrate:skin-inventory -- --dry-run` then `--apply` against a
  backed-up database before deploying the UI.
- The old `migrate:user-skins` script is retained for very old databases that
  still have `user.duck_skins`; run it before the new migration if needed.
- Over-allocation is rejected by the API, but concurrent requests from two tabs
  are not transactionally locked. This matches the existing standalone MongoDB
  design and can be re-checked with the repair script.

### 8. Revision — one equipped skin per duck

Requirement update: a duck must wear only one skin at a time. Multiple skins
remain available to the user based on their inventory quantities.

Changes made:

- `duck.skin_equiped` changed from an array to a single `{ skin_id, name }`
  object or `null`.
- `normalizeDuckSkin` replaces `normalizeDuckSkins` and takes the first valid
  entry from legacy arrays.
- `serializeEquippedSkin` returns one object or `null`.
- `countEquippedBySkin` counts one skin per duck.
- `enforceUserSkinLimits` keeps at most one skin per duck and still respects
  the user's total owned quantity across ducks.
- `PUT /api/me/ducks/:duckId/skins` now accepts
  `{ "skin_id": "..." | null }`. A one-item `skins` array is still accepted for
  compatibility.
- The dashboard uses radio buttons plus a "No skin" option instead of
  checkboxes.
- Admin review/approve pages display the single equipped skin.
- Migration/repair scripts collapse legacy arrays to the first skin and set
  `null` where no skin remains.
- OpenAPI and user-skins migration docs updated.

The dev database was migrated to the new single-skin shape after this revision.

Verification after the revision:

- `npm run build` passes.
- Migration dry run now reports 0 ducks needing changes (idempotent).
- Spot-checked dev data:
  - Equipped duck: `skin_equiped: { skin_id, name: "Santa Hat" }`,
    `notes: { skins: [] }`.
  - Unequipped duck: `skin_equiped: null`, `notes: { skins: [] }`.
- `npm run repair:user-links` dry run reports 0 repairs needed.

### 9. Revision — remove `notes.skins`

Requirement update: `notes.skins` should not exist at all. The `notes` field is
kept as a plain object for future use.

Changes made:

- Removed the `DuckSkinNote` sub-schema and the `skins` property from
  `duckNotes`.
- `duckNotes` is now a strict-free empty object schema, so future note fields
  can be added without bringing back `skins`.
- `normalizeNotes` strips any legacy `skins` key and returns the remaining
  object.
- Duck creation, owner reassignment, skin changes, admin repair, migration and
  the legacy `migrate:user-skins` script all write `notes` without `skins`.
- The skin delete/rename cascade no longer touches `notes.skins`.
- OpenAPI `DuckNotes` is now an open object with no `skins` property.
- Migration and repair detect a legacy `notes.skins` key and remove it.

The dev database was migrated again so every duck now has `notes: {}`.

Verification after the removal:

- `npm run build` passes.
- Migration dry run before apply: 44 ducks needed `notes.skins` removed.
- After apply: `notes.skins` exists on 0 ducks; sample duck has `notes: {}`.
- `npm run repair:user-links` dry run reports 0 repairs needed.

