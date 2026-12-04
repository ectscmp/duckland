import type { Types } from "mongoose";

interface userInfo {
  email: string;
  displayName: string;
  tenantId: string;
  accountId: string;
  active_ducks: Types.ObjectId[];
  pending_ducks: Types.ObjectId[];
  skins: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export { type userInfo };
