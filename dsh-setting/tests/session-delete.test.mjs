import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { deleteSessionTree, SessionDeleteError } from '../lib/session-delete.js'

const ordinary = id => ({ id, origin: 'user' })
const subagent = (id, parentSession) => ({ id, origin: 'subagent', parentSession })

class FakeRegistry {
  constructor() {
    this.archivedSessionIds = ['root', 'child', 'grand', 'other']
    this.pinnedSessionIds = ['grand', 'other']
    this.workspaceIds = ['w1']
    this.entities = [{
      record: { sessionIds: ['root', 'fork', 'child', 'grand', 'other'] },
      detachSession: async (id) => {
        const index = this.entities[0].record.sessionIds.indexOf(id)
        if (index >= 0) this.entities[0].record.sessionIds.splice(index, 1)
      },
    }]
    this.headers = new Map([['root', ordinary('root')], ['other', ordinary('other')]])
    this.sessionPaths = new Map([['root', 'root']])
    this.setStateCalls = 0
    this.enqueueCalls = 0
  }
  list() { return this.entities }
  requireState() {
    return {
      workspaceIds: this.workspaceIds,
      archivedSessionIds: this.archivedSessionIds,
      pinnedSessionIds: this.pinnedSessionIds,
    }
  }
  async setState(next) {
    this.archivedSessionIds = next.archivedSessionIds
    this.pinnedSessionIds = next.pinnedSessionIds
    this.setStateCalls += 1
  }
  async enqueueOperation(fn) {
    this.enqueueCalls += 1
    return await fn()
  }
}

async function fixture(t, headers) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-setting-delete-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const snapshots = []
  for (const header of headers) {
    const directory = join(root, header.id)
    await mkdir(directory, { recursive: true })
    const path = join(directory, 'session.jsonl')
    await writeFile(path, `${JSON.stringify(header)}\n`)
    snapshots.push({ header, location: { kind: 'jsonl', path } })
  }
  const registry = new FakeRegistry()
  const emitted = []
  const live = new Map()
  const activity = new Map()
  const coldLogMemo = new Map([['root', { id: 'root' }], ['child', { id: 'child' }]])
  const services = {
    sessionPersistence: {
      root,
      list: async () => snapshots,
      stat: async id => snapshots.find(row => row.header.id === id),
      coldLogMemo,
    },
    sessions: {
      list: () => [],
      get: id => live.get(id),
    },
    agents: { get: id => live.get(id) },
    workspaceRegistry: registry,
  }
  const ctx = {
    get: name => services[name],
    waterfall: async (_name, payload, next) => activity.get(payload.sessionId) ?? await next(),
    emit: (...args) => emitted.push(args),
    logger: { warn() {} },
  }
  return { root, snapshots, registry, emitted, live, activity, coldLogMemo, ctx, services }
}

test('deletes a root with actual subagent descendants, keeps forks, and clears workspace references', async (t) => {
  const f = await fixture(t, [
    ordinary('root'),
    subagent('child', 'root'),
    subagent('grand', 'child'),
    { id: 'fork', origin: 'fork', parentSession: 'root' },
    ordinary('other'),
  ])
  const deleted = await deleteSessionTree(f.ctx, 'root')
  assert.deepEqual(deleted, ['grand', 'child', 'root'])
  for (const id of deleted) {
    await assert.rejects(readFile(join(f.root, id, 'session.jsonl')), /ENOENT/)
  }
  assert.match(await readFile(join(f.root, 'fork', 'session.jsonl'), 'utf8'), /"fork"/)
  assert.match(await readFile(join(f.root, 'other', 'session.jsonl'), 'utf8'), /"other"/)
  assert.deepEqual(f.registry.entities[0].record.sessionIds, ['fork', 'other'])
  assert.deepEqual(f.registry.archivedSessionIds, ['other'])
  assert.deepEqual(f.registry.pinnedSessionIds, ['other'])
  assert.equal(f.registry.enqueueCalls, 1)
  assert.equal(f.registry.headers.has('root'), false)
  assert.equal(f.registry.sessionPaths.has('root'), false)
  assert.equal(f.coldLogMemo.has('root'), false)
  assert.deepEqual(f.emitted.map(call => call[1]), ['grand', 'child', 'root'])
})

test('reports unknown ids as not-found and refuses subagent roots', async (t) => {
  const f = await fixture(t, [ordinary('root'), subagent('child', 'root')])
  await assert.rejects(deleteSessionTree(f.ctx, 'missing'), error => {
    assert.ok(error instanceof SessionDeleteError)
    assert.equal(error.code, 'not-found')
    return true
  })
  await assert.rejects(deleteSessionTree(f.ctx, 'child'), error => {
    assert.ok(error instanceof SessionDeleteError)
    assert.equal(error.code, 'busy')
    return true
  })
  assert.equal(f.emitted.length, 0)
  assert.match(await readFile(join(f.root, 'child', 'session.jsonl'), 'utf8'), /"child"/)
})

test('refuses a tree containing a loaded session or reported activity and changes nothing', async (t) => {
  const f = await fixture(t, [ordinary('root'), subagent('child', 'root'), ordinary('other')])
  f.live.set('child', { id: 'child' })
  await assert.rejects(deleteSessionTree(f.ctx, 'root'), error => error.code === 'busy')
  assert.match(await readFile(join(f.root, 'root', 'session.jsonl'), 'utf8'), /"root"/)
  assert.match(await readFile(join(f.root, 'child', 'session.jsonl'), 'utf8'), /"child"/)
  assert.equal(f.registry.entities[0].record.sessionIds.includes('root'), true)

  f.live.clear()
  f.activity.set('root', [{}])
  await assert.rejects(deleteSessionTree(f.ctx, 'root'), error => error.code === 'busy')
  assert.match(await readFile(join(f.root, 'root', 'session.jsonl'), 'utf8'), /"root"/)
  assert.equal(f.registry.entities[0].record.sessionIds.includes('root'), true)
})

test('refuses malformed ids before touching storage', async (t) => {
  const f = await fixture(t, [ordinary('root')])
  for (const id of ['', null, 'x'.repeat(513)]) {
    await assert.rejects(deleteSessionTree(f.ctx, id), error => error.code === 'invalid')
  }
  assert.match(await readFile(join(f.root, 'root', 'session.jsonl'), 'utf8'), /"root"/)
})

test('releases an idle loaded agent through the matching ownership disposer and deletes its session', async (t) => {
  const f = await fixture(t, [ordinary('root'), ordinary('other')])
  const other = { id: 'other', status: 'idle' }
  const rootSession = { header: ordinary('root') }
  const rootAgent = { id: 'root', status: 'idle', session: rootSession }
  const sessions = new Map([['root', rootSession], ['other', other]])
  const agents = new Map([['other', other], ['root', rootAgent]])
  const calls = []
  const disposers = new Set([
    async () => { calls.push('other'); agents.delete('other'); sessions.delete('other') },
    async () => { calls.push('root'); agents.delete('root'); sessions.delete('root') },
  ])
  f.services.sessions.get = id => sessions.get(id)
  f.services.agents.get = id => agents.get(id)
  f.services.agents.list = () => [...agents.values()]
  f.services.agentLoop = { ownership: { liveAgents: disposers } }

  assert.deepEqual(await deleteSessionTree(f.ctx, 'root'), ['root'])
  assert.deepEqual(calls, ['root'])
  assert.equal(sessions.has('root'), false)
  assert.equal(agents.has('root'), false)
  assert.equal(agents.has('other'), true)
  await assert.rejects(readFile(join(f.root, 'root', 'session.jsonl')), /ENOENT/)
  assert.deepEqual(f.emitted.map(call => call[1]), ['root'])
  assert.deepEqual(f.registry.entities[0].record.sessionIds, ['fork', 'child', 'grand', 'other'])
})

test('refuses a running agent or a loaded agent without a provable owned teardown', async (t) => {
  const f = await fixture(t, [ordinary('root')])
  const session = { header: ordinary('root') }
  const agent = { id: 'root', status: 'running', session }
  let disposed = false
  f.services.sessions.get = id => id === 'root' ? session : undefined
  f.services.agents.get = id => id === 'root' ? agent : undefined
  f.services.agents.list = () => [agent]
  f.services.agentLoop = { ownership: { liveAgents: new Set([async () => { disposed = true }]) } }

  await assert.rejects(deleteSessionTree(f.ctx, 'root'), error => error.code === 'busy')
  assert.equal(disposed, false)
  assert.match(await readFile(join(f.root, 'root', 'session.jsonl'), 'utf8'), /"root"/)

  agent.status = 'idle'
  f.services.agentLoop.ownership.liveAgents = new Set()
  await assert.rejects(deleteSessionTree(f.ctx, 'root'), error => error.code === 'busy')
  assert.equal(disposed, false)
  assert.match(await readFile(join(f.root, 'root', 'session.jsonl'), 'utf8'), /"root"/)

  // A mismatched ownership list must not let an unrelated disposer be called.
  const unrelated = async () => { disposed = true }
  const second = { id: 'unrelated', status: 'idle' }
  f.services.agents.list = () => [agent, second]
  f.services.agentLoop.ownership.liveAgents = new Set([unrelated])
  await assert.rejects(deleteSessionTree(f.ctx, 'root'), error => error.code === 'busy')
  assert.equal(disposed, false)
  assert.match(await readFile(join(f.root, 'root', 'session.jsonl'), 'utf8'), /"root"/)
})
