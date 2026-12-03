declare module "express-session" {
  interface SessionData {
    user?: {
      username?: string;
      email?: string;
      name?: string;
      tenantId?: string;
      homeAccountId?: string;
      localAccountId?: string;
    };
  }
}

export {};
