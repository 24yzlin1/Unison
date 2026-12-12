<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import { RiMore2Line } from "remixicon-svelte";

  import {
    ApiError,
    getRoomDetail,
    listRoomMessages,
    openRoomStream,
    sendRoomMessage,
  } from "@/common/api";
  import type { MessageView, RoomMemberView, RoomView } from "@/common/api";
  import ChatPage from "@/common/components/chat/ChatPage.svelte";
  import { createChatSession } from "@/common/components/chat/chat-session.svelte";
  import { Button } from "$lib/components/ui/button";

  const { params }: { params: Record<string, string> } = $props();

  const roomId: string = $derived(params["roomId"] ?? "");
  const AI_TYPING_LABEL: string = "Unison AI 正在输入…";

  let room = $state<RoomView | null>(null);
  let members = $state<RoomMemberView[]>([]);
  let typingLabel = $state<string | null>(null);
  let chatPage = $state<{ scrollToLatest: () => Promise<void> } | null>(null);

  function describeError(error: unknown, fallback: string): string {
    return error instanceof ApiError ? error.message : fallback;
  }

  function scrollToLatest(): void {
    void chatPage?.scrollToLatest();
  }

  const session = createChatSession<MessageView>({
    openStream: (afterSequence, handlers) =>
      openRoomStream(roomId, afterSequence, {
        onMessage: handlers.onMessage,
        onConnectionError: handlers.onConnectionError,
        onTyping: (event): void => {
          typingLabel = event.active ? AI_TYPING_LABEL : null;
          if (event.active) {
            scrollToLatest();
          }
        },
        onMemberJoined: (event): void => {
          members = [
            ...members.filter(
              (member: RoomMemberView): boolean =>
                !(
                  member.memberKind === event.member.memberKind &&
                  member.memberId === event.member.memberId
                ),
            ),
            event.member,
          ];
        },
        onMemberLeft: (event): void => {
          members = members.filter(
            (member: RoomMemberView): boolean =>
              !(
                member.memberKind === event.memberKind &&
                member.memberId === event.memberId
              ),
          );
        },
        onRoomDestroyed: (): void => {
          toast.error("房间已被销毁。");
          void push("/rooms");
        },
      }),
    sendMessage: (content, clientMessageId) =>
      sendRoomMessage(roomId, content, clientMessageId).then(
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
      if (roomId.length === 0) {
        toast.error("房间号不正确。");
        void push("/rooms");
        return;
      }
      try {
        const detail = await getRoomDetail(roomId);
        room = detail.room;
        members = detail.members;
        const history = await listRoomMessages(roomId);
        const lastSequence: number = history.messages.at(-1)?.sequence ?? 0;
        session.start(history.messages, lastSequence);
        await chatPage?.scrollToLatest();
      } catch (error: unknown) {
        toast.error(describeError(error, "进入房间失败。"));
        void push("/rooms");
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
    aria-label="房间详情"
    title="房间详情"
    onclick={() => void push(`/rooms/${roomId}/manage`)}
  >
    <RiMore2Line />
  </Button>
{/snippet}

<ChatPage
  bind:this={chatPage}
  title={room?.name ?? "房间"}
  messages={session.messages}
  pendingMessages={session.pendingMessages}
  {typingLabel}
  onSend={send}
  {headerAction}
/>
