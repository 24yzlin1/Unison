// Runtime holder for the stream mode.
// The startup value from MOCK_STREAM_ENABLED seeds it; the demo switch overrides it
// without restarting any instance.

import type { StreamMode } from "@/types/generation.js";

export class StreamModeController {
  private currentStreamMode: StreamMode;

  public constructor(initialStreamMode: StreamMode) {
    this.currentStreamMode = initialStreamMode;
  }

  public get current(): StreamMode {
    return this.currentStreamMode;
  }

  public switchTo(nextStreamMode: StreamMode): StreamMode {
    const previousStreamMode: StreamMode = this.currentStreamMode;
    this.currentStreamMode = nextStreamMode;
    return previousStreamMode;
  }
}
