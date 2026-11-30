<script lang="ts">
  import { untrack } from "svelte";
  import { replace } from "svelte-spa-router";

  import {
    connect,
    disconnect,
    roomConnection,
  } from "@/common/connection/room-connection.svelte";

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
</script>
