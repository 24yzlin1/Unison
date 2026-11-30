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

  import StatusBadge from "@/common/components/status-badge.svelte";
  import RoomConnectionHost from "@/common/connection/room-connection-host.svelte";
  import { identity } from "@/common/stores/identity.svelte";

  import Home from "@/pages/home.svelte";
  import Create from "@/pages/entry/create.svelte";
  import Join from "@/pages/entry/join.svelte";
  import Restore from "@/pages/entry/restore.svelte";
  import Demo from "@/pages/demo/demo.svelte";
  import Fallback from "@/pages/fallback/fallback.svelte";
  import Settings from "@/pages/settings/settings.svelte";
  import ErrorPage from "@/pages/error/error.svelte";
  import Board from "@/pages/rooms/board.svelte";
  import History from "@/pages/rooms/history.svelte";
  import Ask from "@/pages/rooms/ask.svelte";
  import Members from "@/pages/rooms/members.svelte";
  import Status from "@/pages/rooms/status.svelte";
  import Outbox from "@/pages/rooms/outbox.svelte";
  import Faults from "@/pages/rooms/faults.svelte";

  interface MenuEntry {
    label: string;
    path: string;
  }

  interface MenuGroup {
    title: string;
    entries: MenuEntry[];
  }

  let isShowMenu: boolean = $state(false);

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
  // outbox, faults).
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
