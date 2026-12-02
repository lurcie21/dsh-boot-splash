/**
 * dsh-boot-splash — Host half.
 *
 * The only thing the Host owns is the film itself: one exact route,
 * `GET /api/boot-splash/media`, registered inside Connection's authentication
 * fence (the same channel every browser half of DSH uses, so no extra port, no
 * extra token, and Host/Origin admission comes for free).
 *
 * The response honours `Range`, because a `<video>` element seeks with byte
 * ranges; without it Chrome still plays from the start but a seek (which the
 * two confirmation points perform when they snap `currentTime` onto the gate
 * frame) is not guaranteed. Everything else about the splash — the video
 * element, the two pauses, the skip control — lives in ./client.js.
 */
import { statSync, readFileSync, appendFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

/*
 * Diagnostics are opt-in. Nothing is written to disk unless the user starts the
 * Host with DSH_BOOT_SPLASH_DEBUG=1, so a normal install leaves no traces.
 */
const DEBUG = process.env.DSH_BOOT_SPLASH_DEBUG === '1'
const LOG_FILE = DEBUG ? path.join(process.cwd(), 'dsh-boot-splash.ndjson') : null
if (LOG_FILE) {
  try {
    mkdirSync(path.dirname(LOG_FILE), { recursive: true })
  } catch {
    /* the log is best-effort */
  }
}

/** Exact route the browser half loads the film from. */
export const MEDIA_PATH = '/api/boot-splash/media'

// The parse-time pre-splash: rows pushed into the served index.html so the
// film is already on screen while the shell bundle is still evaluating. This
// is the only seat that paints before the shell's own boot card exists.
const PRE_CSS = [
  '#dshbs-pre{position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;object-position:50% 50%;z-index:2147483646;background:#000;pointer-events:none}',
  '#dshbs-pre[data-off="1"]{display:none}',
].join('')

const PRE_SCRIPT = `(function(){try{
  if(window.__DSH_BOOT_SPLASH_PRE__)return;
  var v=document.createElement('video');
  v.id='dshbs-pre';v.muted=true;v.defaultMuted=true;v.playsInline=true;v.autoplay=true;
  v.setAttribute('muted','');v.setAttribute('playsinline','');v.setAttribute('autoplay','');
  v.preload='auto';
  v.poster=${JSON.stringify('/api/boot-splash/poster')};
  v.src=${JSON.stringify(MEDIA_PATH)};
  var GATE=6.1;
  v.addEventListener('timeupdate',function(){
    if(window.__DSH_BOOT_SPLASH_PRE_TAKEN__)return; // the session owns the clock now
    if(v.currentTime>=GATE&&!v.paused){try{v.pause()}catch(e){}}});
  window.__DSH_BOOT_SPLASH_PRE__={el:v,gate:GATE,t0:performance.now()};
  (document.body||document.documentElement).appendChild(v);
  var p=v.play();if(p&&p.catch)p.catch(function(){});
  // Watchdog: never leave a frozen full-screen frame if the real overlay never
  // takes over (a broken client half must not block the app).
  setTimeout(function(){try{
    if(!window.__DSH_BOOT_SPLASH_SESSION__){v.setAttribute('data-off','1');v.pause();v.remove();}
  }catch(e){}},20000);
}catch(e){}})();`

export const name = 'dsh-boot-splash'
export const inject = ['connection']

/** Range: bytes=<start>-<end>, either side optional (RFC 9110 §14.1). */
const RANGE = /^bytes=(\d*)-(\d*)$/

function parseRange(header, size) {
  if (!header) return null
  const match = RANGE.exec(header.trim())
  if (!match) return null
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return null
  let start
  let end
  if (rawStart === '') {
    // suffix form: last N bytes
    const suffix = Number(rawEnd)
    if (!Number.isFinite(suffix) || suffix <= 0) return null
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? size - 1 : Number(rawEnd)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  if (start > end || start >= size) return { invalid: true }
  return { start, end: Math.min(end, size - 1) }
}

export function apply(ctx) {
  const file = path.join(here, 'media', 'boot.mp4')
  let cache = null

  // Keyed on mtime: replacing media/boot.mp4 must take effect without a restart.
  const load = () => {
    const stamp = statSync(file).mtimeMs
    if (cache !== null && cache.stamp === stamp) return cache
    const bytes = readFileSync(file)
    cache = { bytes, size: bytes.length, stamp }
    return cache
  }

  ctx.connection.fetch.register({
    path: MEDIA_PATH,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: (request) => {
      let media
      try {
        media = load()
      } catch (error) {
        return Response.json(
          { ok: false, error: 'boot film missing: media/boot.mp4', detail: String(error) },
          { status: 500, headers: { 'cache-control': 'no-store' } },
        )
      }

      const { bytes, size } = media
      const common = {
        'content-type': 'video/mp4',
        'accept-ranges': 'bytes',
        'cache-control': 'no-store',
        'access-control-allow-origin': request.headers.get('origin') ?? '*',
      }

      const range = parseRange(request.headers.get('range'), size)
      if (range === null) {
        return new Response(request.method === 'HEAD' ? null : bytes, {
          status: 200,
          headers: { ...common, 'content-length': String(size) },
        })
      }
      if (range.invalid) {
        return new Response(null, {
          status: 416,
          headers: { ...common, 'content-range': `bytes */${size}` },
        })
      }

      const chunk = bytes.subarray(range.start, range.end + 1)
      return new Response(request.method === 'HEAD' ? null : chunk, {
        status: 206,
        headers: {
          ...common,
          'content-range': `bytes ${range.start}-${range.end}/${size}`,
          'content-length': String(chunk.length),
        },
      })
    },
  })

  // Diagnostics sink (debug builds only): the browser half posts its playback
  // events here so a misbehaving window can be read back instead of guessed at.
  if (DEBUG) ctx.connection.fetch.register({
    path: '/api/boot-splash/log',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await request.text()
        const line = body.length > 4000 ? body.slice(0, 4000) : body
        if (LOG_FILE) appendFileSync(LOG_FILE, line.replace(/\n/g, ' ') + '\n')
      } catch (error) {
        return Response.json({ ok: false, error: String(error) }, { status: 500, headers: { 'cache-control': 'no-store' } })
      }
      return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
    },
  })

  // Expose the media facts for the two verification steps this plugin ships in
  // docs/DETAIL.md, and so a broken install is diagnosable with curl alone.
  ctx.connection.fetch.register({
    path: '/api/boot-splash/state',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: () => {
      try {
        const stats = statSync(file)
        return Response.json({
          ok: true,
          bytes: stats.size,
          modified: stats.mtime.toISOString(),
          media: MEDIA_PATH,
        }, { headers: { 'cache-control': 'no-store' } })
      } catch (error) {
        return Response.json({ ok: false, error: String(error) }, {
          status: 500,
          headers: { 'cache-control': 'no-store' },
        })
      }
    },
  })

  // Poster frame for the parse-time pre-splash: paints before any decode.
  const posterFile = path.join(here, 'media', 'poster.jpg')
  ctx.connection.fetch.register({
    path: '/api/boot-splash/poster',
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: (request) => {
      try {
        const bytes = readFileSync(posterFile)
        return new Response(request.method === 'HEAD' ? null : bytes, {
          status: 200,
          headers: {
            'content-type': 'image/jpeg',
            'content-length': String(bytes.length),
            'cache-control': 'public, max-age=86400',
          },
        })
      } catch {
        return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
      }
    },
  })

  // Rows land in the served index.html body, ahead of the shell bundle.
  let offIndex = () => {}
  try {
    offIndex = ctx.on('webserver/index-inject', (table) => {
      try {
        table.push({ kind: 'style', text: PRE_CSS })
        table.push({ kind: 'script', placement: 'body', text: PRE_SCRIPT })
      } catch {
        /* a render without a table is not ours to fix */
      }
    })
  } catch {
    /* no webserver seat in this composition: the overlay still works */
  }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      try {
        offIndex()
      } catch {
        /* already disposed */
      }
    })
  }
}
