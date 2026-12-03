import { model, Schema } from "mongoose";
import type { skinInfo } from "../interfaces/skinInfo.js";

const skinSchema: Schema<skinInfo> = new Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9_]{1,40}$/,
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    imagePath: { type: String, default: "" },
    imageMimeType: { type: String, default: "" },
    modelPath: { type: String, default: "" },
    modelType: { type: String, default: "" },
  },
  { timestamps: true },
);

export const Skin = model<skinInfo>("Skin", skinSchema);
