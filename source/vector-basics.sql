-- Enable pgvector in this database. Reset lesson already does this once.
CREATE EXTENSION IF NOT EXISTS vector;

SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';

DROP TABLE IF EXISTS items;
CREATE TABLE items (
  id        integer PRIMARY KEY,
  name      text NOT NULL,
  embedding vector(3)
);

INSERT INTO items (id, name, embedding) VALUES
  (1, 'apple',  '[1, 0, 0]'),
  (2, 'banana', '[0.9, 0.1, 0]'),
  (3, 'car',    '[0, 1, 0]');

SELECT id, name, embedding, vector_dims(embedding) AS dims
FROM items
ORDER BY id;

-- A vector is not an array: operators and indexes are different
SELECT '[1,2,3]'::vector AS as_vector,
       ARRAY[1,2,3]      AS as_array,
       pg_typeof('[1,2,3]'::vector) AS vector_type;

UPDATE items SET embedding = '[0.8, 0.2, 0]' WHERE id = 2;
SELECT id, name, embedding FROM items WHERE id = 2;
