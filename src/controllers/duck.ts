import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import type { QueryFilter } from "mongoose";
import type { duckInfo } from "../interfaces/duckInfo.js";
import { Duck } from "../models/duck.js";
import { defaultSkinMap, isValidSkinId } from "../constants/skins.js";

type DuckBody = duckInfo;

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const DEFAULT_SORT: Record<string, 1 | -1> = { date: -1, _id: -1 };
const SORTS: Record<string, Record<string, 1 | -1>> = {
  date_desc: DEFAULT_SORT,
  date_asc: { date: 1, _id: 1 },
  name_asc: { name: 1, _id: 1 },
  name_desc: { name: -1, _id: -1 },
};

function invalidIdResponse(res: Response): void {
  res.status(400).json({ error: "Invalid duck id." });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

//hack here
function normalizeDuckRecord(duck: any) {
  if (duck.date instanceof Date) {
    duck.date = duck.date.toISOString();
  } else if (duck.date && duck.date.$date) {
    duck.date = duck.date.$date;
  }

  const notes = isPlainObject(duck.notes) ? duck.notes : {};
  const skins = isPlainObject(notes.skins) ? notes.skins : {};

  duck.notes = {
    ...notes,
    skins: { ...defaultSkinMap(), ...skins },
  };

  return duck;
}

async function getAll(_req: Request, res: Response): Promise<void> {
  try {
    const ducks = await Duck.find().lean();
    //hack here
    res.status(200).json(ducks.map((d) => normalizeDuckRecord(d)));
  } catch (error) {
    console.error("Error getting ducks:", error);
    res.status(500).json({ error: "Could not get ducks." });
  }
}

async function getById(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    invalidIdResponse(res);
    return;
  }

  try {
    const duck = await Duck.findById(id).lean();
    if (!duck) {
      res.status(404).json({ error: "Duck not found." });
      return;
    }
    //hack here
    res.status(200).json(normalizeDuckRecord(duck));
  } catch (error) {
    console.error("Error getting duck by id:", error);
    res.status(500).json({ error: "Could not get duck." });
  }
}

async function search(req: Request, res: Response): Promise<void> {
  try {
    const q = String(req.query.q ?? "").trim();
    const rawPage = Number.parseInt(String(req.query.page ?? "1"), 10);
    const rawLimit = Number.parseInt(String(req.query.limit ?? DEFAULT_LIMIT), 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isFinite(rawLimit)
      ? Math.min(MAX_LIMIT, Math.max(1, rawLimit))
      : DEFAULT_LIMIT;

    const approved = String(req.query.approved ?? "all").toLowerCase();
    const filter: QueryFilter<duckInfo> = {};

    if (approved === "true") {
      filter.approved = true;
    } else if (approved === "false") {
      filter.approved = false;
    }

    if (q) {
      const query = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ name: query }, { assembler: query }];
    }

    const sortKey = String(req.query.sort ?? "date_desc");
    const sort = SORTS[sortKey] ?? DEFAULT_SORT;

    const total = await Duck.countDocuments(filter);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);

    const ducks =
      total === 0
        ? []
        : await Duck.find(filter)
            .sort(sort)
            .skip((safePage - 1) * limit)
            .limit(limit)
            .lean();

    res.status(200).json({
      data: ducks.map((d) => normalizeDuckRecord(d)),
      page: safePage,
      limit,
      total,
      totalPages,
    });
  } catch (error) {
    console.error("Error searching ducks:", error);
    res.status(500).json({ error: "Could not search ducks." });
  }
}

async function create(
  req: Request<unknown, unknown, DuckBody>,
  res: Response,
): Promise<void> {
  try {
    const body: Partial<DuckBody> = { ...req.body };
    // Notes are admin-controlled; public submissions must not set them.
    delete body.notes;

    const duck = await Duck.create(body);
    res.status(201).json(duck);
  } catch (error) {
    console.error("Error creating duck:", error);
    res
      .status(400)
      .json({ error: "Could not create duck. Check request body." });
  }
}

async function update(
  req: Request<{ id: string }, unknown, Partial<DuckBody>>,
  res: Response,
): Promise<void> {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    invalidIdResponse(res);
    return;
  }

  try {
    const body: Partial<DuckBody> = { ...req.body };
    const rawNotes = body.notes as unknown;
    delete body.notes;

    if (body.date) {
      body.date = new Date(body.date);
    }

    const setOps: Record<string, unknown> = { ...body };

    if (rawNotes !== undefined) {
      if (!isPlainObject(rawNotes)) {
        res.status(400).json({ error: "notes must be an object." });
        return;
      }

      const rawSkins = rawNotes.skins;
      if (rawSkins !== undefined) {
        if (!isPlainObject(rawSkins)) {
          res.status(400).json({ error: "notes.skins must be an object." });
          return;
        }

        for (const [skinId, active] of Object.entries(rawSkins)) {
          if (!isValidSkinId(skinId)) {
            res.status(400).json({ error: `Invalid skin id: ${skinId}` });
            return;
          }
          if (typeof active !== "boolean") {
            res.status(400).json({
              error: `Skin value for ${skinId} must be a boolean.`,
            });
            return;
          }
          setOps[`notes.skins.${skinId}`] = active;
        }
      }
    }

    if (Object.keys(setOps).length === 0) {
      res.status(400).json({ error: "No valid fields to update." });
      return;
    }

    const duck = await Duck.findByIdAndUpdate(
      id,
      { $set: setOps },
      {
        returnDocument: "after",
        runValidators: true,
      },
    ).lean();

    if (!duck) {
      res.status(404).json({ error: "Duck not found." });
      return;
    }

    res.status(200).json(normalizeDuckRecord(duck));
  } catch (error) {
    console.error("Error updating duck:", error);
    res
      .status(400)
      .json({ error: "Could not update duck. Check request body." });
  }
}

async function remove(
  req: Request<{ id: string }>,
  res: Response,
): Promise<void> {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    invalidIdResponse(res);
    return;
  }

  try {
    const duck = await Duck.findByIdAndDelete(id).lean();
    if (!duck) {
      res.status(404).json({ error: "Duck not found." });
      return;
    }
    res.status(200).json({ message: "Duck deleted.", duck });
  } catch (error) {
    console.error("Error deleting duck:", error);
    res.status(500).json({ error: "Could not delete duck." });
  }
}

export { getAll, getById, search, create, update, remove };
