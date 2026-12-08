# Skin Inventory + Per-Duck Equip System

Status: implemented; needs DB migration and manual browser verification

## Why this exists

A user can own more than one duck but only a limited number of physical skins.
For example, a student may own two ducks and one Santa Hat. The old system let
them tick the Santa Hat on both ducks because it only knew that the user had the
skin, not how many copies they had.

This change introduces:

- A per-user skin inventory that stores a quantity for each skin.
- A per-duck `skin_equiped` field that stores the single skin currently on that duck (or none).
- A derived `available_skins` field on duck API responses, built from the
  owner's inventory so it never goes stale.
- Server-side and client-side validation so the total number of equipped copies
  of a skin cannot exceed the quantity the user owns.
- Admin quantity inputs instead of checkboxes.

## Data model

### User

`user.skins` is now an array of inventory entries:

```json
{
  "skins": [
    {
      "skin_id": "6b106f8a2832ed0ec844cc75",
      "name": "Santa Hat",
      "quantity": 1
    }
  ]
}
```

`quantity` is the number of physical copies the user owns. Entries with a
quantity of zero are removed.

### Duck

```json
{
  "skin_equiped": {
    "skin_id": "6b106f8a2832ed0ec844cc75",
    "name": "Santa Hat"
  },
  "available_skins": [
    {
      "skin_id": "6b106f8a2832ed0ec844cc75",
      "name": "Santa Hat",
      "quantity": 1
    }
  ],
  "notes": {}
}
```

- `skin_equiped` is persisted on the duck. It is a single object or `null`; a
  duck wears one skin at a time.
- `available_skins` is **derived** from the owner's inventory when ducks are
  read. It is not stored, so it cannot drift from the user record.
- `notes` is kept as a plain object for future use. The legacy `notes.skins`
  field is removed.

## Copy-limit rules

- A user can equip a skin on a duck only if they own at least one copy.
- The total number of ducks wearing a skin (across all of that user's ducks)
  cannot exceed the owned quantity.
- Each duck wears exactly one skin at a time (or none).
- Reducing a user's quantity, or removing a skin from their inventory, also
  removes excess equipped skins from their ducks.
- Deleting a skin removes it from every user inventory and every duck.

## Key files

- `src/interfaces/userInfo.ts` / `src/models/user.ts` — user inventory shape.
- `src/interfaces/duckInfo.ts` / `src/models/duck.ts` — `skin_equiped`.
- `src/services/skinInventoryService.ts` — normalization, serialization,
  validation and limit enforcement.
- `src/services/userService.ts` — duck decoration with `available_skins`.
- `src/controllers/user.ts` — user/admin API validation.
- `src/controllers/duck.ts` — ignores client-supplied skin fields.
- `src/controllers/skin.ts` — cascades renames/deletes to the new fields.
- `src/scripts/migrate-skin-inventory.ts` — one-time data migration.
- `src/scripts/repair-user-links.ts` — idempotent repair/verification.
- `public/admin-users/app.js` — quantity inputs.
- `public/dashboard/app.js` — single-skin radio pickers with quantity limits.
- `public/admin-review/app.js`, `public/admin-aprove/app.js` — read
  `skin_equiped`.
- `src/docs/openapi.ts` — updated schema documentation.

## Migration

Take a database backup first, then:

```bash
npm run migrate:skin-inventory -- --dry-run
npm run migrate:skin-inventory -- --apply
```

The migration:

1. Converts legacy `user.skins: ObjectId[]` into
   `user.skins: { skin_id, name, quantity }[]`, summing duplicate ids.
2. Moves legacy `duck.notes.skins` into a single `duck.skin_equiped` object
   when needed (first skin wins).
3. Removes legacy `duck.notes.skins` (the `notes` object itself is kept).
4. Enforces quantity limits across each user's ducks.

The `dev` database has already been migrated with this script. Production still
needs a backup, dry run, and apply before deploying.

The repair script can be re-run at any time:

```bash
npm run repair:user-links -- --apply
```

## Verification checklist

- [ ] Admin can set a quantity per skin per user.
- [ ] Each duck can wear at most one skin at a time.
- [ ] A user with one copy of a hat cannot equip it on two ducks.
- [ ] A user with two copies can equip it on two ducks.
- [ ] The dashboard disables a skin once all copies are in use elsewhere.
- [ ] The API rejects over-allocation even if the UI is bypassed.
- [ ] Renaming a skin updates inventory and equipped names.
- [ ] Deleting a skin removes it from users and ducks.
- [ ] `notes.skins` does not exist on any duck.
- [ ] `npm run build` passes.
