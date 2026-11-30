<script lang="ts">
  import { onMount } from "svelte";
  import { replace } from "svelte-spa-router";

  import { identity } from "@/common/stores/identity.svelte";

  // Session recovery is owned by the connection host, which reloads the
  // snapshot and re-subscribes on the room page. This page only routes the
  // endpoint to the right place.
  onMount((): void => {
    if (identity.roomIdentifier === "") {
      replace("/rooms/join");
      return;
    }
    replace(`/rooms/${identity.roomIdentifier}`);
  });
</script>

<div class={["flex", "flex-col", "gap-2", "px-6", "py-8"]}>
  <p class={["text-2xl", "font-semibold", "text-primary"]}>恢复会话</p>
  <p class={["text-sm", "text-muted-foreground"]}>正在重新连接服务。</p>
</div>
