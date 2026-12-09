<script lang="ts">
  import { getContext, onDestroy, onMount, tick } from "svelte";
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import {
    RiLoader4Line,
    RiRobot2Line,
    RiSendPlane2Line,
  } from "remixicon-svelte";

  import * as Avatar from "$lib/components/ui/avatar";
  import * as Bubble from "$lib/components/ui/bubble";
  import { Button } from "$lib/components/ui/button";
  import * as Message from "$lib/components/ui/message";
  import * as Marker from "$lib/components/ui/marker";
  import { Textarea } from "$lib/components/ui/textarea";

  import {
    ApiError,
    getRoomDetail,
    listRoomMessages,
    openRoomStream,
    sendRoomMessage,
  } from "@/common/api";
  import type {
    MessageSenderKind,
    MessageView,
    RoomMemberView,
    RoomView,
  } from "@/common/api";
  import { identity } from "@/common/stores/identity.svelte";

  interface DisplayGroup {
    key: string;
    own: boolean;
    senderDisplayName: string;
    entries: MessageView[];
  }

  const MESSAGE_MAXIMUM_LENGTH: number = 8000;

  const { params }: { params: Record<string, string> } = $props();

  const roomId = $derived(params["roomId"] ?? "");

  let room = $state<RoomView | null>(null);
  let members = $state<RoomMemberView[]>([]);
  let messages = $state<MessageView[]>([]);
  let draft = $state("");
  let sending = $state(false);
  let aiTyping = $state(false);

  let messagesEnd = $state<HTMLDivElement | null>(null);
  let streamSource: EventSource | null = null;
  let streamErrorShown = false;

  // Mirror the footer's padding trick: measure the stacked blocks and give the
  // message list the leftover height, so the composer rests on the bottom edge
  // even before the conversation is long enough to scroll.
  const contentHeight = getContext<{ readonly value: number }>(
    "unison:content-height",
  );
  let topBarHeight = $state(0);
  let listHeight = $state(0);
  let composerHeight = $state(0);
  const listMargin = $derived(
    Math.max(
      0,
      contentHeight.value - topBarHeight - listHeight - composerHeight,
    ),
  );

  const displayGroups = $derived.by<DisplayGroup[]>(() => {
    const groups: DisplayGroup[] = [];
    for (const message of messages) {
      const own = isOwnMessage(message);
      const senderKey = messageSenderKey(message);
      const last = groups[groups.length - 1];
      if (last !== undefined && last.key === senderKey) {
        last.entries.push(message);
        continue;
      }
      groups.push({
        key: senderKey,
        own,
        senderDisplayName: describeSender(message),
        entries: [message],
      });
    }
    return groups;
  });

  function isOwnMessage(message: MessageView): boolean {
    return (
      message.senderKind === "user" &&
      message.senderUserId !== null &&
      message.senderUserId === identity.user?.userId
    );
  }

  function messageSenderKey(message: MessageView): string {
    const senderKind: MessageSenderKind = message.senderKind;
    return `${senderKind}:${message.senderUserId ?? "ai"}`;
  }

  function describeSender(message: MessageView): string {
    if (message.senderKind === "ai") {
      return "Unison AI";
    }
    return message.senderDisplayName ?? "已注销用户";
  }

  function memberInitial(displayName: string): string {
    return displayName.charAt(0).toUpperCase();
  }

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
    void scrollToLatest();
  }

  async function scrollToLatest(): Promise<void> {
    await tick();
    messagesEnd?.scrollIntoView({ block: "nearest" });
  }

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
          void scrollToLatest();
        }
      },
      onMemberJoined: (event): void => {
        members = [
          ...members.filter(
            (member: RoomMemberView): boolean =>
              member.userId !== event.member.userId,
          ),
          event.member,
        ];
      },
      onMemberLeft: (event): void => {
        members = members.filter(
          (member: RoomMemberView): boolean => member.userId !== event.userId,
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

  async function send(): Promise<void> {
    const content = draft.trim();
    if (content.length === 0 || content.length > MESSAGE_MAXIMUM_LENGTH) {
      return;
    }
    if (sending) {
      return;
    }
    sending = true;
    try {
      const payload = await sendRoomMessage(
        roomId,
        content,
        crypto.randomUUID(),
      );
      draft = "";
      appendMessage(payload.message);
    } catch (error: unknown) {
      toast.error(describeError(error, "消息发送失败。"));
    } finally {
      sending = false;
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) {
      return;
    }
    event.preventDefault();
    void send();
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
        await scrollToLatest();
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

<div
  bind:clientHeight={topBarHeight}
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
  <div class={["min-w-0"]}>
    <p class={["truncate", "text-sm", "font-semibold"]}>
      {room?.name ?? "房间"}
    </p>
  </div>
</div>

<div
  class={["p-6", "flex", "flex-col", "gap-4"]}
  bind:clientHeight={listHeight}
  style:margin-bottom={`${listMargin}px`}
>
  {#each displayGroups as group, groupIndex (groupIndex)}
    <Message.Group>
      {#each group.entries as entry (entry.id)}
        <Message.Root align={group.own ? "end" : "start"}>
          <Message.Avatar>
            <Avatar.Root>
              {#if group.own}
                {#if identity.avatarUrl.length > 0}
                  <Avatar.Image src={identity.avatarUrl} alt="" />
                {/if}
                <Avatar.Fallback>
                  {memberInitial(
                    identity.user?.displayName ?? group.senderDisplayName,
                  )}
                </Avatar.Fallback>
              {:else if entry.senderKind === "ai"}
                <Avatar.Fallback>
                  <RiRobot2Line class={["size-4"]} />
                </Avatar.Fallback>
              {:else}
                <Avatar.Fallback>
                  {memberInitial(group.senderDisplayName)}
                </Avatar.Fallback>
              {/if}
            </Avatar.Root>
          </Message.Avatar>
          <Message.Content>
            {#if !group.own}
              <p class={["mb-1", "text-xs", "text-muted-foreground"]}>
                {group.senderDisplayName}
              </p>
            {/if}
            <Bubble.Root variant={group.own ? "default" : "muted"}>
              <Bubble.Content class={["whitespace-pre-wrap"]}>
                {entry.content}
              </Bubble.Content>
            </Bubble.Root>
          </Message.Content>
        </Message.Root>
      {/each}
    </Message.Group>
  {/each}

  {#if aiTyping}
    <Marker.Root role="status">
      <Marker.Content class={["shimmer"]}>Unison AI 正在输入…</Marker.Content>
    </Marker.Root>
  {/if}

  <div
    class={["-mt-4", "h-0"]}
    aria-hidden="true"
    bind:this={messagesEnd}
    style:scroll-margin-bottom={`${composerHeight}px`}
  ></div>
</div>

<section
  bind:clientHeight={composerHeight}
  class={[
    "sticky",
    "bottom-0",
    "z-9",
    "py-3",
    "flex",
    "flex-col",
    "gap-2",
    "bg-background/80",
    "backdrop-blur-xs",
  ]}
>
  <div class={["px-6", "flex", "items-center", "gap-2"]}>
    <Textarea
      bind:value={draft}
      rows={1}
      maxlength={MESSAGE_MAXIMUM_LENGTH}
      class={["min-h-9"]}
      aria-label="输入消息"
      disabled={sending}
      onkeydown={handleKeydown}
    />
    <Button
      size="icon"
      aria-label="发送"
      title="发送"
      disabled={sending || draft.trim().length === 0}
      onclick={() => void send()}
    >
      {#if sending}
        <RiLoader4Line class={["animate-spin"]} />
      {:else}
        <RiSendPlane2Line />
      {/if}
    </Button>
  </div>
</section>
