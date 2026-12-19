/** Tailscale Serve remote access for the Desktop window, integrated with the built-in Remote login. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import qrcode from 'qrcode-generator'
import { readJsonBody, requireLocalOwner, sendJson } from './http.js'
import { createNativeDriver, DEFAULT_TAILSCALE_CONFIG, TailscaleController } from './tailscale.js'

/** Read one header from Node's header bag or a Fetch Headers instance. */
function headerOf(headers, name) {
  if (headers instanceof Headers) return headers.get(name) ?? undefined
  if (headers === null || typeof headers !== 'object') return undefined
  const value = headers[name]
  if (Array.isArray(value)) return value[0]
  return typeof value === 'string' ? value : undefined
}

/**
 * Whether one HTTP request belongs to the active private Tailscale origin.
 * This is the narrow source-policy trust added for the managed origin; a
 * matching credential is still required by the built-in authentication
 * provider and the route's normal authorization.
 * @param {{ headers?: unknown }} request - carrier request facts.
 * @param {string | undefined} origin - active Tailscale HTTPS origin.
 * @returns {boolean} true only for a same-authority, same-origin request.
 */
export function allowsManagedRequest(request, origin) {
  if (request === null || typeof request !== 'object' || typeof origin !== 'string') return false
  let target
  try {
    target = new URL(origin)
  } catch {
    return false
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false
  const host = headerOf(request.headers, 'host')
  if (typeof host !== 'string' || host.length === 0) return false
  let parsedHost
  try {
    parsedHost = new URL(`${target.protocol}//${host}`)
  } catch {
    return false
  }
  if (parsedHost.host.toLowerCase() !== target.host.toLowerCase()) return false
  if (headerOf(request.headers, 'sec-fetch-site') === 'cross-site') return false
  const requestOrigin = headerOf(request.headers, 'origin')
  if (requestOrigin !== undefined) {
    try {
      const parsed = new URL(requestOrigin)
      if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.origin !== target.origin) return false
    } catch {
      return false
    }
  }
  return true
}

/** Install the narrow trust and advertised-URL hooks while the managed origin is active. */
export function installOriginHooks(connection, webApp, activeOrigin) {
  const originalTrusted = connection.isTrustedRequest
  const originalAdvertised = webApp.getAdvertisedUrl
  const originalAdvertisedBound = originalAdvertised.bind(webApp)
  let trusted
  let advertised
  if (typeof originalTrusted === 'function') {
    trusted = function dshSettingTrustedRequest(request) {
      const origin = activeOrigin()
      if (origin !== undefined && allowsManagedRequest(request, origin)) return true
      return Reflect.apply(originalTrusted, this, [request])
    }
    connection.isTrustedRequest = trusted
  }
  if (typeof originalAdvertised === 'function') {
    advertised = function dshSettingAdvertisedUrl() {
      return activeOrigin() ?? originalAdvertisedBound()
    }
    webApp.getAdvertisedUrl = advertised
  }
  return () => {
    if (trusted !== undefined && connection.isTrustedRequest === trusted) connection.isTrustedRequest = originalTrusted
    if (advertised !== undefined && webApp.getAdvertisedUrl === advertised) webApp.getAdvertisedUrl = originalAdvertised
  }
}

function createRemoteStateStore(home) {
  const path = typeof home === 'string' && home.length > 0 ? join(home, 'state', 'dsh-setting-remote.json') : undefined
  return {
    async load() {
      if (path === undefined) return { enabled: false }
      try {
        const parsed = JSON.parse(await readFile(path, 'utf8'))
        return { enabled: parsed?.enabled === true }
      } catch {
        return { enabled: false }
      }
    },
    async save(state) {
      if (path === undefined) throw new Error('DSH home is unavailable')
      await mkdir(dirname(path), { recursive: true })
      const temporary = `${path}.${process.pid}.tmp`
      await writeFile(temporary, JSON.stringify({ version: 1, enabled: state.enabled === true }))
      await rename(temporary, path)
    },
  }
}

/** QR matrix rows for a validated private login URL. */
export function qrRows(text) {
  const code = qrcode(0, 'M')
  code.addData(text)
  code.make()
  const size = code.getModuleCount()
  const rows = []
  for (let row = 0; row < size; row++) {
    let line = ''
    for (let column = 0; column < size; column++) line += code.isDark(row, column) ? '1' : '0'
    rows.push(line)
  }
  return { size, rows }
}

function isValidTailscaleOrigin(url, activeOrigin) {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.ts.net')
      && parsed.username === '' && parsed.password === '' && parsed.pathname.endsWith('/')
      && parsed.searchParams.get('login') === 'qr' && parsed.hash.length > 1
      && parsed.origin === activeOrigin
  } catch {
    return false
  }
}

/**
 * Mount the Tailscale Serve manager and local management routes on the web
 * carrier. No remote connection is started until the user enables it.
 * @param {import('@deepseek-ai/cordis').Context} scope - context with webServer, webApp, and connection.
 */
export function installRemoteAccess(scope) {
  const { webServer, webApp, connection } = scope
  const target = webServer.getOrigin()
  const config = DEFAULT_TAILSCALE_CONFIG
  let activeOrigin
  const removeHooks = installOriginHooks(connection, webApp, () => activeOrigin)
  const controller = new TailscaleController(config, createNativeDriver(config), {
    registerTrustedOrigin(origin) {
      activeOrigin = origin
      return async () => {
        if (activeOrigin === origin) activeOrigin = undefined
      }
    },
    authenticatedUrl(origin) { return origin },
  }, target)
  const stateStore = createRemoteStateStore(scope.get('profileContext')?.home ?? process.env.DSH_HOME)
  let enabled = false
  let requested = false
  let revision = 0
  let disposed = false
  let timer

  const withMeta = (result) => {
    const status = { ...result, autoStart: enabled }
    if (status.state === 'running' && activeOrigin !== undefined) status.url = activeOrigin
    return status
  }

  const clearTimer = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  const scheduleAuto = (waitMs = 0) => {
    clearTimer()
    if (disposed || !requested) return
    timer = setTimeout(async () => {
      timer = undefined
      if (disposed || !requested) return
      if (controller.activeOrigin() === undefined) {
        try { await controller.start() } catch { /* surfaced by status */ }
      }
      if (requested) scheduleAuto(5000)
    }, waitMs)
    timer.unref?.()
  }

  const loadPromise = (async () => {
    const saved = await stateStore.load()
    if (disposed) return
    enabled = saved.enabled
    requested = saved.enabled
    if (requested) scheduleAuto(0)
  })().catch((error) => {
    scope.logger?.warn?.('dsh-setting: could not read remote-access state', error)
  })

  const status = async () => withMeta(await controller.status())

  const start = async () => {
    await loadPromise
    if (disposed) return { state: 'error', code: 'disposed' }
    const forRevision = ++revision
    enabled = true
    requested = true
    try {
      await stateStore.save({ enabled: true })
    } catch (error) {
      enabled = false
      requested = false
      clearTimer()
      scope.logger?.warn?.('dsh-setting: could not persist remote-access state', error)
      return { state: 'error', code: 'state-save-failed' }
    }
    if (forRevision !== revision) return status()
    const result = await controller.start()
    if (requested) scheduleAuto(5000)
    return withMeta(result)
  }

  const stop = async () => {
    await loadPromise
    revision++
    enabled = false
    requested = false
    clearTimer()
    let saved = true
    try {
      await stateStore.save({ enabled: false })
    } catch (error) {
      saved = false
      scope.logger?.warn?.('dsh-setting: could not persist remote-access state', error)
    }
    const result = await controller.stop()
    return saved ? withMeta(result) : { state: 'error', code: 'state-save-failed' }
  }

  scope.effect(() => async () => {
    disposed = true
    requested = false
    clearTimer()
    try {
      await controller.dispose()
    } finally {
      removeHooks()
    }
  }, 'dsh-setting: tailscale remote-access lifetime')

  const register = (path, handler) => {
    scope.effect(() => webServer.register({
      kind: 'exact', path, auth: 'required', handler,
    }), `dsh-setting: ${path} remote-access route`)
  }

  register('/dsh-setting/remote/status', async (req, res, peer) => {
    if (!requireLocalOwner(req, res, peer)) return
    if (req.method !== 'GET') {
      res.setHeader('allow', 'GET')
      sendJson(res, 405, { state: 'error', code: 'request-invalid' })
      return
    }
    sendJson(res, 200, await status())
  })

  for (const action of ['start', 'stop']) {
    register(`/dsh-setting/remote/${action}`, async (req, res, peer) => {
      if (!requireLocalOwner(req, res, peer)) return
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST')
        sendJson(res, 405, { state: 'error', code: 'request-invalid' })
        return
      }
      const body = await readJsonBody(req)
      if (body === undefined || Object.keys(body).length > 0) {
        sendJson(res, 400, { state: 'error', code: 'request-invalid' })
        return
      }
      const result = await (action === 'start' ? start() : stop())
      sendJson(res, result.state === 'error' ? 409 : 200, result)
    })
  }

  register('/dsh-setting/remote/devices/revoke', async (req, res, peer) => {
    if (peer?.principal.kind !== 'owner') {
      sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'Only an owner can sign out devices.' } })
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST')
      sendJson(res, 405, { ok: false, error: { code: 'request-invalid', message: 'Use POST.' } })
      return
    }
    const body = await readJsonBody(req)
    if (body === undefined || typeof body.deviceId !== 'string'
      || body.deviceId.length === 0 || body.deviceId.length > 512) {
      sendJson(res, 400, { ok: false, error: { code: 'request-invalid', message: 'A deviceId is required.' } })
      return
    }
    const hub = scope.get('deviceHub')
    const logouts = hub?.logouts
    if (hub === undefined || typeof logouts?.request !== 'function') {
      sendJson(res, 503, { ok: false, error: { code: 'device-hub/unavailable', message: 'Device management is unavailable.' } })
      return
    }
    try {
      if (typeof hub.lookup === 'function' && hub.lookup(peer)?.id === body.deviceId) {
        sendJson(res, 409, { ok: false, error: { code: 'device-hub/current-device', message: 'The current device cannot sign itself out.' } })
        return
      }
      const result = await logouts.request(body.deviceId)
      sendJson(res, 200, { ok: true, value: result })
    } catch (error) {
      scope.logger?.warn?.('dsh-setting: device sign-out failed', error)
      sendJson(res, 500, { ok: false, error: { code: 'device-hub/logout-failed', message: 'Device sign-out failed.' } })
    }
  })

  register('/dsh-setting/remote/qr', async (req, res, peer) => {
    if (!requireLocalOwner(req, res, peer)) return
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST')
      sendJson(res, 405, { state: 'error', code: 'request-invalid' })
      return
    }
    const body = await readJsonBody(req)
    if (body === undefined || typeof body.text !== 'string' || body.text.length === 0 || body.text.length > 4096
      || !isValidTailscaleOrigin(body.text, activeOrigin)) {
      sendJson(res, 400, { state: 'error', code: 'request-invalid' })
      return
    }
    try {
      sendJson(res, 200, qrRows(body.text))
    } catch {
      sendJson(res, 400, { state: 'error', code: 'request-invalid' })
    }
  })
}
