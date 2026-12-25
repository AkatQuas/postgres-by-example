# Postgres by Example: HNSW Indexes

HNSW (Hierarchical Navigable Small World) is pgvector's default approximate index. It builds a multilayer graph over the vectors. Queries walk that graph instead of measuring every row. The trade-off is recall: the nearest neighbors it returns are usually right, not always.

**What you'll learn:**
- Creating an HNSW index with `vector_l2_ops` or `vector_cosine_ops`
- Index options `m` and `ef_construction`
- Query option `hnsw.ef_search`
- Reading `EXPLAIN ANALYZE` to see `Seq Scan` vs `Index Scan using ... hnsw`

```sql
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
```

Create one index per distance operator you query with. An L2 index does not accelerate `ORDER BY embedding <=> query`. Defaults are `m = 16` and `ef_construction = 64`. Raising `ef_construction` improves the graph at the cost of build time. Raising `hnsw.ef_search` (default 40) searches a larger candidate list: better recall, slower queries.

On 4000 rows you should see the plan switch from a sequential scan plus sort to an index scan on `items_ann_hnsw_l2`. Approximate search can return a slightly different top 10 than exact search. That is expected.

pgvector 1.0 enables HNSW iterative scans by default (`hnsw.iterative_scan = strict_order`). The next lesson uses that.

Reset this lesson to load `items_ann` with 4000 generated vectors in four topic clusters.

To run:

```bash
$ psql -f source/hnsw-indexes.sql postgres
...
 Index Scan using items_ann_hnsw_l2 on items_ann
...
```

**Common pitfalls:**
- Creating an L2 index and querying with cosine distance. The planner cannot use that index.
- Leaving `ef_search` at 40 and expecting perfect recall on a hard dataset.
- Building the index before loading the bulk of the data. Load first, then index.

**Tip:** Compare the two `EXPLAIN ANALYZE` plans in the graph view. Look at the node type and the actual time, not only the returned ids.

**Try it:** `SET hnsw.ef_search = 10` and re-run the nearest-neighbor query. Then set it back to 100 and compare the plan and the ids.

Source: [hnsw-indexes.sql](../source/hnsw-indexes.sql)

Next: [Filtering and Iterative Scan](62-filtering-and-iterative-scan.md)

**Home:** [Postgres by Example](https://github.com/boringcollege/postgres-by-example)
