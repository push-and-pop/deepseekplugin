import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  CAPABILITY_SECTION_NAMES,
  PERSONA_SECTION_NAMES,
  WORKSPACE_LINE_PREFIX,
  apply,
  name,
  selectPiPrompt,
  withWorkspaceLine,
  workspaceLine,
} from '../presets/pi/pi-prompt-v2.mjs'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

function sampleAssembly(cwd = 'F:\\deepseekplugin') {
  return {
    sections: [
      { name: 'identity:harness', order: -1000, text: 'HARNESS IDENTITY' },
      { name: 'deployment:persona-prefix', order: 0, text: 'PI PERSONA' },
      { name: 'plan:policy', order: 500, text: 'PLAN POLICY' },
      { name: 'plan:status', order: 501, text: '' },
      { name: 'tools:sdk', order: 800, text: 'SDK' },
      { name: 'tool:read', order: 1100, text: 'READ GUIDANCE' },
      { name: 'tool:web', order: 1150, text: 'WEB GUIDANCE' },
      { name: 'tool:subagent', order: 1200, text: 'DELEGATION GUIDANCE' },
      { name: 'tool:goal', order: 1210, text: 'GOAL GUIDANCE' },
      { name: 'tool:workflow', order: 1220, text: 'WORKFLOW GUIDANCE' },
      { name: 'tool:jobs', order: 1230, text: 'JOBS GUIDANCE' },
      { name: 'tool:unmounted', order: 1240, text: 'UNMOUNTED GUIDANCE' },
      { name: 'deployment:persona-suffix', order: 10200, text: 'SUFFIX' },
    ],
    contexts: [{ name: 'working-directory:current', text: 'Current working directory: "x".' }],
    variables: { model: 'test-model' },
    session: { header: { cwd } },
  }
}

test('the plugin exports the Cordis identity and injection points', () => {
  assert.equal(name, 'pi-prompt')
  assert.deepEqual(PERSONA_SECTION_NAMES.length, 3)
  for (const sectionName of ['plan:policy', 'plan:status', 'tool:subagent', 'tool:goal', 'tool:workflow', 'tool:jobs']) {
    assert.ok(CAPABILITY_SECTION_NAMES.includes(sectionName), `capability section list includes ${sectionName}`)
  }
})

test('narrows the assembled system prompt to the persona and mounted-capability guidance', () => {
  const assembly = sampleAssembly()
  const result = selectPiPrompt(assembly, { session: assembly.session })
  assert.equal(result.ok, true)
  assert.deepEqual(result.assembled.sections.map(section => section.name), [
    'deployment:persona-prefix',
    'plan:policy',
    'tool:subagent',
    'tool:goal',
    'tool:workflow',
    'tool:jobs',
  ])
  assert.equal(
    result.assembled.sections[0].text,
    `PI PERSONA${WORKSPACE_LINE_PREFIX}F:\\deepseekplugin.`,
  )
  // Non-system channels pass through untouched.
  assert.deepEqual(result.assembled.contexts, assembly.contexts)
  assert.deepEqual(result.assembled.variables, assembly.variables)
  // Input is not mutated.
  assert.equal(assembly.sections.length, 13)
  assert.equal(assembly.sections[1].text, 'PI PERSONA')
  // Host identity, generic tool prose, unmounted-tool guidance, and empty capability sections are removed.
  assert.equal(result.assembled.sections.some(section => section.name === 'identity:harness'), false)
  assert.equal(result.assembled.sections.some(section => section.name === 'tool:read'), false)
  assert.equal(result.assembled.sections.some(section => section.name === 'tool:unmounted'), false)
  assert.equal(result.assembled.sections.some(section => section.name === 'plan:status'), false)
})

test('keeps capability guidance only while it has text', () => {
  const inactive = {
    sections: [
      { name: 'persona', text: 'P' },
      { name: 'plan:policy', text: '' },
      { name: 'plan:status', text: '' },
      { name: 'tool:subagent', text: '   ' },
    ],
  }
  assert.deepEqual(selectPiPrompt(inactive, {}).assembled.sections.map(section => section.name), ['persona'])

  const active = {
    sections: [
      { name: 'persona', text: 'P' },
      { name: 'plan:policy', text: 'Explore before proposing changes.' },
      { name: 'plan:status', text: 'Plan mode is active. Follow the plan-mode instructions.' },
    ],
  }
  assert.deepEqual(
    selectPiPrompt(active, {}).assembled.sections.map(section => section.name),
    ['persona', 'plan:policy', 'plan:status'],
  )
})

test('accepts each historic persona section spelling', () => {
  for (const sectionName of PERSONA_SECTION_NAMES) {
    const assembly = { sections: [{ name: sectionName, order: 0, text: 'P' }, { name: 'tool:x', order: 1, text: 'X' }] }
    const result = selectPiPrompt(assembly, { session: { header: { cwd: '/repo' } } })
    assert.equal(result.ok, true)
    assert.deepEqual(result.assembled.sections, [{ name: sectionName, order: 0, text: 'P\n\nYour working directory is /repo.' }])
  }
})

test('read-only assembly without a cwd keeps the bare persona', () => {
  const assembly = { sections: [{ name: 'deployment:persona-prefix', order: 0, text: 'PI PERSONA' }] }
  const result = selectPiPrompt(assembly, {})
  assert.equal(result.ok, true)
  assert.equal(result.assembled.sections[0].text, 'PI PERSONA')
  assert.equal(workspaceLine(''), undefined)
  assert.equal(workspaceLine(undefined), undefined)
  assert.equal(workspaceLine('/a/b'), '\n\nYour working directory is /a/b.')
})

test('workspace line is appended once even across repeated assemblies', () => {
  const assembly = sampleAssembly('/repo')
  const once = selectPiPrompt(assembly, { session: assembly.session }).assembled
  const twice = withWorkspaceLine(once.sections, '/repo')
  assert.equal(twice, once.sections)
  assert.equal(twice[0].text.match(/Your working directory is/g).length, 1)
})

test('a missing persona reports a reason instead of producing an empty prompt', () => {
  const assembly = { sections: [{ name: 'identity:harness', text: 'ONLY OTHER' }] }
  const result = selectPiPrompt(assembly, {})
  assert.deepEqual(result, { ok: false, reason: 'no-persona' })
  assert.deepEqual(selectPiPrompt({}, {}), { ok: false, reason: 'no-sections' })
})

test('apply registers a prepended waterfall listener and passes the assembly through', async () => {
  let handler
  let options
  const warnings = []
  const ctx = {
    logger: { warn: message => warnings.push(message) },
    on(event, fn, opts) {
      assert.equal(event, 'system-prompt/assemble')
      handler = fn
      options = opts
    },
  }
  apply(ctx, {})
  assert.deepEqual(options, { prepend: true })

  const assembly = sampleAssembly()
  const result = await handler({}, { session: assembly.session }, async () => assembly)
  assert.equal(result.sections.length, 6)
  assert.equal(result.sections[0].name, 'deployment:persona-prefix')

  // Fallback path: no persona → original assembly is returned and warning is emitted once.
  const fallback = { sections: [{ name: 'identity:harness', text: 'X' }] }
  assert.equal(await handler({}, {}, async () => fallback), fallback)
  assert.equal(await handler({}, {}, async () => fallback), fallback)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /no persona section matched/)
})

test('bundle manifest, display metadata, icon, and patch wiring are self-consistent', async () => {
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@local/dsh-pi-mode')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.icon, 'icon.svg')
  for (const [key, value] of Object.entries(pkg.exports)) {
    if (key.includes('*')) continue
    await readFile(join(ROOT, value))
  }
  for (const locale of ['en.json', 'zh.json']) await readFile(join(ROOT, 'locale', locale))
  await readFile(join(ROOT, 'presets/pi/pi-prompt-v2.mjs'))
  await readFile(join(ROOT, 'presets/pi/pi-tools-allowlist.mjs'))
  const en = JSON.parse(await readFile(join(ROOT, 'locale/en.json'), 'utf8'))
  const zh = JSON.parse(await readFile(join(ROOT, 'locale/zh.json'), 'utf8'))
  assert.equal(en.meta.title, 'Pi mode')
  assert.equal(zh.meta.title, 'Pi 模式')
  assert.ok(en.meta.description.length > 40 && zh.meta.description.length > 20)
  const icon = await readFile(join(ROOT, 'icon.svg'), 'utf8')
  assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="36" height="36" viewBox="0 0 36 36">/)
  assert.doesNotMatch(icon, /<script|<style|<text|<image|foreignObject/i)

  const patch = await readFile(join(ROOT, 'cordis.patch.yml'), 'utf8')
  const persona = patch.match(/prefix: \|-\n((?: {16}.*\n|\n)+)/)
  assert.ok(persona, 'persona block scalar present')
  assert.match(persona[0], /running inside pi, a coding agent harness/)
  assert.ok(!persona[0].includes('{{'), 'persona has no template variables that could throw interpolation errors')
  assert.ok(patch.includes('id: preset-pi'))
  assert.match(patch, /id: pi\n\s+name: Pi\n\s+description:/)
  assert.ok(patch.includes('file:///F:/deepseekplugin/dsh-pi-mode/presets/pi/pi-prompt-v2.mjs'))
  assert.ok(patch.includes('file:///F:/deepseekplugin/dsh-pi-mode/presets/pi/pi-tools-allowlist.mjs'))
  assert.equal((patch.match(/name: 'file:\/\/\//g) ?? []).length, 2)
  for (const name of [
    'read', 'read_image', 'write', 'edit', 'bash', 'pwsh', 'grep', 'glob', 'skill',
    'subagent', 'subagent_strong', 'subagent_fork', 'send_message', 'list_agents', 'wait_agent',
    'workflow', 'get_goal', 'create_goal', 'update_goal', 'todo_write', 'ask_user_question',
    'exit_plan_mode', 'job_output', 'job_list', 'job_kill',
  ]) {
    assert.match(patch, new RegExp(`^ {16}- ${name}$`, 'm'), `pi-tools allowlist contains ${name}`)
  }
  for (const pluginName of [
    '@deepseek-ai/dsh-persona',
    '@deepseek-ai/dsh-agent-instructions',
    '@deepseek-ai/dsh-tool-bash',
    '@deepseek-ai/dsh-tool-pwsh',
    '@deepseek-ai/dsh-tool-fs',
    '@deepseek-ai/dsh-tool-fs-search',
    '@deepseek-ai/dsh-skill-filesystem',
    '@deepseek-ai/dsh-tool-skill',
    '@deepseek-ai/dsh-command-goal',
    '@deepseek-ai/dsh-tool-goal',
    '@deepseek-ai/dsh-plan-mode',
    '@deepseek-ai/dsh-tool-subagent-control',
    '@deepseek-ai/dsh-tool-subagent',
    '@deepseek-ai/dsh-workflow-ptc',
    '@deepseek-ai/dsh-tool-workflow',
    '@deepseek-ai/dsh-tool-ask-user',
    '@deepseek-ai/dsh-tool-todo',
    '@deepseek-ai/dsh-tool-jobs',
    '@deepseek-ai/dsh-compaction-basic',
    '@deepseek-ai/dsh-command-compact',
    '@deepseek-ai/dsh-compaction-tool-result-pruner',
  ]) {
    assert.ok(patch.includes(`name: '${pluginName}'`), `patch mounts ${pluginName}`)
  }
  assert.equal((patch.match(/name: '@deepseek-ai\/dsh-tool-subagent'/g) ?? []).length, 3)
  assert.equal((patch.match(/^ {18}maxDepth: 1$/gm) ?? []).length, 3)
  for (const excluded of ['dsh-tool-web', 'dsh-ptc-runtime-node', 'dsh-tool-executor-ptc', 'dsh-tool-ralph', 'dsh-tool-agent-team']) {
    assert.ok(!patch.includes(`name: '@deepseek-ai/${excluded}`), `patch does not mount ${excluded}`)
  }
})
