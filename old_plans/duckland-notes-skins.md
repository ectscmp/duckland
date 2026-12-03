# Duckland: duck `notes.skins`, admin card grid, and prod/dev split

## Goal

1. Add a `notes` entry to every duck (existing and future) shaped like:
   ```json
   {
     "notes": {
       "skins": {
         "luffy_hat": false,
         "darth_vader": false,
         "santa_hat": false
       }
     }
   }
   ```
2. Let admins toggle existing skins and define new skin IDs per duck at any time.
3. Rebuild the admin "current ducks" panel as a paginated card grid with 3D thumbnails, name/assembler search, and a skins editor.
4. Move production data from the database currently named `test` into `prod`, and seed `dev`, with the database selected by a required `DB_NAME` environment variable.

## Decisions already agreed

- **Additive data only.** The migration adds missing `notes` / `notes.skins` / default skin keys. It never overwrites existing values, never removes fields, never replaces documents, and never drops data.
- **`GET /ducks` is untouched.** Pagination/search lives in a new `GET /ducks/search` endpoint so existing consumers (including `https://api.ducks.ects-cmp.com/ducks`) keep working.
- **Skins are a mixed catalogue.** The three defaults live in code; admins can add new skin IDs on individual ducks. The UI shows the union of defaults + keys already on the duck.
- **`DB_NAME` is required**, allowed values `prod` | `dev`. No silent default, to prevent accidentally writing to production.
- **`test` → `prod` uses copy-then-cutover**, not a live `renameCollection`, to avoid an outage:
  1. copy `test` → `prod` (read-only on `test`)
  2. deploy code with `DB_NAME=prod`
  3. verify
  4. re-sync, then drop `test` only with explicit confirmation
- **No commits, no pushes, no Railway changes** while implementing. Local files only.

## Verified environment facts (read-only checks)

- MongoDB **8.0.38**, standalone (not sharded), authenticated role `root@admin`.
- `test` (current production): `api_keys` = 1, `ducks` = 42, `admins` = 2.
- `dev`: no ducks; contains only a stray collection literally named `dev` with 1 document.
- `prod`: does not exist yet.
- MongoDB 8.0 has **no `renameDatabase` command**; only per-collection `renameCollection`. Confirms copy-then-cutover is the right approach.
- `MONGO_CONNECTION_URI` has **no database path**, which is why the app has been defaulting to `test`.
- `public/models/duck.obj` is **26 MB / 308k faces / 154k vertices**. This drives the thumbnail strategy.

## Execution order

1. Write the clone/backfill/drop scripts.
2. **Copy `test` → `prod`** (dry-run first, then real; verify counts).
3. Implement model, constants, API, admin UI, 3D preview/thumbnail changes.
4. **Seed `dev` from `prod`**, then backfill `notes.skins` in `dev`.
5. Build/typecheck locally.
6. Hand off: user reviews, commits, sets `DB_NAME=prod` on Railway, deploys.
7. After user confirms production is healthy: final `test` → `prod` sync, then drop `test` (only with explicit go-ahead).

Steps 2 and 4 are safe to run at any time. Step 7 is the only irreversible one.

## Database layer

### `src/database/connect.ts`

- Read `DB_NAME`, require it, accept only `prod` / `dev`.
- Fail fast with a clear message if missing or invalid.
- `await mongoose.connect(URI, { dbName: DB_NAME })`.
- Log the active database; log a loud production warning when `DB_NAME=prod`.

### `envTemplate.txt`

```
MONGO_CONNECTION_URI=
DB_NAME=            # prod | dev (required)
...
```

### `.env` (local only)

- Append `DB_NAME=dev`. Do not print or modify the connection URI.

### Scripts

`scripts/clone-db.ts`
- Args: `--from`, `--to`, `--dry-run`, `--fresh` (requires `--yes`).
- Opens the source through a read-only usage pattern (`listCollections`, `find`, `countDocuments`); all writes target `--to`.
- Upserts by `_id` so re-runs are idempotent.
- Prints per-collection source/destination counts and exits non-zero on mismatch.
- Refuses to target a production database without an explicit flag.

`scripts/backfill-notes.ts`
- Args: `--db`, `--dry-run`.
- For each duck, computes only the missing paths:
  - create `notes` if absent;
  - create `notes.skins` if absent;
  - add each `DEFAULT_SKINS` key only if it does not exist.
- Uses targeted `$set` on missing paths; preserves every existing skin value.
- Idempotent; reports added/modified counts.

`scripts/drop-db.ts`
- Args: `--db`, `--yes`, plus a typed confirmation matching the database name.
- Only used for the final `test` drop after cutover.

## Data model

### `src/interfaces/duckInfo.ts`

```ts
interface duckNotes {
  skins: Record<string, boolean>;
}

interface duckInfo {
  // ...existing fields unchanged
  notes: duckNotes;
}
```

### `src/constants/skins.ts` (new)

- `DEFAULT_SKINS = ["luffy_hat", "darth_vader", "santa_hat"] as const`
- `defaultSkinMap(): Record<string, boolean>` returning a fresh object with all defaults `false`
- `isValidSkinId(value): boolean` — slug check (`^[a-z0-9_]{1,40}$`)

### `src/models/duck.ts`

- Add a nested `notes` subdocument.
- `skins: { type: Map, of: Boolean, required: true, default: () => defaultSkinMap() }`.
- New ducks get all default keys automatically.

### `src/controllers/duck.ts`

- `normalizeDuckRecord` merges `notes.skins` with defaults on read (defensive; never drops client-visible values).
- `create` strips any client-supplied `notes` so public submitters cannot self-assign skins.
- `update`:
  - validates `notes.skins` keys with `isValidSkinId` and values are booleans;
  - merges submitted skin keys into the existing map key-by-key, so toggling one skin cannot wipe others;
  - leaves all other duck fields untouched.
- Add `search` handler.

### `src/routes/ducks.ts`

- Register `duckRouter.get("/search", checkAdmin, search)` **before** `duckRouter.get("/:id", getById)`.
- Existing routes and middleware unchanged.

## API

### `GET /ducks` — unchanged

Still returns the same bare array and the same fields (now including `notes`, which is additive).

### `GET /ducks/search` (new, admin)

Query params:
- `q` — case-insensitive, regex-escaped match against `name` **or** `assembler`
- `page` — 1-based, clamped
- `limit` — default 20, max 100
- `approved` — `true` | `false` | `all` (default `all`)
- `sort` — default `date_desc` (stable: `date` desc, `_id` desc)

Response:
```json
{ "data": [], "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
```

### `GET /api/skins` (new, admin)

Returns the default catalogue:
```json
[{ "id": "luffy_hat", "label": "Luffy Hat" }]
```

## Admin UI

### `public/admin-review/`

Rewrite from the dropdown-driven single-duck view to:

- **Toolbar**
  - debounced search box (name/assembler, ~300 ms)
  - approved filter: Approved / Pending / All
  - page-size select: 20 (default) / 50 / 100
  - Refresh button
- **Card grid** — responsive `auto-fill, minmax(260px, 1fr)`
  - 3D thumbnail
  - name, assembler
  - approved badge, date
  - active-skin chips
  - Edit button; clicking the card also opens the editor
- **Edit modal**
  - all existing fields (name, assembler, adjectives, bio, body colours, derpy, date, stats)
  - **Skins fieldset**
    - checkbox per default skin and per key already on the duck
    - "Add skin" input (validated slug) to define a new skin ID on that duck
    - saving sends the merged `notes.skins` in the PATCH
  - delete confirmation overlay retained
- **Pager** — Prev / Next / "Page X of Y" + total; search and page-size changes reset to page 1.

### `public/admin-aprove/`

- Keep the card layout.
- Switch to `/ducks/search` with `approved=false`, same search + pagination.
- Switch previews to the shared thumbnail renderer.

### `public/styles.css`

Add: card grid, duck card, thumbnail container, skin chips, pager, modal, toolbar/search styles. Keep existing classes intact.

## 3D previews

### Constraint

Browsers cap simultaneous WebGL contexts (typically ~16). Rendering 20–50 independent `THREE.WebGLRenderer`s per page will silently drop contexts and break previews.

### `public/shared/duckPreview.js`

- Add `skins` support:
  - `createDuckPreview(container, { colors, derpy, skins })`
  - `handle.updateSkins(nextSkins)` for live updates in the modal
- Placeholder skin geometry attached at the head centre (reusing `collectNamedCenters`), sized from the head bounding box, stacked when multiple skins are active:
  - `luffy_hat` → yellow cone + brim cylinder
  - `darth_vader` → black dome/helmet
  - `santa_hat` → red cone + white pompom sphere
  - unknown admin-defined ID → deterministic shape + colour derived from a hash of the ID
- Cache the rig transform (orientation, scale, ground fit) after the first build. `Box3.setFromObject` over 154k vertices per duck is expensive; clones reuse the cached transform.

### `public/shared/duckGallery.js` (new)

- **One** shared hidden WebGL renderer/scene for the whole grid.
- Each card owns a cheap 2D `<canvas>`; frames are copied in with `drawImage`.
- Lazy rendering via `IntersectionObserver`.
- Sequential render queue so only visible cards cost anything.
- In-memory thumbnail cache keyed by duck id + colours + derpy + skins, so paging back and re-opening after edits is instant.
- Cancels the queue and disposes materials on page/search change.

## Docs

`src/docs/openapi.ts`:
- `DuckNotes` / `DuckSkins` schemas; `notes` on `Duck`
- `/ducks/search` with query params and envelope
- `/api/skins`

## Cleanup

- Remove the leftover `const temp = {...}` placeholder in `src/app.ts`.
- Mount the skins endpoint.
- Run `npm run build` and fix any strict-mode type errors.

## Verification checklist

Data:
- [ ] Clone dry-run shows source/destination counts.
- [ ] After clone: `prod` has `api_keys` 1, `ducks` 42, `admins` 2.
- [ ] `test` counts unchanged (never written to).
- [ ] `dev` seeded from `prod`, then backfilled.
- [ ] Every dev duck has `notes.skins` with all default keys.
- [ ] A manually `true` skin value survives a second backfill run.

API:
- [ ] `GET /ducks` response shape unchanged.
- [ ] `GET /ducks/search?limit=2&page=1` returns the envelope.
- [ ] `q` matches both name and assembler.
- [ ] Page 2 is stable and does not repeat/miss records.
- [ ] `limit` over 100 is capped.

Browser:
- [ ] 20-card grid renders without WebGL context loss.
- [ ] Page size 50 works.
- [ ] Search resets to page 1.
- [ ] Toggling a skin persists after refresh.
- [ ] Adding a new skin ID persists and renders a placeholder hat in card + modal preview.

Build:
- [ ] `npm run build` passes.

## Non-goals / deliberate omissions

- No changes to `GET /ducks`, POST/PATCH/DELETE semantics, or existing duck fields.
- No global "add skin to every duck" bulk action (can be added later if wanted).
- The stray `dev.dev` collection is left untouched.
- No commits, pushes, or Railway redeploys during implementation.
- `test` is not dropped until the user confirms the cutover.

## Rollout notes

- Railway production must set `DB_NAME=prod` **before** the first deploy of the new code, or startup will fail by design.
- Local `.env` uses `DB_NAME=dev`.
- Deploy ordering: copy → deploy code with `DB_NAME=prod` → verify → final sync → drop `test`.
- Any submissions made during the cutover window are caught by the final `test` → `prod` sync.
