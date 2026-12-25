# Postgres by Example: Filtering and Iterative Scan

A nearest-neighbor query with `WHERE category_id = 123` still walks the vector index, then throws away rows that fail the filter. If the filter is selective, the first candidate list may not contain enough surviving rows. pgvector 1.0 turns on iterative HNSW scans by default so the index keeps walking until `LIMIT` is filled or a scan budget is exhausted.

**What you'll learn:**
- Why a `WHERE` clause applies after approximate candidate generation
- `hnsw.iterative_scan`: `off`, `strict_order`, `relaxed_order`
- Indexing the filter column, and partial HNSW indexes
- Distance filters with a `MATERIALIZED` CTE

```sql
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
```

`strict_order` keeps scanning until it can return rows in distance order. `relaxed_order` may return rows slightly out of order and is often faster for filtered queries. `off` restores the pre-1.0 behavior.

If a filter matches only a few distinct values, a partial HNSW index (`WHERE category_id = 123`) can beat a global index plus filter. If the filter matches a tiny fraction of rows, a B-tree on `category_id` plus exact sort can win.

A predicate such as `WHERE embedding <-> query < 0.5` can make iterative scan keep walking when fewer than `LIMIT` rows fall inside the threshold. The documented workaround is a materialized CTE that finds nearest rows first, then applies the distance filter.

Reset this lesson to load 2000 rows in `items_filter`.

To run:

```bash
$ psql -f source/filtering-and-iterative-scan.sql postgres
 rare_rows
-----------
       100
...
 hnsw.iterative_scan
---------------------
 strict_order
```

**Common pitfalls:**
- Assuming `WHERE` is applied *inside* the HNSW graph walk as a hard constraint. The index proposes candidates; PostgreSQL filters them.
- Leaving iterative scan off after reading older pgvector docs.
- Putting a distance threshold in `WHERE` next to `ORDER BY ... LIMIT` and wondering why 1.0 got slower.

**Tip:** Start with a B-tree on the filter column. Add HNSW when the filtered set is still large.

**Try it:** Compare `EXPLAIN ANALYZE` for the filtered query with iterative scan `off` and `strict_order`. Then query `WHERE category_id = 123` using only the B-tree and an exact sort.

Source: [filtering-and-iterative-scan.sql](../source/filtering-and-iterative-scan.sql)

Next: [Hybrid Search](64-hybrid-search.md)

**Home:** [Postgres by Example](https://github.com/boringcollege/postgres-by-example)
