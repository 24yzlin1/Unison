<script lang="ts">
  import * as Avatar from "$lib/components/ui/avatar";
  import { Badge } from "$lib/components/ui/badge";
  import { Button } from "$lib/components/ui/button";
  import * as Item from "$lib/components/ui/item";
  import { RiArrowRightLine } from "remixicon-svelte";

  interface FeatureEntry {
    abbreviation: string;
    name: string;
    description: string;
  }

  const badgeLabels: string[] = ["自动身份", "多房间", "AI 参与", "记录导出"];

  const featureList: FeatureEntry[] = [
    {
      abbreviation: "I",
      name: "设备身份",
      description: "首次打开自动生成身份，24 小时滑动会话。",
    },
    {
      abbreviation: "R",
      name: "多房间",
      description: "一个用户可以创建或加入多个房间。",
    },
    {
      abbreviation: "A",
      name: "AI 参与",
      description: "按配置概率参与讨论，生成期间不打断人类。",
    },
    {
      abbreviation: "E",
      name: "记录导出",
      description: "房间成员可导出 Markdown 或 JSON。",
    },
  ];
</script>

<div
  class={[
    "flex",
    "flex-col",
    "gap-4",
    "px-6",
    "pt-20",
    "pb-8",
    "text-center",
    "bg-muted",
    "h-[50vh]",
  ]}
>
  <p
    class={[
      "text-primary",
      "text-4xl",
      "font-semibold",
      "tracking-tight",
      "text-balance",
      "text-left",
    ]}
  >
    欢迎来到 Unison
  </p>
  <p class={["text-foreground", "text-base", "text-balance", "text-left"]}>
    一个轻量的群聊工具。创建房间，邀请成员，和 Unison AI
    一起讨论，并把聊天记录带走。
  </p>
</div>
<div class={["clip", "content-['']", "block", "h-12", "bg-muted"]}></div>

<div class={["flex", "flex-col", "gap-4", "px-6", "py-8", "text-center"]}>
  <p
    class={[
      "text-primary",
      "text-2xl",
      "font-semibold",
      "tracking-tight",
      "text-balance",
      "text-left",
    ]}
  >
    多人同屏，实时聊天
  </p>
  <p class={["text-foreground", "text-base", "text-balance", "text-left"]}>
    Unison 使用 SSE 推送消息，成员发送后立即出现在同一房间的所有设备上；AI
    回复不会阻塞人类发言，生成失败也会留下可追溯的记录。
  </p>
  <div class={["flex", "gap-2"]}>
    {#each badgeLabels as badgeLabel (badgeLabel)}
      <Badge variant="secondary">{badgeLabel}</Badge>
    {/each}
  </div>
  <div class={["flex", "w-full", "justify-center", "gap-2"]}>
    <Button
      class={["w-[40%]"]}
      size="lg"
      onclick={() =>
        document
          .getElementById("features")
          ?.scrollIntoView({ behavior: "smooth" })}
    >
      了解核心能力
      <RiArrowRightLine />
    </Button>
    <Button
      class={["w-[40%]"]}
      size="lg"
      variant="secondary"
      onclick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
    >
      回到顶部
    </Button>
  </div>
</div>

<div id="features" class={["flex", "flex-col", "gap-2", "py-8"]}>
  <div class={["flex", "flex-col", "gap-4", "px-6", "text-center"]}>
    <p
      class={[
        "text-primary",
        "text-2xl",
        "font-semibold",
        "tracking-tight",
        "text-balance",
        "text-left",
      ]}
    >
      核心能力
    </p>
    <p class={["text-foreground", "text-base", "text-balance", "text-left"]}>
      从建立身份到导出记录，覆盖群聊的完整链路。
    </p>
  </div>
  <div class={["px-2"]}>
    {#each featureList as featureEntry (featureEntry.name)}
      <Item.Root>
        <Item.Media class={["size-8"]}>
          <Avatar.Root class={["rounded-lg"]}>
            <Avatar.Fallback>{featureEntry.abbreviation}</Avatar.Fallback>
          </Avatar.Root>
        </Item.Media>
        <Item.Content>
          <Item.Title class={["line-clamp-1"]}>
            {featureEntry.name}
          </Item.Title>
          <Item.Description class={["line-clamp-1"]}>
            {featureEntry.description}
          </Item.Description>
        </Item.Content>
      </Item.Root>
    {/each}
  </div>
</div>

<style>
  /* Reproduce the stepped divider shape used by the reference home page. */
  .clip {
    clip-path: polygon(
      0% 60%,
      25% 60%,
      25% 100%,
      60% 100%,
      60% 50%,
      80% 50%,
      80% 0,
      0 0
    );
  }
</style>
