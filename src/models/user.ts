import { model, Schema } from "mongoose";
import type { userInfo } from "../interfaces/userInfo.js";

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
  },
  { timestamps: true },
);

export const User = model<userInfo>("User", userSchema);
