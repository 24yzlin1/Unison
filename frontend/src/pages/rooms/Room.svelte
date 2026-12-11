<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";

  import {
    ApiError,
    getRoomDetail,
    listRoomMessages,
    openRoomStream,
    sendRoomMessage,
  } from "@/common/api";
  import type { MessageView, RoomMemberView, RoomView } from "@/common/api";
  import ChatPage from "@/common/components/chat/ChatPage.svelte";

  const { params }: { params: Record<string, string> } = $props();

  const roomId = $derived(params["roomId"] ?? "");

  let room = $state<RoomView | null>(null);
  let members = $state<RoomMemberView[]>([]);
  let messages = $state<MessageView[]>([]);
  let aiTyping = $state(false);
  let chatPage = $state<{ scrollToLatest: () => Promise<void> } | null>(null);

  let streamSource: EventSource | null = null;
  let streamErrorShown = false;

  function describeError(error: unknown, fallback: string): string {
    return error instanceof ApiError ? error.message : fallback;
  }

  function appendMessage(message: MessageView): void {
    if (
      messages.some((entry: MessageView): boolean => entry.id === message.id)
    ) {
      return;
    }
    messages = [...messages, message].sort(
      (left: MessageView, right: MessageView): number =>
        left.sequence - right.sequence,
    );
    void chatPage?.scrollToLatest();
  }

  // TODO(member D, P2 3.1/3.6): reconcile reconnects from the last confirmed
  // sequenceNumber (`after` / Last-Event-ID), drop duplicates pushed around the
  // reconnect boundary, and surface the shared slow-consumer degradation notice.
  function connectStream(afterSequence: number): void {
    streamSource?.close();
    streamSource = openRoomStream(roomId, afterSequence, {
      onMessage: (message: MessageView): void => {
        streamErrorShown = false;
        aiTyping = false;
        appendMessage(message);
      },
      onTyping: (event): void => {
        aiTyping = event.active;
        if (event.active) {
          void chatPage?.scrollToLatest();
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
        streamSource?.close();
        toast.error("房间已被销毁。");
        void push("/rooms");
      },
      onConnectionError: (): void => {
        if (streamErrorShown) {
          return;
        }
        streamErrorShown = true;
        toast.error("房间连接中断，正在尝试重连…");
      },
    });
  }

  async function send(content: string): Promise<void> {
    try {
      const payload = await sendRoomMessage(
        roomId,
        content,
        crypto.randomUUID(),
      );
      appendMessage(payload.message);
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
        messages = history.messages;
        const lastSequence: number =
          messages.length === 0
            ? 0
            : (messages[messages.length - 1]?.sequence ?? 0);
        connectStream(lastSequence);
        await chatPage?.scrollToLatest();
      } catch (error: unknown) {
        toast.error(describeError(error, "进入房间失败。"));
        void push("/rooms");
      }
    })();
  });

  onDestroy((): void => {
    streamSource?.close();
  });
</script>

<!-- TODO(member D): add the detail-panel button on the right of the header. -->
<ChatPage
  bind:this={chatPage}
  title={room?.name ?? "房间"}
  {messages}
  typingLabel={aiTyping ? "Unison AI 正在输入…" : null}
  onSend={send}
/>
