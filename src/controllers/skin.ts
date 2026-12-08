import type { Request, Response } from "express";
import { isValidObjectId, Types } from "mongoose";
import { isValidSkinSlug } from "../constants/skins.js";
import {
  deleteUploadFile,
  uploadedFileRelativePath,
} from "../lib/uploads.js";
import { Skin } from "../models/skin.js";
import { Duck } from "../models/duck.js";
import { User } from "../models/user.js";

async function list(_req: Request, res: Response): Promise<void> {
  try {
    const [skins, counts] = await Promise.all([
      Skin.find().sort({ name: 1 }).lean(),
      User.aggregate([
        { $unwind: "$skins" },
        {
          $group: {
            _id: { $ifNull: ["$skins.skin_id", "$skins"] },
            count: { $sum: 1 },
            copies: { $sum: { $ifNull: ["$skins.quantity", 1] } },
          },
        },
      ]),
    ]);

    const countsById = new Map(
      counts.map((entry) => [
        String(entry._id),
        {
          users: Number(entry.count) || 0,
          copies: Number(entry.copies) || 0,
        },
      ]),
    );

    res.status(200).json(
      skins.map((skin) => {
        const stats = countsById.get(String(skin._id));
        return {
          ...skin,
          assignedUsers: stats?.users || 0,
          assignedCopies: stats?.copies || 0,
        };
      }),
    );
  } catch (error) {
    console.error("Error listing skins:", error);
    res.status(500).json({ error: "Could not list skins." });
  }
}

async function create(req: Request, res: Response): Promise<void> {
  const uploadedPath = uploadedFileRelativePath(req.file);

  try {
    const slug = String(req.body.slug || "")
      .trim()
      .toLowerCase();
    const name = String(req.body.name || "").trim();
    const description = String(req.body.description || "").trim();

    if (!isValidSkinSlug(slug)) {
      await deleteUploadFile(uploadedPath);
      res.status(400).json({
        error:
          "Skin slug must be lowercase letters, numbers, or underscores (max 40).",
      });
      return;
    }

    if (!name) {
      await deleteUploadFile(uploadedPath);
      res.status(400).json({ error: "Skin name is required." });
      return;
    }

    const existing = await Skin.exists({ slug });
    if (existing) {
      await deleteUploadFile(uploadedPath);
      res.status(409).json({ error: "A skin with that slug already exists." });
      return;
    }

    const skin = await Skin.create({
      slug,
      name,
      description,
      imagePath: uploadedPath,
      imageMimeType: req.file?.mimetype || "",
    });

    res.status(201).json(skin);
  } catch (error) {
    await deleteUploadFile(uploadedPath);
    console.error("Error creating skin:", error);
    res.status(400).json({ error: "Could not create skin." });
  }
}

async function update(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const uploadedPath = uploadedFileRelativePath(req.file);

  if (!isValidObjectId(id)) {
    await deleteUploadFile(uploadedPath);
    res.status(400).json({ error: "Invalid skin id." });
    return;
  }

  try {
    const skin = await Skin.findById(id);
    if (!skin) {
      await deleteUploadFile(uploadedPath);
      res.status(404).json({ error: "Skin not found." });
      return;
    }

    const name = req.body.name;
    const previousName = skin.name;
    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (!trimmed) {
        await deleteUploadFile(uploadedPath);
        res.status(400).json({ error: "Skin name cannot be empty." });
        return;
      }
      skin.name = trimmed;
    }

    if (req.body.description !== undefined) {
      skin.description = String(req.body.description).trim();
    }

    const oldImagePath = skin.imagePath;
    const oldModelPath = skin.modelPath;

    if (req.file) {
      skin.imagePath = uploadedPath;
      skin.imageMimeType = req.file.mimetype;
    } else if (String(req.body.removeImage || "").toLowerCase() === "true") {
      skin.imagePath = "";
      skin.imageMimeType = "";
    }

    await skin.save();

    if (skin.name !== previousName) {
      await Promise.all([
        User.updateMany(
          { "skins.skin_id": skin._id },
          { $set: { "skins.$[entry].name": skin.name } },
          { arrayFilters: [{ "entry.skin_id": skin._id }] },
        ),
        Duck.updateMany(
          { "skin_equiped.skin_id": skin._id },
          { $set: { "skin_equiped.name": skin.name } },
        ),
      ]);
    }

    if (oldImagePath && oldImagePath !== skin.imagePath) {
      await deleteUploadFile(oldImagePath);
    }
    if (oldModelPath && oldModelPath !== skin.modelPath) {
      await deleteUploadFile(oldModelPath);
    }

    res.status(200).json(skin);
  } catch (error) {
    await deleteUploadFile(uploadedPath);
    console.error("Error updating skin:", error);
    res.status(400).json({ error: "Could not update skin." });
  }
}

async function remove(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id || "");
  if (!isValidObjectId(id)) {
    res.status(400).json({ error: "Invalid skin id." });
    return;
  }

  try {
    const skin = await Skin.findById(id).lean();
    if (!skin) {
      res.status(404).json({ error: "Skin not found." });
      return;
    }

    const skinObjectId = new Types.ObjectId(id);

    await Promise.all([
      User.updateMany(
        { "skins.skin_id": skinObjectId },
        { $pull: { skins: { skin_id: skinObjectId } } },
      ),
      User.collection.updateMany(
        { skins: skinObjectId },
        { $pull: { skins: skinObjectId } } as never,
      ),
      Duck.updateMany(
        { "skin_equiped.skin_id": skinObjectId },
        { $set: { skin_equiped: null } },
      ),
    ]);

    await deleteUploadFile(skin.imagePath);
    await deleteUploadFile(skin.modelPath);
    await Skin.deleteOne({ _id: id });

    res.status(200).json({ message: "Skin deleted.", skin });
  } catch (error) {
    console.error("Error deleting skin:", error);
    res.status(500).json({ error: "Could not delete skin." });
  }
}

export { list, create, update, remove };
