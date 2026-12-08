const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Duckland API",
    version: "2.0.0",
    description:
      "API documentation for Duckland ducks, users, duck ownership, and skins.",
  },
  servers: [{ url: "/" }],
  tags: [
    { name: "Ducks", description: "Duck CRUD and search" },
    { name: "Users", description: "Admin user and skin assignment management" },
    { name: "Skins", description: "Admin skin catalogue management" },
    { name: "Me", description: "Current-user dashboard endpoints" },
  ],
  components: {
    schemas: {
      DuckColor: {
        type: "string",
        pattern: "^#[0-9A-Fa-f]{6}$",
        example: "#f0d35f",
      },
      DuckParts: {
        type: "object",
        required: ["head", "frontLeft", "frontRight", "rearLeft", "rearRight"],
        properties: {
          head: { $ref: "#/components/schemas/DuckColor" },
          frontLeft: { $ref: "#/components/schemas/DuckColor" },
          frontRight: { $ref: "#/components/schemas/DuckColor" },
          rearLeft: { $ref: "#/components/schemas/DuckColor" },
          rearRight: { $ref: "#/components/schemas/DuckColor" },
        },
      },
      DuckStats: {
        type: "object",
        required: ["strength", "health", "focus", "intelligence", "kindness"],
        properties: {
          strength: { type: "number", example: 5 },
          health: { type: "number", example: 8 },
          focus: { type: "number", example: 7 },
          intelligence: { type: "number", example: 6 },
          kindness: { type: "number", example: 9 },
        },
      },
      OwnerRef: {
        type: "object",
        nullable: true,
        properties: {
          _id: { type: "string", example: "67c60fce854914bf18568eca" },
          displayName: { type: "string", example: "Logan Ullrich" },
          email: { type: "string", example: "logan@example.com" },
        },
      },
      SkinSummary: {
        type: "object",
        required: ["_id", "slug", "name"],
        properties: {
          _id: { type: "string", example: "67c60fce854914bf18568ecb" },
          slug: { type: "string", example: "my_skin" },
          name: { type: "string", example: "My Skin" },
          description: { type: "string" },
          imagePath: { type: "string", example: "skins/images/123-abcd.png" },
          imageMimeType: { type: "string", example: "image/png" },
        },
      },
      Skin: {
        type: "object",
        required: ["_id", "slug", "name"],
        properties: {
          _id: { type: "string", example: "67c60fce854914bf18568ecb" },
          slug: { type: "string", example: "my_skin" },
          name: { type: "string", example: "My Skin" },
          description: { type: "string" },
          imagePath: { type: "string" },
          imageMimeType: { type: "string" },
          modelPath: { type: "string" },
          modelType: { type: "string", enum: ["", "glb", "obj"] },
          assignedUsers: { type: "integer", example: 2 },
          assignedCopies: { type: "integer", example: 3 },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      UserSkin: {
        type: "object",
        required: ["skin_id", "name", "quantity"],
        properties: {
          skin_id: { type: "string", example: "67c60fce854914bf18568ecb" },
          name: { type: "string", example: "Santa Hat" },
          quantity: { type: "integer", minimum: 1, example: 1 },
          slug: { type: "string", example: "santa_hat" },
          description: { type: "string" },
          imagePath: { type: "string" },
          imageMimeType: { type: "string" },
        },
      },
      User: {
        type: "object",
        required: ["_id", "email", "displayName"],
        properties: {
          _id: { type: "string", example: "67c60fce854914bf18568eca" },
          email: { type: "string", example: "logan@example.com" },
          displayName: { type: "string", example: "Logan Ullrich" },
          tenantId: { type: "string" },
          accountId: { type: "string" },
          active_ducks: {
            type: "array",
            items: { type: "string" },
          },
          pending_ducks: {
            type: "array",
            items: { type: "string" },
          },
          skins: {
            type: "array",
            items: { $ref: "#/components/schemas/UserSkin" },
          },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      DuckSkin: {
        type: "object",
        required: ["skin_id", "name"],
        properties: {
          skin_id: { type: "string", example: "67c60fce854914bf18568ecb" },
          name: { type: "string", example: "Santa Hat" },
        },
      },
      DuckSkinInventory: {
        allOf: [
          { $ref: "#/components/schemas/DuckSkin" },
          {
            type: "object",
            required: ["quantity"],
            properties: {
              quantity: { type: "integer", minimum: 1, example: 1 },
            },
          },
        ],
      },
      DuckNotes: {
        type: "object",
        description:
          "Reserved for future notes. The legacy notes.skins field is removed.",
        additionalProperties: true,
      },
      Duck: {
        type: "object",
        required: [
          "name",
          "assembler",
          "adjectives",
          "body",
          "derpy",
          "bio",
          "date",
          "approved",
          "stats",
          "skin_equiped",
          "notes",
        ],
        properties: {
          _id: { type: "string", example: "67c60fce854914bf18568eca" },
          name: { type: "string", example: "Sir Quacksalot" },
          assembler: { type: "string", example: "Logan Ullrich" },
          owner: { $ref: "#/components/schemas/OwnerRef" },
          adjectives: {
            type: "array",
            items: { type: "string" },
            example: ["brave", "chill", "speedy"],
          },
          body: { $ref: "#/components/schemas/DuckParts" },
          derpy: { type: "boolean", example: true },
          bio: {
            type: "string",
            example: "A focused duck with legendary kindness.",
          },
          date: {
            type: "string",
            format: "date-time",
            example: "2026-03-03T00:00:00.000Z",
          },
          approved: { type: "boolean", example: false },
          stats: { $ref: "#/components/schemas/DuckStats" },
          skin_equiped: {
            allOf: [{ $ref: "#/components/schemas/DuckSkin" }],
            nullable: true,
            description:
              "The single skin currently equipped on this duck, or null.",
          },
          available_skins: {
            type: "array",
            items: { $ref: "#/components/schemas/DuckSkinInventory" },
            description:
              "Skins owned by this duck's owner, with owned quantities. Derived from the user inventory.",
          },
          notes: {
            allOf: [{ $ref: "#/components/schemas/DuckNotes" }],
            description:
              "Reserved for future notes. notes.skins no longer exists.",
          },
        },
      },
      DuckCreateRequest: {
        type: "object",
        required: [
          "name",
          "adjectives",
          "body",
          "derpy",
          "bio",
          "date",
          "stats",
        ],
        properties: {
          name: { type: "string" },
          adjectives: { type: "array", items: { type: "string" } },
          body: { $ref: "#/components/schemas/DuckParts" },
          derpy: { type: "boolean" },
          bio: { type: "string" },
          date: { type: "string", format: "date-time" },
          stats: { $ref: "#/components/schemas/DuckStats" },
        },
      },
      DuckUpdateRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          assembler: { type: "string" },
          owner: { type: "string", nullable: true },
          adjectives: { type: "array", items: { type: "string" } },
          body: { $ref: "#/components/schemas/DuckParts" },
          derpy: { type: "boolean" },
          bio: { type: "string" },
          date: { type: "string", format: "date-time" },
          approved: { type: "boolean" },
          stats: { $ref: "#/components/schemas/DuckStats" },
        },
      },
      ErrorResponse: {
        type: "object",
        required: ["error"],
        properties: {
          error: { type: "string" },
        },
      },
    },
  },
  paths: {
    "/ducks": {
      get: {
        tags: ["Ducks"],
        summary: "Get all ducks",
        responses: {
          200: {
            description:
              "All ducks with owner, equipped skin, and derived available skins",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { $ref: "#/components/schemas/Duck" },
                },
              },
            },
          },
          500: {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
      post: {
        tags: ["Ducks"],
        summary: "Create a new duck",
        description:
          "The signed-in user becomes the owner. Assembler, owner, and approved are forced by the server.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/DuckCreateRequest" },
            },
          },
        },
        responses: {
          201: {
            description: "Created duck",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Duck" },
              },
            },
          },
          400: {
            description: "Invalid request body",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          401: {
            description: "Not signed in",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/ducks/search": {
      get: {
        tags: ["Ducks"],
        summary: "Search and paginate ducks (admin)",
        parameters: [
          {
            in: "query",
            name: "q",
            required: false,
            schema: { type: "string" },
            description: "Case-insensitive match against name or assembler.",
          },
          {
            in: "query",
            name: "owner",
            required: false,
            schema: { type: "string" },
            description: "Filter by owner user id.",
          },
          {
            in: "query",
            name: "page",
            required: false,
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            in: "query",
            name: "limit",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 20,
            },
          },
          {
            in: "query",
            name: "approved",
            required: false,
            schema: {
              type: "string",
              enum: ["true", "false", "all"],
              default: "all",
            },
          },
          {
            in: "query",
            name: "sort",
            required: false,
            schema: {
              type: "string",
              enum: ["date_desc", "date_asc", "name_asc", "name_desc"],
              default: "date_desc",
            },
          },
        ],
        responses: {
          200: {
            description: "Paginated ducks",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data", "page", "limit", "total", "totalPages"],
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/Duck" },
                    },
                    page: { type: "integer", example: 1 },
                    limit: { type: "integer", example: 20 },
                    total: { type: "integer", example: 42 },
                    totalPages: { type: "integer", example: 3 },
                  },
                },
              },
            },
          },
          403: {
            description: "Admin access required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          500: {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/ducks/{id}": {
      get: {
        tags: ["Ducks"],
        summary: "Get duck by id",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: {
            description: "Duck",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Duck" },
              },
            },
          },
          400: {
            description: "Invalid id",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
      patch: {
        tags: ["Ducks"],
        summary: "Update a duck (admin)",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/DuckUpdateRequest" },
            },
          },
        },
        responses: {
          200: {
            description: "Updated duck",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Duck" },
              },
            },
          },
          400: {
            description: "Invalid id or body",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          403: {
            description: "Admin access required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
      delete: {
        tags: ["Ducks"],
        summary: "Delete a duck (admin)",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: {
            description: "Deleted",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["message", "duck"],
                  properties: {
                    message: { type: "string", example: "Duck deleted." },
                    duck: { $ref: "#/components/schemas/Duck" },
                  },
                },
              },
            },
          },
          400: {
            description: "Invalid id",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          403: {
            description: "Admin access required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/me": {
      get: {
        tags: ["Me"],
        summary: "Get the signed-in account and database user",
        responses: {
          200: {
            description: "Current account and database user",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    user: { type: "object", nullable: true },
                    username: { type: "string" },
                    name: { type: "string" },
                    dbUser: { $ref: "#/components/schemas/User" },
                  },
                },
              },
            },
          },
          401: {
            description: "Not signed in",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/me/ducks": {
      get: {
        tags: ["Me"],
        summary: "Get the signed-in user's ducks",
        responses: {
          200: {
            description:
              "Owned ducks with equipped skin and derived available skins",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { $ref: "#/components/schemas/Duck" },
                },
              },
            },
          },
          401: {
            description: "Not signed in",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/me/skins": {
      get: {
        tags: ["Me"],
        summary: "Get skins assigned to the signed-in user",
        responses: {
          200: {
            description: "Assigned skin inventory with owned quantities",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { $ref: "#/components/schemas/UserSkin" },
                },
              },
            },
          },
          401: {
            description: "Not signed in",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/me/ducks/{duckId}/skins": {
      put: {
        tags: ["Me"],
        summary: "Set the skin equipped on one owned duck",
        parameters: [
          {
            in: "path",
            name: "duckId",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["skin_id"],
                properties: {
                  skin_id: {
                    type: "string",
                    nullable: true,
                    description:
                      "A skin id from the current user's inventory, or null to remove the duck's skin. A one-item skins array is also accepted for compatibility.",
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Updated duck skin",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    duckId: { type: "string" },
                    skin_equiped: {
                      allOf: [{ $ref: "#/components/schemas/DuckSkin" }],
                      nullable: true,
                    },
                    available_skins: {
                      type: "array",
                      items: { $ref: "#/components/schemas/DuckSkinInventory" },
                    },
                    notes: { $ref: "#/components/schemas/DuckNotes" },
                  },
                },
              },
            },
          },
          400: {
            description: "Invalid request",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          403: {
            description: "Skin not assigned to the user",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          404: {
            description: "Duck not owned by the user",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/users": {
      get: {
        tags: ["Users"],
        summary: "List users (admin)",
        parameters: [
          {
            in: "query",
            name: "q",
            required: false,
            schema: { type: "string" },
            description: "Case-insensitive match against name or email.",
          },
          {
            in: "query",
            name: "page",
            required: false,
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            in: "query",
            name: "limit",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 20,
            },
          },
        ],
        responses: {
          200: {
            description: "Paginated users",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data", "page", "limit", "total", "totalPages"],
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/User" },
                    },
                    page: { type: "integer" },
                    limit: { type: "integer" },
                    total: { type: "integer" },
                    totalPages: { type: "integer" },
                  },
                },
              },
            },
          },
          403: {
            description: "Admin access required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/users/options": {
      get: {
        tags: ["Users"],
        summary: "List lightweight user options (admin)",
        responses: {
          200: {
            description: "User options for owner selectors",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      _id: { type: "string" },
                      displayName: { type: "string" },
                      email: { type: "string" },
                    },
                  },
                },
              },
            },
          },
          403: {
            description: "Admin access required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/users/{id}": {
      get: {
        tags: ["Users"],
        summary: "Get a user and their ducks (admin)",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: {
            description: "User and owned ducks",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    user: { $ref: "#/components/schemas/User" },
                    ducks: {
                      type: "array",
                      items: { $ref: "#/components/schemas/Duck" },
                    },
                  },
                },
              },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
      patch: {
        tags: ["Users"],
        summary: "Replace a user's skin inventory (admin)",
        description:
          "Each entry sets how many copies of a skin the user owns. Quantity 0 removes the skin. A plain array of skin ids is also accepted and treated as one copy each.",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["skins"],
                properties: {
                  skins: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["skin_id", "quantity"],
                      properties: {
                        skin_id: { type: "string" },
                        quantity: { type: "integer", minimum: 0 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Updated user",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/User" },
              },
            },
          },
          400: {
            description: "Invalid request",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
      delete: {
        tags: ["Users"],
        summary: "Delete a user (admin)",
        description:
          "If the user owns ducks, pass mode=cascade or mode=reassign&reassignTo=<userId>.",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
          {
            in: "query",
            name: "mode",
            required: false,
            schema: { type: "string", enum: ["cascade", "reassign"] },
          },
          {
            in: "query",
            name: "reassignTo",
            required: false,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: {
            description: "Deleted",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    message: { type: "string", example: "User deleted." },
                  },
                },
              },
            },
          },
          400: {
            description: "Invalid request",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          409: {
            description: "User owns ducks and no handling mode was provided",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/skins": {
      get: {
        tags: ["Skins"],
        summary: "List the full skin catalogue (admin)",
        responses: {
          200: {
            description: "Skin catalogue",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { $ref: "#/components/schemas/Skin" },
                },
              },
            },
          },
          403: {
            description: "Admin access required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
      post: {
        tags: ["Skins"],
        summary: "Create a skin (admin)",
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["slug", "name"],
                properties: {
                  slug: { type: "string", example: "my_skin" },
                  name: { type: "string", example: "My Skin" },
                  description: { type: "string" },
                  image: {
                    type: "string",
                    format: "binary",
                    description: "PNG, JPEG, or WebP up to 5 MB.",
                  },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Created skin",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Skin" },
              },
            },
          },
          400: {
            description: "Invalid request",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          409: {
            description: "Slug already exists",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/skins/{id}": {
      patch: {
        tags: ["Skins"],
        summary: "Update a skin (admin)",
        description: "Slug is immutable after creation.",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  description: { type: "string" },
                  image: {
                    type: "string",
                    format: "binary",
                    description: "Replacement image.",
                  },
                  removeImage: { type: "boolean" },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Updated skin",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Skin" },
              },
            },
          },
          400: {
            description: "Invalid request",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
      delete: {
        tags: ["Skins"],
        summary: "Delete a skin and cascade unassign it (admin)",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: {
            description: "Deleted",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    message: { type: "string", example: "Skin deleted." },
                    skin: { $ref: "#/components/schemas/Skin" },
                  },
                },
              },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
  },
} as const;

export default openApiSpec;
