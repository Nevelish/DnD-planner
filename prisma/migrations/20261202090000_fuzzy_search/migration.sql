-- Fuzzy search: pg_trgm compares words by their letter patterns (so typos
-- and other word forms still match), and unaccent lets "motley" find
-- "Mötley". Both ship with PostgreSQL and are trusted extensions, so the
-- database's owner can enable them.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
