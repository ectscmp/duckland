import { Router } from "express";
import {
  deleteUser,
  getUser,
  listUsers,
  myDucks,
  mySkins,
  setMyDuckSkins,
  updateUser,
  userOptions,
} from "../controllers/user.js";
import { requireAdminApi, requireUserApi } from "../middleware/auth.js";

const userRouter = Router();
const meRouter = Router();

userRouter.get("/options", requireAdminApi, userOptions);
userRouter.get("/", requireAdminApi, listUsers);
userRouter.get("/:id", requireAdminApi, getUser);
userRouter.patch("/:id", requireAdminApi, updateUser);
userRouter.delete("/:id", requireAdminApi, deleteUser);

meRouter.get("/ducks", requireUserApi, myDucks);
meRouter.get("/skins", requireUserApi, mySkins);
meRouter.put(
  "/ducks/:duckId/skins",
  requireUserApi,
  setMyDuckSkins,
);

export { userRouter, meRouter };
