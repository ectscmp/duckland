import { Router } from "express";
import {
  create,
  list,
  remove,
  update,
} from "../controllers/skin.js";
import { imageUploadMiddleware } from "../lib/uploads.js";
import { requireAdminApi } from "../middleware/auth.js";

const skinRouter = Router();

skinRouter.get("/", requireAdminApi, list);
skinRouter.post("/", requireAdminApi, imageUploadMiddleware, create);
skinRouter.patch("/:id", requireAdminApi, imageUploadMiddleware, update);
skinRouter.delete("/:id", requireAdminApi, remove);

export default skinRouter;
