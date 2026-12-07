-- Cộng đồng: AI search the community's questions, their answers and the groups' notes (MCP search_feed_answers), matching
-- Vietnamese with or without accents ("phien ban" finds "phiên bản"). Needs the unaccent extension, a trusted
-- extension that ships with PostgreSQL (contrib): any role allowed to CREATE in the database may add it.
-- Additions only.
CREATE EXTENSION IF NOT EXISTS unaccent;
