import type { Request, Response } from "express";
import { isValidObjectId, Types } from "mongoose";
import { Duck } from "../models/duck.js";
import { User } from "../models/user.js";
import { getSessionDbUser } from "../middleware/auth.js";
import {
  countEquippedBySkin,
  enforceUserSkinLimits,
  getUserInventory,
  getUsersInventories,
  normalizeNotes,
  parseInventoryPayload,
  prepareInventoryEntries,
} from "../services/skinInventoryService.js";
import {
  decorateDucksWithOwnersAndSkins,
  getDuckSkinState,
  syncUserDuckLists,
} from "../services/userService.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function me(req: Request, res: Response): Promise<void> {
  if (!req.session.user) {
    res.status(401).json({ user: null });
    return;
  }

  const dbUser = await getSessionDbUser(req);
  const name = req.session.user.name?.replace("CMP - ", "");

  let populated = null;
  if (dbUser) {
    populated = await User.findById(dbUser._id)
      .select(
        "email displayName active_ducks pending_ducks skins",
      )
      .lean();
  }

  const skins = populated ? await getUserInventory(populated._id) : [];

  res.json({
    user: req.session.user,
    username: req.session.user.username,
    name,
    dbUser: populated
      ? {
          _id: populated._id,
          email: populated.email,
          displayName: populated.displayName,
          active_ducks: populated.active_ducks,
          pending_ducks: populated.pending_ducks,
          skins,
        }
      : null,
  });
}

async function myDucks(req: Request, res: Response): Promise<void> {
  const user = await getSessionDbUser(req);
  if (!user) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }

  const ducks = await Duck.find({ owner: user._id })
    .sort({ date: -1, _id: -1 })
    .lean();

  res.status(200).json(await decorateDucksWithOwnersAndSkins(ducks));
}

async function mySkins(req: Request, res: Response): Promise<void> {
  const user = await getSessionDbUser(req);
  if (!user) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }

  res.status(200).json(await getUserInventory(user._id));
}

async function setMyDuckSkins(
  req: Request<{ duckId: string }>,
  res: Response,
): Promise<void> {
  const user = await getSessionDbUser(req);
  if (!user) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }

  const { duckId } = req.params;
  if (!isValidObjectId(duckId)) {
    res.status(400).json({ error: "Invalid duck id." });
    return;
  }

  const ownedDucks = await Duck.find({ owner: user._id })
    .select("_id notes skin_equiped")
    .lean();
  const duck = ownedDucks.find((entry) => String(entry._id) === duckId);
  if (!duck) {
    res.status(404).json({ error: "Duck not found." });
    return;
  }

  const rawSkinId = req.body?.skin_id;
  const rawSkins = req.body?.skins;
  let requestedId: string | null = null;

  if (rawSkinId !== undefined) {
    if (rawSkinId !== null && String(rawSkinId).trim() !== "") {
      const value = String(rawSkinId).trim();
      if (!isValidObjectId(value)) {
        res.status(400).json({ error: "Invalid skin id." });
        return;
      }
      requestedId = value;
    }
  } else if (Array.isArray(rawSkins)) {
    if (rawSkins.length > 1) {
      res.status(400).json({ error: "A duck can only wear one skin at a time." });
      return;
    }

    if (rawSkins.length === 1) {
      const value = String(rawSkins[0] ?? "").trim();
      if (!isValidObjectId(value)) {
        res.status(400).json({ error: "Invalid skin id." });
        return;
      }
      requestedId = value;
    }
  } else {
    res.status(400).json({
      error: "skin_id is required. Use null to remove the duck's skin.",
    });
    return;
  }

  const inventory = await getUserInventory(user._id);
  const inventoryById = new Map(
    inventory.map((skin) => [String(skin.skin_id), skin]),
  );

  if (requestedId && !inventoryById.has(requestedId)) {
    res.status(403).json({ error: "That skin is not assigned to you." });
    return;
  }

  const usedElsewhere = countEquippedBySkin(ownedDucks, duckId);

  if (requestedId) {
    const skin = inventoryById.get(requestedId)!;
    const used = usedElsewhere.get(requestedId) ?? 0;

    if (used + 1 > skin.quantity) {
      res.status(409).json({
        error: `${skin.name} is limited to ${skin.quantity} copy/copies and is already equipped on ${used} other duck(s).`,
      });
      return;
    }
  }

  const equipped = requestedId
    ? {
        skin_id: new Types.ObjectId(requestedId),
        name: inventoryById.get(requestedId)!.name,
      }
    : null;

  const existingNotes = normalizeNotes(duck.notes);

  await Duck.updateOne(
    { _id: duckId },
    {
      $set: {
        skin_equiped: equipped,
        notes: existingNotes,
      },
    },
  );

  const state = await getDuckSkinState(duckId);
  res.status(200).json({
    duckId,
    ...state,
    notes: existingNotes,
  });
}

async function listUsers(req: Request, res: Response): Promise<void> {
  try {
    const q = String(req.query.q || "").trim();
    const rawPage = Number.parseInt(String(req.query.page || "1"), 10);
    const rawLimit = Number.parseInt(
      String(req.query.limit || DEFAULT_LIMIT),
      10,
    );
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isFinite(rawLimit)
      ? Math.min(MAX_LIMIT, Math.max(1, rawLimit))
      : DEFAULT_LIMIT;

    const filter: Record<string, unknown> = {};
    if (q) {
      const regex = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ displayName: regex }, { email: regex }];
    }

    const total = await User.countDocuments(filter);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);

    const users =
      total === 0
        ? []
        : await User.find(filter)
            .sort({ displayName: 1, _id: 1 })
            .skip((safePage - 1) * limit)
            .limit(limit)
            .lean();

    const inventories = await getUsersInventories(
      users.map((user) => user._id),
    );
    const data = users.map((user) => ({
      ...user,
      skins: inventories.get(String(user._id)) ?? [],
    }));

    res.status(200).json({
      data,
      page: safePage,
      limit,
      total,
      totalPages,
    });
  } catch (error) {
    console.error("Error listing users:", error);
    res.status(500).json({ error: "Could not list users." });
  }
}

async function userOptions(_req: Request, res: Response): Promise<void> {
  try {
    const users = await User.find()
      .sort({ displayName: 1, _id: 1 })
      .select("_id displayName email")
      .lean();
    res.status(200).json(users);
  } catch (error) {
    console.error("Error listing user options:", error);
    res.status(500).json({ error: "Could not list users." });
  }
}

async function getUser(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id || "");
  if (!isValidObjectId(id)) {
    res.status(400).json({ error: "Invalid user id." });
    return;
  }

  const ownerId = new Types.ObjectId(id);

  try {
    const user = await User.findById(id).lean();
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const ducks = await Duck.find({ owner: ownerId })
      .sort({ date: -1, _id: -1 })
      .lean();

    res.status(200).json({
      user: {
        ...user,
        skins: await getUserInventory(id),
      },
      ducks: await decorateDucksWithOwnersAndSkins(ducks),
    });
  } catch (error) {
    console.error("Error getting user:", error);
    res.status(500).json({ error: "Could not get user." });
  }
}

async function updateUser(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id || "");
  if (!isValidObjectId(id)) {
    res.status(400).json({ error: "Invalid user id." });
    return;
  }

  const parsed = parseInventoryPayload(req.body?.skins);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  try {
    const user = await User.findById(id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const prepared = await prepareInventoryEntries(parsed.entries);
    if (prepared.missing.length > 0) {
      res.status(400).json({ error: "One or more skins do not exist." });
      return;
    }

    user.skins = prepared.entries as never;
    await user.save();

    await enforceUserSkinLimits(id);

    const fresh = await User.findById(id).lean();
    res.status(200).json({
      ...fresh,
      skins: await getUserInventory(id),
    });
  } catch (error) {
    console.error("Error updating user:", error);
    res.status(400).json({ error: "Could not update user." });
  }
}

async function deleteUser(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id || "");
  if (!isValidObjectId(id)) {
    res.status(400).json({ error: "Invalid user id." });
    return;
  }

  const ownerId = new Types.ObjectId(id);

  try {
    const user = await User.findById(id).lean();
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const owned = await Duck.find({ owner: ownerId }).select("_id").lean();
    if (owned.length > 0) {
      const mode = String(req.query.mode || "").toLowerCase();

      if (mode === "cascade") {
        await Duck.deleteMany({ owner: ownerId });
      } else if (mode === "reassign") {
        const reassignTo = String(req.query.reassignTo || "").trim();
        if (
          !isValidObjectId(reassignTo) ||
          String(reassignTo) === String(id)
        ) {
          res.status(400).json({ error: "A valid reassignment user is required." });
          return;
        }

        const target = await User.exists({ _id: reassignTo });
        if (!target) {
          res.status(404).json({ error: "Reassignment user not found." });
          return;
        }

        await Duck.updateMany(
          { owner: ownerId },
          {
            $set: {
              owner: new Types.ObjectId(reassignTo),
              skin_equiped: null,
              notes: {},
            },
          },
        );
        await syncUserDuckLists(reassignTo);
      } else {
        res.status(409).json({
          error:
            "User owns ducks. Choose mode=cascade or mode=reassign&reassignTo=<userId>.",
        });
        return;
      }
    }

    await User.deleteOne({ _id: id });
    res.status(200).json({ message: "User deleted." });
  } catch (error) {
    console.error("Error deleting user:", error);
    res.status(500).json({ error: "Could not delete user." });
  }
}

export {
  me,
  myDucks,
  mySkins,
  setMyDuckSkins,
  listUsers,
  userOptions,
  getUser,
  updateUser,
  deleteUser,
};
