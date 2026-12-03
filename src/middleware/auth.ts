import type { NextFunction, Request, Response } from "express";
import { Admin } from "../models/admin.js";
import { ensureUserFromAccount } from "../services/userService.js";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function findAdminForSession(req: Request): Promise<boolean> {
  const email = String(req.session.user?.username || "").trim();
  if (!email) {
    return false;
  }

  const admin = await Admin.findOne({
    email: new RegExp(`^${escapeRegex(email)}$`, "i"),
  });
  return Boolean(admin);
}

async function requireUserPage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.session.user) {
    res.redirect("/");
    return;
  }
  next();
}

async function requireAdminPage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.session.user) {
    res.redirect("/");
    return;
  }

  if (!(await findAdminForSession(req))) {
    res.redirect("/?admin_issue=true");
    return;
  }

  next();
}

async function requireUserApi(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.session.user) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }
  next();
}

async function requireAdminApi(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.session.user) {
    res.status(401).json({ error: "Not signed in." });
    return;
  }

  if (!(await findAdminForSession(req))) {
    res.status(403).json({ error: "Admin access required." });
    return;
  }

  next();
}

async function getSessionDbUser(req: Request) {
  return ensureUserFromAccount(req.session.user);
}

export {
  requireUserPage,
  requireAdminPage,
  requireUserApi,
  requireAdminApi,
  getSessionDbUser,
};
