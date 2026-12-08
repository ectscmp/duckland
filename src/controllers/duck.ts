import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import type { QueryFilter } from "mongoose";
import type { duckInfo } from "../interfaces/duckInfo.js";
import { Duck } from "../models/duck.js";
import { User } from "../models/user.js";
import { getSessionDbUser } from "../middleware/auth.js";
import {
  decorateDucksWithOwnersAndSkins,
  syncUserDuckLists,
  setDuckOwner,
} from "../services/userService.js";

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

function normalizeDuckRecord(duck: any) {
  if (duck.date instanceof Date) {
    duck.date = duck.date.toISOString();
  } else if (duck.date && duck.date.$date) {
    duck.date = duck.date.$date;
  }

  return duck;
}

async function prepareDucks(ducks: any[]): Promise<any[]> {
  const decorated = await decorateDucksWithOwnersAndSkins(ducks);
  return decorated.map((duck) => normalizeDuckRecord(duck));
}

async function getAll(_req: Request, res: Response): Promise<void> {
  try {
    const ducks = await Duck.find().lean();
    res.status(200).json(await prepareDucks(ducks));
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

    const [prepared] = await prepareDucks([duck]);
    res.status(200).json(prepared);
  } catch (error) {
    console.error("Error getting duck by id:", error);
    res.status(500).json({ error: "Could not get duck." });
  }
}

async function search(req: Request, res: Response): Promise<void> {
  try {
    const q = String(req.query.q ?? "").trim();
    const rawPage = Number.parseInt(String(req.query.page ?? "1"), 10);
    const rawLimit = Number.parseInt(
      String(req.query.limit ?? DEFAULT_LIMIT),
      10,
    );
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

    const owner = String(req.query.owner ?? "").trim();
    if (owner) {
      if (!isValidObjectId(owner)) {
        res.status(400).json({ error: "Invalid owner id." });
        return;
      }
      filter.owner = owner;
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
      data: await prepareDucks(ducks),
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
    const user = await getSessionDbUser(req as any);
    if (!user) {
      res.status(401).json({ error: "Not signed in." });
      return;
    }

    const body: Record<string, unknown> = { ...req.body };
    delete body.owner;
    delete body.assembler;
    delete body.approved;
    delete body.notes;
    delete body.skin_equiped;
    delete body.available_skins;
    delete body.skins;

    const duck = await Duck.create({
      ...body,
      assembler: user.displayName,
      owner: user._id,
      approved: false,
      skin_equiped: null,
      notes: {},
    });

    await syncUserDuckLists(user._id);

    const [prepared] = await prepareDucks([duck.toObject()]);
    res.status(201).json(prepared);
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
    const existing = await Duck.findById(id).select("owner approved").lean();
    if (!existing) {
      res.status(404).json({ error: "Duck not found." });
      return;
    }

    const body: Record<string, any> = { ...req.body };
    delete body.notes;
    delete body.skin_equiped;
    delete body.available_skins;
    delete body.skins;

    const ownerProvided = Object.prototype.hasOwnProperty.call(body, "owner");
    const rawOwner = body.owner;
    delete body.owner;

    let nextOwner: string | null = existing.owner
      ? String(existing.owner)
      : null;

    if (ownerProvided) {
      if (rawOwner === null || rawOwner === "") {
        nextOwner = null;
      } else if (isValidObjectId(rawOwner)) {
        const ownerExists = await User.exists({ _id: rawOwner });
        if (!ownerExists) {
          res.status(400).json({ error: "Owner not found." });
          return;
        }
        nextOwner = String(rawOwner);
      } else {
        res.status(400).json({ error: "Invalid owner id." });
        return;
      }
    }

    if (body.date) {
      body.date = new Date(body.date);
    }

    const setOps: Record<string, unknown> = { ...body };
    const ownerChanged =
      ownerProvided && String(existing.owner || "") !== String(nextOwner || "");

    if (Object.keys(setOps).length > 0) {
      await Duck.findByIdAndUpdate(
        id,
        { $set: setOps },
        {
          returnDocument: "after",
          runValidators: true,
        },
      );
    } else if (!ownerChanged) {
      res.status(400).json({ error: "No valid fields to update." });
      return;
    }

    if (ownerChanged) {
      await setDuckOwner(id, nextOwner);
    } else if (
      Object.prototype.hasOwnProperty.call(body, "approved") ||
      ownerProvided
    ) {
      if (existing.owner) {
        await syncUserDuckLists(String(existing.owner));
      }
    }

    const duck = await Duck.findById(id).lean();
    if (!duck) {
      res.status(404).json({ error: "Duck not found." });
      return;
    }

    const [prepared] = await prepareDucks([duck]);
    res.status(200).json(prepared);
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

    if (duck.owner) {
      await syncUserDuckLists(duck.owner);
    }

    res.status(200).json({
      message: "Duck deleted.",
      duck: normalizeDuckRecord(duck),
    });
  } catch (error) {
    console.error("Error deleting duck:", error);
    res.status(500).json({ error: "Could not delete duck." });
  }
}

export { getAll, getById, search, create, update, remove };
