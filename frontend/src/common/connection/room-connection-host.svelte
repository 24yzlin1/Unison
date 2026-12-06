<script lang="ts">
  import { untrack } from "svelte";
  import { replace } from "svelte-spa-router";

  import { replayOutbox } from "@/common/connection/outbox-dispatch";
  import {
    connect,
    disconnect,
    roomConnection,
    type ConnectionPhase,
  } from "@/common/connection/room-connection.svelte";
  import { versionInbox } from "@/common/connection/version-inbox.svelte";

  // The host lives in the application shell, not in a room page, so moving
  // between the board, history and status pages never reopens the stream.
  const { roomIdentifier }: { roomIdentifier: string } = $props();

  $effect(() => {
    const nextRoomIdentifier: string = roomIdentifier;
    // Read and write connection state without subscribing the effect to it.
    untrack(() => {
      if (nextRoomIdentifier === "") {
        disconnect();
        return;
      }
      connect(nextRoomIdentifier);
    });
  });

  $effect(() => {
    if (roomConnection.phase === "unauthorized") {
      replace("/rooms/join");
    }
  });

  // The queue is replayed only after the endpoint has caught up: the snapshot is
  // applied and no gap is open. Replaying earlier would send an operation while
  // the local copy of the room is still behind it.
  $effect(() => {
    const phase: ConnectionPhase = roomConnection.phase;
    const isBackfilling: boolean = versionInbox.backfillActive;
    const bufferedFrameCount: number = versionInbox.bufferedFrameCount;
    if (phase !== "connected" || isBackfilling || bufferedFrameCount > 0) {
      return;
    }
    // The driver reads the queue, and the queue must not become a dependency of
    // this effect: draining an entry would otherwise re-run the replay.
    untrack(() => {
      void replayOutbox();
    });
  });
</script>
