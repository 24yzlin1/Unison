<script lang="ts">
  import { RiRobot2Line } from "remixicon-svelte";

  import * as Avatar from "$lib/components/ui/avatar";
  import * as Bubble from "$lib/components/ui/bubble";
  import * as Marker from "$lib/components/ui/marker";
  import * as Message from "$lib/components/ui/message";

  import type { ChatMessageView } from "@/common/api";
  import {
    groupChatMessages,
    memberInitial,
  } from "@/common/components/chat/message-grouping";
  import { identity } from "@/common/stores/identity.svelte";

  // TODO(member D, P2 3.1): merge pending (clientMessageId) and confirmed
  // (sequenceNumber) entries here so optimistic bubbles never duplicate.
  interface Props {
    messages: ChatMessageView[];
    typingLabel: string | null;
  }

  const { messages, typingLabel }: Props = $props();

  const displayGroups = $derived(
    groupChatMessages(messages, identity.user?.userId ?? null),
  );
</script>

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

{#if typingLabel !== null}
  <Marker.Root role="status">
    <Marker.Content class={["shimmer"]}>{typingLabel}</Marker.Content>
  </Marker.Root>
{/if}
