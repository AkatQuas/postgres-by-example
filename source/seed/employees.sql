DROP TABLE IF EXISTS employees_example;
CREATE TABLE employees_example (
  id         integer PRIMARY KEY,
  name       text NOT NULL,
  manager_id integer REFERENCES employees_example(id)
);

INSERT INTO employees_example VALUES
  (1, 'Alice',  NULL),
  (2, 'Bob',    1),
  (3, 'Carol',  1),
  (4, 'Dave',   2),
  (5, 'Eve',    2);
