-- items_ann has 4000 clustered 8-d vectors. Exact search first.
EXPLAIN ANALYZE
SELECT id, topic
FROM items_ann
ORDER BY embedding <-> (SELECT embedding FROM items_ann WHERE id = 1)
LIMIT 10;

CREATE INDEX items_ann_hnsw_l2
  ON items_ann USING hnsw (embedding vector_l2_ops)
  WITH (m = 16, ef_construction = 64);

ANALYZE items_ann;

EXPLAIN ANALYZE
SELECT id, topic
FROM items_ann
ORDER BY embedding <-> (SELECT embedding FROM items_ann WHERE id = 1)
LIMIT 10;

-- Approximate results can differ from exact search
SELECT id, topic
FROM items_ann
ORDER BY embedding <-> (SELECT embedding FROM items_ann WHERE id = 1)
LIMIT 10;

SET hnsw.ef_search = 100;

EXPLAIN ANALYZE
SELECT id, topic
FROM items_ann
ORDER BY embedding <-> (SELECT embedding FROM items_ann WHERE id = 1)
LIMIT 10;

-- Cosine needs its own operator class
CREATE INDEX items_ann_hnsw_cosine
  ON items_ann USING hnsw (embedding vector_cosine_ops);

SHOW hnsw.ef_search;
SHOW hnsw.iterative_scan;
