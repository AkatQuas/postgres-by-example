CREATE EXTENSION IF NOT EXISTS vector;

DROP TABLE IF EXISTS docs_hybrid;
CREATE TABLE docs_hybrid (
  id        integer PRIMARY KEY,
  title     text NOT NULL,
  body      text NOT NULL,
  embedding vector(3) NOT NULL,
  search_tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', title || ' ' || body)) STORED
);

INSERT INTO docs_hybrid (id, title, body, embedding) VALUES
  (1, 'Postgres tips', 'PostgreSQL is a powerful relational database with full-text search built in.', '[0.9, 0.1, 0.0]'),
  (2, 'SQL joins', 'Inner joins keep matching rows; left joins keep all left rows.', '[0.8, 0.2, 0.0]'),
  (3, 'Indexing', 'B-tree indexes speed up equality and range queries. GIN indexes help text search.', '[0.2, 0.8, 0.1]'),
  (4, 'Vector search', 'Nearest neighbor search finds rows whose embeddings are close in vector space.', '[0.1, 0.2, 0.9]'),
  (5, 'Cats', 'Cats are not databases. This sentence exists to add noise.', '[0.0, 0.0, 0.1]');

CREATE INDEX docs_hybrid_search_idx ON docs_hybrid USING gin (search_tsv);
CREATE INDEX docs_hybrid_embedding_idx ON docs_hybrid USING hnsw (embedding vector_cosine_ops);
