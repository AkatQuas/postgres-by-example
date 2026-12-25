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
