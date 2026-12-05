<script lang="ts">
  import { push, router } from "svelte-spa-router";

  import { Button } from "$lib/components/ui/button";

  import ErrorDisplay from "@/common/components/error-display.svelte";
  import { clearIdentity } from "@/common/stores/identity.svelte";

  const {
    code: codeProperty,
    message: messageProperty,
  }: { code?: number; message?: string } = $props();

  const queryParameters: URLSearchParams = $derived(
    new URLSearchParams(router.querystring ?? ""),
  );

  function parseResponseCode(rawCode: string | null): number {
    if (rawCode === null) {
      return 404;
    }
    const parsedCode: number = Number.parseInt(rawCode, 10);
    return Number.isFinite(parsedCode) ? parsedCode : 404;
  }

  const resolvedCode: number = $derived(
    codeProperty ?? parseResponseCode(queryParameters.get("code")),
  );
  const resolvedMessage: string = $derived(
    messageProperty ?? queryParameters.get("message") ?? "",
  );

  const pageTitle: string = $derived.by((): string => {
    if (resolvedCode === 401) {
      return "端标识缺失或已失效。";
    }
    if (resolvedCode === 404) {
      return "页面不存在。";
    }
    return "记录加载失败。";
  });

  const pageDescription: string = $derived(resolvedMessage);

  // The return path is the single generic exit. The 401 action is separate:
  // it clears the local identity and sends the endpoint back to the join page.
  function backToLanding(): void {
    push("/");
  }

  function clearIdentityAndJoin(): void {
    clearIdentity();
    push("/rooms/join");
  }
</script>

<div class={["flex", "flex-col", "gap-4", "py-8"]}>
  <ErrorDisplay
    title={pageTitle}
    description={pageDescription}
    backCallback={backToLanding}
  />

  {#if resolvedCode === 401}
    <div class={["flex", "justify-center", "px-6"]}>
      <Button variant="destructive" onclick={clearIdentityAndJoin}>
        清除端标识并重新进房
      </Button>
    </div>
  {/if}
</div>
