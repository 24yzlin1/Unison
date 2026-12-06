<script lang="ts">
  import qrcode from "qrcode-generator";

  const { roomIdentifier }: { roomIdentifier: string } = $props();

  const ROOM_CODE_CELL_SIZE: number = 6;
  const ROOM_CODE_MARGIN: number = 8;

  interface RoomCodeImage {
    dataUrl: string;
    sizeInPixels: number;
  }

  const trimmedRoomIdentifier: string = $derived(roomIdentifier.trim());

  // The payload is the room identifier itself, never a URL: the scanner reads a
  // string the join page can match verbatim. The plain text under the code keeps
  // the room usable when no camera is available.
  const roomCodeImage: RoomCodeImage | null = $derived.by(
    (): RoomCodeImage | null => {
      if (trimmedRoomIdentifier === "") {
        return null;
      }
      const qrCode = qrcode(0, "M");
      qrCode.addData(trimmedRoomIdentifier);
      qrCode.make();
      const moduleCount: number = qrCode.getModuleCount();
      return {
        dataUrl: qrCode.createDataURL(ROOM_CODE_CELL_SIZE, ROOM_CODE_MARGIN),
        sizeInPixels: moduleCount * ROOM_CODE_CELL_SIZE + ROOM_CODE_MARGIN * 2,
      };
    },
  );
</script>

{#if roomCodeImage !== null}
  <figure class={["flex", "flex-col", "items-center", "gap-2"]}>
    <img
      src={roomCodeImage.dataUrl}
      width={roomCodeImage.sizeInPixels}
      height={roomCodeImage.sizeInPixels}
      class={["bg-white"]}
      alt="房间号二维码：{trimmedRoomIdentifier}"
    />
    <figcaption class={["text-sm", "text-muted-foreground"]}>
      {trimmedRoomIdentifier}
    </figcaption>
  </figure>
{/if}
