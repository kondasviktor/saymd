import type { CaptureCommand } from '../shared/ipc.js';
import { saymd } from './api.js';

/** Owns the microphone. The device is open only while recording, so macOS shows its indicator only then. */
interface Session {
  stream: MediaStream;
  context: AudioContext;
  node: AudioWorkletNode;
}

let session: Session | undefined;
let wanted = false;

function close(s: Session): void {
  for (const track of s.stream.getTracks()) track.stop();
  void s.context.close();
  if (session === s) session = undefined;
}

async function start(onLevel: (peak: number) => void): Promise<void> {
  wanted = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
    const context = new AudioContext({ sampleRate: 16_000 });
    await context.audioWorklet.addModule('capture-worklet.js');
    const node = new AudioWorkletNode(context, 'saymd-capture', { numberOfOutputs: 0 });
    const s: Session = { stream, context, node };
    if (!wanted) return close(s); // cancelled while the microphone was opening
    session = s;
    let started = false;
    node.port.onmessage = (event: MessageEvent<{ samples?: ArrayBuffer; peak?: number; flushed?: boolean }>) => {
      const { samples, peak, flushed } = event.data;
      if (samples) {
        if (!started) {
          started = true;
          saymd.capture({ type: 'started' });
        }
        saymd.capture({ type: 'chunk', samples });
        onLevel(peak ?? 0);
      }
      if (flushed) {
        saymd.capture({ type: 'ended' });
        close(s);
      }
    };
    stream.getAudioTracks()[0].onended = () => {
      if (session === s) saymd.capture({ type: 'failed', name: 'Disconnected', message: 'The microphone was disconnected.' });
      close(s);
    };
    context.createMediaStreamSource(stream).connect(node);
  } catch (err) {
    const e = err as Error;
    saymd.capture({ type: 'failed', name: e.name, message: e.message });
  }
}

export function listenForCapture(onLevel: (peak: number) => void): void {
  saymd.onCapture((command: CaptureCommand) => {
    if (command.type === 'start') void start(onLevel);
    else {
      wanted = false;
      if (!session) return;
      if (command.type === 'stop') session.node.port.postMessage('stop');
      else close(session);
    }
  });
}
