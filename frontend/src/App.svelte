<script lang="ts">
  import { onMount, setContext } from "svelte";
  import { ModeWatcher } from "mode-watcher";
  import Router, {
    pop,
    push,
    router,
    type RouteDefinition,
  } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import * as Avatar from "$lib/components/ui/avatar";
  import { Button } from "$lib/components/ui/button";
  import * as ButtonGroup from "$lib/components/ui/button-group";
  import * as Drawer from "$lib/components/ui/drawer";
  import * as Item from "$lib/components/ui/item";
  import { Toaster } from "$lib/components/ui/sonner";
  import {
    RiArrowLeftLine,
    RiCameraLine,
    RiFileCopyLine,
    RiKey2Line,
    RiLoader4Line,
    RiMenu2Line,
    RiPencilLine,
    RiTimeLine,
    RiTimerLine,
  } from "remixicon-svelte";
  import Home from "@/pages/Home.svelte";
  import Rooms from "@/pages/rooms/Rooms.svelte";
  import Room from "@/pages/rooms/Room.svelte";
  import RoomManage from "@/pages/rooms/RoomManage.svelte";
  import Conversations from "@/pages/conversations/Conversations.svelte";
  import Conversation from "@/pages/conversations/Conversation.svelte";
  import Agents from "@/pages/agents/Agents.svelte";
  import AgentChat from "@/pages/agents/AgentChat.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import { formatDateTime } from "@/common/utils/datetime";

  interface MenuEntry {
    label: string;
    path: string;
  }

  interface MenuGroup {
    title: string;
    entries: MenuEntry[];
  }

  const menuGroups: MenuGroup[] = [
    {
      title: "浏览",
      entries: [
        { label: "首页", path: "/" },
        { label: "房间", path: "/rooms" },
        { label: "私聊", path: "/conversations" },
        { label: "智能体", path: "/agents" },
      ],
    },
  ];

  const routes: RouteDefinition = {
    "/": Home,
    "/rooms": Rooms,
    "/rooms/:roomId/manage": RoomManage,
    "/rooms/:roomId": Room,
    "/conversations": Conversations,
    "/conversations/:conversationId": Conversation,
    "/agents": Agents,
    "/agents/:agentId": AgentChat,
    "*": Home,
  };

  const MAXIMUM_AVATAR_BYTES: number = 2 * 1024 * 1024;

  let isShowMenu = $state(false);
  let isShowUser = $state(false);
  let avatarInput = $state<HTMLInputElement | null>(null);

  let headerHeight = $state(0);
  let screenHeight = $state(window.innerHeight);

  window.addEventListener("resize", () => (screenHeight = window.innerHeight));

  // Pages that fill the leftover viewport height (the room chat) read the
  // usable space between the fixed header and the screen edges from this
  // context instead of duplicating the measurements.
  setContext("unison:content-height", {
    get value(): number {
      return Math.max(0, screenHeight - headerHeight);
    },
  });

  const avatarInitial = $derived(
    identity.user?.displayName.charAt(0).toUpperCase() ?? "",
  );
  const createdAtText = $derived(
    identity.user === null ? "" : formatDateTime(identity.user.createdAt),
  );
  const expiresAtText = $derived(
    identity.user === null ? "" : formatDateTime(identity.user.expiresAt),
  );

  onMount((): void => {
    void identity.ensure();
  });

  function goTo(path: string): void {
    push(path);
  }

  function openAvatarPicker(): void {
    avatarInput?.click();
  }

  function handleAvatarChange(event: Event): void {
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
    if (file.size > MAXIMUM_AVATAR_BYTES) {
      toast.error("图片不能超过 2 MB。");
      return;
    }
    const reader: FileReader = new FileReader();
    reader.onload = (): void => {
      if (typeof reader.result === "string") {
        identity.setAvatar(reader.result);
      }
    };
    reader.onerror = (): void => {
      toast.error("读取图片失败。");
    };
    reader.readAsDataURL(file);
  }

  async function copyToClipboard(
    value: string,
    successMessage: string,
  ): Promise<void> {
    if (value.length === 0) {
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      toast.success(successMessage);
    } catch {
      toast.error("复制失败，请手动选择。");
    }
  }

  async function handleRenew(): Promise<void> {
    const succeeded = await identity.renew();
    if (!succeeded) {
      toast.error(identity.errorMessage);
    }
  }

  async function handleDestroyIdentity(): Promise<void> {
    isShowMenu = false;
    isShowUser = false;
    await identity.destroy();
    push("/");
  }
</script>

{#snippet header()}
  <header
    bind:clientHeight={headerHeight}
    class={[
      "h-14",
      "px-6",
      "sticky",
      "top-0",
      "z-9",
      "flex",
      "items-center",
      "justify-between",
      "bg-background/80",
      "backdrop-blur-xs",
    ]}
  >
    <div>
      <ButtonGroup.Root>
        {#if router.location !== "/"}
          <Button variant="secondary" onclick={pop} aria-label="返回">
            <RiArrowLeftLine />
          </Button>
        {/if}
        <Button
          variant="secondary"
          onclick={() => (isShowMenu = !isShowMenu)}
          aria-label="打开菜单"
        >
          <RiMenu2Line />
          {#if router.location === "/"}Unison{/if}
        </Button>
      </ButtonGroup.Root>
    </div>

    {#if identity.user}
      <Button
        variant="ghost"
        size="icon"
        onclick={() => (isShowUser = !isShowUser)}
        aria-label="打开我的身份"
      >
        <Avatar.Root class={["size-9"]}>
          {#if identity.avatarUrl.length > 0}
            <Avatar.Image src={identity.avatarUrl} alt="" />
          {/if}
          <Avatar.Fallback>{avatarInitial}</Avatar.Fallback>
        </Avatar.Root>
      </Button>
    {/if}
  </header>
{/snippet}

{@render header()}

<main class={["max-w-211", "mx-auto"]}>
  <Router {routes} />
</main>

<Drawer.Root bind:open={isShowMenu}>
  <Drawer.Overlay
    class={["bg-background/80"]}
    onclick={() => (isShowMenu = !isShowMenu)}
  >
    <nav
      class={["flex", "flex-col", "gap-12", "overflow-auto", "px-8", "py-32"]}
    >
      {#each menuGroups as menuGroup (menuGroup.title)}
        <div class={["flex", "flex-col", "gap-3"]}>
          <div class={["text-muted-foreground", "text-sm", "font-medium"]}>
            {menuGroup.title}
          </div>
          {#each menuGroup.entries as entry (entry.path)}
            <button
              onclick={() => goTo(entry.path)}
              class={["click-link", "text-2xl", "font-medium", "text-start"]}
            >
              {entry.label}
            </button>
          {/each}
        </div>
      {/each}
    </nav>
  </Drawer.Overlay>
</Drawer.Root>

<Drawer.Root bind:open={isShowUser}>
  <Drawer.Content class={["px-8", "h-[67vh]"]}>
    {#if identity.user}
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
              aria-label="更换头像"
              title="更换头像"
              onclick={openAvatarPicker}
            >
              <Avatar.Root size="lg">
                {#if identity.avatarUrl.length > 0}
                  <Avatar.Image src={identity.avatarUrl} alt="" />
                {/if}
                <Avatar.Fallback>{avatarInitial}</Avatar.Fallback>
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
          <Item.Content>
            <Item.Title class={["truncate"]}>
              {identity.user.displayName}
            </Item.Title>
          </Item.Content>
          <Item.Actions>
            <Button
              variant="ghost"
              size="icon"
              class={["size-7"]}
              aria-label="修改名称"
              title="修改名称"
            >
              <RiPencilLine class={["size-3.5"]} />
            </Button>
          </Item.Actions>
        </Item.Root>
      </Drawer.Title>
      <div class={["h-full", "flex", "flex-col", "gap-2", "overflow-y-scroll"]}>
        <Item.Root class={["px-0"]}>
          <Item.Media class={["size-8"]}>
            <RiKey2Line class={["size-4"]} />
          </Item.Media>
          <Item.Content>
            <Item.Title>用户 ID</Item.Title>
            <Item.Description class={["break-all", "font-mono", "text-xs"]}>
              {identity.user?.userId ?? ""}
            </Item.Description>
          </Item.Content>
          <Item.Actions>
            <Button
              variant="ghost"
              size="icon"
              aria-label="复制用户 ID"
              title="复制用户 ID"
              onclick={() =>
                void copyToClipboard(
                  identity.user?.userId ?? "",
                  "用户 ID 已复制。",
                )}
            >
              <RiFileCopyLine />
            </Button>
          </Item.Actions>
        </Item.Root>

        <Item.Root class={["px-0"]}>
          <Item.Media class={["size-8"]}>
            <RiTimeLine class={["size-4"]} />
          </Item.Media>
          <Item.Content>
            <Item.Title>创建时间</Item.Title>
            <Item.Description>{createdAtText}</Item.Description>
          </Item.Content>
        </Item.Root>

        <Item.Root class={["px-0"]}>
          <Item.Media class={["size-8"]}>
            <RiTimerLine class={["size-4"]} />
          </Item.Media>
          <Item.Content>
            <Item.Title>有效期至</Item.Title>
            <Item.Description>{expiresAtText}</Item.Description>
          </Item.Content>
        </Item.Root>
      </div>

      <Drawer.Footer class={["px-4", "py-8"]}>
        <div class={["flex", "flex-row", "gap-2"]}>
          <Button
            class={["flex-1"]}
            onclick={() => void handleRenew()}
            disabled={identity.renewing}
          >
            {#if identity.renewing}
              <RiLoader4Line class={["animate-spin"]} />
            {/if}
            续期
          </Button>
          <Button
            variant="secondary"
            class={["flex-1", "text-destructive"]}
            onclick={() => void handleDestroyIdentity()}
          >
            销毁身份
          </Button>
        </div>
      </Drawer.Footer>
    {/if}

    <input
      bind:this={avatarInput}
      type="file"
      class="sr-only"
      accept="image/jpeg,image/png,image/webp"
      aria-label="选择头像文件"
      onchange={handleAvatarChange}
    />
  </Drawer.Content>
</Drawer.Root>

<ModeWatcher />
<Toaster position="top-center" />
