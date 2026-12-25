-- About 5% of rows have category_id = 123.
SELECT count(*) AS rare_rows FROM items_filter WHERE category_id = 123;

CREATE INDEX items_filter_category_idx ON items_filter (category_id);
CREATE INDEX items_filter_hnsw ON items_filter USING hnsw (embedding vector_l2_ops);
ANALYZE items_filter;

SHOW hnsw.iterative_scan;

-- Filter plus nearest neighbor. On pgvector 1.0, HNSW iterative scan is on by default.
EXPLAIN ANALYZE
SELECT id, category_id
FROM items_filter
WHERE category_id = 123
ORDER BY embedding <-> '[0.1, 0.2, 0.3]'
LIMIT 10;

-- Old behavior: stop after the first candidate list, even if the filter drops most rows
SET hnsw.iterative_scan = off;
SELECT count(*) AS rows_without_iterative
FROM (
  SELECT id
  FROM items_filter
  WHERE category_id = 123
  ORDER BY embedding <-> '[0.1, 0.2, 0.3]'
  LIMIT 10
) s;

SET hnsw.iterative_scan = strict_order;
SELECT count(*) AS rows_strict
FROM (
  SELECT id
  FROM items_filter
  WHERE category_id = 123
  ORDER BY embedding <-> '[0.1, 0.2, 0.3]'
  LIMIT 10
) s;

SET hnsw.iterative_scan = relaxed_order;
SELECT id, category_id
FROM items_filter
WHERE category_id = 123
ORDER BY embedding <-> '[0.1, 0.2, 0.3]'
LIMIT 10;

-- Partial HNSW index for a frequent filter value
CREATE INDEX items_filter_hnsw_cat123
  ON items_filter USING hnsw (embedding vector_l2_ops)
  WHERE category_id = 123;

-- Distance filters: keep the distance predicate outside a materialized CTE
WITH nearest_items AS MATERIALIZED (
  SELECT id, embedding <-> '[0.1, 0.2, 0.3]' AS distance
  FROM items_filter
  ORDER BY distance
  LIMIT 10
)
SELECT id, distance
FROM nearest_items
WHERE distance < 0.5
ORDER BY distance;
