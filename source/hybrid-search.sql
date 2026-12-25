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
