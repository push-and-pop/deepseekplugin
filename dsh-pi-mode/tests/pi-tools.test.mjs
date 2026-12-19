import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_ALLOWED_TOOLS,
  PiToolView,
  apply,
  inject,
  name,
  resolveAllowedTools,
} from '../presets/pi/pi-tools-allowlist.mjs'

const CORE_TOOLS = ['read', 'read_image', 'write', 'edit', 'bash', 'pwsh', 'grep', 'glob', 'skill']
const COLLABORATION_TOOLS = [
  'subagent', 'subagent_strong', 'subagent_fork', 'send_message', 'list_agents', 'wait_agent',
  'workflow', 'get_goal', 'create_goal', 'update_goal', 'todo_write', 'ask_user_question',
  'job_output', 'job_list', 'job_kill',
]
// Tools registered globally by other desktop bundles and intentionally excluded.
const GLOBAL_EXTRAS = [
  'codex_image_generate', 'codex_subscription_preferences', 'cua_run_code', 'load_workspace_dependencies',
]

const definition = toolName => ({ name: toolName, execute() {} })

/** A live root view whose contents can change while PiToolView includes it. */
function liveRoots(toolNames) {
  const definitions = new Map(toolNames.map(toolName => [toolName, definition(toolName)]))
  const calls = { get: [], getAllScopes: [] }
  const roots = {
    get(toolName, scope) {
      calls.get.push({ toolName, scope })
      return definitions.get(toolName)
    },
    getAll(scope) {
      calls.getAllScopes.push(scope)
      return [...definitions.values()]
    },
  }
  return {
    roots,
    definitions,
    calls,
    add(toolName) { definitions.set(toolName, definition(toolName)) },
    remove(toolName) { definitions.delete(toolName) },
  }
}

test('plugin identity and default allowlist cover core tools and mounted collaboration tools', () => {
  assert.equal(name, 'pi-tools')
  assert.deepEqual(inject, ['tools'])
  for (const toolName of [...CORE_TOOLS, ...COLLABORATION_TOOLS, 'exit_plan_mode']) {
    assert.ok(DEFAULT_ALLOWED_TOOLS.includes(toolName), `default allowlist contains ${toolName}`)
  }
  assert.equal(DEFAULT_ALLOWED_TOOLS.length, 25)
  for (const toolName of [...GLOBAL_EXTRAS, 'interrupt_agent', 'run_code']) {
    assert.equal(DEFAULT_ALLOWED_TOOLS.includes(toolName), false, `default allowlist excludes ${toolName}`)
  }
})

test('config validation normalizes and rejects bad allowlists', () => {
  assert.deepEqual(resolveAllowedTools(undefined), DEFAULT_ALLOWED_TOOLS)
  assert.notEqual(resolveAllowedTools(undefined), DEFAULT_ALLOWED_TOOLS, 'default returns a fresh array')
  assert.deepEqual(resolveAllowedTools({}), DEFAULT_ALLOWED_TOOLS)
  assert.deepEqual(resolveAllowedTools({ allowedTools: ['read', ' read ', 'edit', 'read'] }), ['read', 'edit'])
  assert.deepEqual(resolveAllowedTools({ allowedTools: ['read'] }, ['edit']), ['read'])
  assert.deepEqual(resolveAllowedTools({}, ['edit', 'read']), ['edit', 'read'])
  for (const bad of [[], 'read', [''], ['read', '   '], [42]]) {
    assert.throws(() => resolveAllowedTools({ allowedTools: bad }), /non-empty array of tool names/)
  }
})

test('the view forwards only allowlisted definitions from the live root, by identity', () => {
  const host = liveRoots([
    ...CORE_TOOLS,
    ...COLLABORATION_TOOLS,
    'run_code',
    ...GLOBAL_EXTRAS,
  ])
  const view = new PiToolView(DEFAULT_ALLOWED_TOOLS)
  const scope = { label: 'agent-scope' }
  const dispose = view.include(host.roots)
  assert.equal(typeof dispose, 'function')

  const visible = view.getAll(scope)
  assert.deepEqual(visible.map(item => item.name), [...CORE_TOOLS, ...COLLABORATION_TOOLS])
  for (const item of visible) {
    assert.equal(item, host.definitions.get(item.name), `${item.name} keeps the root's exact definition`)
  }
  assert.deepEqual(host.calls.getAllScopes, [scope], 'getAll asks the live root with the caller scope')

  assert.equal(view.get('read', scope), host.definitions.get('read'))
  assert.equal(view.get('exit_plan_mode', scope), undefined, 'allowed but currently absent roots stay hidden')
  assert.equal(view.get('cua_run_code', scope), undefined)
  assert.equal(view.get('run_code', scope), undefined)
  assert.deepEqual(
    host.calls.get.map(call => call.toolName),
    ['read', 'exit_plan_mode'],
    'only allowlisted lookups reach the root; hidden names never do',
  )
})

test('allowed names follow host disclosure and withdrawal without exposing future tools', () => {
  const host = liveRoots(['read', 'future_global'])
  const view = new PiToolView(DEFAULT_ALLOWED_TOOLS)
  view.include(host.roots)
  const scope = {}
  assert.deepEqual(view.getAll(scope).map(item => item.name), ['read'])

  host.add('exit_plan_mode')
  assert.deepEqual(view.getAll(scope).map(item => item.name), ['read', 'exit_plan_mode'])
  assert.equal(view.get('exit_plan_mode', scope), host.definitions.get('exit_plan_mode'))

  host.remove('exit_plan_mode')
  assert.deepEqual(view.getAll(scope).map(item => item.name), ['read'])
  assert.equal(view.get('exit_plan_mode', scope), undefined)

  host.add('another_future_tool')
  assert.deepEqual(view.getAll(scope).map(item => item.name), ['read'])
})

test('a custom allowlist narrows the view and accepts an iterable', () => {
  const host = liveRoots([...CORE_TOOLS, ...COLLABORATION_TOOLS, ...GLOBAL_EXTRAS])
  const fromArray = new PiToolView(['read', 'subagent', 'read'])
  fromArray.include(host.roots)
  assert.deepEqual(fromArray.getAll({}).map(item => item.name), ['read', 'subagent'])
  assert.equal(fromArray.get('edit', {}), undefined)
  assert.equal(fromArray.get('cua_run_code', {}), undefined)

  const fromSet = new PiToolView(new Set(['edit', 'todo_write']))
  fromSet.include(host.roots)
  assert.deepEqual(fromSet.getAll({}).map(item => item.name), ['edit', 'todo_write'])
})

test('the view owns no tools, includes one root at a time, and safely detaches', () => {
  const host = liveRoots([...CORE_TOOLS, ...COLLABORATION_TOOLS])
  const view = new PiToolView(DEFAULT_ALLOWED_TOOLS)
  assert.throws(() => view.register(), /Pi tool view has no tools of its own/)
  assert.deepEqual(view.getAll({}), [])
  assert.equal(view.get('read', {}), undefined)

  const dispose = view.include(host.roots)
  assert.throws(() => view.include(host.roots), /includes one root/)

  dispose()
  assert.deepEqual(view.getAll({}), [])
  assert.equal(view.get('read', {}), undefined)
  assert.deepEqual(host.calls.get, [], 'a detached view stops consulting the old root')
  dispose()
  // Re-inclusion is allowed after cleanup. The helper above returns the disposer.
  const second = view.include(host.roots)
  assert.equal(typeof second, 'function')
  assert.equal(view.get('read', {}), host.definitions.get('read'))
  second()
})

test('apply selects one filtered PiToolView as the generation tools host', () => {
  const selected = []
  const ctx = { tools: { setHosts(host) { selected.push(host) } } }
  apply(ctx, { allowedTools: ['read', 'subagent', 'todo_write', 'read'] })

  assert.equal(selected.length, 1)
  const view = selected[0]
  assert.ok(view instanceof PiToolView)
  assert.deepEqual([...view.allowed], ['read', 'subagent', 'todo_write'])

  const host = liveRoots(['read', 'subagent', 'todo_write', 'edit', 'cua_run_code', 'future_global'])
  view.include(host.roots)
  const scope = {}
  assert.deepEqual(view.getAll(scope).map(item => item.name), ['read', 'subagent', 'todo_write'])
  assert.equal(view.get('edit', scope), undefined)
  assert.equal(view.get('cua_run_code', scope), undefined)
  assert.equal(view.get('future_global', scope), undefined)
})
