import type { Types } from "mongoose";

interface duckSkinAssignment {
  duck: Types.ObjectId;
  skins: Types.ObjectId[];
}

interface userInfo {
  email: string;
  displayName: string;
  tenantId: string;
  accountId: string;
  active_ducks: Types.ObjectId[];
  pending_ducks: Types.ObjectId[];
  skins: Types.ObjectId[];
  duck_skins: duckSkinAssignment[];
  createdAt: Date;
  updatedAt: Date;
}

export { type userInfo, type duckSkinAssignment };
