import { Router } from "express";
import {
  create,
  getAll,
  getById,
  remove,
  search,
  update,
} from "../controllers/duck.js";
import { requireAdminApi, requireUserApi } from "../middleware/auth.js";

const duckRouter = Router();

duckRouter.get("/", getAll);
duckRouter.get("/search", requireAdminApi, search);
duckRouter.get("/:id", getById);
duckRouter.post("/", requireUserApi, create);
duckRouter.patch("/:id", requireAdminApi, update);
duckRouter.delete("/:id", requireAdminApi, remove);

export default duckRouter;
