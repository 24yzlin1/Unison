<script lang="ts">
  import { ModeWatcher } from "mode-watcher";
  import Router, {
    pop,
    push,
    router,
    type RouteDefinition,
  } from "svelte-spa-router";

  import { Button } from "$lib/components/ui/button";
  import * as ButtonGroup from "$lib/components/ui/button-group";
  import * as Drawer from "$lib/components/ui/drawer";
  import { RiArrowLeftLine, RiMenu2Line } from "remixicon-svelte";

  import FallbackBanner from "@/common/components/fallback-banner.svelte";
  import OfflineBanner from "@/common/components/offline-banner.svelte";
  import StatusBadge from "@/common/components/status-badge.svelte";
  import VersionGapNotice from "@/common/components/version-gap-notice.svelte";
  import RoomConnectionHost from "@/common/connection/room-connection-host.svelte";
  import { roomConnection } from "@/common/connection/room-connection.svelte";
  import { versionInbox } from "@/common/connection/version-inbox.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import { metadata } from "@/common/stores/metadata.svelte";

  import Home from "@/pages/Home.svelte";
  import Create from "@/pages/entry/Create.svelte";
  import Join from "@/pages/entry/Join.svelte";
  import Restore from "@/pages/entry/Restore.svelte";
  import Demo from "@/pages/demo/Demo.svelte";
  import Fallback from "@/pages/fallback/Fallback.svelte";
  import Settings from "@/pages/settings/Settings.svelte";
  import ErrorPage from "@/pages/error/Error.svelte";
  import Board from "@/pages/rooms/Board.svelte";
  import History from "@/pages/rooms/History.svelte";
  import Ask from "@/pages/rooms/Ask.svelte";
  import Members from "@/pages/rooms/Members.svelte";
  import Status from "@/pages/rooms/Status.svelte";
  import Outbox from "@/pages/rooms/Outbox.svelte";
  import Faults from "@/pages/rooms/Faults.svelte";

  interface MenuEntry {
    label: string;
    path: string;
  }

  interface MenuGroup {
    title: string;
    entries: MenuEntry[];
  }

  let isShowMenu: boolean = $state(false);

  // The persistent banners share one mount point below the header, so every
  // banner is added in the same place. Their state comes from the connection
  // layer and the shared store, never from a page-local copy.
  const isOffline: boolean = $derived(roomConnection.phase === "offline");
  const isMockStream: boolean = $derived(metadata.streamMode === "mock");

  // The room of the active route drives the persistent status badge. The entry
  // paths /rooms/new and /rooms/join are not rooms, so they are filtered out.
  const activeRoomIdentifier: string = $derived.by(() => {
    const currentPath: string = router.location.split("?")[0] ?? "";
    const pathSegments: string[] = currentPath.split("/");
    if (pathSegments[1] !== "rooms" || pathSegments.length < 3) {
      return "";
    }
    const roomIdentifier: string = pathSegments[2] ?? "";
    if (roomIdentifier === "new" || roomIdentifier === "join") {
      return "";
    }
    return roomIdentifier;
  });

  // Menu entries point at the active room, then at the last joined room. When
  // neither exists the room group is hidden instead of linking to a dead path.
  const menuRoomIdentifier: string = $derived(
    activeRoomIdentifier !== ""
      ? activeRoomIdentifier
      : identity.roomIdentifier,
  );

  const menuGroups: MenuGroup[] = $derived.by((): MenuGroup[] => {
    const groups: MenuGroup[] = [
      {
        title: "导航",
        entries: [
          { label: "首页", path: "/" },
          { label: "创建房间", path: "/rooms/new" },
          { label: "加入房间", path: "/rooms/join" },
        ],
      },
    ];

    if (menuRoomIdentifier !== "") {
      groups.push({
        title: "房间",
        entries: [
          { label: "主协同", path: `/rooms/${menuRoomIdentifier}` },
          {
            label: "正式记录",
            path: `/rooms/${menuRoomIdentifier}/history`,
          },
          { label: "提问", path: `/rooms/${menuRoomIdentifier}/ask` },
          { label: "成员", path: `/rooms/${menuRoomIdentifier}/members` },
          { label: "状态详情", path: `/rooms/${menuRoomIdentifier}/status` },
          { label: "离线队列", path: `/rooms/${menuRoomIdentifier}/outbox` },
          { label: "故障注入", path: `/rooms/${menuRoomIdentifier}/faults` },
        ],
      });
    }

    groups.push({
      title: "工具",
      entries: [
        { label: "演示编排", path: "/demo" },
        { label: "录屏兜底", path: "/fallback" },
        { label: "演示设置", path: "/settings" },
        { label: "错误示例", path: "/error" },
      ],
    });

    return groups;
  });

  // Static paths are declared before the dynamic room path so they win the
  // match. Route paths mirror the pages folder: entry/ for the entry pages,
  // rooms/ for the in-room views (board, history, ask, members, status,
  // outbox, faults). The catch-all is the single exit for a path that matches
  // nothing, so an unknown URL never renders a blank page; the library requires
  // it to be the last entry.
  const routes: RouteDefinition = {
    "/": Home,
    "/rooms/new": Create,
    "/rooms/join": Join,
    "/session/restore": Restore,
    "/demo": Demo,
    "/fallback": Fallback,
    "/settings": Settings,
    "/error": ErrorPage,
    "/rooms/:roomIdentifier": Board,
    "/rooms/:roomIdentifier/history": History,
    "/rooms/:roomIdentifier/ask": Ask,
    "/rooms/:roomIdentifier/members": Members,
    "/rooms/:roomIdentifier/status": Status,
    "/rooms/:roomIdentifier/outbox": Outbox,
    "/rooms/:roomIdentifier/faults": Faults,
    "*": ErrorPage,
  };

  function openMenuEntry(menuEntry: MenuEntry): void {
    isShowMenu = false;
    push(menuEntry.path);
  }
</script>

<ModeWatcher />

<RoomConnectionHost roomIdentifier={activeRoomIdentifier} />

{#snippet header()}
  <header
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
          {#if router.location === "/"}
            Unison
          {/if}
        </Button>
      </ButtonGroup.Root>
    </div>
    {#if activeRoomIdentifier !== ""}
      <StatusBadge roomIdentifier={activeRoomIdentifier} />
    {/if}
  </header>
{/snippet}

{@render header()}

<!-- The single mount point for the persistent banners. Each one reads the
     state its own layer owns: connection phase, stream mode, version inbox. -->

<OfflineBanner offline={isOffline} />

<FallbackBanner mockMode={isMockStream} />

<VersionGapNotice
  active={versionInbox.backfillActive}
  fromVersion={versionInbox.lastBackfillFromVersion}
  toVersion={versionInbox.lastBackfillToVersion}
  errorMessage={versionInbox.lastError}
/>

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
          <div class={["text-sm", "font-medium", "text-muted-foreground"]}>
            {menuGroup.title}
          </div>
          {#each menuGroup.entries as menuEntry (menuEntry.path)}
            <button
              onclick={() => openMenuEntry(menuEntry)}
              class={["text-start", "text-2xl", "font-medium"]}
            >
              {menuEntry.label}
            </button>
          {/each}
        </div>
      {/each}
    </nav>
  </Drawer.Overlay>
</Drawer.Root>
