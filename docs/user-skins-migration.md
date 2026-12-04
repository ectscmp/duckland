# Users, Duck Ownership, and Skins Migration

This document covers the user/ownership/skin system added to Duckland.

## Summary

- Signing in creates or updates a `users` record.
- Existing ducks are claimed by matching `duck.assembler` to the user's display name.
- New ducks store `duck.owner` and are forced into pending approval.
- `active_ducks` and `pending_ducks` are arrays of duck ids maintained by the server.
- Skins live in a dedicated `skins` collection.
- Admins assign skins to users.
- Users choose which of their assigned skins are applied to each duck.
- Active per-duck skin choices live on the duck in `notes.skins`, not on the user document.
- Each `notes.skins` entry stores the Skin table id (`skinId`) and the plaintext skin `name`.
- Skin images are stored on a Railway volume; metadata lives in MongoDB.
- The migration copies legacy `user.duck_skins` assignments into `duck.notes.skins`.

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
  "skins": ["skinId"]
}
```

### Duck

```json
{
  "name": "Duck name",
  "assembler": "User Name",
  "owner": "userId",
  "notes": {
    "skins": [
      { "skinId": "skinId", "name": "Luffy Hat" }
    ]
  }
}
```

`notes.skins` is the source of truth for the duck's active skins. The API also returns a top-level `skins` array with full skin details for UI display.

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

The old system stored per-duck skin choices on the user document as `duck_skins`. The migration moves those choices onto each duck:

- Legacy `user.duck_skins` entries are converted to `duck.notes.skins` entries of `{ skinId, name }`.
- The plaintext `name` is resolved from the `skins` collection.
- Every duck receives a `notes.skins` array, even if it is empty.
- After the copy succeeds, the legacy `user.duck_skins` field is removed.
- No built-in or placeholder skins are seeded; admins create the skin catalogue.
- New users start with no assigned skins; an admin must assign them.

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

Take a database backup first. The migration rewrites `user.duck_skins` into `duck.notes.skins` and then removes the legacy field.

Dry run:

```bash
npm run migrate:user-skins -- --dry-run
```

Apply:

```bash
npm run migrate:user-skins -- --apply
```

What it does:

1. Copies legacy `user.duck_skins` assignments into `duck.notes.skins` as `{ skinId, name }`.
2. Initializes an empty `notes.skins` array on every duck that needs it.
3. Removes the legacy `user.duck_skins` field.
4. Ensures indexes and rebuilds user duck arrays.
5. Reports missing skin/duck references and unowned ducks.

Repair/verification:

```bash
npm run repair:user-links
npm run repair:user-links -- --apply
```

Run the repair command after large data changes or if an admin reports inconsistent counts.

## Deployment order

1. Back up MongoDB.
2. Create and mount the Railway volume.
3. Add `UPLOAD_ROOT` if needed.
4. Deploy the new code.
5. Run the migration dry run.
6. Run the migration apply.
7. Log in as a test user and confirm auto-claiming.
8. Assign skins in `/admin-users`.
9. Choose skins in `/dashboard`.
10. Run the repair script and confirm no inconsistencies.

## Verification

- New login creates one user row.
- Repeated login does not duplicate the user.
- Matching orphan ducks are claimed once.
- A duck with an owner is never stolen.
- `active_ducks` / `pending_ducks` match duck ownership and approval.
- New submissions get the signed-in user as owner.
- Client-supplied owner/assembler/approved/notes values are ignored.
- Approval moves a duck from pending to active.
- Deleting a duck removes it from owner arrays.
- Admin owner reassignment updates both users and clears the duck's stored skins.
- Admins can create, edit, and delete skins.
- Skin image upload writes to the volume and is served from `/uploads/skins/...`.
- Deleting a skin removes it from all user inventories and from `duck.notes.skins`.
- Users can only choose skins assigned to them.
- Users can choose skins for pending ducks.
- `GET /ducks` includes each duck's `notes.skins` with `{ skinId, name }`.
- 3D previews render the duck only; skin selections are shown in the UI as labels.
- `npm run build` passes.

## Rollback notes

- The migration copies legacy `user.duck_skins` into `duck.notes.skins` and then removes the legacy field. Restore the pre-migration backup to recover the old user-based layout.
- User/owner fields are additive; a code rollback can leave them in MongoDB.
- Uploaded volume files are independent of a code rollback.
- Do not delete the volume unless you intend to lose all uploaded skin images.
