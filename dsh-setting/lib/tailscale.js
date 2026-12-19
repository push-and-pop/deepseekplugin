/** Tailscale CLI status parsing and a foreground Serve process owned by this plugin. */
import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

/** Stable failure code mapped to localized copy by the settings section. */
export class TailscaleError extends Error {
  constructor(code, options) {
    super(`tailscale: ${code}`, options)
    this.name = 'TailscaleError'
    this.code = code
  }
}

export const DEFAULT_TAILSCALE_CONFIG = Object.freeze({
  executable: 'tailscale',
  httpsPort: 8443,
  commandTimeoutMs: 15_000,
  shutdownGraceMs: 3_000,
  readinessPollMs: 250,
})

export function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseObject(text) {
  let value
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new TailscaleError('invalid-status', { cause: error })
  }
  if (!isObject(value)) throw new TailscaleError('invalid-status')
  return value
}

/** Parse `tailscale status --json` into the small readiness state this UI understands. */
export function nodeStatus(status) {
  if (typeof status.BackendState !== 'string') throw new TailscaleError('invalid-status')
  if (status.BackendState === 'NeedsLogin' || status.BackendState === 'NeedsMachineAuth') return { state: 'needs-login' }
  if (status.BackendState !== 'Running') return { state: 'offline' }
  if (!isObject(status.Self) || status.Self.Online !== true || typeof status.Self.DNSName !== 'string') {
    return { state: 'offline' }
  }
  const dnsName = status.Self.DNSName.replace(/\.$/u, '')
  if (!dnsName.endsWith('.ts.net') || dnsName.length > 253
    || dnsName.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label))) {
    throw new TailscaleError('invalid-dns')
  }
  return { state: 'ready', dnsName }
}

function serveConfigs(config) {
  if (config.Foreground === undefined) return [config]
  if (!isObject(config.Foreground)) throw new TailscaleError('invalid-status')
  const foreground = Object.values(config.Foreground)
  if (foreground.some(value => !isObject(value))) throw new TailscaleError('invalid-status')
  return [config, ...foreground]
}

function assertNoFunnel(row, port) {
  if (row.AllowFunnel === undefined) return
  if (!isObject(row.AllowFunnel)) throw new TailscaleError('invalid-status')
  if (Object.entries(row.AllowFunnel).some(([host, enabled]) => enabled !== false && host.endsWith(`:${port}`))) {
    throw new TailscaleError('funnel-enabled')
  }
}

/** Refuse to replace any existing Serve listener or Funnel on the requested port. */
export function assertUnusedPort(config, port) {
  for (const row of serveConfigs(config)) {
    assertNoFunnel(row, port)
    if (row.TCP !== undefined && (!isObject(row.TCP) || Object.hasOwn(row.TCP, String(port)))) {
      throw new TailscaleError('busy-port')
    }
    if (row.Web !== undefined && (!isObject(row.Web)
      || Object.keys(row.Web).some(key => key.endsWith(`:${port}`)))) throw new TailscaleError('busy-port')
  }
}

/** Verify that a foreground listener points at this exact local DSH origin. */
export function hasPrivateProxy(config, dnsName, port, target) {
  const rows = serveConfigs(config)
  for (const row of rows) assertNoFunnel(row, port)
  return rows.slice(1).some((row) => {
    if (!isObject(row.TCP)) return false
    const listener = row.TCP[String(port)]
    if (!isObject(listener) || listener.HTTPS !== true) return false
    if (!isObject(row.Web)) return false
    const web = row.Web[`${dnsName}:${port}`]
    if (!isObject(web) || !isObject(web.Handlers)) return false
    const handler = web.Handlers['/']
    return isObject(handler) && (handler.Proxy === target || handler.Proxy === `${target}/`)
  })
}

const SYSTEM_ENV_KEYS = new Set([
  'PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE',
  'LOCALAPPDATA', 'APPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)',
  'LANG', 'LC_ALL',
])

/** Minimal environment for the native CLI: no Harness credentials or unrelated secrets. */
export function nativeEnvironment(source) {
  return Object.fromEntries(Object.entries(source).filter(([key, value]) => value !== undefined && SYSTEM_ENV_KEYS.has(key.toUpperCase())))
}

/** Real local CLI driver. */
export function createNativeDriver(config) {
  const env = nativeEnvironment(process.env)
  const exists = async (file) => {
    try {
      await access(file)
      return true
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') return false
      throw new TailscaleError('command-failed', { cause: error })
    }
  }
  return {
    resolve: async () => {
      const executable = config.executable
      if (isAbsolute(executable)) return await exists(executable) ? executable : undefined
      if (executable !== 'tailscale') throw new TailscaleError('invalid-executable')
      const path = Object.entries(env).find(([key]) => key.toUpperCase() === 'PATH')?.[1] ?? ''
      const name = process.platform === 'win32' ? 'tailscale.exe' : 'tailscale'
      const candidates = path.split(process.platform === 'win32' ? ';' : ':')
        .filter(segment => isAbsolute(segment))
        .map(dir => join(dir, name))
      if (process.platform === 'win32') {
        const programFiles = Object.entries(env).find(([key]) => key.toUpperCase() === 'PROGRAMFILES')?.[1]
        if (programFiles !== undefined) candidates.push(join(programFiles, 'Tailscale', name))
      }
      for (const candidate of candidates) if (await exists(candidate)) return candidate
      return undefined
    },
    run: (executable, args, signal) => new Promise((resolve, reject) => {
      const child = spawn(executable, [...args], { env, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] })
      const chunks = []
      let bytes = 0
      let failure
      let escalation
      const stop = () => {
        child.kill()
        escalation ??= setTimeout(() => { child.kill('SIGKILL') }, config.shutdownGraceMs)
      }
      const abort = () => { failure = new TailscaleError('command-timeout'); stop() }
      child.on('error', (error) => { failure = error })
      child.stdout.on('data', (chunk) => {
        bytes += chunk.byteLength
        if (bytes > 1024 * 1024) { failure = new TailscaleError('invalid-status'); stop() }
        else chunks.push(chunk)
      })
      child.stderr.resume()
      signal.addEventListener('abort', abort, { once: true })
      if (signal.aborted) abort()
      child.on('close', (code, exitSignal) => {
        signal.removeEventListener('abort', abort)
        clearTimeout(escalation)
        if (failure !== undefined) reject(failure)
        else if (code !== 0 || exitSignal !== null) reject(new TailscaleError('command-failed'))
        else resolve(Buffer.concat(chunks).toString('utf8'))
      })
    }),
    serve: (executable, args) => {
      const child = spawn(executable, [...args], { env, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] })
      child.stdout.resume()
      child.stderr.resume()
      let closed = false
      let escalation
      const done = new Promise((resolve, reject) => {
        let failure
        child.on('error', (error) => { failure = error })
        child.on('close', () => {
          closed = true
          clearTimeout(escalation)
          if (failure !== undefined) reject(new TailscaleError('serve-exited', { cause: failure }))
          else resolve()
        })
      })
      return {
        done,
        stop: async () => {
          if (!closed) {
            child.kill()
            escalation ??= setTimeout(() => { child.kill('SIGKILL') }, config.shutdownGraceMs)
          }
          await done.catch((error) => {
            if (!(error instanceof TailscaleError)) throw error
          })
        },
      }
    },
  }
}

/**
 * Owns one ephemeral private Serve listener. The connection bridge installed by
 * the plugin decides whether its origin is active; this class only reports
 * readiness through that bridge after the foreground proxy is verified.
 */
export class TailscaleController {
  constructor(config, driver, connection, target) {
    this.config = config
    this.driver = driver
    this.connection = connection
    this.target = target
    this.lifetime = new AbortController()
    this.pending = Promise.resolve()
    this.active = undefined
    this.failure = undefined
    this.starts = new Set()
  }

  activeOrigin() {
    const active = this.active
    return active?.alive === true && active.release !== undefined ? active.origin : undefined
  }

  status() {
    return this.enqueue(async () => {
      const executable = await this.driver.resolve()
      if (executable === undefined) {
        await this.stopActive()
        return { state: 'not-installed' }
      }
      const status = nodeStatus(await this.json(executable, ['status', '--json']))
      const active = this.active
      if (active !== undefined) {
        if (status.state !== 'ready' || status.dnsName !== active.dnsName) {
          await this.stopActive()
          return status
        }
        const serve = await this.json(executable, ['serve', 'status', '--json'])
        if (!active.alive || !hasPrivateProxy(serve, active.dnsName, this.config.httpsPort, active.target)) {
          await this.stopActive()
          throw new TailscaleError('serve-exited')
        }
        return { state: 'running', dnsName: active.dnsName, url: this.connection.authenticatedUrl(active.origin) }
      }
      if (this.failure !== undefined) {
        const code = this.failure
        this.failure = undefined
        return { state: 'error', code }
      }
      return status
    })
  }

  start() {
    const cancellation = new AbortController()
    this.starts.add(cancellation)
    const signal = AbortSignal.any([this.lifetime.signal, cancellation.signal, AbortSignal.timeout(this.config.commandTimeoutMs)])
    const checkCancelled = () => {
      if (signal.aborted) throw new TailscaleError(cancellation.signal.aborted ? 'start-cancelled' : 'start-timeout')
    }
    return this.enqueue(async () => {
      checkCancelled()
      if (this.active !== undefined) return this.runningState(this.active)
      this.failure = undefined
      let target
      try {
        target = new URL(this.target)
      } catch {
        throw new TailscaleError('unsupported-listener')
      }
      if (target.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(target.hostname)
        || target.username !== '' || target.password !== '') {
        throw new TailscaleError('unsupported-listener')
      }
      if (typeof this.connection.registerTrustedOrigin !== 'function') throw new TailscaleError('upgrade-required')
      const executable = await this.driver.resolve()
      checkCancelled()
      if (executable === undefined) return { state: 'not-installed' }
      const node = nodeStatus(await this.json(executable, ['status', '--json'], signal))
      checkCancelled()
      if (node.state !== 'ready' || node.dnsName === undefined) return node
      assertUnusedPort(await this.json(executable, ['serve', 'status', '--json'], signal), this.config.httpsPort)
      checkCancelled()
      const origin = new URL(`https://${node.dnsName}:${this.config.httpsPort}`).origin
      const process = this.driver.serve(executable, ['serve', `--https=${this.config.httpsPort}`, this.target])
      const active = { process, origin, dnsName: node.dnsName, executable, target: this.target, alive: true, settlement: Promise.resolve() }
      this.active = active
      const settle = async () => {
        active.alive = false
        await active.release?.()
        if (this.active === active) { this.failure = 'serve-exited'; this.active = undefined }
      }
      active.settlement = process.done.then(settle, settle)
      try {
        while (active.alive) {
          checkCancelled()
          const serve = await this.json(executable, ['serve', 'status', '--json'], signal)
          if (hasPrivateProxy(serve, active.dnsName, this.config.httpsPort, this.target)) {
            checkCancelled()
            if (!active.alive) throw new TailscaleError('serve-exited')
            active.release = this.connection.registerTrustedOrigin(origin)
            return this.runningState(active)
          }
          await delay(this.config.readinessPollMs, undefined, { signal })
        }
        throw new TailscaleError('serve-exited')
      } catch (error) {
        await this.stopActive()
        if (error instanceof TailscaleError) throw error
        throw new TailscaleError(signal.aborted ? 'start-timeout' : 'command-failed', { cause: error })
      }
    }).finally(() => { this.starts.delete(cancellation) })
  }

  stop() {
    for (const start of this.starts) start.abort()
    return this.enqueue(async () => {
      const dnsName = this.active?.dnsName
      await this.stopActive()
      this.failure = undefined
      return dnsName === undefined ? { state: 'offline' } : { state: 'ready', dnsName }
    })
  }

  async dispose() {
    this.lifetime.abort()
    for (const start of this.starts) start.abort()
    await this.pending
    await this.stopActive()
  }

  runningState(active) {
    if (!active.alive || active.release === undefined) throw new TailscaleError('serve-exited')
    return { state: 'running', dnsName: active.dnsName, url: this.connection.authenticatedUrl(active.origin) }
  }

  async stopActive() {
    const active = this.active
    if (active === undefined) return
    this.active = undefined
    await active.release?.()
    await active.process.stop()
    await active.settlement
  }

  async json(executable, args, parent = this.lifetime.signal) {
    const signal = AbortSignal.any([parent, this.lifetime.signal, AbortSignal.timeout(this.config.commandTimeoutMs)])
    return parseObject(await this.driver.run(executable, args, signal))
  }

  enqueue(operation) {
    const result = this.pending.then(async () => {
      if (this.lifetime.signal.aborted) return { state: 'error', code: 'disposed' }
      try {
        return await operation()
      } catch (error) {
        await this.stopActive()
        const code = error instanceof TailscaleError ? error.code : 'command-failed'
        this.failure = undefined
        return { state: 'error', code }
      }
    })
    this.pending = result.then(() => {})
    return result
  }
}
