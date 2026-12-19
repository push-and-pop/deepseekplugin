/** Permanent deletion of cold Session trees, backed by the existing persistence and workspace services. */
import { randomBytes } from 'node:crypto'
import { lstat, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { readJsonBody, sendJson } from './http.js'

export class SessionDeleteError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'SessionDeleteError'
    this.code = code
  }
}

const busy = () => new SessionDeleteError('busy', 'The session is currently loaded or running. Switch away from it and restart DSH before deleting it.')

/**
 * Read the teardown capability of one loaded Agent. The rc.3 session
 * controller discards the AgentHandle it receives, leaving the AgentLoop's
 * ownership registry as the only remaining owner of that handle. Both the
 * registry and the loop's Set are insertion-ordered for successful creations,
 * so identical object identity and equal lengths let us pair them safely.
 * Anything unexpected is treated as unowned and the delete is refused.
 */
function ownedAgentDisposer(ctx, agent) {
  const live = ctx.get('agentLoop')?.ownership?.liveAgents
  const agents = ctx.get('agents')
  if (live === null || live === undefined || typeof live[Symbol.iterator] !== 'function') return undefined
  if (typeof agents?.list !== 'function') return undefined
  const registered = agents.list()
  const disposers = [...live]
  if (!Array.isArray(registered) || registered.length !== disposers.length) return undefined
  if (registered.some((candidate, index) => candidate === agent && index !== registered.indexOf(agent))) return undefined
  const index = registered.indexOf(agent)
  return index < 0 || typeof disposers[index] !== 'function' ? undefined : disposers[index]
}

/** Compute the root and its actual subagent descendants, rejecting ambiguous trees. */
function deletionTree(stored, rootId) {
  const live = stored.liveSessions.map(session => session.header)
  const headers = [...stored.snapshots.map(row => row.header), ...live]
  const known = new Map()
  const conflicting = new Set()
  const children = new Map()
  for (const header of headers) {
    const previous = known.get(header.id)
    if (previous !== undefined && (previous.origin !== header.origin || previous.parentSession !== header.parentSession)) {
      conflicting.add(header.id)
    }
    known.set(header.id, header)
    if (header.origin !== 'subagent' || header.parentSession === undefined) continue
    const siblings = children.get(header.parentSession) ?? new Set()
    siblings.add(header.id)
    children.set(header.parentSession, siblings)
  }
  const root = known.get(rootId)
  if (root === undefined) throw new SessionDeleteError('not-found', 'The session no longer exists.')
  if (root.origin === 'subagent') throw busy()
  const visiting = new Set()
  const visited = new Set()
  const ordered = []
  const visit = (id) => {
    if (visiting.has(id) || conflicting.has(id)) throw busy()
    if (visited.has(id)) return
    visiting.add(id)
    for (const child of children.get(id) ?? []) visit(child)
    visiting.delete(id)
    visited.add(id)
    ordered.push(id)
  }
  visit(rootId)
  return ordered
}

async function cleanupWorkspaceReferences(ctx, ids) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return
  const idSet = new Set(ids)
  const run = async () => {
    const entities = typeof registry.list === 'function' ? registry.list() : []
    for (const entity of entities) {
      const rawIds = Array.isArray(entity.record?.sessionIds) ? entity.record.sessionIds : []
      for (const id of ids) {
        if (rawIds.includes(id)) await entity.detachSession(id)
      }
    }
    const state = typeof registry.requireState === 'function' ? registry.requireState() : registry.state
    if (state !== undefined && typeof registry.setState === 'function') {
      const archivedSessionIds = (state.archivedSessionIds ?? []).filter(id => !idSet.has(id))
      const pinnedSessionIds = (state.pinnedSessionIds ?? []).filter(id => !idSet.has(id))
      if (archivedSessionIds.length !== (state.archivedSessionIds ?? []).length
        || pinnedSessionIds.length !== (state.pinnedSessionIds ?? []).length) {
        await registry.setState({ ...state, archivedSessionIds, pinnedSessionIds })
      }
    }
    for (const field of ['headers', 'sessionPaths', 'missingSessionPaths', 'invalidSessionPaths']) {
      const cache = registry[field]
      if (cache instanceof Map) for (const id of ids) cache.delete(id)
    }
  }
  if (typeof registry.enqueueOperation === 'function') await registry.enqueueOperation(run)
  else await run()
}

/**
 * Permanently delete one Session tree. Loaded but idle Agents owned by the
 * current AgentLoop are released through their actual teardown capability
 * first; anything active or not demonstrably owned is refused. Files are then
 * renamed aside so a failed preparation can be rolled back; after that
 * workspace references are cleared and `api-session/removed` updates clients.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {string} rootId - ordinary Session selected by the user.
 * @returns {Promise<string[]>} deleted ids in child-first order.
 */
export async function deleteSessionTree(ctx, rootId) {
  if (typeof rootId !== 'string' || rootId.length === 0 || rootId.length > 512) {
    throw new SessionDeleteError('invalid', 'Invalid session identity.')
  }
  const persistence = ctx.get('sessionPersistence')
  const sessions = ctx.get('sessions')
  const agents = ctx.get('agents')
  if (persistence === undefined || sessions === undefined) {
    throw new SessionDeleteError('failed', 'Session storage is unavailable.')
  }
  const snapshots = await persistence.list()
  const liveSessions = sessions.list()
  const ids = deletionTree({ snapshots, liveSessions }, rootId)
  const live = []
  for (const id of ids) {
    const activity = await ctx.waterfall('workspace/session-activity', { sessionId: id }, () => Promise.resolve([]))
    if (activity.length > 0) throw busy()
    const agent = agents?.get?.(id)
    const session = sessions.get(id)
    if (agent === undefined) {
      if (session !== undefined) throw busy()
      continue
    }
    if (agent.status !== 'idle' || (session !== undefined && session !== agent.session)) throw busy()
    const dispose = ownedAgentDisposer(ctx, agent)
    if (dispose === undefined) throw busy()
    live.push({ id, dispose })
  }
  const byId = new Map(snapshots.map(row => [row.header.id, row]))
  const plans = []
  const persistenceRoot = typeof persistence.root === 'string' ? resolve(persistence.root) : undefined
  const rootPrefix = persistenceRoot === undefined ? undefined : (persistenceRoot.endsWith(sep) ? persistenceRoot : persistenceRoot + sep)
  const seenDirectories = new Set()
  for (const id of ids) {
    const sourcePath = byId.get(id)?.location?.path
    if (typeof sourcePath !== 'string') {
      throw new SessionDeleteError('failed', 'The session is still being materialized; try again shortly.')
    }
    const directory = resolve(dirname(sourcePath))
    if (persistenceRoot !== undefined && directory !== persistenceRoot && !directory.startsWith(rootPrefix)) {
      throw new SessionDeleteError('failed', 'Refusing to delete a session outside the persistence root.')
    }
    if (seenDirectories.has(directory)) throw new SessionDeleteError('failed', 'Two session ids resolve to the same storage directory.')
    seenDirectories.add(directory)
    const info = await lstat(directory)
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new SessionDeleteError('failed', 'Refusing to delete a linked or non-directory session path.')
    }
    plans.push({ id, directory })
  }

  // Release idle loaded Agents before touching their files. The disposer is
  // the same function returned in the AgentLoop's AgentHandle; it stops and
  // drains the loop, unwinds the Agent scope, closes Session data, and removes
  // the Agent and Session from their registries. This runtime's public
  // session controller does not retain the handles, so there is no other way
  // to make a session that DSH restored on startup deletable.
  for (const entry of live) {
    let failure
    try {
      await entry.dispose()
    } catch (error) {
      failure = error
      ctx.logger?.warn?.('dsh-setting: could not release an idle session agent', error)
    }
    if (agents.get(entry.id) !== undefined || sessions.get(entry.id) !== undefined) {
      throw new SessionDeleteError('failed', 'Could not release the loaded session for deletion.', failure === undefined ? undefined : { cause: failure })
    }
  }
  for (const id of ids) {
    if (agents?.get?.(id) !== undefined || sessions.get(id) !== undefined) throw busy()
  }

  const staged = []
  try {
    for (const plan of plans) {
      const target = join(dirname(plan.directory), `.dsh-setting-deleted-${randomBytes(16).toString('hex')}`)
      await rename(plan.directory, target)
      staged.push({ id: plan.id, directory: plan.directory, target })
    }
  } catch (error) {
    for (const entry of staged.reverse()) {
      try { await rename(entry.target, entry.directory) }
      catch (rollbackError) { ctx.logger?.warn?.('dsh-setting: could not roll back a session delete', rollbackError) }
    }
    throw new SessionDeleteError('failed', 'Could not take ownership of the session files.', { cause: error })
  }

  try {
    await cleanupWorkspaceReferences(ctx, ids)
  } catch (error) {
    ctx.logger?.warn?.('dsh-setting: session files were deleted but workspace references could not be cleaned', error)
  }
  for (const id of ids) {
    try { persistence.coldLogMemo?.delete?.(id) }
    catch { /* optional backend cache */ }
  }
  for (const id of ids) {
    try { ctx.emit('api-session/removed', id) }
    catch (error) { ctx.logger?.warn?.('dsh-setting: could not announce a deleted session', error) }
  }
  for (const entry of staged) {
    try { await rm(entry.target, { recursive: true, force: true }) }
    catch (error) { ctx.logger?.warn?.('dsh-setting: a deleted session artifact could not be removed', error) }
  }
  return ids
}

/**
 * Register the owner-authenticated deletion route on the web carrier.
 * @param {import('@deepseek-ai/cordis').Context} scope - context with webServer.
 */
export function installSessionDeletion(scope) {
  scope.effect(() => scope.webServer.register({
    kind: 'exact',
    path: '/dsh-setting/sessions/delete',
    auth: 'required',
    async handler(req, res, peer) {
      if (peer?.principal.kind !== 'owner') {
        sendJson(res, 403, { ok: false, code: 'forbidden', message: 'Only an owner can delete sessions.' })
        return
      }
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST')
        sendJson(res, 405, { ok: false, code: 'method-not-allowed', message: 'Use POST.' })
        return
      }
      const body = await readJsonBody(req)
      if (body === undefined || typeof body.sessionId !== 'string') {
        sendJson(res, 400, { ok: false, code: 'invalid', message: 'A sessionId is required.' })
        return
      }
      try {
        const deleted = await deleteSessionTree(scope, body.sessionId)
        sendJson(res, 200, { ok: true, deleted })
      } catch (error) {
        if (error instanceof SessionDeleteError) {
          const status = error.code === 'not-found' ? 404 : error.code === 'busy' ? 409 : error.code === 'invalid' ? 400 : 500
          sendJson(res, status, { ok: false, code: error.code, message: error.message })
        } else {
          scope.logger?.warn?.('dsh-setting: session deletion failed', error)
          sendJson(res, 500, { ok: false, code: 'failed', message: error instanceof Error ? error.message : String(error) })
        }
      }
    },
  }), 'dsh-setting: session deletion route')
}
