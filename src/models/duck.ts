import { model, Schema } from "mongoose";
import type {
  duckInfo,
  duckNotes,
  duckParts,
  duckSkinNote,
  duckStats,
} from "../interfaces/duckInfo.js";

const COLORS = [
  "red",
  "blue",
  "green",
  "yellow",
  "pink",
  "purple",
  "brown",
];

const duckParts = new Schema({
  head: { type: String, required: true, enum: COLORS },
  frontLeft: { type: String, required: true, enum: COLORS },
  frontRight: { type: String, required: true, enum: COLORS },
  rearLeft: { type: String, required: true, enum: COLORS },
  rearRight: { type: String, required: true, enum: COLORS },
});

const duckStats: Schema<duckStats> = new Schema({
  strength: { type: Number, required: true, default: 1 },
  health: { type: Number, required: true, default: 1 },
  focus: { type: Number, required: true, default: 1 },
  intelligence: { type: Number, required: true, default: 1 },
  kindness: { type: Number, required: true, default: 1 },
});

const duckSkinNote: Schema<duckSkinNote> = new Schema(
  {
    skinId: { type: Schema.Types.ObjectId, ref: "Skin", required: true },
    name: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const duckNotes: Schema<duckNotes> = new Schema(
  {
    skins: { type: [duckSkinNote], default: [] },
  },
  { _id: false },
);

const duckInfo: Schema<duckInfo> = new Schema({
  name: { type: String, required: true },
  assembler: { type: String, required: true },
  adjectives: { type: [String], required: true },
  body: { type: duckParts, required: true },
  derpy: { type: Boolean, required: true, default: false },
  bio: { type: String, required: true },
  date: { type: Date, required: true },
  approved: { type: Boolean, required: true, default: false },
  owner: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: false,
    index: true,
  },
  stats: { type: duckStats, required: true },
  notes: { type: duckNotes, default: () => ({ skins: [] }) },
});

export const Duck = model<duckInfo>("Duck", duckInfo);
