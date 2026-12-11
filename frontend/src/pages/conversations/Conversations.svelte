<script lang="ts">
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import { RiAddLine, RiLoader4Line } from "remixicon-svelte";

  import * as Avatar from "$lib/components/ui/avatar";
  import { Badge } from "$lib/components/ui/badge";
  import { Button } from "$lib/components/ui/button";
  import * as Drawer from "$lib/components/ui/drawer";
  import { Input } from "$lib/components/ui/input";
  import * as Item from "$lib/components/ui/item";
  import { Label } from "$lib/components/ui/label";
  import * as Tabs from "$lib/components/ui/tabs";

  import type {
    ConversationMemberView,
    ConversationSummary,
  } from "@/common/api";
  import { identity } from "@/common/stores/identity.svelte";

  const conversations = $state<ConversationSummary[]>([]);

  let filter = $state("all");
  let isShowCreate = $state(false);
  let participantIdentifier = $state("");
  let submitting = $state(false);

  // TODO(member B/E, P2 3.3/3.6): load lastSequenceNumber / unreadCount from
  // the channel-derived conversation summaries; do not add a second polling
  // path.
  // TODO(member E): call listConversations() on mount and fill the list.
  const filteredConversations = $derived(
    conversations.filter((summary: ConversationSummary): boolean => {
      if (filter === "available") {
        return summary.conversation.invalidatedAt === null;
      }
      if (filter === "invalid") {
        return summary.conversation.invalidatedAt !== null;
      }
      return true;
    }),
  );

  function otherParticipant(
    summary: ConversationSummary,
  ): ConversationMemberView | null {
    const ownUserId: string | null = identity.user?.userId ?? null;
    const other = summary.conversation.participants.find(
      (participant: ConversationMemberView): boolean =>
        participant.userId !== ownUserId,
    );
    return other ?? summary.conversation.participants[0] ?? null;
  }

  function conversationTitle(summary: ConversationSummary): string {
    return otherParticipant(summary)?.displayName ?? "已注销用户";
  }

  function conversationInitial(summary: ConversationSummary): string {
    return conversationTitle(summary).charAt(0).toUpperCase();
  }

  function openConversation(summary: ConversationSummary): void {
    void push(`/conversations/${summary.conversation.conversationId}`);
  }

  async function handleCreate(): Promise<void> {
    // TODO(member E): call createConversation(participantIdentifier) and open
    // the returned conversation.
    submitting = true;
    try {
      toast.error("发起私聊接口尚未接通。");
    } finally {
      submitting = false;
    }
  }
</script>

<div
  class={[
    "sticky",
    "top-14",
    "z-9",
    "h-14",
    "px-6",
    "flex",
    "items-center",
    "justify-between",
    "gap-4",
    "bg-background/80",
    "backdrop-blur-xs",
  ]}
>
  <Tabs.Root bind:value={filter}>
    <Tabs.List>
      <Tabs.Trigger value="all">全部</Tabs.Trigger>
      <Tabs.Trigger value="available">可用</Tabs.Trigger>
      <Tabs.Trigger value="invalid">已失效</Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>

  <Button
    variant="secondary"
    size="icon"
    aria-label="发起私聊"
    title="发起私聊"
    onclick={() => (isShowCreate = true)}
  >
    <RiAddLine />
  </Button>
</div>

<div class={["flex", "flex-col", "gap-2", "px-2", "py-4"]}>
  {#each filteredConversations as summary (summary.conversation.conversationId)}
    <Item.Root class={["click-link"]} onclick={() => openConversation(summary)}>
      <Item.Media class={["relative"]}>
        <Avatar.Root>
          <Avatar.Fallback>{conversationInitial(summary)}</Avatar.Fallback>
        </Avatar.Root>
        {#if summary.conversation.invalidatedAt !== null}
          <Badge variant="secondary" class={["absolute", "-top-1", "-right-1"]}>
            已失效
          </Badge>
        {/if}
      </Item.Media>
      <Item.Content>
        <Item.Title class={["truncate"]}>
          {conversationTitle(summary)}
        </Item.Title>
        <Item.Description class={["line-clamp-1"]}>
          {summary.lastMessage?.content ?? "暂无消息"}
        </Item.Description>
      </Item.Content>
    </Item.Root>
  {/each}
</div>

<Drawer.Root bind:open={isShowCreate}>
  <Drawer.Content class={["px-8", "h-[67vh]"]}>
    <Drawer.Title class={["px-4", "py-8"]}>发起私聊</Drawer.Title>

    <div class={["h-full", "px-4", "overflow-y-scroll"]}>
      <div class={["flex", "flex-col", "gap-3", "w-full"]}>
        <div class={["flex", "flex-col", "gap-3"]}>
          <Label for="participant-user-id">对方用户 ID</Label>
          <Input
            id="participant-user-id"
            bind:value={participantIdentifier}
            disabled={submitting}
          />
        </div>
      </div>
    </div>

    <Drawer.Footer class={["px-4", "py-8"]}>
      <Button disabled={submitting} onclick={() => void handleCreate()}>
        {#if submitting}
          <RiLoader4Line class={["animate-spin"]} />
        {/if}
        开始
      </Button>
    </Drawer.Footer>
  </Drawer.Content>
</Drawer.Root>
