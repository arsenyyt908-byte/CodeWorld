import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeVideo,
} from "mediabunny";

// Fixed timestamps decouple the saved file from the user's display and GPU
// speed. Wait for the encoder before advancing the simulation to a new frame.
export async function openMp4(surface, fps, signal) {
  const quality = new Quality({ bitrate: 16000000, bitrateMode: "variable" });
  const available = await canEncodeVideo("avc", {
    width: surface.width,
    height: surface.height,
    frameRate: fps,
    quality,
  });
  signal.throwIfAborted();
  if (!available) throw Error("AVC is unavailable.");
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  const video = new CanvasSource(surface, {
    codec: "avc",
    quality,
    latencyMode: "quality",
  });
  output.addVideoTrack(video, { frameRate: fps });
  signal.addEventListener(
    "abort",
    () => {
      void output.cancel().catch(() => {});
    },
    { once: true },
  );
  await output.start();
  return {
    add(index) {
      return video.add(index / fps, 1 / fps);
    },
    async finish() {
      video.close();
      await output.finalize();
      return new Blob([target.buffer], { type: "video/mp4" });
    },
  };
}
