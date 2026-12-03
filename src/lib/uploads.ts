import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";

const fallbackRoot = path.resolve(process.cwd(), "data");

export const uploadRoot = path.resolve(
  process.env.UPLOAD_ROOT?.trim() ||
    process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim() ||
    fallbackRoot,
);

export const skinsImageDir = path.join(uploadRoot, "skins", "images");
export const skinsModelDir = path.join(uploadRoot, "skins", "models");

export function ensureUploadDirs(): void {
  fs.mkdirSync(skinsImageDir, { recursive: true });
  fs.mkdirSync(skinsModelDir, { recursive: true });
}

ensureUploadDirs();

const IMAGE_EXTENSIONS = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
]);

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    ensureUploadDirs();
    callback(null, skinsImageDir);
  },
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const name = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${extension}`;
    callback(null, name);
  },
});

const imageUpload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const expectedMime = IMAGE_EXTENSIONS.get(extension);
    const mimeMatches =
      expectedMime === "image/jpeg"
        ? file.mimetype === "image/jpeg" || file.mimetype === "image/jpg"
        : file.mimetype === expectedMime;

    if (!expectedMime || !mimeMatches) {
      callback(
        new Error("Images must be PNG, JPEG, or WebP files up to 5 MB."),
      );
      return;
    }

    callback(null, true);
  },
});

export function imageUploadMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  imageUpload.single("image")(req, res, (error) => {
    if (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : "Could not upload that image.",
      });
      return;
    }

    next();
  });
}

export function relativeUploadPath(absolutePath: string): string {
  return path.relative(uploadRoot, absolutePath).split(path.sep).join("/");
}

export function absoluteUploadPath(relativePath: string): string | null {
  if (!relativePath) {
    return null;
  }

  const absolutePath = path.resolve(uploadRoot, relativePath);
  const rootWithSeparator = `${uploadRoot}${path.sep}`;

  if (absolutePath !== uploadRoot && !absolutePath.startsWith(rootWithSeparator)) {
    return null;
  }

  return absolutePath;
}

export async function deleteUploadFile(relativePath: string): Promise<void> {
  const absolutePath = absoluteUploadPath(relativePath);
  if (!absolutePath) {
    return;
  }

  try {
    await fs.promises.unlink(absolutePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("Could not delete upload:", error);
    }
  }
}

export function uploadedFileRelativePath(
  file: Express.Multer.File | undefined,
): string {
  return file ? relativeUploadPath(file.path) : "";
}
