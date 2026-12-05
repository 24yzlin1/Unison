<script lang="ts">
  import { Button } from "$lib/components/ui/button";

  import {
    requestFault,
    type FaultAction,
    type FaultResult,
  } from "@/common/api/diagnostics-api";
  import { RESPONSE_CODE_SUCCESS } from "@/common/api/error-codes";

  // One fault injection action. The button only sends a control command; the
  // system never restarts. The response goes through the shared envelope, so
  // the page decides between a result, a business failure and a transport
  // failure instead of this component guessing from the HTTP status.
  const {
    action,
    label,
    disabled = false,
    instanceBaseUrl,
    endpointIdentifier,
    targetInstanceIdentifier,
    targetEndpointIdentifier,
    concurrentRoomCount,
    latencyMilliseconds,
    onResult,
    onBusinessError,
    onTransportError,
  }: {
    action: FaultAction;
    label: string;
    disabled?: boolean;
    instanceBaseUrl: string;
    endpointIdentifier: string;
    targetInstanceIdentifier: string | null;
    targetEndpointIdentifier: string | null;
    concurrentRoomCount: number | null;
    latencyMilliseconds: number | null;
    onResult: (result: FaultResult, message: string) => void;
    onBusinessError: (message: string) => void;
    onTransportError: () => void;
  } = $props();

  let isPending: boolean = $state(false);

  async function injectFault(): Promise<void> {
    if (isPending || disabled) {
      return;
    }
    isPending = true;
    try {
      const faultEnvelope = await requestFault({
        instanceBaseUrl,
        endpointIdentifier,
        action,
        targetInstanceIdentifier,
        targetEndpointIdentifier,
        concurrentRoomCount,
        latencyMilliseconds,
      });
      if (
        faultEnvelope.code === RESPONSE_CODE_SUCCESS &&
        faultEnvelope.payload !== null
      ) {
        onResult(faultEnvelope.payload, faultEnvelope.message);
        return;
      }
      onBusinessError(faultEnvelope.message);
    } catch {
      onTransportError();
    } finally {
      isPending = false;
    }
  }
</script>

<Button
  variant="outline"
  disabled={disabled || isPending}
  aria-busy={isPending}
  onclick={injectFault}
>
  {label}
</Button>
