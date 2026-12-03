# Duckland Users, Duck Ownership, and Skin System Plan

Status: Approved design, not yet implemented.

## Locked decisions

- `active_ducks` and `pending_ducks` are arrays of duck ObjectIds.
- Admins control which skins are available to each user.
- Users choose which of their available skins are applied to each of their ducks.
- Pending ducks can receive skins, just like approved ducks.
- Admins can reassign duck owners, delete users, and delete skins that are assigned.
- All legacy skin assignments are destroyed. No `notes.skins` data is migrated.
- The three built-in skins (`luffy_hat`, `darth_vader`, `santa_hat`) are seeded into the new skins collection because the 3D preview has built-in geometry for them.

## Goals

1. Add a `users` collection populated from the MSAL login.
2. Add a `skins` collection with admin-managed CRUD and optional image uploads.
3. Link every new duck to a user through `duck.owner`.
4. Move skin ownership to users and per-duck skin selection to the user document.
5. Add a user dashboard for choosing skins per duck.
6. Add admin pages for managing users, assigned skins, and the skin catalogue.
7. Auto-claim existing ownerless ducks by matching `duck.assembler` to the logged-in user's name.
8. Support a Railway volume for skin images now and 3D models later.
9. Document migration, deployment, and rollback so the feature can be pulled and deployed with little work.

## Non-goals

- No 3D model upload or rendering in this iteration. The schema and volume layout reserve space for it.
- No replacement of MSAL authentication.
- No transactions. The existing MongoDB deployment is standalone, so all multi-document work must be idempotent and repairable.
- No migration of legacy skin assignments. Those values are intentionally wiped.

---

## Current-system integration points

- Login completes in `src/app.ts` at `/redirect`; the MSAL account is stored in `req.session.user`.
- `/users` currently serves the duck submission form, not user management.
- Skins currently live in `src/constants/skins.ts` and on `duck.notes.skins`.
- `public/shared/duckPreview.js` and `public/shared/duckGallery.js` read `duck.notes.skins`.
- `/admin-review` edits duck-level skins; `/admin-aprove` approves ducks.
- `Duck` has no owner, and there is no user collection.
- MongoDB is standalone; avoid relying on transactions.

---

## Data model

### `users`

```ts
interface userInfo {
  _id: Types.ObjectId;
  email: string;              // unique, lowercased MSAL username
  displayName: string;        // MSAL name with "CMP - " stripped
  tenantId?: string;
  accountId?: string;

  active_ducks: Types.ObjectId[];   // approved ducks
  pending_ducks: Types.ObjectId[];  // unapproved ducks

  skins: Types.ObjectId[];          // skin inventory assigned by an admin

  duck_skins: {
    duck: Types.ObjectId;
    skins: Types.ObjectId[];
  }[];

  createdAt: Date;
  updatedAt: Date;
}
```

Rules:

- `email` is unique and normalized to lowercase.
- New users start with no skins.
- `active_ducks` and `pending_ducks` are maintained by the server only.
- `skins` is admin-controlled.
- `duck_skins` is user-controlled and validated against `skins`.
- A user may assign zero or multiple skins to one duck.

### `ducks`

```ts
interface duckInfo {
  // existing fields unchanged
  owner?: Types.ObjectId; // ref User
  // notes / notes.skins removed from schema and API
}
```

Rules:

- `owner` is indexed.
- New ducks always receive an owner from the session.
- Legacy ducks may temporarily have no owner until claimed or manually reassigned.
- `assembler` remains for display and legacy matching.
- New submissions set `assembler` server-side from the user's display name.
- `approved` is forced to `false` on creation.

### `skins`

```ts
interface skinInfo {
  _id: Types.ObjectId;
  slug: string;               // unique, stable, lowercase slug
  name: string;               // display label
  description: string;
  imagePath?: string;         // relative to the upload root
  imageMimeType?: string;
  modelPath?: string;         // reserved for future 3D support
  modelType?: "glb" | "obj" | null;
  createdAt: Date;
  updatedAt: Date;
}
```

Rules:

- `slug` is immutable after creation.
- Existing slug validation can reuse `/^[a-z0-9_]{1,40}$/`.
- Files are never stored in MongoDB.
- `imagePath` and `modelPath` are relative paths, not absolute host paths.

---

## Ownership and synchronization

Create a single service module, for example `src/services/userService.ts`, with helpers for:

- `ensureUserFromAccount(account)` — upsert by email and update display name.
- `claimOrphanDucksForUser(user)` — find matching ownerless ducks and assign them.
- `syncUserDuckLists(userId)` — recompute `active_ducks` and `pending_ducks` from `Duck.find({ owner: userId })`.
- `setDuckOwner(duckId, newOwnerId)` — move the duck between users and clear stale loadouts.
- `clearDuckLoadout(userId, duckId)` — remove a duck's skin selection.
- `resolveEffectiveSkins(ducks)` — batch-load owners and map effective skin documents.
- `normalizePersonName(value)` — trim, collapse whitespace, lowercase, strip leading `CMP - `.

Events that require synchronization:

| Event | Required work |
| --- | --- |
| User logs in | Upsert user, claim orphan ducks, sync arrays |
| `/api/me` is called | Run the same idempotent ensure/claim/sync path |
| Duck is created | Set owner, force pending, sync user arrays |
| Duck is approved | Move duck from pending to active |
| Duck is unapproved | Move duck from active to pending |
| Duck is deleted | Remove from owner arrays and loadout |
| Duck owner changes | Clean old user; add to new user's arrays; clear loadout |
| User skin list changes | Remove revoked skins from all that user's loadouts |
| Skin is deleted | Pull skin from every user's inventory and loadout |
| User is deleted | Require reassignment or cascade deletion of their ducks |

The sync helper should recompute the arrays rather than rely only on incremental updates. That keeps the data recoverable after a partial failure on standalone MongoDB.

---

## Temporary auto-claim patch

Trigger points:

1. `/redirect` after `_req.session.user` is set.
2. `/api/me` for sessions created before deployment.
3. Duck submission as a fallback.

Behavior:

1. Normalize the MSAL username to lowercase email.
2. Upsert the user by email.
3. Normalize the display name.
4. Find ducks where `owner` is missing and normalized `assembler` equals the normalized display name.
5. For each matching orphan:
   - set `owner` to the user;
   - remove legacy `notes`;
   - add it to `active_ducks` or `pending_ducks`.
6. Never overwrite a duck that already has an owner.
7. Recompute the user's duck arrays at the end.

Documented limitations:

- Matching is case-insensitive but exact after normalization.
- A user who changes their MSAL display name will not automatically claim old ducks.
- If two users share a display name, the first login claims all orphan ducks with that name.
- Admins can correct ownership manually in the duck editor.

---

## Legacy skin wipe and migration

Add `scripts/migrate-user-skins.ts` with `--dry-run` and `--apply`.

Steps:

1. Seed the three built-in skins if missing:
   - `luffy_hat` / Luffy Hat
   - `darth_vader` / Darth Vader
   - `santa_hat` / Santa Hat
2. `$unset` `notes` on every duck.
3. Ensure indexes:
   - unique `users.email`
   - unique `skins.slug`
   - `ducks.owner`
4. Rebuild `active_ducks` and `pending_ducks` for all users from `Duck.owner` + `Duck.approved`.
5. Report:
   - counts of seeded/existing skins;
   - number of ducks cleaned;
   - ducks still without owners;
   - users whose arrays needed repair;
   - skins referenced by users but missing from the catalogue.

Add `scripts/repair-user-links.ts` as a safe, idempotent recompute/report utility:

- Rebuilds user duck arrays.
- Removes loadout entries for ducks the user no longer owns.
- Removes loadout skin IDs that are not in the user's inventory.
- Removes references to missing ducks or skins.
- Supports `--dry-run`.

Add package scripts:

```json
{
  "migrate:user-skins": "node dist/scripts/migrate-user-skins.js",
  "repair:user-links": "node dist/scripts/repair-user-links.js"
}
```

Exact script invocation should also work through `tsx`/the existing dev approach if preferred.

Important: `$unset notes` is destructive. The migration documentation must tell operators to take a database backup first.

---

## API design

Mount new API routers under `/api` so they do not collide with the `/users` page.

### Current-user endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/me` | Keep existing response shape, add database user |
| GET | `/api/me/ducks` | Current user's ducks with effective skins |
| GET | `/api/me/skins` | Only skins assigned to the current user |
| PUT | `/api/me/ducks/:duckId/skins` | Set one duck's skin loadout |

Validation:

- Duck must belong to the current user.
- Every skin ID must exist in that user's `skins` inventory.
- The user may send an empty array to remove all skins from the duck.

### Admin user endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/users` | Search/paginate users |
| GET | `/api/users/:id` | User detail, owned ducks, assigned skins |
| PATCH | `/api/users/:id` | Replace assigned skins |
| DELETE | `/api/users/:id` | Delete user |

User deletion rules:

- No owned ducks: delete directly.
- Owned ducks: the UI must require either:
  - reassign all their ducks to another user, or
  - explicitly delete all their ducks too.
- The API should reject ambiguous deletion without one of those options.

`PATCH` behavior:

- Validate every skin ID.
- Update `user.skins`.
- Remove any revoked skin IDs from all of that user's `duck_skins` entries.

Basic identity fields (`email`, `displayName`) are read-only from the admin UI because they come from MSAL and drive auto-claiming.

### Admin skin endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/skins` | Full skin catalogue |
| POST | `/api/skins` | Create skin with optional image |
| PATCH | `/api/skins/:id` | Edit skin metadata/image |
| DELETE | `/api/skins/:id` | Delete skin and cascade references |

Creation fields:

- `slug` (required, validated, unique)
- `name` (required)
- `description` (optional)
- `image` (optional multipart file)

Update fields:

- `name`, `description`
- replacement `image`
- `removeImage=true` if the current image should be removed
- `slug` is not editable

Deletion cascade:

1. Pull the skin ID from every `user.skins`.
2. Pull the skin ID from every `user.duck_skins[].skins`.
3. Delete the database record.
4. Delete the associated image/model file inside the upload root.

Use a pipeline update or per-user loop for the nested array cleanup; do not rely on unsupported positional operators.

### Duck endpoint changes

| Method | Path | Change |
| --- | --- | --- |
| POST | `/ducks` | Owner from session; assembler from user; force `approved: false`; reject client owner/notes |
| PATCH | `/ducks/:id` | Admin-only; support owner reassignment; sync arrays/loadouts |
| DELETE | `/ducks/:id` | Remove from owner arrays and loadout |
| GET | `/ducks` | Include owner and effective skins |
| GET | `/ducks/search` | Include owner and effective skins |
| GET | `/ducks/:id` | Include owner and effective skins |

Effective skins are resolved by loading the owner and reading `User.duck_skins`. Duck documents never store skin IDs.

Response shape for ducks should include:

```json
{
  "owner": {
    "_id": "...",
    "displayName": "Logan Ullrich",
    "email": "logan@example.com"
  },
  "skins": [
    { "_id": "...", "slug": "luffy_hat", "name": "Luffy Hat" }
  ]
}
```

For an unowned duck, `owner` may be `null` and `skins` should be an empty array.

### Authentication middleware

Extract the duplicated `checkUser`/`checkAdmin` logic into `src/middleware/auth.ts`.

- Page routes redirect on failure, matching current behavior.
- API routes return `401`/`403` JSON.
- Admin checks remain against the existing `admins` collection.
- Normalize email comparisons to lowercase.

---

## Backend file plan

New files:

- `src/interfaces/userInfo.ts`
- `src/interfaces/skinInfo.ts`
- `src/models/user.ts`
- `src/models/skin.ts`
- `src/services/userService.ts`
- `src/controllers/user.ts`
- `src/controllers/skin.ts`
- `src/routes/users.ts`
- `src/routes/skins.ts`
- `src/middleware/auth.ts`
- `src/lib/uploads.ts` (upload root resolution, safe file deletion, multer config)
- `scripts/migrate-user-skins.ts`
- `scripts/repair-user-links.ts`

Modified files:

- `src/interfaces/duckInfo.ts` — add owner, remove notes
- `src/models/duck.ts` — add owner, remove notes schema
- `src/controllers/duck.ts` — ownership, sync, effective skins, remove notes logic
- `src/routes/ducks.ts` — use shared middleware
- `src/app.ts` — mount new routers/pages, serve uploads, remove hardcoded skin endpoint, trigger ensure-user on login/`/api/me`
- `src/docs/openapi.ts` — add user/skin schemas and endpoints; update duck schema
- `package.json` / `package-lock.json` — add `multer` and `@types/multer`, migration scripts
- `envTemplate.txt` — add `UPLOAD_ROOT`
- `.gitignore` — add `data/`

---

## Uploads and Railway volume

### Runtime configuration

Resolve the upload root in this order:

1. `UPLOAD_ROOT`
2. `RAILWAY_VOLUME_MOUNT_PATH`
3. `./data`

Directory layout:

```text
<upload-root>/
  skins/
    images/
    models/
```

### Railway setup

1. Create a Railway volume.
2. Attach it to the app service.
3. Mount it at `/data`.
4. Optionally set `UPLOAD_ROOT=/data`.
5. Railway automatically exposes `RAILWAY_VOLUME_MOUNT_PATH`.
6. If the container runs as non-root and permissions fail, set `RAILWAY_RUN_UID=0`.

Documented caveats:

- One volume per service.
- Replicas cannot be used with a volume.
- Brief downtime on redeploy.
- Volumes are not mounted during build or pre-deploy.
- Size limits depend on the Railway plan.
- Backups should be configured separately.
- The database stores metadata; the volume stores files.

### Upload safety

- Use `multer` disk storage with generated filenames.
- Never use a user-provided filename or path segment.
- Image limits: small, explicit size cap (recommended 5 MB).
- Accepted image types: PNG, JPEG, WebP.
- Future model limits: separate, larger cap (for example 25 MB) and whitelist GLB/OBJ/MTL.
- Validate both MIME type and extension.
- Delete superseded files on update.
- Refuse to delete anything outside the upload root after path resolution.
- Serve uploads through a dedicated `/uploads` static route with no directory index and dotfiles denied.

### Future 3D support

- Add model upload and `modelType` handling.
- Prefer GLB/glTF.
- Load models from `modelPath` in the shared preview code.
- Fall back to the existing built-in/placeholder geometry when no model exists.

---

## Front end

### New `/dashboard`

Page:

- `public/dashboard/index.html`
- `public/dashboard/app.js`

Features:

- Current user identity and assigned-skin summary.
- Cards for all owned ducks, approved and pending.
- Each card shows:
  - 3D thumbnail
  - name, approval status, stats
  - checkboxes for the user's assigned skins
  - save action
- Saving calls `PUT /api/me/ducks/:duckId/skins`.
- Thumbnails refresh after saving.
- Empty states:
  - no ducks;
  - no skins assigned by an admin;
  - no skins selected for a duck.

### New `/admin-users`

Page:

- `public/admin-users/index.html`
- `public/admin-users/app.js`

Features:

- Search and paginate users.
- Show display name, email, active count, pending count, assigned skins.
- Edit modal:
  - read-only identity fields
  - checklist of all skins
  - save assigned skins
- View owned ducks.
- Delete user:
  - if no ducks, allow direct deletion;
  - if ducks exist, require choosing reassignment or cascade deletion.

### New `/admin-skins`

Page:

- `public/admin-skins/index.html`
- `public/admin-skins/app.js`

Features:

- Skin card/table list with image or placeholder.
- Display name, slug, assigned-user count.
- Create modal:
  - slug, name, description, image file
- Edit modal:
  - name, description, replace/remove image
- Delete confirmation with cascade warning.

### Existing admin pages

`/admin-review`:

- Remove the duck-level skins fieldset and add-skin input.
- Remove `notes` from the PATCH payload.
- Add owner display and owner selector.
- Show effective skin chips from the API.
- Keep delete confirmation.

`/admin-aprove`:

- Show owner.
- Show effective skins.
- Keep approval/denial behavior.

`/admin`:

- Add links to Manage Users and Manage Skins.

All navigation bars:

- Add Dashboard and/or admin management links.
- Keep the existing `/users` submission link but label it clearly as submission, not user management.

### Shared 3D code

`public/shared/duckPreview.js`:

- Accept an array of effective skin slugs/objects instead of `notes.skins`.
- Keep built-in geometry for the three default slugs.
- Use fallback geometry for custom skins.
- Keep `updateSkins` for live preview updates.

`public/shared/duckGallery.js`:

- Build the appearance cache key from effective skins.
- Pass the new skin shape into `createDuckModel`.
- Remount thumbnails after a dashboard save.

---

## Documentation

Add `docs/user-skins-migration.md` covering:

- architecture and data model
- API summary
- ownership and auto-claim behavior
- legacy skin wipe warning
- Railway volume setup
- environment variables
- migration dry run/apply
- repair script
- deployment order
- verification checklist
- rollback notes
- known limitations

Update `src/docs/openapi.ts` with:

- `User` schema
- `Skin` schema
- updated `Duck` schema (`owner`, effective `skins`, no `notes`)
- `/api/me/*` endpoints
- `/api/users` CRUD endpoints
- `/api/skins` CRUD endpoints
- updated duck responses
- tags for Users and Skins

---

## Implementation order

1. Add user/skin interfaces and Mongoose models.
2. Extend `Duck` with `owner`; remove notes from the API path.
3. Add shared auth middleware and user service helpers.
4. Implement auto-claim/ensure-user on login and `/api/me`.
5. Update duck controller/routes for ownership, sync, and effective skins.
6. Add skin CRUD service/controller/routes and upload handling.
7. Add user admin controller/routes.
8. Add migration and repair scripts.
9. Update 3D preview/gallery skin inputs.
10. Build the user dashboard.
11. Build admin users and admin skins pages.
12. Update admin review/approve pages and navigation.
13. Update OpenAPI and migration documentation.
14. Run `npm run build` and manual integration checks.

---

## Verification checklist

### Data and ownership

- [ ] New login creates a user.
- [ ] Repeated logins do not create duplicates.
- [ ] Matching orphan ducks are claimed exactly once.
- [ ] Ducks with an existing owner are never stolen.
- [ ] `active_ducks` and `pending_ducks` match `Duck.owner` + `Duck.approved`.
- [ ] New duck submissions get the session user as owner.
- [ ] Client-supplied owner/assembler/notes are ignored.
- [ ] Approval moves a duck from pending to active.
- [ ] Deletion removes all owner references.
- [ ] Admin owner reassignment updates both users and clears the old loadout.

### Skins

- [ ] Create, edit, and delete skins from the admin page.
- [ ] Image upload writes to the volume and previews correctly.
- [ ] Replacing an image deletes the old file.
- [ ] Deleting a skin removes it from all users and loadouts.
- [ ] Admins can assign/unassign skins per user.
- [ ] Users can assign only skins available to them.
- [ ] Users can assign skins to pending ducks.
- [ ] Users cannot modify another user's ducks.
- [ ] 3D previews reflect the selected skins after save.

### Migration

- [ ] Dry run lists seed/cleanup/report counts without writing.
- [ ] Apply seeds the three built-in skins.
- [ ] Apply removes all legacy `notes` fields.
- [ ] Repair script is idempotent.
- [ ] Ducks with no owner are reported.

### Build

- [ ] `npm run build` passes.
- [ ] OpenAPI page renders the new schemas and routes.
- [ ] No TypeScript strict-mode errors.

---

## Deployment and rollback

Deployment order:

1. Take a database backup.
2. Create the Railway volume and mount it.
3. Add `UPLOAD_ROOT` if desired.
4. Deploy the code.
5. Run the migration dry run.
6. Run the migration apply.
7. Log in as a test user and verify auto-claiming.
8. Assign skins through the admin UI.
9. Verify the dashboard.
10. Run the repair script and confirm no inconsistencies.

Rollback notes:

- Legacy `notes` data is deliberately destroyed by the migration, so rollback cannot restore old skin assignments unless the pre-migration backup is restored.
- User/owner fields are additive and can remain in the database if the application is rolled back.
- Restoring the database backup is the only way to recover the old skin assignments.
- Files on the volume are independent of code rollback; deleting uploaded files is destructive.

---

## Defaults and assumptions

- The three built-in skins are seeded; all other legacy skins are discarded.
- New users start with zero skins.
- Pending ducks are skinnable.
- Reassigning a duck clears its old skin loadout.
- Skin slugs are immutable.
- Admin identity fields are read-only.
- User deletion requires explicit reassignment or cascade-delete confirmation when ducks exist.
- `/users` remains the duck submission page; user management lives at `/admin-users`; the personal dashboard lives at `/dashboard`.
