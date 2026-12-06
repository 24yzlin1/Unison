# Unison Backend

Express 5 and TypeScript service that owns the single authoritative version
sequence for every room. Four terminals join one room, the model streams through
the server, and every committed change is versioned in one place. The server is
the only writer, so no endpoint or instance ever adjudicates a conflict.

## Requirements

- Node.js 20 or newer
- Python 3.11 or newer (tooling scripts only)

## First run

```bash
npm install
cp .env.example .env
# Fill MODEL_API_KEY, or set MOCK_STREAM_ENABLED=true to skip the key.
npm run dev
```

The server creates the SQLite file and its parent directory on startup. A
missing `MODEL_API_KEY` or `DATABASE_PATH` stops the process with an explicit
message instead of failing later on the first request.

`.env` is a local file: `src/types/config.ts` reads it from the working
directory. Whether the ignore list covers it depends on a file another owner
maintains, so keep it out of any commit either way.

## Several instances on one machine

```bash
python scripts/start_all.py --instances 3 --base-port 3000 --mock
```

Every instance listens on its own port, carries its own identity, and shares one
database. The launcher writes `.data/instances/<instanceIdentifier>.pid` so that
fault injection can stop an instance the request did not reach. Press Ctrl+C to
stop all of them at once.

`DATA`/`.data` is used for the default database path on purpose: `backend/.gitignore`
already ignores `.data`, so the tooling needs no new ignore rule in a file other
owners also edit.

## Seed data

```bash
python scripts/seed.py --database ./.data/unison.sqlite
```

The schema belongs to `src/repos/database.ts` alone. The seed script only
inserts rows and refuses to run against a file without that schema, so a schema
change never has to be made twice.

## Fault injection

```bash
python scripts/fault_injection.py --action raise-concurrency --concurrent-rooms 30
python scripts/fault_injection.py --action inject-latency --latency 800
python scripts/fault_injection.py --action endpoint-offline --target-endpoint ENDPOINT-...
python scripts/fault_injection.py --action stop-instance --target-instance instance-3001
```

All four actions take effect while the system runs. None of them restarts a
process, and none of them touches the adjudication path. A second call of the
same one-shot action answers `409`; latency is a tunable value and may be sent
again.

The router is not registered in `src/main.ts` by this branch: that entry point
belongs to the backend owner. The exact patch to paste is in
[`docs/fault-mounting.md`](docs/fault-mounting.md); until it lands, the four
actions answer `404` while everything else works.

## In-flight takeover

A generation task carries a `last_heartbeat_at` timestamp. Every instance writes
one liveness row for itself and refreshes every `in_progress` task it still
holds, once per second. When a task has not been refreshed for two seconds,
another instance claims it with one conditional update, so exactly one instance
wins and no round is ever resumed twice.

```
TAKEOVER_LEASE_MILLISECONDS=2000        # silence that makes a task claimable
HEARTBEAT_INTERVAL_MILLISECONDS=1000    # must stay below the lease
TAKEOVER_SCAN_INTERVAL_MILLISECONDS=1000
```

`python scripts/start_all.py --lease-ms 2000 --heartbeat-ms 1000` passes both
values to every instance it starts.

The scanner never writes a record and never touches a version: the closing
record belongs to the generation layer, which the scanner reaches through an
injected hook. As with the fault router, the entry point is not wired here —
[`docs/takeover-wiring.md`](docs/takeover-wiring.md) carries the two blocks to
paste and the hook contract. Until then a task whose instance dies stays
`in_progress` forever.

## Concurrency checks

```bash
python scripts/concurrency_test.py --workers 10
```

Three phases fire from one barrier so the requests overlap: room creation, a
single accepted generation per room, and one winning edit per base version with
consecutive versions. A phase whose route is not mounted yet answers `404` and
is reported as skipped; `--strict` turns that skip into a failure, which is what
the gate run wants. Start the server with `MOCK_STREAM_ENABLED=true`, otherwise
the generation phase waits on a real model.

## Checks

```bash
npm run typecheck
npx pyright
```

Both sides must report zero errors before a merge.

## Layout

```
src/types/     contracts and configuration model
src/repos/     SQLite access, model client, stream hub
src/core/      business rules: adjudication, generation, fault decisions
src/scope/     HTTP routes and request validation
src/main.ts    the only entry point
scripts/       Python tooling: seed, launcher, fault injection
```

Import across layers with the `@/` alias only. Routes are assembled in
`src/main.ts` and nowhere else.
