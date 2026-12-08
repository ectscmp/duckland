# Users, Duck Ownership, and Skins Migration

This document covers the user/ownership/skin system added to Duckland.

## Summary

- Signing in creates or updates a `users` record.
- Existing ducks are claimed by matching `duck.assembler` to the user's display name.
- New ducks store `duck.owner` and are forced into pending approval.
- `active_ducks` and `pending_ducks` are arrays of duck ids maintained by the server.
- Skins live in a dedicated `skins` collection.
- Admins assign skins to users and set how many copies each user owns.
- Users choose which of their assigned skins are equipped on each duck.
- Active per-duck skin choice lives on the duck in `skin_equiped`, not on the user document.
- `skin_equiped` is a single `{ skin_id, name }` object or `null`; a duck wears one skin at a time.
- `available_skins` is derived from the owner's inventory when a duck is read; it is not stored.
- The legacy `notes.skins` field is removed. `notes` is kept as a plain object.
- Skin images are stored on a Railway volume; metadata lives in MongoDB.
- The migration collapses legacy multi-skin data to the first skin and copies it into `duck.skin_equiped`.

## Data model

### User

```json
{
  "_id": "...",
  "email": "user@example.com",
  "displayName": "User Name",
  "tenantId": "...",
  "accountId": "...",
  "active_ducks": ["duckId"],
  "pending_ducks": ["duckId"],
  "skins": [
    { "skin_id": "skinId", "name": "Santa Hat", "quantity": 1 }
  ]
}
```

`skins` is the user's physical inventory. `quantity` is the number of copies
owned. The sum of a skin equipped across all of the user's ducks cannot exceed
this quantity.

### Duck

```json
{
  "name": "Duck name",
  "assembler": "User Name",
  "owner": "userId",
  "skin_equiped": { "skin_id": "skinId", "name": "Santa Hat" },
  "available_skins": [
    { "skin_id": "skinId", "name": "Santa Hat", "quantity": 1 }
  ],
  "notes": {}
}
```

`skin_equiped` is the source of truth for the duck's active skin. It is a single
object or `null`; a duck wears one skin at a time. `available_skins` is derived
from the owner's inventory on read. `notes` is kept as a plain object for future
use; `notes.skins` no longer exists.

### Skin

```json
{
  "slug": "luffy_hat",
  "name": "Luffy Hat",
  "description": "...",
  "imagePath": "skins/images/...",
  "imageMimeType": "image/png",
  "modelPath": "",
  "modelType": ""
}
```

`slug` is immutable after creation. `modelPath` / `modelType` are reserved for future 3D model uploads.

## Auto-claim behavior

On login (`/redirect`), `/api/me`, and duck submission, the app:

1. Upserts the user by lowercased MSAL username.
2. Normalizes the display name (trim, collapse spaces, strip `CMP - `).
3. Finds ducks with no owner whose normalized `assembler` matches.
4. Assigns those ducks to the user.
5. Recomputes `active_ducks` and `pending_ducks`.

Existing owners are never overwritten.

Limitations:

- A display-name change on the Microsoft account will not re-claim old ducks.
- If two users share a display name, the first login claims all orphan ducks with that name.
- Admins can fix ownership from `/admin-review` using the owner selector.

## Legacy skins

The old system stored per-duck skin choices on the user document as `duck_skins`
and later on each duck as `notes.skins`. The migration moves active choices into
`duck.skin_equiped`:

- Legacy `notes.skins` entries are converted to a single `duck.skin_equiped`
  object when a duck has no new-format equipped skin. If multiple legacy skins
  exist, the first one is kept.
- Legacy `user.skins: ObjectId[]` entries are converted to
  `user.skins: { skin_id, name, quantity }[]`; duplicate ids are summed into a
  quantity.
- The plaintext `name` is resolved from the `skins` collection.
- `notes.skins` is removed from every duck. The `notes` object itself is kept.
- The migration enforces copy limits after conversion.
- No built-in or placeholder skins are seeded; admins create the skin catalogue.
- New users start with no assigned skins; an admin must assign quantities.

## Environment variables

Add these to Railway/local `.env` as needed:

```text
UPLOAD_ROOT=/data
```

If `UPLOAD_ROOT` is not set, the app uses `RAILWAY_VOLUME_MOUNT_PATH`, then `./data`.

Local development:

```text
UPLOAD_ROOT=./data
```

`data/` is gitignored.

## Railway volume setup

1. Create a volume in the Railway project.
2. Attach it to the application service.
3. Mount it at `/data`.
4. Set `UPLOAD_ROOT=/data` (optional if relying on `RAILWAY_VOLUME_MOUNT_PATH`).
5. If the container runs as a non-root user and uploads fail, set `RAILWAY_RUN_UID=0`.
6. Redeploy the service.

Layout:

```text
/data/
  skins/
    images/
    models/
```

Railway caveats:

- One volume per service.
- The service cannot use replicas while a volume is attached.
- Redeploys cause a brief restart.
- Volumes are not mounted during build or pre-deploy.
- Volume size depends on the Railway plan.
- Configure volume backups separately.
- MongoDB stores metadata; the volume stores files.

## Migration

Take a database backup first. The migration converts the old user inventory and
`duck.notes.skins` layout into the new quantity-aware inventory and
`duck.skin_equiped` layout.

Dry run:

```bash
npm run migrate:skin-inventory -- --dry-run
```

Apply:

```bash
npm run migrate:skin-inventory -- --apply
```

What it does:

1. Converts `user.skins` into `{ skin_id, name, quantity }` entries, summing
   duplicate ids.
2. Moves legacy `duck.notes.skins` into a single `duck.skin_equiped` object
   when needed (first skin wins).
3. Removes legacy `duck.notes.skins` while keeping the `notes` object.
4. Removes references to skins that no longer exist.
5. Enforces copy limits across each user's ducks.
6. Reports updated users/ducks and invalid references.

The older `migrate:user-skins` script is still available for historical
`user.duck_skins` data. Run it before `migrate:skin-inventory` if the database
has never been migrated to the per-duck layout.

Repair/verification:

```bash
npm run repair:user-links
npm run repair:user-links -- --apply
```

Run the repair command after large data changes or if an admin reports
inconsistent counts. It is idempotent and also removes stale `notes.skins`
keys.

## Deployment order

1. Back up MongoDB.
2. Create and mount the Railway volume.
3. Add `UPLOAD_ROOT` if needed.
4. Deploy the new code.
5. Run the migration dry run.
6. Run the migration apply.
7. Log in as a test user and confirm auto-claiming.
8. Assign skin quantities in `/admin-users`.
9. Choose skins in `/dashboard` and confirm copy limits.
10. Run the repair script and confirm no inconsistencies.

## Verification

- New login creates one user row.
- Repeated login does not duplicate the user.
- Matching orphan ducks are claimed once.
- A duck with an owner is never stolen.
- `active_ducks` / `pending_ducks` match duck ownership and approval.
- New submissions get the signed-in user as owner.
- Client-supplied owner/assembler/approved/skin/notes values are ignored.
- Approval moves a duck from pending to active.
- Deleting a duck removes it from owner arrays.
- Admin owner reassignment updates both users and clears the duck's equipped skins.
- Admins can create, edit, and delete skins.
- Skin image upload writes to the volume and is served from `/uploads/skins/...`.
- Deleting a skin removes it from all user inventories and from `duck.skin_equiped`.
- Users can only choose skins assigned to them.
- Each duck can wear only one skin at a time.
- Users cannot equip more copies than their inventory quantity.
- Users can choose skins for pending ducks.
- `GET /ducks` includes `skin_equiped` and derived `available_skins`.
- `notes.skins` does not exist on any duck.
- 3D previews render the duck only; skin selections are shown in the UI as labels.
- `npm run build` passes.

## Rollback notes

- The migration rewrites `user.skins` and `duck.skin_equiped`; restore the pre-migration backup to recover the old layout.
- User/owner fields are additive; a code rollback can leave them in MongoDB.
- Uploaded volume files are independent of a code rollback.
- Do not delete the volume unless you intend to lose all uploaded skin images.
