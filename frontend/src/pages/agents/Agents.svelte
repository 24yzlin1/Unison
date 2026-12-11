<script lang="ts">
  import { push } from "svelte-spa-router";
  import { toast } from "svelte-sonner";
  import { RiAddLine, RiLoader4Line, RiRobot2Line } from "remixicon-svelte";

  import * as Avatar from "$lib/components/ui/avatar";
  import { Button } from "$lib/components/ui/button";
  import * as Drawer from "$lib/components/ui/drawer";
  import { Input } from "$lib/components/ui/input";
  import * as Item from "$lib/components/ui/item";
  import { Label } from "$lib/components/ui/label";
  import * as Tabs from "$lib/components/ui/tabs";
  import { Textarea } from "$lib/components/ui/textarea";

  import type { AgentView } from "@/common/api";

  const AGENT_NAME_MAXIMUM_LENGTH: number = 60;
  const AGENT_PERSONA_MAXIMUM_LENGTH: number = 4000;
  const AGENT_REPLY_FREQUENCY_MINIMUM: number = 1;
  const AGENT_REPLY_FREQUENCY_MAXIMUM: number = 100;

  const agents = $state<AgentView[]>([]);

  let isShowCreate = $state(false);
  let agentName = $state("");
  let agentPersona = $state("");
  let replyFrequency = $state(3);
  let submitting = $state(false);

  // TODO(member E): call listAgents() on mount and fill the list.

  function openAgent(agent: AgentView): void {
    void push(`/agents/${agent.agentId}`);
  }

  async function handleCreate(): Promise<void> {
    // TODO(member E): call createAgent(agentName, agentPersona,
    // replyFrequency), close the drawer and refresh the list.
    submitting = true;
    try {
      toast.error("创建智能体接口尚未接通。");
    } finally {
      submitting = false;
    }
  }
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
  <Tabs.Root value="all">
    <Tabs.List>
      <Tabs.Trigger value="all">全部</Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>

  <Button
    variant="secondary"
    size="icon"
    aria-label="创建智能体"
    title="创建智能体"
    onclick={() => (isShowCreate = true)}
  >
    <RiAddLine />
  </Button>
</div>

<div class={["flex", "flex-col", "gap-2", "px-2", "py-4"]}>
  {#each agents as agent (agent.agentId)}
    <Item.Root class={["click-link"]} onclick={() => openAgent(agent)}>
      <Item.Media>
        <Avatar.Root>
          <Avatar.Fallback>
            <RiRobot2Line class={["size-4"]} />
          </Avatar.Fallback>
        </Avatar.Root>
      </Item.Media>
      <Item.Content>
        <Item.Title class={["truncate"]}>{agent.name}</Item.Title>
        <Item.Description class={["line-clamp-1"]}>
          {agent.persona.length > 0 ? agent.persona : "暂无描述"}
        </Item.Description>
      </Item.Content>
      <Item.Actions>
        <span class={["text-xs", "text-muted-foreground"]}>
          频率 {agent.replyFrequency}
        </span>
      </Item.Actions>
    </Item.Root>
  {/each}
</div>

<Drawer.Root bind:open={isShowCreate}>
  <Drawer.Content class={["px-8", "h-[67vh]"]}>
    <Drawer.Title class={["px-4", "py-8"]}>创建智能体</Drawer.Title>

    <div class={["h-full", "px-4","overflow-y-scroll"]}>
      <div class={["flex", "flex-col", "gap-3", "w-full"]}>
        <div class={["flex", "flex-col", "gap-3"]}>
          <Label for="agent-name">名字</Label>
          <Input
            id="agent-name"
            bind:value={agentName}
            maxlength={AGENT_NAME_MAXIMUM_LENGTH}
            disabled={submitting}
          />
        </div>

        <div class={["flex", "flex-col", "gap-3"]}>
          <Label for="agent-persona">人设</Label>
          <Textarea
            id="agent-persona"
            bind:value={agentPersona}
            rows={4}
            maxlength={AGENT_PERSONA_MAXIMUM_LENGTH}
            disabled={submitting}
          />
        </div>

        <div class={["flex", "flex-col", "gap-3"]}>
          <Label for="agent-reply-frequency">群聊回复频率</Label>
          <Input
            id="agent-reply-frequency"
            type="number"
            bind:value={replyFrequency}
            min={AGENT_REPLY_FREQUENCY_MINIMUM}
            max={AGENT_REPLY_FREQUENCY_MAXIMUM}
            step={1}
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
  </Drawer.Content>
</Drawer.Root>
