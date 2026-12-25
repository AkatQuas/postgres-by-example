CREATE EXTENSION IF NOT EXISTS vector;

DROP TABLE IF EXISTS items_filter;
CREATE TABLE items_filter (
  id          integer PRIMARY KEY,
  category_id integer NOT NULL,
  embedding   vector(3) NOT NULL
);

INSERT INTO items_filter (id, category_id, embedding)
SELECT
  n,
  CASE WHEN n % 20 = 0 THEN 123 ELSE (n % 5) + 1 END,
  ('[' || ((n % 10) / 10.0) || ',' || (((n * 3) % 10) / 10.0) || ',' || (((n * 7) % 10) / 10.0) || ']')::vector
FROM generate_series(1, 2000) AS n;
