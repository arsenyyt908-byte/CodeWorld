// The browser records a silent, real-time canvas stream. Set the WebGL
// drawing buffer to the requested size before copying any frames into it.
export const recordingFormats = [
  { type: "video/mp4;codecs=avc1.42002a", fps: 60, height: 1080 },
  { type: "video/mp4;codecs=avc1.420028", fps: 30, height: 1080 },
  { type: "video/webm;codecs=vp9", fps: 60, height: 1080 },
  { type: "video/webm", fps: 30, height: 1080 },
  { type: "video/mp4;codecs=avc1.42001f", fps: 30, height: 720 },
];

export function videoSize(width, height, shortSide = 1080) {
  const portrait = height > width;
  const longSide = (shortSide * 16) / 9;
  const maxW = portrait ? shortSide : longSide,
    maxH = portrait ? longSide : shortSide;
  const ratio = Math.min(maxW / width, maxH / height);
  const even = (n) => Math.max(2, 2 * Math.round(n / 2));
  return { width: even(width * ratio), height: even(height * ratio), ratio };
}

export function drawRecordingFrame({ ctx, w, h }, canvas, name, clip) {
  const frame = clip.frames[clip.index];
  const stack = w / h < 1.2;
  const scale = stack ? w / 800 : Math.min(w / 1280, h / 720);
  const left = 18 * scale,
    line = stack ? 34 : 40;
  const count = frame.files.length;
  ctx.fillStyle = "#091329";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);
  ctx.fillStyle = "#07142af2";
  ctx.fillRect(0, 0, w, (stack ? 90 : 62) * scale);
  ctx.fillStyle = "#70ffe3";
  ctx.font = "bold " + 24 * scale + "px Segoe UI, sans-serif";
  ctx.fillText("CodeWorld", left, line * scale);
  ctx.fillStyle = "white";
  ctx.font = 21 * scale + "px Segoe UI, sans-serif";
  const stamp =
    frame.date +
    "   ·   " +
    count.toLocaleString("en") +
    (count === 1 ? " file" : " files");
  const stampWidth = ctx.measureText(stamp).width;
  const available = w - 170 * scale - left - (stack ? 0 : stampWidth + left);
  ctx.fillText(name, 170 * scale, line * scale, Math.max(1, available));
  ctx.fillStyle = "#c9def4";
  ctx.fillText(
    stamp,
    stack ? left : w - stampWidth - left,
    (stack ? 70 : line) * scale,
    w - 2 * left,
  );
  ctx.fillStyle = "#70ffe3";
  const bar = Math.max(3, Math.round(6 * scale));
  ctx.fillRect(0, h - bar, (w * clip.pos) / (clip.frames.length - 1), bar);
}
