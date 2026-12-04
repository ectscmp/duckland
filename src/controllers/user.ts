import type { Request, Response } from "express";
import { isValidObjectId, Types } from "mongoose";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";
import { getSessionDbUser } from "../middleware/auth.js";
import {
  decorateDucksWithOwnersAndSkins,
  getEffectiveSkinsForDuck,
  syncUserDuckLists,
} from "../services/userService.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function uniqueIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return [
    ...new Set(
      value
        .map((entry) => String(entry || "").trim())
        .filter((entry) => isValidObjectId(entry)),
    ),
  ];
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
      .populate("skins", "_id slug name description imagePath imageMimeType")
      .lean();
  }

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
          skins: populated.skins,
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

  const populated = await User.findById(user._id)
    .populate("skins", "_id slug name description imagePath imageMimeType")
    .lean();

  res.status(200).json(populated?.skins || []);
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

  const duck = await Duck.findOne({ _id: duckId, owner: user._id })
    .select("_id notes")
    .lean();
  if (!duck) {
    res.status(404).json({ error: "Duck not found." });
    return;
  }

  const rawSkins = req.body?.skins;
  if (!Array.isArray(rawSkins)) {
    res.status(400).json({ error: "skins must be an array of skin ids." });
    return;
  }

  const requested = uniqueIds(rawSkins);
  if (requested.length !== rawSkins.length) {
    res.status(400).json({ error: "One or more skin ids are invalid." });
    return;
  }

  const available = new Set((user.skins || []).map((id) => String(id)));
  if (requested.some((id) => !available.has(id))) {
    res.status(403).json({ error: "That skin is not assigned to you." });
    return;
  }

  const skinDocs =
    requested.length === 0
      ? []
      : await Skin.find({ _id: { $in: requested } })
          .select("_id name")
          .lean();
  const skinsById = new Map(
    skinDocs.map((skin) => [String(skin._id), skin]),
  );

  if (skinDocs.length !== requested.length) {
    res.status(400).json({ error: "One or more skins do not exist." });
    return;
  }

  const notes = requested.map((id) => ({
    skinId: new Types.ObjectId(id),
    name: skinsById.get(id)!.name,
  }));

  const existingNotes =
    duck.notes && typeof duck.notes === "object" ? duck.notes : {};

  await Duck.updateOne(
    { _id: duckId },
    { $set: { notes: { ...existingNotes, skins: notes } } },
  );

  res.status(200).json({
    duckId,
    notes: { skins: notes },
    skins: await getEffectiveSkinsForDuck(duckId),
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
            .populate("skins", "_id slug name description imagePath")
            .lean();

    res.status(200).json({
      data: users,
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
    const user = await User.findById(id)
      .populate("skins", "_id slug name description imagePath")
      .lean();
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const ducks = await Duck.find({ owner: ownerId })
      .sort({ date: -1, _id: -1 })
      .lean();

    res.status(200).json({
      user,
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

  if (!Array.isArray(req.body?.skins)) {
    res.status(400).json({ error: "skins must be an array." });
    return;
  }

  const requested = uniqueIds(req.body.skins);
  if (requested.length !== req.body.skins.length) {
    res.status(400).json({ error: "One or more skin ids are invalid." });
    return;
  }

  try {
    const user = await User.findById(id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    if (requested.length > 0) {
      const found = await Skin.countDocuments({ _id: { $in: requested } });
      if (found !== requested.length) {
        res.status(400).json({ error: "One or more skins do not exist." });
        return;
      }
    }

    const allowed = new Set(requested);
    user.skins = requested as any;
    await user.save();

    const ownedDucks = await Duck.find({ owner: id })
      .select("_id notes")
      .lean();
    const updates = [];

    for (const duck of ownedDucks) {
      const current = Array.isArray(duck.notes?.skins)
        ? duck.notes.skins
        : [];
      const kept = current.filter((note: any) =>
        allowed.has(String(note?.skinId ?? note?._id ?? note)),
      );
      if (kept.length !== current.length) {
        const existingNotes =
          duck.notes && typeof duck.notes === "object" ? duck.notes : {};
        updates.push({
          updateOne: {
            filter: { _id: duck._id },
            update: {
              $set: { notes: { ...existingNotes, skins: kept } },
            },
          },
        });
      }
    }

    if (updates.length > 0) {
      await Duck.bulkWrite(updates);
    }

    const populated = await User.findById(id)
      .populate("skins", "_id slug name description imagePath")
      .lean();

    res.status(200).json(populated);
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
              notes: { skins: [] },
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
