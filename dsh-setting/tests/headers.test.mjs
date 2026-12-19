import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { AsyncLocalStorage } from 'node:async_hooks'
import { after, before, describe, test } from 'node:test'
import {
  applyHeaderEntries,
  bindStreamContext,
  headerEntriesFor,
  installFetchInterceptor,
  userAgentValue,
  validateHeader,
} from '../lib/headers.js'

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}

function close(server) {
  return new Promise(resolve => server.close(resolve))
}

describe('header validation', () => {
  test('accepts ordinary and token-only field names and trims outer whitespace', () => {
    assert.equal(validateHeader(' X-Custom-Header ', ' one '), undefined)
    assert.equal(validateHeader('x-request-id', ''), undefined)
    assert.equal(validateHeader('x_title', 'value'), undefined)
  })

  test('reports each malformed field', () => {
    assert.equal(validateHeader('  ', 'value'), 'nameRequired')
    assert.equal(validateHeader('Bad Name', 'value'), 'nameInvalid')
    assert.equal(validateHeader('x-bad:name', 'value'), 'nameInvalid')
    assert.equal(validateHeader('User-Agent', 'custom'), 'nameReserved')
    assert.equal(validateHeader('HOST', 'example.test'), 'nameReserved')
    assert.equal(validateHeader('x-good', 'line one\nline two'), 'valueInvalid')
    assert.equal(validateHeader('x-good', 'snowman \u2603'), 'valueInvalid')
    assert.equal(validateHeader('x-good', undefined), 'valueInvalid')
  })

  test('builds request pairs, ignores reserved entries, and never echoes a bad value', () => {
    assert.deepEqual(headerEntriesFor({
      'x-app': ' desktop ',
      'X-Trace': 'abc',
      'User-Agent': 'ignored',
    }), [['x-app', 'desktop'], ['X-Trace', 'abc']])
    assert.deepEqual(headerEntriesFor(undefined), [])
    assert.throws(() => headerEntriesFor({ 'x-secret': 'ok\nleak-me' }), error => {
      assert.match(error.message, /x-secret/)
      assert.doesNotMatch(error.message, /leak-me/)
      return true
    })
    assert.throws(() => headerEntriesFor({ 'bad name': 'value' }), /invalid name/)
    assert.throws(() => headerEntriesFor({ 'x-key': 42 }), /must be a string/)
  })

  test('sets names case-insensitively on a request-owned Headers copy', () => {
    const headers = new Headers({ 'X-App': 'old' })
    applyHeaderEntries(headers, [['x-app', 'new'], ['X-Trace', '1']])
    assert.deepEqual(Object.fromEntries(headers), { 'x-app': 'new', 'x-trace': '1' })
  })

  test('normalizes User-Agent overrides and rejects malformed values without echoing them', () => {
    assert.equal(userAgentValue(undefined), undefined)
    assert.equal(userAgentValue('   '), undefined)
    assert.equal(userAgentValue('  claude-cli/2.1.185 (external, cli)  '), 'claude-cli/2.1.185 (external, cli)')
    assert.throws(() => userAgentValue('agent\nleak-me'), error => {
      assert.match(error.message, /User-Agent/)
      assert.doesNotMatch(error.message, /leak-me/)
      return true
    })
    assert.throws(() => userAgentValue(42), /must be a string/)
  })
})

describe('scoped stream context', () => {
  test('keeps concurrent streams isolated and releases the store after iteration', async () => {
    const storage = new AsyncLocalStorage()
    const pending = []
    async function* stream(name, entries) {
      await Promise.resolve()
      pending.push([name, storage.getStore()?.headers])
      yield name
    }
    const one = bindStreamContext(stream('one'), { headers: [['x-one', '1']] }, storage)
    const two = bindStreamContext(stream('two'), { headers: [['x-two', '2']] }, storage)
    const iterOne = one[Symbol.asyncIterator]()
    const iterTwo = two[Symbol.asyncIterator]()
    const results = await Promise.all([iterOne.next(), iterTwo.next(), iterOne.next(), iterTwo.next()])
    assert.deepEqual(results.map(result => result.value), ['one', 'two', undefined, undefined])
    assert.deepEqual(new Map(pending), new Map([['one', [['x-one', '1']]], ['two', [['x-two', '2']]]]))
    assert.equal(storage.getStore(), undefined)
  })
})

describe('fetch interceptor', () => {
  let server
  let baseURL
  const seen = []

  before(async () => {
    server = createServer((request, response) => {
      seen.push(request.headers)
      response.writeHead(200, { 'content-type': 'text/plain' })
      response.end('ok')
    })
    baseURL = `http://127.0.0.1:${await listen(server)}/echo`
  })

  after(async () => {
    await close(server)
  })

  test('adds headers only inside the active store and restores the original fetch', async () => {
    const original = globalThis.fetch
    const storage = new AsyncLocalStorage()
    const restore = installFetchInterceptor(storage)

    seen.length = 0
    await fetch(baseURL, { headers: { 'x-base': 'outside' } })
    await storage.run({ headers: [['x-custom', 'inside'], ['x-trace', '42']] }, () => fetch(baseURL, {
      headers: [['x-base', 'in']],
    }))
    await storage.run({ headers: [['x-custom', 'request-object']] }, () => fetch(new Request(baseURL, {
      headers: { 'x-base': 'request-base' },
    })))
    await storage.run({ headers: [], userAgent: 'ProviderAgent/1.0 (custom)' }, () => fetch(new Request(baseURL, {
      headers: { 'user-agent': 'base-agent/1.0' },
    })))

    assert.equal(seen[0]['x-custom'], undefined)
    assert.equal(seen[0]['x-base'], 'outside')
    assert.equal(seen[1]['x-custom'], 'inside')
    assert.equal(seen[1]['x-trace'], '42')
    assert.equal(seen[1]['x-base'], 'in')
    assert.equal(seen[2]['x-custom'], 'request-object')
    assert.equal(seen[2]['x-base'], 'request-base')
    assert.equal(seen[3]['user-agent'], 'ProviderAgent/1.0 (custom)')

    restore()
    assert.equal(globalThis.fetch, original)
    restore()
    assert.equal(globalThis.fetch, original)
  })

  test('disposal disables the wrapper even when another wrapper was layered above it', async () => {
    const original = globalThis.fetch
    const storage = new AsyncLocalStorage()
    const restore = installFetchInterceptor(storage)
    const captured = globalThis.fetch
    const outer = (input, init) => captured(input, init)
    globalThis.fetch = outer
    try {
      restore()
      assert.equal(globalThis.fetch, outer)
      seen.length = 0
      await storage.run({ headers: [['x-stale', 'must-not-send']] }, () => fetch(baseURL))
      assert.equal(seen[0]['x-stale'], undefined)
    } finally {
      globalThis.fetch = original
    }
  })
})

describe('host plugin apply', () => {
  let server
  let baseURL
  const seen = []
  const cleanups = []
  const handlers = new Map()
  let current = { headers: {} }
  let originalFetch
  let originalDiscover
  const llm = {
    async discoverModels(_settingsNs, _request, signal) {
      const response = await fetch(baseURL, {
        headers: { 'user-agent': 'SDK-Discovery-Agent/1.0', 'x-base': 'discovery' },
        ...signal === undefined ? {} : { signal },
      })
      const id = await response.text()
      return [{ id, name: id }]
    },
  }

  before(async () => {
    server = createServer((request, response) => {
      seen.push(request.headers)
      response.writeHead(200, { 'content-type': 'text/plain' })
      response.end('ok')
    })
    baseURL = `http://127.0.0.1:${await listen(server)}/echo`
    originalFetch = globalThis.fetch
    originalDiscover = llm.discoverModels
    const { apply } = await import('../index.js')
    const settings = { configure() { return () => {} } }
    const ctx = {
      fiber: {},
      inject(deps, callback) {
        if (!deps.every(dep => dep === 'settings' || dep === 'llm')) return
        callback({
          effect(fn) {
            const dispose = fn()
            if (typeof dispose === 'function') cleanups.push(dispose)
            return dispose
          },
          settings,
          llm,
        })
      },
      on(event, listener) {
        const list = handlers.get(event) ?? []
        list.push(listener)
        handlers.set(event, list)
      },
      effect(fn) { cleanups.push(fn()) },
    }
    apply(ctx, {
      headers: { get: () => current.headers },
      userAgents: { get: () => current.userAgents ?? {} },
    })
  })

  after(async () => {
    for (const cleanup of cleanups) cleanup()
    assert.equal(globalThis.fetch, originalFetch)
    assert.equal(llm.discoverModels, originalDiscover)
    await close(server)
  })

  test('pi-ai waterfall receives the provider-specific headers and is live', () => {
    current = { headers: { openai: { 'X-App': 'desktop' }, anthropic: { 'X-App': 'other' } } }
    const listener = handlers.get('llm-pi-ai/request-headers')[0]
    const continueWith = headers => () => headers
    const openaiInput = new Headers({ 'x-other': 'kept' })
    const openai = listener({ provider: 'openai' }, openaiInput, continueWith(openaiInput))
    assert.equal(openai.get('x-app'), 'desktop')
    assert.equal(openai.get('x-other'), 'kept')
    const anthropicInput = new Headers()
    const anthropic = listener({ provider: 'anthropic' }, anthropicInput, continueWith(anthropicInput))
    assert.equal(anthropic.get('x-app'), 'other')
    const absentInput = new Headers({ 'x-app': 'profile' })
    const absent = listener({ provider: 'google' }, absentInput, continueWith(absentInput))
    assert.equal(absent.get('x-app'), 'profile')
  })

  test('stream-scoped headers apply to each named provider and unassociated fetches stay untouched', async () => {
    current = {
      headers: {
        'deepseek-official': { 'X-Official': 'yes' },
        'deepseek-account': { 'X-Account': 'yes' },
        agentrouter: { 'X-Pi-Only': 'yes' },
      },
    }
    const listener = handlers.get('llm/stream')[0]
    const streamFor = (provider) => listener({ provider }, () => (async function* () {
      const response = await fetch(baseURL, { headers: { 'x-base': 'base' } })
      yield await response.text()
    })())

    seen.length = 0
    const values = []
    for await (const value of streamFor('deepseek-official')) values.push(value)
    for await (const value of streamFor('deepseek-account')) values.push(value)
    for await (const value of streamFor('agentrouter')) values.push(value)
    await fetch(baseURL, { headers: { 'x-base': 'outside' } })

    assert.deepEqual(values, ['ok', 'ok', 'ok'])
    assert.equal(seen[0]['x-official'], 'yes')
    assert.equal(seen[0]['x-account'], undefined)
    assert.equal(seen[0]['x-base'], 'base')
    assert.equal(seen[1]['x-account'], 'yes')
    assert.equal(seen[1]['x-official'], undefined)
    assert.equal(seen[2]['x-pi-only'], 'yes')
    assert.equal(seen[3]['x-official'], undefined)
    assert.equal(seen[3]['x-account'], undefined)
    assert.equal(seen[3]['x-pi-only'], undefined)
  })

  test('per-provider User-Agent overrides the SDK header live and malformed values fail safely', async () => {
    current = {
      headers: {},
      userAgents: { agentrouter: 'claude-cli/2.1.185 (external, cli)' },
    }
    const listener = handlers.get('llm/stream')[0]
    const run = async (provider) => {
      for await (const _ of listener({ provider }, () => (async function* () {
        const response = await fetch(baseURL, { headers: { 'user-agent': 'SDK-Agent/1.0', 'x-base': 'yes' } })
        yield await response.text()
      })())) { /* consume */ }
    }
    seen.length = 0
    await run('agentrouter')
    assert.equal(seen[0]['user-agent'], 'claude-cli/2.1.185 (external, cli)')
    assert.equal(seen[0]['x-base'], 'yes')

    await fetch(baseURL, { headers: { 'user-agent': 'outside-agent/1.0' } })
    assert.equal(seen[1]['user-agent'], 'outside-agent/1.0')

    current = { headers: {}, userAgents: { agentrouter: 'next-agent/2.0' } }
    await run('agentrouter')
    assert.equal(seen[2]['user-agent'], 'next-agent/2.0')

    current = { headers: {}, userAgents: { agentrouter: 'bad\nleak-me' } }
    await assert.rejects(() => run('agentrouter'), error => {
      assert.match(error.message, /User-Agent/)
      assert.doesNotMatch(error.message, /leak-me/)
      return true
    })
  })

  test('model discovery receives the same scoped headers and User-Agent override', async () => {
    current = {
      headers: { agentrouter: { 'X-Discovery': 'yes' } },
      userAgents: { agentrouter: 'claude-cli/2.1.185 (external, cli)' },
    }
    seen.length = 0
    const found = await llm.discoverModels('llm-pi-ai', { provider: 'agentrouter' }, new AbortController().signal)
    assert.deepEqual(found, [{ id: 'ok', name: 'ok' }])
    assert.equal(seen[0]['x-discovery'], 'yes')
    assert.equal(seen[0]['user-agent'], 'claude-cli/2.1.185 (external, cli)')
    assert.equal(seen[0]['x-base'], 'discovery')

    current = { headers: {}, userAgents: {} }
    await llm.discoverModels('llm-pi-ai', { provider: 'other' })
    assert.equal(seen[1]['x-discovery'], undefined)
    assert.equal(seen[1]['user-agent'], 'SDK-Discovery-Agent/1.0')

    current = { headers: {}, userAgents: { agentrouter: 'discovery-agent/2.0' } }
    await llm.discoverModels('llm-pi-ai', { provider: 'agentrouter' })
    assert.equal(seen[2]['user-agent'], 'discovery-agent/2.0')

    current = { headers: {}, userAgents: { agentrouter: 'bad\nleak-me' } }
    await assert.rejects(() => llm.discoverModels('llm-pi-ai', { provider: 'agentrouter' }), error => {
      assert.match(error.message, /User-Agent/)
      assert.doesNotMatch(error.message, /leak-me/)
      return true
    })
  })

  test('a live update changes the next request and invalid manual config fails safely', async () => {
    current = { headers: { 'deepseek-official': { 'X-Version': '2' } } }
    const listener = handlers.get('llm/stream')[0]
    const run = async () => {
      for await (const _ of listener({ provider: 'deepseek-official' }, () => (async function* () {
        const response = await fetch(baseURL)
        yield await response.text()
      })())) { /* consume */ }
    }
    seen.length = 0
    await run()
    assert.equal(seen[0]['x-version'], '2')

    current = { headers: { 'deepseek-official': { 'Bad Name': 'secret-value' } } }
    await assert.rejects(run, error => {
      assert.match(error.message, /invalid name/)
      assert.doesNotMatch(error.message, /secret-value/)
      return true
    })
  })
})
