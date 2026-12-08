import { model, Schema } from "mongoose";
import type { userInfo, userSkin } from "../interfaces/userInfo.js";

const userSkinSchema: Schema<userSkin> = new Schema(
  {
    skin_id: { type: Schema.Types.ObjectId, ref: "Skin", required: true },
    name: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
  },
  { _id: false },
);

const userSchema: Schema<userInfo> = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    displayName: { type: String, required: true, trim: true },
    tenantId: { type: String, default: "" },
    accountId: { type: String, default: "" },
    active_ducks: [{ type: Schema.Types.ObjectId, ref: "Duck" }],
    pending_ducks: [{ type: Schema.Types.ObjectId, ref: "Duck" }],
    skins: { type: [userSkinSchema], default: [] },
  },
  { timestamps: true },
);

export const User = model<userInfo>("User", userSchema);
