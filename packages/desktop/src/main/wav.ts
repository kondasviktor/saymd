export const SAMPLE_RATE = 16_000;

/** 16 kHz mono 16-bit PCM WAV, the format the CLI's local transcriber and every provider accept. */
export function wavFile(chunks: Buffer[]): Buffer {
  const data = Buffer.concat(chunks);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii');
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8, 'ascii');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SAMPLE_RATE, 24);
  h.writeUInt32LE(SAMPLE_RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii');
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

export function secondsOf(bytes: number): number {
  return bytes / 2 / SAMPLE_RATE;
}

/** Loudest sample, 0 to 1. Digital silence means the microphone is muted or blocked. */
export function peakOf(chunks: Buffer[]): number {
  let peak = 0;
  for (const c of chunks) for (let i = 0; i + 1 < c.length; i += 2) peak = Math.max(peak, Math.abs(c.readInt16LE(i)));
  return peak / 32768;
}
