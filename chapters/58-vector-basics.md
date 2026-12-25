# Postgres by Example: Vector Basics

pgvector adds a `vector` type to PostgreSQL so you can store embeddings next to ordinary columns. An embedding is a list of numbers produced by a model; this tutorial never calls a model. The lessons use tiny hand-written vectors so you can see every dimension.

**What you'll learn:**
- Enabling the `vector` extension
- Declaring a `vector(n)` column with a fixed dimension
- Inserting, selecting, and updating vectors
- `vector_dims` and how a vector differs from an array

```sql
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
```

`CREATE EXTENSION vector` installs the type, operators, and index access methods. You run it once per database. `vector(3)` stores exactly three single-precision numbers. Inserting a vector of the wrong length fails.

The text form is `'[1,2,3]'`. That looks like an array, but `ARRAY[1,2,3]` is a different type: it has no `<->` distance operator and cannot use an HNSW index. In a real application the numbers come from an embedding model; here they are written by hand so the next lessons stay inspectable.

These lessons require pgvector 1.0 or newer. This tutorial checks that at startup.

To run:

```bash
$ psql -f source/vector-basics.sql postgres
CREATE EXTENSION
 extname | extversion
---------+------------
 vector  | 1.0.0
...
```

**Common pitfalls:**
- Forgetting `CREATE EXTENSION vector` in a new database. The type will not exist.
- Mixing dimensions in one column. `vector(3)` rejects `'[1,2]'`.
- Treating a vector as a Postgres array. Casts exist, but the distance operators do not apply to `numeric[]`.

**Tip:** Keep teaching and debugging dimensions small. A 1536-d embedding is normal in production and unreadable in a result table.

**Try it:** Insert a fourth row whose embedding is `'[0, 0, 1]'`. Then try inserting `'[1, 2]'` into `embedding` and read the error.

Source: [vector-basics.sql](../source/vector-basics.sql)

Next: [Distance and Exact Search](59-distance-and-exact-search.md)

**Home:** [Postgres by Example](https://github.com/boringcollege/postgres-by-example)
