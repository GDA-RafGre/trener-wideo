// MediaPipe Pose Landmarker: 33 punkty ciała na klatkę. Wszystko liczone na urządzeniu.
import { FilesetResolver, PoseLandmarker } from '../vendor/vision_bundle.mjs';

const MODELS = { heavy: 'pose_landmarker_heavy.task', full: 'pose_landmarker_full.task' };
const url = p => new URL('../' + p, import.meta.url).href;
const buffers = {};

async function download(name, onProgress) {
  if (buffers[name]) return buffers[name];
  const res = await fetch(url('models/' + MODELS[name]));
  if (!res.ok) throw new Error('Nie udało się pobrać modelu analizy (' + res.status + '). Sprawdź internet i spróbuj ponownie.');
  const total = { heavy: 30664242, full: 9398198 }[name], reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length; onProgress?.(Math.min(1, got / total));
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  return buffers[name] = buf;
}

/** Nowy detektor na każdą analizę: śledzenie zaczyna się od zera, a pamięć jest zwalniana po close(). */
export async function createDetector(model, onProgress) {
  const buf = await download(model, onProgress);
  const files = await FilesetResolver.forVisionTasks(url('vendor/wasm'));
  const make = delegate => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: buf.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5,
  });
  const gpu = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
  if (gpu) try { return await make('GPU'); } catch (e) { console.warn('GPU niedostępne, liczę na CPU', e); }
  return make('CPU');
}
