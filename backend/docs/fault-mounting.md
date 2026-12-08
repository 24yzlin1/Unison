# Mounting the fault routes

`backend/src/scope/faults-router.ts` is mounted in `src/main.ts` since PR #8
(`af57b6b`): the entry point belonged to the backend owner, so this note carried
the patch rather than the pull request. The four actions answer `200` on `main`,
and the latency middleware is registered before the room router so `/status` is
the delayed path. Nothing in the code below deletes or rewrites an existing
line; three additions, four lines of wiring.

## What to add to `backend/src/main.ts`

```ts
// 1. next to the other scope imports
import { FaultController } from "@/core/fault-injection.js";
import { createFaultsRouter } from "@/scope/faults-router.js";
import { dirname, resolve } from "node:path";
```

```ts
// 2. after `const streamMode`, before `const application`
const faultController: FaultController = new FaultController({
  connection,
  instanceIdentifier: configuration.instanceIdentifier,
  faultInjectionEnabled: configuration.faultInjectionEnabled,
  instanceDirectoryPath: resolve(dirname(configuration.databasePath), "instances"),
});
```

```ts
// 3. immediately before `application.use("/api", createRoomRouter({ ... }))`
//    The delay has to run before the room routes, otherwise `/status` answers
//    with the un-delayed reading and the fault looks synthetic.
application.use("/api", async (request: Request, _response: Response, next: NextFunction): Promise<void> => {
  if (request.path.endsWith("/status")) await faultController.delayBeforeResponse();
  next();
});
```

```ts
// 4. after the room router
application.use("/api", createFaultsRouter({ faultController }));
```

`Request`, `Response` and `NextFunction` come from the existing `express` import
as types; add them to that import line if they are not there yet.

## What changes for other owners: nothing

- `/status` payload keeps its five existing fields. `synchronizationLag` stays on
  the endpoint side, as issue F5-1 requires; the server never computes it.
- The delay reaches `/status` only. Every other route keeps its current timing.
- `stop-instance` reads `<database directory>/instances/<instanceIdentifier>.pid`.
  That directory is written by `scripts/start_all.py`, so the action is a no-op
  when instances were started by hand.

## What does not work before this patch

All four actions answer `404`, because the router is not registered. The Python
tooling still runs; `scripts/fault_injection.py` reports the `404` as a missing
route rather than pretending the action succeeded.

## Temporary harness used for verification

While the patch was pending, the four actions were verified with a throwaway
entry point on ports 3490 and 3491. Result: `/status` 2ms → 804ms with 800ms
injected, `raise-concurrency` 200 then 409, an invalid action 400,
`endpoint-offline` 200, and `stop-instance` took 3491 down while 3490 stayed
healthy. The harness was deleted and is not part of this branch.
