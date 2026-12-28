/** Read Timeline.json or a ZIP that contains it (common on Android). */
export async function readTimelineFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.zip') || file.type === 'application/zip') {
    const { unzipSync } = await import('fflate');
    const buf = new Uint8Array(await file.arrayBuffer());
    const entries = unzipSync(buf);
    const key =
      Object.keys(entries).find(k => /timeline\.json$/i.test(k)) ??
      Object.keys(entries).find(k => /location-history\.json$/i.test(k)) ??
      Object.keys(entries).find(k => k.toLowerCase().endsWith('.json'));
    if (!key) {
      throw new Error('No Timeline JSON inside this ZIP. Export Timeline.json from Google Maps.');
    }
    const bytes = entries[key];
    return new TextDecoder('utf-8').decode(bytes);
  }
  return file.text();
}

export async function readTimelineFromFile(file: File): Promise<string> {
  return readTimelineFile(file);
}