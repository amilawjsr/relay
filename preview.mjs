import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const types = {
  html: 'text/html',
  htm: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  webm: 'video/webm',
  wasm: 'application/wasm',
  json: 'application/json',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
}
const sessions = new Map()
function fileAt(base, file) {
  if (
    !file ||
    file
      .split('/')
      .some((p) => !p || p.startsWith('.') || p === 'node_modules') ||
    /\\|\0/.test(file)
  )
    throw Error('Invalid file')
  const dest = path.join(base, file)
  if (
    !dest.startsWith(base + path.sep) ||
    fs.realpathSync(dest) !== dest ||
    !fs.statSync(dest).isFile()
  )
    throw Error('Choose a regular project file')
  return dest
}
export function resolveFile(run, file) {
  if (
    !(run.files || []).some((x) => x.file === file) &&
    !entries(run).includes(file)
  )
    throw Error('File not listed')
  return fileAt(run.cwd, file)
}
export function entries(run) {
  return [
    ...new Set([
      ...(run.files || [])
        .map((x) => x.file)
        .filter((x) => /\.html?$/i.test(x)),
      'index.html',
      'dist/index.html',
      'build/index.html',
      'public/index.html',
      'out/index.html',
    ]),
  ].filter((f) => {
    try {
      fileAt(run.cwd, f)
      return true
    } catch {
      return false
    }
  })
}
export async function preview(run, file, host) {
  if (!entries(run).includes(file))
    throw Error('No HTML entry point. Build the project first.')
  const base = path.dirname(resolveFile(run, file)),
    id = run.id + ':' + base
  if (!sessions.has(id)) {
    const prefix = '/' + randomUUID() + '/'
    const server = http.createServer((req, res) => {
      try {
        if (
          !['GET', 'HEAD'].includes(req.method) ||
          req.headers.host !== '127.0.0.1:' + server.address().port ||
          !req.url.startsWith(prefix)
        )
          throw Error()
        const f =
          decodeURIComponent(req.url.split('?')[0].slice(prefix.length)) ||
          'index.html'
        const ext = path.extname(f).slice(1).toLowerCase()
        if (
          !Object.hasOwn(types, ext) ||
          /(?:^|\/)(package(-lock)?|credentials|secrets?|config\.local)\.json$/i.test(
            f,
          )
        )
          throw Error()
        const dest = fileAt(base, f)
        res.setHeader('Content-Type', types[ext])
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors http://" +
            host,
        )
        fs.createReadStream(dest)
          .on('error', () => res.destroy())
          .pipe(res)
      } catch {
        res.writeHead(404)
        res.end('Not found')
      }
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    sessions.set(id, {
      server,
      url: 'http://127.0.0.1:' + server.address().port + prefix,
    })
    if (sessions.size > 10) {
      const key = sessions.keys().next().value
      sessions.get(key).server.close()
      sessions.delete(key)
    }
  }
  return sessions.get(id).url + encodeURIComponent(path.basename(file))
}
