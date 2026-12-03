# sqlite3 adapter

Target: the installed **sqlite3 CLI** ([https://www.sqlite.org/](https://www.sqlite.org/)). Upstream SQLite is public
domain. Debian/Ubuntu packaging of the `sqlite3` package is GPL-2+; CAPFORGE invokes the already-installed binary and
does not bundle or redistribute it.

Minimum version: **3.42** (`-safe` and friends). Version range declared in the profile: `>=3.42 <4`.

Locally developed against: `3.46.1 2024-08-13` (Debian `3.46.1-7+deb13u2`). CI prints `sqlite3 -version` on each run
(`ubuntu-24.04`); the exact runner version is recorded in the job log, not pinned to a Debian revision.

See [DERIVATION.md](DERIVATION.md) for the honest hand-written vs inspection-derived measurement (SBIR-relevant),
and [ADR-0012](../../docs/adr/0012-sql-statement-classification.md) for SQL classification.
