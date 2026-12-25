CREATE EXTENSION IF NOT EXISTS vector;

DROP TABLE IF EXISTS items;
CREATE TABLE items (
  id        integer PRIMARY KEY,
  name      text NOT NULL,
  embedding vector(3) NOT NULL
);

INSERT INTO items (id, name, embedding) VALUES
  (1, 'apple',  '[1.0, 0.0, 0.0]'),
  (2, 'banana', '[0.9, 0.1, 0.0]'),
  (3, 'car',    '[0.0, 1.0, 0.0]'),
  (4, 'truck',  '[0.0, 0.9, 0.1]'),
  (5, 'piano',  '[0.0, 0.0, 1.0]');
