<script lang="ts">
  import { getContext, tick, type Snippet } from "svelte";

  import type { ChatMessageView } from "@/common/api";
  import ChatComposer from "@/common/components/chat/ChatComposer.svelte";
  import ChatMessageList from "@/common/components/chat/ChatMessageList.svelte";
  import type { PendingChatMessage } from "@/common/components/chat/chat-session.svelte";

  interface Props {
    title: string;
    messages: ChatMessageView[];
    pendingMessages?: PendingChatMessage[];
    typingLabel: string | null;
    onSend: (content: string, clientMessageId: string) => Promise<void>;
    headerAction?: Snippet;
  }

  const {
    title,
    messages,
    pendingMessages = [],
    typingLabel,
    onSend,
    headerAction,
  }: Props = $props();

  // Mirror the composer's padding trick: measure the stacked blocks and give
  // the message list the leftover height, so the composer rests on the bottom
  // edge even before the conversation is long enough to scroll.
  const contentHeight = getContext<{ readonly value: number }>(
    "unison:content-height",
  );
  let topBarHeight = $state(0);
  let listHeight = $state(0);
  let composerHeight = $state(0);
  let messagesEnd = $state<HTMLDivElement | null>(null);
  const listMargin = $derived(
    Math.max(
      0,
      contentHeight.value - topBarHeight - listHeight - composerHeight,
    ),
  );

  export async function scrollToLatest(): Promise<void> {
    await tick();
    messagesEnd?.scrollIntoView({ block: "nearest" });
  }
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
    <p class={["truncate", "text-sm", "font-semibold"]}>{title}</p>
  </div>
  {#if headerAction}
    {@render headerAction()}
  {/if}
</div>

<div
  class={["p-6", "flex", "flex-col", "gap-4"]}
  bind:clientHeight={listHeight}
  style:margin-bottom={`${listMargin}px`}
>
  <ChatMessageList {messages} {pendingMessages} {typingLabel} />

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
  <ChatComposer {onSend} />
</section>
