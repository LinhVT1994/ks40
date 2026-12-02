-- CreateTable
CREATE TABLE "ProductCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'zinc',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_slug_key" ON "ProductCategory"("slug");


ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 40);
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_label_check" CHECK (char_length("label") BETWEEN 1 AND 40);

-- The categories that used to be built in, so existing products keep theirs.
INSERT INTO "ProductCategory" ("id", "slug", "label", "color", "sortOrder", "updatedAt") VALUES
  ('pcat_mcp', 'mcp', 'MCP server', 'orange', 10, CURRENT_TIMESTAMP),
  ('pcat_plugin', 'plugin', 'Plugin / Add-in', 'sky', 20, CURRENT_TIMESTAMP),
  ('pcat_template', 'template', 'Template', 'emerald', 30, CURRENT_TIMESTAMP),
  ('pcat_script', 'script', 'Script / Tool', 'violet', 40, CURRENT_TIMESTAMP),
  ('pcat_other', 'other', 'Khác', 'zinc', 1000, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
