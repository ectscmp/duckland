import { model, Schema } from "mongoose";
import type {
  duckParts,
  duckStats,
  duckInfo,
  duckNotes,
} from "../interfaces/duckInfo.js";
import { defaultSkinMap } from "../constants/skins.js";

const COLORS = [
  "red",
  "blue",
  "green",
  "yellow",
  "pink",
  "purple",
  "brown"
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

const duckNotes: Schema<duckNotes> = new Schema(
  {
    skins: {
      type: Map,
      of: Boolean,
      required: true,
      default: () => defaultSkinMap(),
    },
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
  stats: { type: duckStats, required: true },
  notes: {
    type: duckNotes,
    required: true,
    default: () => ({ skins: defaultSkinMap() }),
  },
});

export const Duck = model<duckInfo>("Duck", duckInfo);
