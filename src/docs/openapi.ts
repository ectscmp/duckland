const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Duckland API",
    version: "1.0.0",
    description: "API documentation for Duckland duck management endpoints.",
  },
  servers: [{ url: "/" }],
  tags: [{ name: "Ducks", description: "Duck CRUD operations" }],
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
      DuckNotes: {
        type: "object",
        required: ["skins"],
        properties: {
          skins: {
            type: "object",
            additionalProperties: { type: "boolean" },
            example: { luffy_hat: true, darth_vader: false, santa_hat: false },
          },
        },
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
          "notes",
        ],
        properties: {
          _id: { type: "string", example: "67c60fce854914bf18568eca" },
          name: { type: "string", example: "Sir Quacksalot" },
          assembler: { type: "string", example: "Blandd" },
          adjectives: {
            type: "array",
            items: { type: "string" },
            example: ["brave", "chill", "speedy"],
          },
          body: { $ref: "#/components/schemas/DuckParts" },
          derpy: { type: "boolean", example: true },
          bio: { type: "string", example: "A focused duck with legendary kindness." },
          date: { type: "string", format: "date-time", example: "2026-03-03T00:00:00.000Z" },
          approved: { type: "boolean", example: false },
          stats: { $ref: "#/components/schemas/DuckStats" },
          notes: { $ref: "#/components/schemas/DuckNotes" },
        },
      },
      DuckCreateRequest: {
        allOf: [{ $ref: "#/components/schemas/Duck" }],
      },
      DuckUpdateRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          assembler: { type: "string" },
          adjectives: { type: "array", items: { type: "string" } },
          body: { $ref: "#/components/schemas/DuckParts" },
          derpy: { type: "boolean" },
          bio: { type: "string" },
          date: { type: "string", format: "date-time" },
          approved: { type: "boolean" },
          stats: { $ref: "#/components/schemas/DuckStats" },
          notes: { $ref: "#/components/schemas/DuckNotes" },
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
            description: "All ducks",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Duck" } },
              },
            },
          },
          500: {
            description: "Server error",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
        },
      },
      post: {
        tags: ["Ducks"],
        summary: "Create a new duck",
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
              "application/json": { schema: { $ref: "#/components/schemas/Duck" } },
            },
          },
          400: {
            description: "Invalid request body",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
        },
      },
    },
    "/ducks/search": {
      get: {
        tags: ["Ducks"],
        summary: "Search and paginate ducks",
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
            name: "page",
            required: false,
            schema: { type: "integer", minimum: 1, default: 1 },
          },
          {
            in: "query",
            name: "limit",
            required: false,
            schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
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
              "application/json": { schema: { $ref: "#/components/schemas/Duck" } },
            },
          },
          400: {
            description: "Invalid id",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
          500: {
            description: "Server error",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
        },
      },
      patch: {
        tags: ["Ducks"],
        summary: "Update a duck",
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
              "application/json": { schema: { $ref: "#/components/schemas/Duck" } },
            },
          },
          400: {
            description: "Invalid id or body",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
        },
      },
      delete: {
        tags: ["Ducks"],
        summary: "Delete a duck",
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
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
          404: {
            description: "Not found",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
          500: {
            description: "Server error",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
        },
      },
    },
    "/api/skins": {
      get: {
        tags: ["Ducks"],
        summary: "List default duck skins",
        responses: {
          200: {
            description: "Default skin catalogue",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["id", "label"],
                    properties: {
                      id: { type: "string", example: "luffy_hat" },
                      label: { type: "string", example: "Luffy Hat" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

export default openApiSpec;
