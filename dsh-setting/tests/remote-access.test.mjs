import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  allowsManagedRequest,
  installOriginHooks,
  qrRows,
} from '../lib/remote-access.js'
import {
  TailscaleController,
  TailscaleError,
  assertUnusedPort,
  hasPrivateProxy,
  nodeStatus,
} from '../lib/tailscale.js'

const ORIGIN = 'https://desk-example.tail0000.ts.net:8443'

test('managed-source trust requires the exact active Tailscale authority and a same-origin browser request', () => {
  assert.equal(allowsManagedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443' } }, ORIGIN), true)
  assert.equal(allowsManagedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443', origin: ORIGIN } }, ORIGIN), true)
  assert.equal(allowsManagedRequest({ headers: new Headers({ host: 'desk-example.tail0000.ts.net:8443', origin: ORIGIN }) }, ORIGIN), true)
  assert.equal(allowsManagedRequest({ headers: { host: 'other.ts.net:8443' } }, ORIGIN), false)
  assert.equal(allowsManagedRequest({ headers: { host: 'desk-example.tail0000.ts.net:9443' } }, ORIGIN), false)
  assert.equal(allowsManagedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443', origin: 'https://evil.example' } }, ORIGIN), false)
  assert.equal(allowsManagedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443', origin: `http://desk-example.tail0000.ts.net:8443` } }, ORIGIN), false)
  assert.equal(allowsManagedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443', 'sec-fetch-site': 'cross-site' } }, ORIGIN), false)
  assert.equal(allowsManagedRequest({ headers: {} }, ORIGIN), false)
  assert.equal(allowsManagedRequest({ headers: { host: ':bad' } }, ORIGIN), false)
  assert.equal(allowsManagedRequest({}, undefined), false)
})

test('origin hooks advertise only the active origin, trust only it, and restore cleanly', () => {
  let advertised = 'http://127.0.0.1:53591'
  const connection = { isTrustedRequest(request) { return request?.headers?.host === '127.0.0.1:53591' } }
  const webApp = { getAdvertisedUrl() { return advertised } }
  const originalTrusted = connection.isTrustedRequest
  const originalAdvertised = webApp.getAdvertisedUrl
  let active
  const restore = installOriginHooks(connection, webApp, () => active)

  assert.equal(webApp.getAdvertisedUrl(), 'http://127.0.0.1:53591')
  assert.equal(connection.isTrustedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443' } }), false)
  active = ORIGIN
  assert.equal(webApp.getAdvertisedUrl(), ORIGIN)
  assert.equal(connection.isTrustedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443' } }), true)
  assert.equal(connection.isTrustedRequest({ headers: { host: '127.0.0.1:53591' } }), true)
  active = undefined
  assert.equal(webApp.getAdvertisedUrl(), 'http://127.0.0.1:53591')
  assert.equal(connection.isTrustedRequest({ headers: { host: 'desk-example.tail0000.ts.net:8443' } }), false)
  restore()
  assert.equal(connection.isTrustedRequest, originalTrusted)
  assert.equal(webApp.getAdvertisedUrl, originalAdvertised)
})

test('QR matrix rows are square binary rows and reject empty input through the library error contract', () => {
  const qr = qrRows('https://desk-example.tail0000.ts.net:8443/?login=qr#ticket')
  assert.ok(qr.size >= 21)
  assert.equal(qr.rows.length, qr.size)
  for (const row of qr.rows) {
    assert.equal(row.length, qr.size)
    assert.match(row, /^[01]+$/)
  }
})

test('Tailscale status and Serve configuration validation reject foreign or malformed listeners', () => {
  assert.deepEqual(nodeStatus({ BackendState: 'NeedsLogin' }), { state: 'needs-login' })
  assert.deepEqual(nodeStatus({ BackendState: 'Stopped' }), { state: 'offline' })
  assert.deepEqual(nodeStatus({ BackendState: 'Running', Self: { Online: true, DNSName: 'desk.ts.net.' } }), { state: 'ready', dnsName: 'desk.ts.net' })
  assert.throws(() => nodeStatus({ BackendState: 'Running', Self: { Online: true, DNSName: 'bad.example.' } }), error => error instanceof TailscaleError && error.code === 'invalid-dns')

  assert.doesNotThrow(() => assertUnusedPort({}, 8443))
  assert.throws(() => assertUnusedPort({ TCP: { 8443: { HTTPS: true } } }, 8443), error => error.code === 'busy-port')
  assert.throws(() => assertUnusedPort({ Web: { 'other.ts.net:8443': {} } }, 8443), error => error.code === 'busy-port')
  assert.throws(() => assertUnusedPort({ AllowFunnel: { 'other.ts.net:8443': true } }, 8443), error => error.code === 'funnel-enabled')

  const proxy = {
    Foreground: {
      one: {
        TCP: { 8443: { HTTPS: true } },
        Web: { 'desk.ts.net:8443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:53591' } } } },
      },
    },
  }
  assert.equal(hasPrivateProxy(proxy, 'desk.ts.net', 8443, 'http://127.0.0.1:53591'), true)
  assert.equal(hasPrivateProxy(proxy, 'desk.ts.net', 8443, 'http://127.0.0.1:53592'), false)
  assert.equal(hasPrivateProxy({ Foreground: {} }, 'desk.ts.net', 8443, 'http://127.0.0.1:53591'), false)
})

test('Tailscale controller starts only after the private foreground proxy is observable and stops cleanly', async () => {
  const calls = []
  let serveStarted = false
  let stopped = false
  let releaseDone
  const done = new Promise((resolve, reject) => { releaseDone = { resolve, reject } })
  const proxy = {
    Foreground: {
      one: {
        TCP: { 8443: { HTTPS: true } },
        Web: { 'desk-example.tail0000.ts.net:8443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:53591' } } } },
      },
    },
  }
  const driver = {
    resolve: async () => 'C:/Tailscale/tailscale.exe',
    run: async (_executable, args) => {
      calls.push(args)
      if (args[0] === 'status') {
        return JSON.stringify({ BackendState: 'Running', Self: { Online: true, DNSName: 'desk-example.tail0000.ts.net.' } })
      }
      if (args[0] === 'serve' && args[1] === 'status') {
        return JSON.stringify(serveStarted ? proxy : {})
      }
      throw new Error(`unexpected args ${args.join(' ')}`)
    },
    serve: (_executable, args) => {
      calls.push(['serve-process', ...args])
      serveStarted = true
      return {
        done,
        stop: async () => { stopped = true; releaseDone.resolve() },
      }
    },
  }
  let activeOrigin
  const controller = new TailscaleController({
    executable: 'tailscale', httpsPort: 8443, commandTimeoutMs: 1000, shutdownGraceMs: 100, readinessPollMs: 1,
  }, driver, {
    registerTrustedOrigin(origin) {
      activeOrigin = origin
      return async () => { if (activeOrigin === origin) activeOrigin = undefined }
    },
    authenticatedUrl: origin => origin,
  }, 'http://127.0.0.1:53591')

  const started = await controller.start()
  assert.equal(started.state, 'running')
  assert.equal(started.dnsName, 'desk-example.tail0000.ts.net')
  assert.equal(started.url, ORIGIN)
  assert.equal(activeOrigin, ORIGIN)
  assert.equal(controller.activeOrigin(), ORIGIN)
  assert.ok(calls.some(args => args[0] === 'serve-process' && args.includes('--https=8443') && args.includes('http://127.0.0.1:53591')))
  assert.equal((await controller.status()).state, 'running')

  await controller.dispose()
  assert.equal(stopped, true)
  assert.equal(activeOrigin, undefined)
  assert.equal(controller.activeOrigin(), undefined)
})
