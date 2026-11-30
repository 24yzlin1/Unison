<script lang="ts">
  import { push } from "svelte-spa-router";

  import Composer from "@/common/components/composer.svelte";
  import { NetworkRequestError } from "@/common/api/rest-client";
  import { requestInterrupt, requestQuestion } from "@/common/api/room-api";
  import { readPreferredInstanceBaseUrl } from "@/common/config/instances";
  import { roomConnection } from "@/common/connection/room-connection.svelte";
  import {
    beginDraftGeneration,
    clearDraft,
    draft,
  } from "@/common/stores/draft.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import RoomSectionDescription from "@/pages/rooms/components/room-section-description.svelte";

  const { params: routeParameters }: { params: Record<string, string> } =
    $props();

  const roomIdentifier: string = $derived(
    routeParameters["roomIdentifier"] ?? "",
  );

  const instanceBaseUrl: string = $derived(
    roomConnection.instanceBaseUrl === ""
      ? readPreferredInstanceBaseUrl()
      : roomConnection.instanceBaseUrl,
  );

  let isSubmitting: boolean = $state(false);
  let formMessage: string = $state("");
  let fallbackNotice: string = $state("");

  // POST /questions. The generation identifier is the idempotency key, so a
  // retried submission never starts a second task. The local lock is taken
  // before the request so two taps cannot race.
  async function submitQuestion(questionContent: string): Promise<void> {
    if (isSubmitting || questionContent.trim() === "") {
      return;
    }
    const generationIdentifier: string = `GENERATION-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const baseVersion: number = roomConnection.lastConfirmedVersion;
    beginDraftGeneration(generationIdentifier, baseVersion);
    isSubmitting = true;
    formMessage = "";
    fallbackNotice = "";

    try {
      const envelope = await requestQuestion({
        instanceBaseUrl,
        roomIdentifier,
        endpointIdentifier: identity.endpointIdentifier,
        content: questionContent,
        generationIdentifier,
        baseVersion,
      });
      if (envelope.payload?.fallback === true) {
        fallbackNotice = "模型不可用，已返回降级回复。";
      }
      if (envelope.payload?.duplicate === true) {
        // A retry of the same question: the first task owns the generation.
        return;
      }
      if (envelope.payload === null) {
        clearDraft();
        formMessage = envelope.message;
      }
    } catch (error: unknown) {
      clearDraft();
      formMessage =
        error instanceof NetworkRequestError
          ? error.message
          : "提问发送失败，已在本地排队。";
    } finally {
      isSubmitting = false;
    }
  }

  // POST /interrupt. The service freezes the shared boundary and broadcasts the
  // interrupt frame; the client never truncates the text on its own.
  async function interruptGeneration(): Promise<void> {
    if (isSubmitting) {
      return;
    }
    if (draft.generationIdentifier === "") {
      clearDraft();
      push(`/rooms/${roomIdentifier}`);
      return;
    }

    isSubmitting = true;
    formMessage = "";
    try {
      const envelope = await requestInterrupt({
        instanceBaseUrl,
        roomIdentifier,
        endpointIdentifier: identity.endpointIdentifier,
        generationIdentifier: draft.generationIdentifier,
        baseVersion: draft.baseVersion,
      });
      if (envelope.payload?.interrupted === false) {
        // A duplicate interrupt: the generation already stopped.
        push(`/rooms/${roomIdentifier}`);
        return;
      }
      if (envelope.payload === null) {
        formMessage = envelope.message;
        return;
      }
      push(`/rooms/${roomIdentifier}`);
    } catch (error: unknown) {
      formMessage =
        error instanceof NetworkRequestError
          ? error.message
          : "打断请求发送失败。";
    } finally {
      isSubmitting = false;
    }
  }
</script>

<div class={["flex", "flex-col", "gap-4"]}>
  <RoomSectionDescription category="ask" />

  <div class={["flex", "flex-col", "gap-4", "px-6", "pb-8"]}>
    <Composer
      locked={draft.inputLocked || isSubmitting}
      onSubmit={submitQuestion}
      onInterrupt={interruptGeneration}
    />

    {#if formMessage !== ""}
      <p class={["text-sm", "text-destructive"]}>{formMessage}</p>
    {/if}

    {#if fallbackNotice !== ""}
      <p class={["text-sm", "text-muted-foreground"]}>{fallbackNotice}</p>
    {/if}
  </div>
</div>
