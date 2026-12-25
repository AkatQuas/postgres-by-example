CREATE EXTENSION IF NOT EXISTS vector;

DROP TABLE IF EXISTS items_ann;
CREATE TABLE items_ann (
  id        integer PRIMARY KEY,
  topic     text NOT NULL,
  embedding vector(8) NOT NULL
);

INSERT INTO items_ann (id, topic, embedding)
SELECT
  n,
  CASE (n % 4)
    WHEN 0 THEN 'fruit'
    WHEN 1 THEN 'vehicle'
    WHEN 2 THEN 'music'
    ELSE 'code'
  END,
  (
    '[' ||
    CASE (n % 4) WHEN 0 THEN (0.90 + (n % 7) * 0.01) ELSE (0.05 + (n % 5) * 0.01) END || ',' ||
    CASE (n % 4) WHEN 1 THEN (0.90 + (n % 7) * 0.01) ELSE (0.05 + (n % 5) * 0.01) END || ',' ||
    CASE (n % 4) WHEN 2 THEN (0.90 + (n % 7) * 0.01) ELSE (0.05 + (n % 5) * 0.01) END || ',' ||
    CASE (n % 4) WHEN 3 THEN (0.90 + (n % 7) * 0.01) ELSE (0.05 + (n % 5) * 0.01) END || ',' ||
    ((n % 11) * 0.01) || ',' ||
    ((n % 13) * 0.01) || ',' ||
    ((n % 17) * 0.01) || ',' ||
    ((n % 19) * 0.01) ||
    ']'
  )::vector
FROM generate_series(1, 4000) AS n;
