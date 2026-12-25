# Postgres by Example: Distance and Exact Search

Nearest-neighbor search asks: which rows are closest to this vector? pgvector provides distance operators for L2, inner product, cosine, and L1. Without an index, `ORDER BY distance LIMIT k` is exact: PostgreSQL computes the distance to every row and sorts.

**What you'll learn:**
- The operators `<->`, `<#>`, `<=>`, and `<+>`
- Why `<#>` returns the *negative* inner product
- Cosine similarity as `1 - <=>`
- Exact k-nearest-neighbor search with `ORDER BY ... LIMIT`

```sql
-- items is seeded with five 3-d vectors. No index yet: search is exact.

SELECT name,
       embedding <-> '[1, 0, 0]' AS l2,
       embedding <#> '[1, 0, 0]' AS neg_inner_product,
       embedding <=> '[1, 0, 0]' AS cosine_distance,
       embedding <+> '[1, 0, 0]' AS l1
FROM items
ORDER BY id;

-- Cosine similarity is 1 minus cosine distance
SELECT name, 1 - (embedding <=> '[1, 0, 0]') AS cosine_similarity
FROM items
ORDER BY cosine_similarity DESC;

-- Inner product: multiply by -1 because <#> returns the negative
SELECT name, (embedding <#> '[1, 0, 0]') * -1 AS inner_product
FROM items
ORDER BY inner_product DESC;

-- Exact nearest neighbors by L2 distance
SELECT id, name, embedding <-> '[1, 0, 0]' AS distance
FROM items
ORDER BY embedding <-> '[1, 0, 0]'
LIMIT 3;

-- Neighbors of an existing row
SELECT id, name
FROM items
WHERE id <> 1
ORDER BY embedding <-> (SELECT embedding FROM items WHERE id = 1)
LIMIT 2;

EXPLAIN SELECT id, name
FROM items
ORDER BY embedding <-> '[1, 0, 0]'
LIMIT 3;
```

`<->` is Euclidean (L2) distance. `<=>` is cosine distance. `<+>` is L1 (taxicab) distance. `<#>` is the negative inner product, because PostgreSQL index scans only support ascending order: to get the *largest* inner product you `ORDER BY embedding <#> query` and then negate the displayed value.

On five rows the planner sequential-scans `items`. That is the right plan. The next lesson adds an HNSW index and the plan changes.

Reset this lesson to load the five seed rows: apple, banana, car, truck, and piano.

To run:

```bash
$ psql -f source/distance-and-exact-search.sql postgres
  name  | l2 | ...
--------+----+----
 apple  |  0 | ...
...
```

**Common pitfalls:**
- Sorting inner product with `<#>` and then reading the raw value as if it were the inner product. Negate it.
- Using cosine distance on a zero vector. Cosine is undefined for the zero vector; pgvector does not index those rows.
- Forgetting `LIMIT`. Exact search without `LIMIT` still computes every distance; it just returns every row.

**Tip:** Store the distance in the select list when you need to show *how* close a neighbor is. `ORDER BY embedding <-> query` does not require the distance to appear in `SELECT`.

**Try it:** Find the two rows closest to `'[0, 0, 1]'` by cosine distance. Then compare L2 and cosine order for the same query vector.

Source: [distance-and-exact-search.sql](../source/distance-and-exact-search.sql)

Next: [HNSW Indexes](60-hnsw-indexes.md)

**Home:** [Postgres by Example](https://github.com/boringcollege/postgres-by-example)
