import type { Types } from "mongoose";

interface userSkin {
  skin_id: Types.ObjectId;
  name: string;
  quantity: number;
}

interface userInfo {
  email: string;
  displayName: string;
  tenantId: string;
  accountId: string;
  active_ducks: Types.ObjectId[];
  pending_ducks: Types.ObjectId[];
  skins: userSkin[];
  createdAt: Date;
  updatedAt: Date;
}

export { type userInfo, type userSkin };
