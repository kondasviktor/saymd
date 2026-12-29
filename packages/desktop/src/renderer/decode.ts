import { saymd } from './api.js';

const AUDIO = /\.(mp3|m4a|wav|ogg|oga|opus|flac|webm|aiff?|aifc|caf|mp4|mov|aac)$/i;

/** Decode a dropped file to 16 kHz mono here; what Chromium can't read (aiff, caf) goes to macOS's converter. */
export async function processDropped(file: File): Promise<string | null> {
  if (!AUDIO.test(file.name)) return 'Drop an audio file: mp3, m4a, wav, ogg, flac, webm, aiff, caf, mp4 or mov.';
  if (file.size > 500_000_000) return 'That file is larger than 500 MB.';
  try {
    const audio = await new OfflineAudioContext(1, 1, 16_000).decodeAudioData(await file.arrayBuffer());
    const channels = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
    const samples = new Int16Array(audio.length);
    for (let i = 0; i < samples.length; i++) {
      let sum = 0;
      for (const c of channels) sum += c[i];
      const v = Math.max(-1, Math.min(1, sum / channels.length));
      samples[i] = v < 0 ? v * 32768 : v * 32767;
    }
    await saymd.call('processSamples', samples.buffer, file.name);
  } catch {
    await saymd.call('processFile', saymd.pathOf(file));
  }
  return null;
}
