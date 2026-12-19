/** Host half of dsh-setting: scoped request headers and User-Agent overrides for model providers. */
import { AsyncLocalStorage } from 'node:async_hooks'
import Schema from '@deepseek-ai/schemastery'
import {
  applyHeaderEntries,
  bindStreamContext,
  headerEntriesFor,
  installDiscoveryInterceptor,
  installFetchInterceptor,
  userAgentValue,
} from './lib/headers.js'
import { installRemoteAccess } from './lib/remote-access.js'
import { installSessionDeletion } from './lib/session-delete.js'

export const name = 'dsh-setting'

/**
 * Headers are stored here for the official DeepSeek routes. User-Agent values
 * are stored here for every provider: the current pi-ai profile schema has no
 * native User-Agent field, so the Models-page companion keeps both settings in
 * configuration this plugin can read at request time.
 */
export const Config = Schema.object({
  headers: Schema.dict(Schema.dict(Schema.string())).default({}).volatile(),
  userAgents: Schema.dict(Schema.string()).default({}).volatile(),
})

/**
 * Mount the request-header behavior and the optional settings-page policy.
 * @param {import('@deepseek-ai/cordis').Context} ctx - host plugin context.
 * @param {{ headers: { get(): Record<string, Record<string, string>> | undefined }, userAgents: { get(): Record<string, string> | undefined } }} config - resolved volatile config.
 */
export function apply(ctx, config) {
  /** Read a live volatile config field; a plain test value is accepted too. */
  const liveValue = (field) => {
    const ref = config[field]
    return ref !== null && typeof ref === 'object' && typeof ref.get === 'function' ? ref.get() : ref
  }

  /** Read one provider's current custom headers from the live plugin config. */
  const entriesFor = (provider) => {
    const all = liveValue('headers') ?? {}
    return headerEntriesFor(all[provider])
  }

  /** Read one provider's current User-Agent override from the live plugin config. */
  const userAgentFor = (provider) => {
    const all = liveValue('userAgents') ?? {}
    return userAgentValue(all[provider])
  }

  const storage = new AsyncLocalStorage()
  /** Build the immutable override snapshot for one provider, when it has any. */
  const storeForProvider = (provider) => {
    if (typeof provider !== 'string' || provider.length === 0) return undefined
    const entries = entriesFor(provider)
    const userAgent = userAgentFor(provider)
    if (entries.length === 0 && userAgent === undefined) return undefined
    return Object.freeze({
      headers: Object.freeze(entries),
      ...userAgent === undefined ? {} : { userAgent },
    })
  }

  // The Models-page companion owns this plugin's UI; no generated settings
  // page should be mounted for the storage fields it edits. The discovery
  // interceptor waits for the LLM runtime and is restored with this plugin.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['settings'], (child) => {
      child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
    })
    ctx.inject(['llm'], (child) => {
      child.effect(
        () => installDiscoveryInterceptor(child.llm, storage, storeForProvider),
        'dsh-setting: model discovery request overrides',
      )
    })
    ctx.inject(['webServer'], (child) => {
      installSessionDeletion(child)
    })
    ctx.inject(['webServer', 'webApp', 'connection'], (child) => {
      installRemoteAccess(child)
    })
  }

  // Native, request-owned hook for every pi-ai route (catalog, custom, and
  // per-provider rows). Custom headers set here are applied before the
  // adapter's attribution step; User-Agent is deliberately handled below,
  // after that step, so a per-provider override can take effect.
  ctx.on('llm-pi-ai/request-headers', (request, headers, next) => {
    const entries = entriesFor(request.provider)
    if (entries.length > 0) applyHeaderEntries(headers, entries)
    return next()
  })

  // Bind every provider's model stream to the provider's current request
  // snapshot. The fetch wrapper applies the snapshot to the actual outgoing
  // request: central headers work for adapters without their own hook and a
  // User-Agent override lands after pi-ai has applied its attribution header.
  ctx.on('llm/stream', (options, next) => {
    const store = storeForProvider(options?.provider)
    if (store === undefined) return next()
    return bindStreamContext(next(), store, storage)
  })
  ctx.effect(() => installFetchInterceptor(storage), 'dsh-setting: scoped fetch request overrides')
}
