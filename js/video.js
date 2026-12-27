// Odczyt klatek z pliku. Plik czytany jest fragmentami z dysku, więc 50 MB i więcej nie zapycha pamięci telefonu.
import { Input, ALL_FORMATS, BlobSource, CanvasSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, getFirstEncodableVideoCodec } from '../vendor/mediabunny.min.mjs';

const fit = (w, h, max) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.round(w * k / 2) * 2, Math.round(h * k / 2) * 2]; };
export const once = (el, ev, ms = 8000) => new Promise((ok, no) => {
  const t = setTimeout(() => { off(); no(new Error('Przeglądarka nie odpowiada przy odczycie filmu.')); }, ms);
  const good = () => { off(); ok(); }, bad = () => { off(); no(new Error('Przeglądarka nie potrafi odczytać tego pliku wideo.')); };
  const off = () => { clearTimeout(t); el.removeEventListener(ev, good); el.removeEventListener('error', bad); };
  el.addEventListener(ev, good); el.addEventListener('error', bad);
});

async function openDecoder(file, max) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('brak dekodera');
    const [W, H] = fit(await track.getDisplayWidth(), await track.getDisplayHeight(), max);
    return { input, W, H, sink: new CanvasSink(track, { width: W, height: H, fit: 'fill', poolSize: 3 }) };
  } catch (e) { input.dispose(); throw e; }
}

async function* bySeeking(file, times, max) { // wolniejszy plan B, gdy brak WebCodecs dla danego formatu
  const v = document.createElement('video'), src = URL.createObjectURL(file);
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src; v.load();
    if (v.readyState < 2) await once(v, 'loadeddata', 20000);
    const [W, H] = fit(v.videoWidth, v.videoHeight, max), c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    for (const t of times) {
      if (Math.abs(v.currentTime - t) > 1e-3) { const p = once(v, 'seeked'); v.currentTime = t; await p; }
      g.drawImage(v, 0, 0, W, H);
      yield { canvas: c, W, H };
    }
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(src); }
}

/** Kolejne klatki w podanych czasach (rosnąco). Zwraca {canvas, W, H} albo null, gdy klatki nie ma. */
export async function* frames(file, times, max = 720) {
  let dec = null, done = 0;
  if ('VideoDecoder' in globalThis && !globalThis.__forceSeek) try { dec = await openDecoder(file, max); } catch (e) { console.warn('Dekoder sprzętowy niedostępny:', e.message); }
  if (dec) {
    try {
      for await (const f of dec.sink.canvasesAtTimestamps(times)) { yield f && { canvas: f.canvas, W: dec.W, H: dec.H }; done++; }
      return;
    } catch (e) { console.warn('Dekoder przerwał pracę, przechodzę na odczyt klatka po klatce:', e.message); }
    finally { dec.input.dispose(); }
  }
  yield* bySeeking(file, times.slice(done), max);
}

/** Zapis filmu z nałożoną analizą. draw(ctx, i, W, H) rysuje nakładkę na klatce i. */
export async function exportVideo(file, times, fps, draw, onProgress, signal) {
  if (!('VideoEncoder' in globalThis)) throw new Error('Ta przeglądarka nie potrafi zapisać filmu. Zaktualizuj Safari lub Chrome.');
  let out, src, c, g, i = 0;
  try {
    for await (const f of frames(file, times, 1280)) {
      if (signal?.aborted) throw new DOMException('Przerwano', 'AbortError');
      if (f) {
        if (!out) {
          c = document.createElement('canvas'); c.width = f.W; c.height = f.H; g = c.getContext('2d');
          const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: f.W, height: f.H });
          if (!codec) throw new Error('Brak kodera wideo w tej przeglądarce.');
          out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
          src = new CanvasSource(c, { codec, bitrate: 5e6, keyFrameInterval: 2 });
          out.addVideoTrack(src, { frameRate: fps });
          await out.start();
        }
        g.drawImage(f.canvas, 0, 0, c.width, c.height);
        draw(g, i, c.width, c.height);
        await src.add(i / fps, 1 / fps);
      }
      onProgress?.(++i / times.length);
    }
    if (!out) throw new Error('Nie udało się odczytać klatek.');
    await out.finalize();
    return new Blob([out.target.buffer], { type: 'video/mp4' });
  } catch (e) { if (out && out.state !== 'finalized') await out.cancel().catch(() => {}); throw e; }
}
