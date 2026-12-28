import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeVideo,
} from 'mediabunny';

export type VideoExportSize = { width: number; height: number; fps: number };

export const VIDEO_EXPORT_FPS = 30;

export async function pickVideoExport(): Promise<VideoExportSize> {
  const sizes = [
    { width: 1080, height: 1920 },
    { width: 720, height: 1280 },
  ];
  const rates = [60, 30];
  for (const size of sizes) {
    for (const fps of rates) {
      try {
        const ok = await canEncodeVideo('avc', {
          width: size.width,
          height: size.height,
          frameRate: fps,
        });
        if (ok) return { ...size, fps };
      } catch {
        /* try next */
      }
    }
  }
  throw new Error('This browser cannot create H.264 video. Try Chrome on desktop or update your Android WebView.');
}

export async function pickVideoSize(): Promise<{ width: number; height: number }> {
  const full = await pickVideoExport();
  return { width: full.width, height: full.height };
}

export async function encodeCanvasToMp4(
  canvas: HTMLCanvasElement,
  spec: VideoExportSize,
  seconds: number,
  onFrame: (frameIndex: number, totalFrames: number) => void | Promise<void>,
  signal?: AbortSignal,
): Promise<{ blob: Blob; size: VideoExportSize }> {
  canvas.width = spec.width;
  canvas.height = spec.height;
  const total = Math.max(1, Math.round(spec.fps * seconds));

  const output = new Output({
    format: new Mp4OutputFormat(),
    target: new BufferTarget(),
  });

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    quality: new Quality('high'),
  });
  output.addVideoTrack(videoSource, { frameRate: spec.fps });

  await output.start();

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    await onFrame(i, total);
    const t = i / spec.fps;
    await videoSource.add(t, 1 / spec.fps);
  }

  await output.finalize();
  const buffer = output.target.buffer;
  if (!buffer) throw new Error('Video export failed.');
  const blob = new Blob([buffer], { type: 'video/mp4' });
  return { blob, size: spec };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Web download, or write to cache + system share sheet on native Android. */
export async function saveOrShareMp4(blob: Blob, filename: string) {
  const { Capacitor } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform()) {
    downloadBlob(blob, filename);
    return;
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const base64 = await blobToBase64(blob);
  const path = `journeys/${filename}`;
  await Filesystem.writeFile({ path, data: base64, directory: Directory.Cache });
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
  await Share.share({ title: filename, url: uri });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = reader.result;
      if (typeof raw !== 'string') {
        reject(new Error('Could not read video.'));
        return;
      }
      resolve(raw.split(',')[1] ?? '');
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
