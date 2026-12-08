import type { Types } from "mongoose";

interface duckSkin {
  skin_id: Types.ObjectId;
  name: string;
}

interface duckSkinInventory extends duckSkin {
  quantity: number;
}

type duckNotes = Record<string, unknown>;

interface duckInfo {
  name: string;
  assembler: string;
  adjectives: string[];
  body: duckParts;
  derpy: boolean; //default to true, remove comment after edits
  bio: string;
  date: Date;
  approved: boolean;
  owner?: Types.ObjectId;
  stats: duckStats;
  skin_equiped: duckSkin | null;
  available_skins?: duckSkinInventory[];
  notes?: duckNotes;
}

interface duckStats {
  strength: number;
  health: number;
  focus: number;
  intelligence: number;
  kindness: number;
}

type duckColor = `${string}`;

interface duckParts {
  head: duckColor;
  frontLeft: duckColor;
  frontRight: duckColor;
  rearLeft: duckColor;
  rearRight: duckColor;
}

export {
  type duckInfo,
  type duckStats,
  type duckParts,
  type duckColor,
  type duckNotes,
  type duckSkin,
  type duckSkinInventory,
};
