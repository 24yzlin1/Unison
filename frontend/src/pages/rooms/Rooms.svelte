<script lang="ts">
  import { onMount } from "svelte";
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import {
    RiAddLine,
    RiKey2Line,
    RiCameraLine,
    RiFileCopyLine,
    RiGroupLine,
    RiInformationLine,
    RiLoader4Line,
    RiTimeLine,
  } from "remixicon-svelte";

  import * as Avatar from "$lib/components/ui/avatar";
  import { Badge } from "$lib/components/ui/badge";
  import { Button } from "$lib/components/ui/button";
  import * as Drawer from "$lib/components/ui/drawer";
  import { Input } from "$lib/components/ui/input";
  import * as Item from "$lib/components/ui/item";
  import { Label } from "$lib/components/ui/label";
  import * as Tabs from "$lib/components/ui/tabs";

  import {
    ApiError,
    createRoom,
    destroyRoom,
    joinRoom,
    listRooms,
  } from "@/common/api";
  import type { RoomSummary } from "@/common/api";
  import { roomAvatars } from "@/common/stores/room-avatar.svelte";
  import { formatDateTime } from "@/common/utils/datetime";

  const ROOM_NAME_MAXIMUM_LENGTH: number = 60;

  let rooms = $state<RoomSummary[]>([]);
  let filter = $state("all");

  let isShowCreate = $state(false);
  let createTab = $state("join");
  let joinCode = $state("");
  let createName = $state("");
  let submitting = $state(false);

  let isShowDetail = $state(false);
  let detailRoom = $state<RoomSummary | null>(null);
  let roomAvatarInput = $state<HTMLInputElement | null>(null);

  const filteredRooms = $derived(
    rooms.filter((summary: RoomSummary): boolean => {
      if (filter === "created") {
        return summary.room.isOwner;
      }
      if (filter === "joined") {
        return !summary.room.isOwner;
      }
      if (filter === "invalid") {
        return summary.room.destroyedAt !== null;
      }
      return true;
    }),
  );

  function describeError(error: unknown, fallback: string): string {
    return error instanceof ApiError ? error.message : fallback;
  }

  function roomInitial(name: string): string {
    return name.charAt(0).toUpperCase();
  }

  function openRoomAvatarPicker(): void {
    roomAvatarInput?.click();
  }

  function handleRoomAvatarChange(event: Event): void {
    if (detailRoom === null) {
      return;
    }
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined) {
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("请选择图片文件。");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("图片不能超过 2 MB。");
      return;
    }
    const reader: FileReader = new FileReader();
    reader.onload = (): void => {
      if (typeof reader.result === "string" && detailRoom !== null) {
        roomAvatars.set(detailRoom.room.id, reader.result);
      }
    };
    reader.onerror = (): void => {
      toast.error("读取图片失败。");
    };
    reader.readAsDataURL(file);
  }

  // TODO(member B/E, P2 3.3/3.6): render the list preview and unread count from
  // the channel-derived lastSequenceNumber / unreadCount instead of a second
  // query or polling path.
  async function loadRooms(): Promise<void> {
    // TODO: loading state.
    try {
      const payload = await listRooms();
      rooms = payload.rooms;
    } catch (error: unknown) {
      toast.error(describeError(error, "获取房间列表失败。"));
    }
  }

  function openCreateDrawer(): void {
    createTab = "join";
    joinCode = "";
    createName = "";
    isShowCreate = true;
  }

  function openDetail(summary: RoomSummary): void {
    detailRoom = summary;
    isShowDetail = true;
  }

  function enterRoom(summary: RoomSummary | null): void {
    if (summary === null) {
      return;
    }
    if (summary.room.destroyedAt !== null) {
      toast.error("房间已失效，无法进入。");
      return;
    }
    isShowDetail = false;
    void push(`/rooms/${summary.room.id}`);
  }

  function manageRoom(summary: RoomSummary | null): void {
    if (summary === null) {
      return;
    }
    if (summary.room.destroyedAt !== null) {
      toast.error("房间已失效，无法管理。");
      return;
    }
    isShowDetail = false;
    void push(`/rooms/${summary.room.id}/manage`);
  }

  async function handleJoin(): Promise<void> {
    const roomIdentifier = joinCode.trim();
    if (roomIdentifier.length === 0) {
      toast.error("请输入房间号。");
      return;
    }
    submitting = true;
    try {
      const payload = await joinRoom(roomIdentifier);
      toast.success("已加入房间。");
      isShowCreate = false;
      await loadRooms();
      void push(`/rooms/${payload.room.id}`);
    } catch (error: unknown) {
      toast.error(describeError(error, "加入房间失败。"));
    } finally {
      submitting = false;
    }
  }

  async function handleCreate(): Promise<void> {
    if (createName.length > ROOM_NAME_MAXIMUM_LENGTH) {
      toast.error(`房间名称不能超过 ${ROOM_NAME_MAXIMUM_LENGTH} 个字符。`);
      return;
    }
    submitting = true;
    try {
      const payload = await createRoom(createName);
      toast.success("房间已创建。");
      isShowCreate = false;
      await loadRooms();
      void push(`/rooms/${payload.room.id}`);
    } catch (error: unknown) {
      toast.error(describeError(error, "创建房间失败。"));
    } finally {
      submitting = false;
    }
  }

  async function handleDestroy(): Promise<void> {
    if (detailRoom === null) {
      return;
    }
    try {
      await destroyRoom(detailRoom.room.id);
      toast.success("房间已销毁。");
      isShowDetail = false;
      await loadRooms();
    } catch (error: unknown) {
      toast.error(describeError(error, "销毁房间失败。"));
    }
  }

  async function copyRoomIdentifier(): Promise<void> {
    if (detailRoom === null) {
      return;
    }
    try {
      await navigator.clipboard.writeText(detailRoom.room.id);
      toast.success("房间号已复制。");
    } catch {
      toast.error("复制失败，请手动选择房间号。");
    }
  }

  onMount((): void => {
    void loadRooms();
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
  <Tabs.Root bind:value={filter}>
    <Tabs.List>
      <Tabs.Trigger value="all">全部</Tabs.Trigger>
      <Tabs.Trigger value="created">我创建的</Tabs.Trigger>
      <Tabs.Trigger value="joined">我加入的</Tabs.Trigger>
      <Tabs.Trigger value="invalid">已失效</Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>

  <Button
    variant="secondary"
    size="icon"
    aria-label="创建或加入房间"
    title="创建或加入房间"
    onclick={openCreateDrawer}
  >
    <RiAddLine />
  </Button>
</div>

<div class={["flex", "flex-col", "gap-2", "px-2", "py-4"]}>
  {#each filteredRooms as summary (summary.room.id)}
    <Item.Root class={["click-link"]} onclick={() => enterRoom(summary)}>
      <Item.Media class={["relative"]}>
        <Avatar.Root>
          <Avatar.Image src={roomAvatars.avatarUrl(summary.room.id)} alt="" />
          <Avatar.Fallback>{roomInitial(summary.room.name)}</Avatar.Fallback>
        </Avatar.Root>
        {#if summary.room.destroyedAt !== null}
          <Badge variant="secondary" class={["absolute", "-top-1", "-right-1"]}>
            已失效
          </Badge>
        {/if}
      </Item.Media>
      <Item.Content>
        <Item.Title class={["truncate"]}>{summary.room.name}</Item.Title>
        <Item.Description class={["line-clamp-1"]}>
          {summary.lastMessage?.content ?? "暂无消息"}
        </Item.Description>
      </Item.Content>
      <Item.Actions>
        <Button
          variant="ghost"
          size="icon"
          aria-label="房间详情"
          title="房间详情"
          onclick={(event: MouseEvent) => {
            event.stopPropagation();
            openDetail(summary);
          }}
        >
          <RiInformationLine />
        </Button>
      </Item.Actions>
    </Item.Root>
  {/each}
</div>

<Drawer.Root bind:open={isShowCreate}>
  <Drawer.Content class={["px-8", "h-[67vh]", "overflow-y-auto"]}>
    <Drawer.Title class={["px-4", "py-8"]}>
      <Tabs.Root bind:value={createTab}>
        <Tabs.List>
          <Tabs.Trigger value="join">加入</Tabs.Trigger>
          <Tabs.Trigger value="create">创建</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
    </Drawer.Title>

    {#if createTab === "join"}
      <div class={["h-full", "px-4"]}>
        <div class={["flex", "flex-col", "gap-3", "w-full"]}>
          <div class={["flex", "flex-col", "gap-3"]}>
            <Label for="join-code">房间号</Label>
            <Input id="join-code" bind:value={joinCode} disabled={submitting} />
          </div>
        </div>
      </div>
      <Drawer.Footer class={["px-4", "py-8"]}>
        <Button disabled={submitting} onclick={() => void handleJoin()}>
          {#if submitting}
            <RiLoader4Line class={["animate-spin"]} />
          {/if}
          加入
        </Button>
      </Drawer.Footer>
    {:else}
      <div class={["h-full", "px-4"]}>
        <div class={["flex", "flex-col", "gap-3", "w-full"]}>
          <div class={["flex", "flex-col", "gap-3"]}>
            <Label for="create-name">房间名称</Label>
            <Input
              id="create-name"
              bind:value={createName}
              maxlength={ROOM_NAME_MAXIMUM_LENGTH}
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
          创建
        </Button>
      </Drawer.Footer>
    {/if}
  </Drawer.Content>
</Drawer.Root>

<Drawer.Root bind:open={isShowDetail}>
  <Drawer.Content class={["px-8", "h-[67vh]"]}>
    {#if detailRoom !== null}
      <Drawer.Title class={["px-4", "py-8"]}>
        <Item.Root variant="muted">
          <Item.Media class={["shrink-0"]}>
            <button
              type="button"
              class={[
                "relative",
                "rounded-full",
                "outline-none",
                "focus-visible:ring-3",
                "focus-visible:ring-ring/30",
              ]}
              aria-label="更换房间头像"
              title="更换房间头像"
              onclick={openRoomAvatarPicker}
            >
              <Avatar.Root size="lg">
                <Avatar.Image
                  src={roomAvatars.avatarUrl(detailRoom.room.id)}
                  alt=""
                />
                <Avatar.Fallback>
                  {roomInitial(detailRoom.room.name)}
                </Avatar.Fallback>
              </Avatar.Root>
              <span
                class={[
                  "absolute",
                  "-right-0.5",
                  "-bottom-0.5",
                  "rounded-full",
                  "bg-background",
                  "p-1",
                  "text-muted-foreground",
                ]}
              >
                <RiCameraLine class={["size-3.5"]} />
              </span>
            </button>
          </Item.Media>
          <Item.Title>{detailRoom.room.name}</Item.Title>
        </Item.Root>
      </Drawer.Title>

      <div class={["h-full", "flex", "flex-col", "gap-2", "overflow-y-scroll"]}>
        <Item.Root>
          <Item.Media class={["size-8"]}>
            <RiKey2Line class={["size-4"]} />
          </Item.Media>
          <Item.Content>
            <Item.Title>房间号</Item.Title>
            <Item.Description class={["break-all", "font-mono", "text-xs"]}>
              {detailRoom.room.id}
            </Item.Description>
          </Item.Content>
          <Item.Actions>
            <Button
              variant="ghost"
              size="icon"
              aria-label="复制房间号"
              title="复制房间号"
              onclick={() => void copyRoomIdentifier()}
            >
              <RiFileCopyLine />
            </Button>
          </Item.Actions>
        </Item.Root>

        <Item.Root>
          <Item.Media class={["size-8"]}>
            <RiTimeLine class={["size-4"]} />
          </Item.Media>
          <Item.Content>
            <Item.Title>创建时间</Item.Title>
            <Item.Description>
              {formatDateTime(detailRoom.room.createdAt)}
            </Item.Description>
          </Item.Content>
        </Item.Root>

        <Item.Root>
          <Item.Media class={["size-8"]}>
            <RiGroupLine class={["size-4"]} />
          </Item.Media>
          <Item.Content>
            <Item.Title>成员</Item.Title>
            <Item.Description>
              {detailRoom.room.memberCount} 人
            </Item.Description>
          </Item.Content>
        </Item.Root>

        <Item.Root>
          <Item.Media class={["size-8"]}>
            <RiInformationLine class={["size-4"]} />
          </Item.Media>
          <Item.Content>
            <Item.Title>状态</Item.Title>
            <Item.Description>
              {detailRoom.room.destroyedAt === null
                ? "可用"
                : `已失效 · ${formatDateTime(detailRoom.room.destroyedAt)}`}
            </Item.Description>
          </Item.Content>
        </Item.Root>
      </div>

      <Drawer.Footer class={["px-4", "py-8"]}>
        <div class={["flex", "flex-row", "gap-2"]}>
          <Button
            class={["flex-1"]}
            disabled={detailRoom.room.destroyedAt !== null}
            onclick={() => manageRoom(detailRoom)}
          >
            管理
          </Button>
          {#if detailRoom.room.isOwner && detailRoom.room.destroyedAt === null}
            <Button
              variant="secondary"
              class={["flex-1", "text-destructive"]}
              onclick={() => void handleDestroy()}
            >
              销毁房间
            </Button>
          {/if}
        </div>
      </Drawer.Footer>
    {/if}

    <input
      bind:this={roomAvatarInput}
      type="file"
      class="sr-only"
      accept="image/jpeg,image/png,image/webp"
      aria-label="选择房间头像文件"
      onchange={handleRoomAvatarChange}
    />
  </Drawer.Content>
</Drawer.Root>
