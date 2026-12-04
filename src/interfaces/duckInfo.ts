import type { Types } from "mongoose";

interface duckSkinNote {
  skinId: Types.ObjectId;
  name: string;
}

interface duckNotes {
  skins: duckSkinNote[];
}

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
  type duckSkinNote,
};
