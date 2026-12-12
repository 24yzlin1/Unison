<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import { RiMore2Line } from "remixicon-svelte";

  import { Button } from "$lib/components/ui/button";
  import * as Drawer from "$lib/components/ui/drawer";
  import * as Item from "$lib/components/ui/item";

  import {
    ApiError,
    getConversationDetail,
    openConversationStream,
    sendConversationMessage,
  } from "@/common/api";
  import type {
    ConversationMemberView,
    ConversationMessageView,
    ConversationView,
  } from "@/common/api";
  import ChatPage from "@/common/components/chat/ChatPage.svelte";
  import { createChatSession } from "@/common/components/chat/chat-session.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import { formatDateTime } from "@/common/utils/datetime";

  const { params }: { params: Record<string, string> } = $props();

  const conversationId: string = $derived(params["conversationId"] ?? "");

  let conversation = $state<ConversationView | null>(null);
  let members = $state<ConversationMemberView[]>([]);
  let isShowDetail = $state(false);
  let chatPage = $state<{ scrollToLatest: () => Promise<void> } | null>(null);

  const companion = $derived(
    members.find(
      (member: ConversationMemberView): boolean =>
        member.userId !== (identity.user?.userId ?? ""),
    ) ?? null,
  );
  const title = $derived(companion?.displayName ?? "私聊");
  const stateLabel = $derived(
    conversation !== null && conversation.invalidatedAt !== null
      ? `已于 ${formatDateTime(conversation.invalidatedAt)} 失效`
      : "有效会话",
  );

  function describeError(error: unknown, fallback: string): string {
    return error instanceof ApiError ? error.message : fallback;
  }

  const session = createChatSession<ConversationMessageView>({
    openStream: (afterSequence, handlers) =>
      openConversationStream(conversationId, afterSequence, {
        onMessage: handlers.onMessage,
        onConnectionError: handlers.onConnectionError,
        onInvalidated: (): void => {
          toast.error("会话已失效。");
          void push("/conversations");
        },
      }),
    sendMessage: (content, clientMessageId) =>
      sendConversationMessage(conversationId, content, clientMessageId).then(
        (payload) => payload.message,
      ),
  });

  async function send(content: string, clientMessageId: string): Promise<void> {
    try {
      await session.send(content, clientMessageId);
    } catch (error: unknown) {
      toast.error(describeError(error, "消息发送失败。"));
      throw error;
    }
  }

  onMount((): void => {
    void (async (): Promise<void> => {
      // TODO: loading state.
      if (conversationId.length === 0) {
        toast.error("会话号不正确。");
        void push("/conversations");
        return;
      }
      try {
        const detail = await getConversationDetail(conversationId);
        conversation = detail.conversation;
        members = detail.members;
        const lastSequence: number = detail.messages.at(-1)?.sequence ?? 0;
        session.start(detail.messages, lastSequence);
        await chatPage?.scrollToLatest();
      } catch (error: unknown) {
        toast.error(describeError(error, "进入会话失败。"));
        void push("/conversations");
      }
    })();
  });

  onDestroy((): void => {
    session.dispose();
  });
</script>

{#snippet headerAction()}
  <Button
    variant="ghost"
    size="icon"
    aria-label="会话详情"
    title="会话详情"
    onclick={() => (isShowDetail = true)}
  >
    <RiMore2Line />
  </Button>
{/snippet}

<ChatPage
  bind:this={chatPage}
  {title}
  messages={session.messages}
  pendingMessages={session.pendingMessages}
  typingLabel={null}
  onSend={send}
  {headerAction}
/>

<Drawer.Root bind:open={isShowDetail}>
  <Drawer.Content class={["px-8"]}>
    <Drawer.Header>
      <Drawer.Title>会话详情</Drawer.Title>
      <Drawer.Description>{stateLabel}</Drawer.Description>
    </Drawer.Header>
    <div class={["flex", "flex-col", "gap-2", "px-4", "py-4"]}>
      <Item.Root>
        <Item.Content>
          <Item.Title>对方</Item.Title>
          <Item.Description
            >{companion?.displayName ?? "未命名用户"}</Item.Description
          >
        </Item.Content>
      </Item.Root>
      <Item.Root>
        <Item.Content>
          <Item.Title>创建时间</Item.Title>
          <Item.Description>
            {conversation === null
              ? ""
              : formatDateTime(conversation.createdAt)}
          </Item.Description>
        </Item.Content>
      </Item.Root>
    </div>
  </Drawer.Content>
</Drawer.Root>
