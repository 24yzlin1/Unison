<script lang="ts">
  import type { MemberView } from "@/common/api/room-contract";

  // Offline endpoints keep their entry and turn muted, so the queued actions
  // still have an owner to attribute to.
  const { member }: { member: MemberView } = $props();
</script>

<div
  class={[
    "flex",
    "items-baseline",
    "justify-between",
    "gap-2",
    "py-2",
    member.online ? "text-foreground" : "text-muted-foreground",
  ]}
>
  <div class={["flex", "flex-col"]}>
    <span class={["text-sm", "font-medium"]}>{member.displayName}</span>
    <span class={["text-xs"]}>
      {member.endpointIdentifier} · {member.instanceIdentifier}
    </span>
  </div>
  <span class={["text-xs"]}>{member.online ? "在线" : "离线"}</span>
</div>
