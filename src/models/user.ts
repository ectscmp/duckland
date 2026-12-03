import { model, Schema } from "mongoose";
import type { duckSkinAssignment, userInfo } from "../interfaces/userInfo.js";

const duckSkinAssignmentSchema: Schema<duckSkinAssignment> = new Schema(
  {
    duck: { type: Schema.Types.ObjectId, ref: "Duck", required: true },
    skins: [{ type: Schema.Types.ObjectId, ref: "Skin" }],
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
    skins: [{ type: Schema.Types.ObjectId, ref: "Skin" }],
    duck_skins: { type: [duckSkinAssignmentSchema], default: [] },
  },
  { timestamps: true },
);

export const User = model<userInfo>("User", userSchema);
