<script lang="ts">
  import { untrack } from "svelte";
  import { push } from "svelte-spa-router";

  import { Button } from "$lib/components/ui/button";

  import {
    requestEcho,
    requestRoomStatus,
  } from "@/common/api/diagnostics-api";
  import { RESPONSE_CODE_SUCCESS } from "@/common/api/error-codes";
  import type { ResponseEnvelope } from "@/common/api/response-envelope";
  import { requestHealth } from "@/common/api/room-api";
  import type { StatusView } from "@/common/api/room-contract";
  import { unwrapSuccessPayload } from "@/common/api/rest-client";
  import {
    roomConnection,
    type ConnectionPhase,
  } from "@/common/connection/room-connection.svelte";
  import { identity } from "@/common/stores/identity.svelte";
  import {
    applyMetadataReadings,
    applyStreamMode,
    metadata,
  } from "@/common/stores/metadata.svelte";

  const POLL_INTERVAL_MILLISECONDS: number = 1000;
  const ROUND_TRIP_DECIMAL_FACTOR: number = 100;

  const { roomIdentifier }: { roomIdentifier: string } = $props();

  // The stream mode lives in the shared store, and the per-second health probe
  // below is what writes it. Keeping it there rather than in a local state is
  // what lets the badge color and the fallback banner follow a mode switch
  // together, instead of each holding its own copy.

  const instanceLabel: string = $derived(
    metadata.instanceIdentifier === "" ? "—" : metadata.instanceIdentifier,
  );

  const badgeClass: string[] = $derived.by((): string[] => {
    const phase: ConnectionPhase = roomConnection.phase;
    if (
      phase === "reconnecting" ||
      phase === "offline" ||
      phase === "failed" ||
      phase === "unauthorized"
    ) {
      return ["tabular-nums", "text-destructive"];
    }
    if (metadata.syncLagVersions > 0) {
      return ["tabular-nums", "text-warning"];
    }
    if (metadata.streamMode === "mock") {
      return ["tabular-nums", "text-primary"];
    }
    return ["tabular-nums"];
  });

  // Nonces only round-trip through the echo endpoint, so they need uniqueness,
  // not cryptographic strength; this fallback also works on plain HTTP LANs.
  function createClientNonce(): string {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  // One timer owns every reading. It restarts only when the instance, the
  // endpoint identity, the room or the connection phase changes. An empty base
  // URL means the page origin (the Vite proxy or a same-origin production
  // deployment), which is the normal single-instance setup, not a missing
  // configuration.
  $effect(() => {
    const instanceBaseUrl: string = roomConnection.instanceBaseUrl;
    const endpointIdentifier: string = identity.endpointIdentifier;
    const phase: ConnectionPhase = roomConnection.phase;
    if (phase !== "connected" || endpointIdentifier === "") {
      return;
    }

    const controller: AbortController = new AbortController();
    let cancelled: boolean = false;
    let isPolling: boolean = false;
    let roundTripMilliseconds: number = untrack(
      () => metadata.roundTripTimeMilliseconds,
    );

    async function poll(): Promise<void> {
      if (isPolling) {
        return;
      }
      isPolling = true;
      try {
        // Round-trip time: total elapsed minus the server processing time. The
        // two server timestamps come from the same clock, so the subtraction
        // stays valid regardless of the client clock offset.
        const sentAt: number = performance.now();
        let receivedAt: number = sentAt;
        try {
          const echo = await requestEcho({
            instanceBaseUrl,
            roomIdentifier,
            endpointIdentifier,
            clientNonce: createClientNonce(),
            signal: controller.signal,
          });
          receivedAt = performance.now();
          if (echo.code === RESPONSE_CODE_SUCCESS && echo.payload !== null) {
            const serverReceivedAt: number = Date.parse(
              echo.payload.serverReceivedAt,
            );
            const serverSentAt: number = Date.parse(
              echo.payload.serverSentAt,
            );
            if (
              Number.isFinite(serverReceivedAt) &&
              Number.isFinite(serverSentAt) &&
              serverSentAt >= serverReceivedAt
            ) {
              const measured: number =
                receivedAt - sentAt - (serverSentAt - serverReceivedAt);
              roundTripMilliseconds =
                Math.max(
                  0,
                  Math.round(measured * ROUND_TRIP_DECIMAL_FACTOR) /
                    ROUND_TRIP_DECIMAL_FACTOR,
                );
            }
          }
        } catch {
          // Keep the last reading; a missing echo never fabricates a value.
        }
        if (cancelled) {
          return;
        }

        let statusEnvelope: ResponseEnvelope<StatusView>;
        try {
          statusEnvelope = await requestRoomStatus({
            instanceBaseUrl,
            roomIdentifier,
            endpointIdentifier,
            signal: controller.signal,
          });
        } catch {
          return;
        }
        if (cancelled) {
          return;
        }
        const status: StatusView | null = unwrapSuccessPayload(statusEnvelope);
        if (status === null) {
          return;
        }
        const lastConfirmedVersion: number = untrack(
          () => roomConnection.lastConfirmedVersion,
        );
        applyMetadataReadings({
          instanceIdentifier: status.instanceIdentifier,
          onlineEndpointCount: status.onlineEndpointCount,
          roundTripTimeMilliseconds: roundTripMilliseconds,
          currentVersion: status.currentVersion,
          syncLagVersions: Math.max(
            status.currentVersion - lastConfirmedVersion,
            0,
          ),
        });

        try {
          const health = await requestHealth(
            instanceBaseUrl,
            controller.signal,
          );
          if (cancelled) {
            return;
          }
          const payload = unwrapSuccessPayload(health);
          if (payload !== null) {
            applyStreamMode(payload.streamMode);
          }
        } catch {
          // Keep the previous mode; the badge never invents a degradation.
        }
      } finally {
        isPolling = false;
      }
    }

    void poll();
    const timer: number = window.setInterval((): void => {
      void poll();
    }, POLL_INTERVAL_MILLISECONDS);

    return (): void => {
      cancelled = true;
      window.clearInterval(timer);
      controller.abort();
    };
  });

  // Opens the expanded status page; the per-second readings come from the
  // polling layer above, not from this navigation helper.
  function openStatusPage(): void {
    push(`/rooms/${roomIdentifier}/status`);
  }
</script>

<Button variant="ghost" size="sm" class={badgeClass} onclick={openStatusPage}>
  实例 {instanceLabel} · 在线 {metadata.onlineEndpointCount}
</Button>
