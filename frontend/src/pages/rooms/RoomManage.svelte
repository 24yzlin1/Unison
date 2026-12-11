<script lang="ts">
  import { onMount } from "svelte";
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import {
    RiAddLine,
    RiDeleteBinLine,
    RiLoader4Line,
    RiRobot2Line,
  } from "remixicon-svelte";

  import * as Avatar from "$lib/components/ui/avatar";
  import { Badge } from "$lib/components/ui/badge";
  import { Button } from "$lib/components/ui/button";
  import * as Drawer from "$lib/components/ui/drawer";
  import { Input } from "$lib/components/ui/input";
  import * as Item from "$lib/components/ui/item";
  import { Label } from "$lib/components/ui/label";
  import * as Tabs from "$lib/components/ui/tabs";

  import { ApiError, getRoomDetail } from "@/common/api";
  import type {
    RoomMemberKind,
    RoomMemberView,
    RoomSummaryContentView,
    RoomView,
  } from "@/common/api";
  import { formatDateTime } from "@/common/utils/datetime";

  const { params }: { params: Record<string, string> } = $props();

  const roomId = $derived(params["roomId"] ?? "");

  let room = $state<RoomView | null>(null);
  let members = $state<RoomMemberView[]>([]);
  let activeTab = $state("members");

  let isShowAddMember = $state(false);
  let addMemberKind = $state<RoomMemberKind>("user");
  let memberIdentifier = $state("");
  let submitting = $state(false);

  const summary = $state<RoomSummaryContentView | null>(null);
  let generating = $state(false);

  function describeError(error: unknown, fallback: string): string {
    return error instanceof ApiError ? error.message : fallback;
  }

  function memberInitial(displayName: string): string {
    return displayName.charAt(0).toUpperCase();
  }

  async function loadRoom(): Promise<void> {
    // TODO: loading state.
    try {
      const detail = await getRoomDetail(roomId);
      room = detail.room;
      members = detail.members;
    } catch (error: unknown) {
      toast.error(describeError(error, "获取房间信息失败。"));
      void push("/rooms");
    }
  }

  async function handleAddMember(): Promise<void> {
    // TODO(member E): call addRoomMember(roomId, addMemberKind, memberIdentifier)
    // and refresh the member list. The agent branch is only valid for the room
    // owner's own agents; the backend enforces it.
    submitting = true;
    try {
      toast.error("添加成员接口尚未接通。");
    } finally {
      submitting = false;
    }
  }

  async function handleRemoveMember(member: RoomMemberView): Promise<void> {
    // TODO(member E): call removeRoomMember(roomId, member.memberKind,
    // member.memberId) and drop the row after success.
    toast.error(`暂时无法移出 ${member.displayName}。`);
  }

  async function handleRegenerateSummary(): Promise<void> {
    // TODO(member E): call regenerateRoomSummary(roomId), then store the
    // returned summary; the request already allows a 60 second timeout.
    generating = true;
    try {
      toast.error("摘要生成接口尚未接通。");
    } finally {
      generating = false;
    }
  }

  onMount((): void => {
    void (async (): Promise<void> => {
      if (roomId.length === 0) {
        toast.error("房间号不正确。");
        void push("/rooms");
        return;
      }
      await loadRoom();
    })();
  });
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
  <Tabs.Root bind:value={activeTab}>
    <Tabs.List>
      <Tabs.Trigger value="members">成员管理</Tabs.Trigger>
      <Tabs.Trigger value="summary">摘要</Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>

  {#if activeTab === "members" && room?.isOwner}
    <Button
      variant="secondary"
      size="icon"
      aria-label="添加成员"
      title="添加成员"
      onclick={() => (isShowAddMember = true)}
    >
      <RiAddLine />
    </Button>
  {/if}
</div>

{#if activeTab === "members"}
  <div class={["flex", "flex-col", "gap-2", "px-2", "py-4"]}>
    {#each members as member (`${member.memberKind}:${member.memberId}`)}
      <Item.Root>
        <Item.Media class={["relative"]}>
          <Avatar.Root>
            {#if member.memberKind === "agent"}
              <Avatar.Fallback>
                <RiRobot2Line class={["size-4"]} />
              </Avatar.Fallback>
            {:else}
              <Avatar.Fallback>
                {memberInitial(member.displayName)}
              </Avatar.Fallback>
            {/if}
          </Avatar.Root>
          {#if member.memberKind === "agent"}
            <Badge
              variant="secondary"
              class={["absolute", "-top-1", "-right-1"]}
            >
              智能体
            </Badge>
          {:else if member.isOwner}
            <Badge
              variant="secondary"
              class={["absolute", "-top-1", "-right-1"]}
            >
              主人
            </Badge>
          {/if}
        </Item.Media>
        <Item.Content>
          <Item.Title class={["truncate"]}>{member.displayName}</Item.Title>
        </Item.Content>
        <Item.Actions>
          {#if room?.isOwner && !member.isOwner}
            <Button
              variant="ghost"
              size="icon"
              aria-label="移出成员"
              title="移出成员"
              onclick={() => void handleRemoveMember(member)}
            >
              <RiDeleteBinLine />
            </Button>
          {/if}
        </Item.Actions>
      </Item.Root>
    {/each}
  </div>
{:else}
  <div class={["flex", "flex-col", "gap-4", "px-6", "py-4"]}>
    {#if summary !== null}
      <div class={["flex", "flex-col", "gap-2"]}>
        <p class={["text-xs", "text-muted-foreground"]}>
          {formatDateTime(summary.generatedAt)}
        </p>
        <p class={["whitespace-pre-wrap", "text-sm"]}>{summary.content}</p>
      </div>
    {/if}

    {#if room?.isOwner}
      <Button
        variant="secondary"
        disabled={generating}
        onclick={() => void handleRegenerateSummary()}
      >
        {#if generating}
          <RiLoader4Line class={["animate-spin"]} />
        {/if}
        重新生成摘要
      </Button>
    {/if}
  </div>
{/if}

<Drawer.Root bind:open={isShowAddMember}>
  <Drawer.Content class={["px-8", "h-[67vh]"]}>
    <Drawer.Title class={["px-4", "py-8"]}>
      <Tabs.Root bind:value={addMemberKind}>
        <Tabs.List>
          <Tabs.Trigger value="user">用户</Tabs.Trigger>
          <Tabs.Trigger value="agent">智能体</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
    </Drawer.Title>

    <div class={["h-full", "px-4", "overflow-y-scroll"]}>
      <div class={["flex", "flex-col", "gap-3", "w-full"]}>
        <div class={["flex", "flex-col", "gap-3"]}>
          <Label for="member-identifier">
            {addMemberKind === "user" ? "用户 ID" : "智能体 ID"}
          </Label>
          <Input
            id="member-identifier"
            bind:value={memberIdentifier}
            disabled={submitting}
          />
        </div>
      </div>
    </div>

    <Drawer.Footer class={["px-4", "py-8"]}>
      <Button disabled={submitting} onclick={() => void handleAddMember()}>
        {#if submitting}
          <RiLoader4Line class={["animate-spin"]} />
        {/if}
        添加
      </Button>
    </Drawer.Footer>
  </Drawer.Content>
</Drawer.Root>
