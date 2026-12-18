/**
 * Pinned local speech engine and models (zero-config local transcription).
 * Chosen in the phase 0 spike: docs/zero-config-spike.md. Every model is pinned by URL, byte size and SHA-256.
 */

/** whisper.cpp Node binding. The platform package holds the prebuilt native code (no compiler needed). */
export const ENGINE = {
  name: '@fugood/whisper.node',
  version: '1.2.0-rc.3',
  /** Approximate download (main package + one platform package), for the consent prompt. */
  approxBytes: 18_000_000,
} as const;

/** Platforms with a prebuilt engine package. */
const ENGINE_PLATFORMS = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64', 'win32-x64', 'win32-arm64'];

export function enginePlatformPackage(platform = process.platform, arch = process.arch): string | undefined {
  const key = `${platform}-${arch}`;
  return ENGINE_PLATFORMS.includes(key) ? `@fugood/node-whisper-${key}` : undefined;
}

export interface LocalModel {
  id: string;
  file: string;
  url: string;
  bytes: number;
  sha256: string;
  /** One line for `saymd models list`. */
  note: string;
}

const WHISPER_CPP = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1';

export const LOCAL_MODELS: LocalModel[] = [
  {
    id: 'whisper-large-v3-turbo',
    file: 'ggml-large-v3-turbo-q5_0.bin',
    url: `${WHISPER_CPP}/ggml-large-v3-turbo-q5_0.bin`,
    bytes: 574_041_195,
    sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
    note: 'default · 99 languages · about 3 s per minute of audio on Apple Silicon',
  },
  {
    id: 'whisper-large-v3',
    file: 'ggml-large-v3-q5_0.bin',
    url: `${WHISPER_CPP}/ggml-large-v3-q5_0.bin`,
    bytes: 1_081_140_203,
    sha256: 'd75795ecff3f83b5faa89d1900604ad8c780abd5739fae406de19f23ecd98ad1',
    note: 'a little more accurate on harder languages · twice the size and time',
  },
  {
    id: 'whisper-small',
    file: 'ggml-small-q5_1.bin',
    url: `${WHISPER_CPP}/ggml-small-q5_1.bin`,
    bytes: 190_085_487,
    sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
    note: 'low disk · English and major languages only',
  },
];

export const DEFAULT_LOCAL_MODEL = 'whisper-large-v3-turbo';

export function getLocalModel(id: string): LocalModel | undefined {
  return LOCAL_MODELS.find((m) => m.id === id);
}

export function localModelIds(): string[] {
  return LOCAL_MODELS.map((m) => m.id);
}

/** 574041195 → "574 MB", 1081140203 → "1.1 GB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  return `${Math.round(bytes / 1e6)} MB`;
}
