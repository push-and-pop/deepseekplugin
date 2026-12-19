/** Pure helpers for validating and attaching per-provider custom HTTP headers. */

/** RFC 9110 token characters accepted in an HTTP field name. */
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/

/** Field values stay single-line and byte-representable for Fetch. */
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/

/**
 * Transport fields owned by Fetch and the harness's model attribution. They
 * cannot be supplied as user headers: Fetch refuses or rewrites them, and
 * overriding `User-Agent` has its own dedicated per-provider field.
 */
export const RESERVED_HEADER_NAMES = Object.freeze([
  'connection',
  'content-length',
  'host',
  'keep-alive',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
])

const RESERVED = new Set(RESERVED_HEADER_NAMES)

/**
 * Canonical comparison key for HTTP field names.
 * @param {unknown} name - raw field name.
 * @returns {string} lowercase name, or an empty string when not a string.
 */
export function headerNameKey(name) {
  return typeof name === 'string' ? name.trim().toLowerCase() : ''
}

/**
 * Whether a field name is reserved for Fetch transport or harness attribution.
 * @param {unknown} name - field name in any case.
 * @returns {boolean} true when the name is reserved.
 */
export function isReservedHeaderName(name) {
  return RESERVED.has(headerNameKey(name))
}

/**
 * Frontend-safe validation of a new or edited header.
 * @param {unknown} rawName - field name before trimming.
 * @param {unknown} rawValue - single-line field value before trimming.
 * @returns {'nameRequired' | 'nameInvalid' | 'nameReserved' | 'valueInvalid' | undefined} error code.
 */
export function validateHeader(rawName, rawValue) {
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  if (name.length === 0) return 'nameRequired'
  if (!HEADER_NAME.test(name)) return 'nameInvalid'
  if (RESERVED.has(name.toLowerCase())) return 'nameReserved'
  const value = typeof rawValue === 'string' ? rawValue.trim() : undefined
  if (value === undefined || !HEADER_VALUE.test(value)) return 'valueInvalid'
  return undefined
}

/**
 * Turn one provider's configured header map into safe name/value pairs for an
 * outgoing request. Reserved transport fields are ignored; malformed manual
 * configuration throws an error whose message never includes a header value.
 * @param {unknown} mapping - provider header map from plugin Config.
 * @returns {[string, string][]} validated, trimmed header entries.
 */
export function headerEntriesFor(mapping) {
  if (mapping === undefined) return []
  if (mapping === null || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw new Error('dsh-setting: a provider custom-header map must be an object')
  }
  const entries = []
  for (const [rawName, rawValue] of Object.entries(mapping)) {
    if (typeof rawValue !== 'string') {
      throw new Error('dsh-setting: a configured custom header value must be a string')
    }
    const name = rawName.trim()
    const problem = validateHeader(name, rawValue)
    if (problem === 'nameReserved') continue
    if (problem === 'nameRequired' || problem === 'nameInvalid') {
      throw new Error('dsh-setting: a configured custom header has an invalid name')
    }
    if (problem !== undefined) {
      throw new Error(`dsh-setting: configured custom header "${name}" has an invalid value`)
    }
    entries.push([name, rawValue.trim()])
  }
  return entries
}

/**
 * Normalize one provider's configured User-Agent override. Empty means "use
 * the app default"; a malformed value fails with a diagnostic that never
 * echoes the value itself.
 * @param {unknown} value - raw value from the volatile plugin config.
 * @returns {string | undefined} trimmed valid value, or undefined for the app default.
 */
export function userAgentValue(value) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') {
    throw new Error('dsh-setting: a configured User-Agent must be a string')
  }
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  if (!HEADER_VALUE.test(trimmed)) {
    throw new Error('dsh-setting: a configured User-Agent has an invalid value')
  }
  return trimmed
}

/**
 * Attach validated entries to a request-owned Headers instance. Later entries
 * replace earlier ones case-insensitively, matching Fetch header semantics.
 * @param {Headers} headers - fresh request header copy.
 * @param {readonly [string, string][]} entries - validated name/value pairs.
 * @returns {Headers} the same instance, for chaining.
 */
export function applyHeaderEntries(headers, entries) {
  for (const [name, value] of entries) headers.set(name, value)
  return headers
}

/**
 * Iterate a model stream inside an AsyncLocalStorage context so every fetch
 * performed while producing the next chunk sees the same immutable header
 * snapshot. The context ends as soon as a fetch or chunk await settles.
 * @template T
 * @param {AsyncIterable<T>} stream - the provider's model stream.
 * @param {{ headers: readonly [string, string][], userAgent?: string }} store - request-local header and User-Agent snapshot.
 * @param {import('node:async_hooks').AsyncLocalStorage<{ headers: readonly [string, string][], userAgent?: string }>} storage - request context.
 * @returns {AsyncIterable<T>} a context-bound iterator.
 */
export function bindStreamContext(stream, store, storage) {
  const iterator = stream[Symbol.asyncIterator]()
  return {
    [Symbol.asyncIterator]() { return this },
    next() { return storage.run(store, () => iterator.next()) },
    return(value) {
      if (typeof iterator.return !== 'function') return Promise.resolve({ value, done: true })
      return storage.run(store, () => iterator.return(value))
    },
    throw(error) {
      if (typeof iterator.throw !== 'function') return Promise.reject(error)
      return storage.run(store, () => iterator.throw(error))
    },
  }
}

/**
 * Wrap the LLM runtime's model-discovery entry so its fetch calls run inside
 * the same request-local override context as model streams. The wrapper is
 * installed on the service instance (Remote discovery calls `this.discoverModels`)
 * and disables itself on disposal even if another wrapper was layered above it.
 * @param {{ discoverModels: Function }} llm - live LLM runtime service.
 * @param {import('node:async_hooks').AsyncLocalStorage<{ headers: readonly [string, string][], userAgent?: string }>} storage - active request context.
 * @param {(provider: unknown) => { headers: readonly [string, string][], userAgent?: string } | undefined} storeForProvider - builds the immutable override store for a route.
 * @returns {() => void} idempotent restore function.
 */
export function installDiscoveryInterceptor(llm, storage, storeForProvider) {
  const original = llm.discoverModels
  if (typeof original !== 'function') return () => {}
  let active = true
  const wrapped = async function dshSettingDiscoverModels(settingsNs, request, signal) {
    const store = active ? storeForProvider(request?.provider) : undefined
    if (store === undefined) return Reflect.apply(original, this, [settingsNs, request, signal])
    return storage.run(store, () => Reflect.apply(original, this, [settingsNs, request, signal]))
  }
  llm.discoverModels = wrapped
  return () => {
    active = false
    if (llm.discoverModels === wrapped) llm.discoverModels = original
  }
}

/**
 * Install a global fetch wrapper that adds the active model call's custom
 * headers and, when configured, replaces the SDK's User-Agent after the
 * adapter's attribution step. Calls outside a context-bound model stream are
 * handed to the original fetch untouched. The wrapper disables itself on
 * restore even when another wrapper was layered above it.
 * @param {import('node:async_hooks').AsyncLocalStorage<{ headers: readonly [string, string][], userAgent?: string }>} storage - active model-call context.
 * @returns {() => void} idempotent restore function.
 */
export function installFetchInterceptor(storage) {
  const original = globalThis.fetch
  if (typeof original !== 'function' || typeof globalThis.Headers !== 'function') {
    return () => {}
  }
  let active = true
  const wrapped = function dshSettingFetch(input, init) {
    const store = active ? storage.getStore() : undefined
    if (store === undefined) {
      return Reflect.apply(original, globalThis, [input, init])
    }
    const entries = Array.isArray(store.headers) ? store.headers : []
    const userAgent = typeof store.userAgent === 'string' && store.userAgent.length > 0 ? store.userAgent : undefined
    if (entries.length === 0 && userAgent === undefined) {
      return Reflect.apply(original, globalThis, [input, init])
    }
    const apply = (headers) => {
      applyHeaderEntries(headers, entries)
      if (userAgent !== undefined) headers.set('user-agent', userAgent)
    }
    const RequestCtor = globalThis.Request
    if (typeof RequestCtor === 'function' && input instanceof RequestCtor) {
      const headers = new Headers(init?.headers ?? input.headers)
      apply(headers)
      return Reflect.apply(original, globalThis, [input, { ...init, headers }])
    }
    const headers = new Headers(init?.headers)
    apply(headers)
    return Reflect.apply(original, globalThis, [input, { ...init, headers }])
  }
  globalThis.fetch = wrapped
  return () => {
    active = false
    if (globalThis.fetch === wrapped) globalThis.fetch = original
  }
}
