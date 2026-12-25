# Postgres by Example: Get started

*Postgres by Example* is a hands-on introduction to PostgreSQL. Each lesson is a short explanation plus SQL you can run. This site is the interactive edition: the lessons open in the browser, and the statements run against a local PostgreSQL 17 database with pgvector.

You do not need a separate Postgres install. Docker Compose starts the database and this tutorial together.

## What you are looking at

- **Left:** the table of contents, grouped the same way as the book.
- **Middle:** the current lesson. Example SQL is read-only. Use **Put in editor** to copy a block into the editor.
- **Right:** a SQL editor and the results of each statement.

The header shows the database name, whether this browser tab is in a transaction, and the current `search_path`.

## How to run SQL

1. Open a lesson from the contents, or click **Start with First Query** below.
2. The editor is filled with that lesson's `.sql` file. You can edit it freely.
3. **Run** executes the selection, or the statement under the cursor. Cmd/Ctrl+Enter does the same.
4. **Run all** executes every statement in the editor, top to bottom. If one statement fails, later statements stop.
5. **Run lesson example** restores this lesson's starting data, then runs the original lesson script.
6. **Reset lesson** restores this lesson's starting data and puts the original script back in the editor.

Results appear as tables. Column headers include the Postgres type. `NULL` is marked separately. Each statement shows the command tag, row count, timing, and any NOTICE or WARNING. `EXPLAIN` draws the query plan; you can switch to the raw `QUERY PLAN` text. `COPY ... TO STDOUT` can be shown as a table or as CSV.

## How lesson data works

All lessons share one database named `postgres`. Tables keep the names used in the book, such as `fruits` and `orders_example`.

Switching lessons **does not** reload data. That lets you keep experimenting, and it also means a later lesson may not find the tables it expects. When the current database does not match the lesson, a banner asks you to click **Reset lesson**.

The original book often says to run an earlier `.sql` file first. In this tutorial, **Reset lesson** prepares that starting state for you.

## Things that stay with this browser tab

Each browser tab has its own Postgres connection. Temporary tables, `SET`, and open transactions belong to that tab. Open a second tab when a lesson asks you to compare two sessions.

If this tab is in a transaction, finish it with `COMMIT` or `ROLLBACK` before switching lessons or resetting.

`psql` backslash commands such as `\dt` do not run here. The lessons include catalog SQL that does the same job. Lesson 54 can dump the current database with **Dump database**.

## Where to go next

Start with [First Query](01-first-query.md). The original 57 lessons cover querying, schema, transactions, and operations. The last section adds vector search with pgvector.

The original book is by [Dariush Abbasi](https://github.com/dariubs) and is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
