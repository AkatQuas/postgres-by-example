# Postgres by Example: Hybrid Search

Keyword search and vector search fail in different ways. Full-text search misses a paraphrase that shares no stemmed tokens. Vector search can rank a semantically close row that never uses the user's words. Hybrid search runs both and merges the ranked lists. Reciprocal Rank Fusion (RRF) is a simple merge that does not need calibrated scores.

**What you'll learn:**
- Reusing `tsvector` / `tsquery` from the full-text search lesson
- Ranking neighbors with cosine distance
- Combining the two lists with Reciprocal Rank Fusion
- Why rank fusion is more stable than adding raw scores

```sql
-- Keyword search with the generated tsvector from the seed
SELECT id, title, ts_rank(search_tsv, websearch_to_tsquery('english', 'search')) AS rank
FROM docs_hybrid
WHERE search_tsv @@ websearch_to_tsquery('english', 'search')
ORDER BY rank DESC;

-- Vector search with cosine distance
SELECT id, title, embedding <=> '[0.1, 0.2, 0.9]' AS distance
FROM docs_hybrid
ORDER BY embedding <=> '[0.1, 0.2, 0.9]'
LIMIT 3;

-- Reciprocal Rank Fusion: combine keyword rank and vector rank
WITH keyword AS (
  SELECT id,
         row_number() OVER (ORDER BY ts_rank(search_tsv, websearch_to_tsquery('english', 'search database')) DESC) AS rank
  FROM docs_hybrid
  WHERE search_tsv @@ websearch_to_tsquery('english', 'search database')
),
vector AS (
  SELECT id,
         row_number() OVER (ORDER BY embedding <=> '[0.2, 0.7, 0.1]') AS rank
  FROM docs_hybrid
  ORDER BY embedding <=> '[0.2, 0.7, 0.1]'
  LIMIT 5
)
SELECT d.id, d.title,
       COALESCE(1.0 / (60 + k.rank), 0) + COALESCE(1.0 / (60 + v.rank), 0) AS rrf
FROM docs_hybrid d
LEFT JOIN keyword k ON k.id = d.id
LEFT JOIN vector  v ON v.id = d.id
WHERE k.id IS NOT NULL OR v.id IS NOT NULL
ORDER BY rrf DESC, d.id;
```

RRF scores a document as `1 / (k + rank)` from each list, then adds the scores. The constant `k = 60` is the usual default: it dampens the gap between rank 1 and rank 2 so a document that is decent in both lists can beat a document that is first in only one. `ts_rank` and cosine distance live on different scales; adding them directly is arbitrary. Ranks are comparable.

The seed table `docs_hybrid` already has a generated `search_tsv` column, a GIN index, and an HNSW cosine index. Embeddings are hand-written 3-d stand-ins for model output: database/SQL docs cluster toward `[1, 0, 0]` and `[0, 1, 0]`, while the vector-search doc sits near `[0, 0, 1]`.

To run:

```bash
$ psql -f source/hybrid-search.sql postgres
 id | title | rank
----+-------+------
...
```

**Common pitfalls:**
- Adding `ts_rank` to `1 - cosine_distance` without normalizing. One signal will dominate.
- Using L2 HNSW for a cosine query. Match the operator class to the operator.
- Expecting hybrid search to invent relevance. Both retrievers still need decent inputs.

**Tip:** Fetch more than `LIMIT` candidates from each side (for example 50) before fusing, then cut to the page size. This lesson keeps the lists tiny so the arithmetic is visible.

**Try it:** Change the keyword query to `join` and the vector query to `'[0.8, 0.2, 0.0]'`. Watch which titles rise in the fused list. Then drop the GIN or HNSW index and compare `EXPLAIN`.

Source: [hybrid-search.sql](../source/hybrid-search.sql)

[Back to Table of Contents](../README.md)

**Home:** [Postgres by Example](https://github.com/boringcollege/postgres-by-example)
