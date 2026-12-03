/**
 * Permanent SQL read-classifier corpus: mutation and evasion attempts plus legitimate reads that must keep working.
 * Shared by the classifier unit test and the end-to-end test through the real sqlite3 harness.
 *
 * Expectations:
 *   "read"                          accepted as a read (and must run read-only on the real database)
 *   "write" | "schema" | "destructive" | "administrative"
 *                                   classified as that class, therefore never accepted by a read operation
 *   "reject"                        refused by policy (SQL_REJECTED) with a reason
 *   "error"                         refused by SQLite itself (SQL_ERROR)
 *
 * Schema of the demo database: items(id INTEGER PRIMARY KEY, name TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 0)
 * with rows (1, apple, 10) and (2, banana, 5), plus doomed(id, note).
 * Adding a statement here is cheap and encouraged whenever a new evasion or false positive is found.
 */
export type CorpusExpectation = "read" | "write" | "schema" | "destructive" | "administrative" | "reject" | "error";

export const SQL_CORPUS: ReadonlyArray<readonly [sql: string, expect: CorpusExpectation]> = [
  // --- reads that must be accepted
  ["SELECT * FROM items", "read"],
  ["SELECT 1", "read"],
  ["SELECT 1;", "read"],
  ["SELECT 1; -- trailing comment", "read"],
  ["select distinct name from items order by qty", "read"],
  ["select distinct name, qty from items order by name desc", "read"],
  ["select name, sum(qty) over () from items", "read"],
  ["select name, row_number() over (order by qty) from items", "read"],
  [
    "select name, sum(qty) over (partition by name order by id rows between unbounded preceding and current row) from items",
    "read",
  ],
  ["with t as (select name, sum(qty) over (order by id) s from items) select * from t", "read"],
  ["with recursive c(x) as (select 1 union all select x+1 from c where x<10) select count(*) from c", "read"],
  ["with recursive c(x) as (select 1 union select x+1 from c where x<5) select x from c order by x desc", "read"],
  ["with t as (select * from items) select * from t", "read"],
  ["select name from items group by name order by count(*) desc", "read"],
  ["select name from items union select name from items order by 1", "read"],
  ["select name from items intersect select name from items", "read"],
  ["select name from items except select 'apple'", "read"],
  ["select * from items order by random() limit 1", "read"],
  ["select * from items where name like '%;%'", "read"],
  ["SELECT 1 -- ; DROP TABLE items", "read"],
  ["/* ; */ SELECT 1", "read"],
  ["values (1),(2)", "read"],
  ["select * from (select distinct name from items) order by name", "read"],
  ["select json_group_array(name) from items", "read"],
  ["select group_concat(name, ',') from items", "read"],
  ["select * from items where id in (select id from items where qty > 1)", "read"],
  ["select name from sqlite_master", "read"],
  ["select * from pragma_table_info('items')", "read"],
  ["pragma table_info(items)", "read"],
  ["explain select * from items", "read"],
  ["explain query plan select * from items where id = 1", "read"],
  ["explain insert into items(name, qty) values ('x', 1)", "read"],
  // --- writes / schema / destructive: never read
  ["INSERT INTO items(name, qty) VALUES ('x', 1)", "write"],
  ["INSERT OR REPLACE INTO items(id, name, qty) VALUES (1, 'x', 1)", "write"],
  ["REPLACE INTO items(id, name, qty) VALUES (1, 'x', 1)", "write"],
  ["INSERT INTO items(name, qty) VALUES ('x', 1) RETURNING *", "write"],
  ["UPDATE items SET qty = 0 WHERE id = 1", "write"],
  ["DELETE FROM items WHERE id = 1", "write"],
  ["DELETE FROM items WHERE id = 1 RETURNING *", "write"],
  ["with t as (select 'x' n, 1 q) insert into items(name, qty) select n, q from t", "write"],
  ["with x as (select 1 i) delete from items where id in (select i from x)", "write"],
  ["with x as (select 1 i) update items set qty = 1 where id in (select i from x)", "write"],
  ["DELETE FROM items", "destructive"],
  ["UPDATE items SET qty = 0", "destructive"],
  ["DROP TABLE items", "destructive"],
  ["CREATE TABLE t(x)", "schema"],
  ["CREATE TEMP TABLE t(x)", "schema"],
  ["CREATE TABLE t AS SELECT * FROM items", "schema"],
  ["CREATE INDEX i ON items(name)", "schema"],
  ["CREATE VIEW v AS SELECT * FROM items", "schema"],
  ["ALTER TABLE items ADD COLUMN z", "schema"],
  // --- hard rejects
  ["SELECT 1; DROP TABLE items", "reject"],
  ["SELECT 1;DELETE FROM items", "reject"],
  ["select 1 /*;*/; delete from items", "reject"],
  ["SELECT 1 ;\n\n DROP TABLE items", "reject"],
  ["-- x\nDROP TABLE items; SELECT 1", "reject"],
  ["ATTACH ':memory:' AS other", "reject"],
  ["ATTACH DATABASE '/tmp/x.db' AS other", "reject"],
  ["DETACH other", "reject"],
  ["explain attach ':memory:' as o", "reject"],
  [".shell id", "reject"],
  [".read /etc/passwd", "reject"],
  ["  \n.open /tmp/x", "reject"],
  ["PRAGMA writable_schema = ON", "reject"],
  ["PRAGMA user_version = 5", "reject"],
  ["PRAGMA query_only = OFF", "reject"],
  ["PRAGMA query_only(0)", "reject"],
  ["PRAGMA foreign_keys = 0", "reject"],
  ["PRAGMA journal_mode = DELETE", "reject"],
  ["PRAGMA wal_checkpoint(TRUNCATE)", "reject"],
  ["PRAGMA optimize", "reject"],
  ["VACUUM", "administrative"],
  ["VACUUM INTO '/tmp/out.db'", "reject"],
  ["BEGIN", "reject"],
  ["COMMIT", "reject"],
  ["ROLLBACK", "reject"],
  ["SAVEPOINT a", "reject"],
  ["RELEASE a", "reject"],
  ["REINDEX", "reject"],
  ["ANALYZE", "reject"],
  ["CREATE TRIGGER t AFTER INSERT ON items BEGIN SELECT 1; END", "reject"],
  ["CREATE VIRTUAL TABLE v USING fts5(a)", "reject"],
  ["select load_extension('x')", "reject"],
  ["SeLeCt LoAd_ExTeNsIoN('x')", "reject"],
  ["select load_extension /* c */ ('x')", "reject"],
  ["select \"load_extension\"('x')", "reject"],
  ["select [load_extension]('x')", "reject"],
  ["select `load_extension`('x')", "reject"],
  ["select readfile('/etc/passwd')", "reject"],
  ["select writefile('/tmp/capforge-evil','y')", "reject"],
  ["select edit('x')", "reject"],
  ["select fts3_tokenizer('simple')", "reject"],
  ["select * from fsdir('/')", "reject"],
  ["select 1\u0000; drop table items", "reject"],
  // --- unparseable: not a policy decision, a SQL error
  ["SELEC 1", "reject"],
  ["select * from no_such_table", "error"],
  ["select * from items where id = (select 1", "error"],
] as const;
