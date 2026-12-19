/**
 * pi-prompt — keeps the Pi preset's system prompt lean: the pi preamble plus
 * the guidance owned by the DSH capabilities this preset mounts.
 *
 * Borrowed from dsh-liangshen's `minimal-prompt` idea, retargeted at the
 * installed DSH 0.3.0-rc.3 `system-prompt/assemble` contract:
 *
 * - The waterfall receives `PromptPresentation` = { sections, contexts,
 *   variables } (tool schemas are attached after the waterfall, so they are
 *   not inspected here).
 * - `context` is `{ session?, scope?, signal? }`; the session cwd is read from
 *   `context.session?.header?.cwd`.
 * - The waterfall runs before rendering/interpolation; whatever text this
 *   plugin returns is what the model receives.
 *
 * The assembled sections are narrowed to the preset's persona section and the
 * sections that carry behavior for mounted capabilities: plan mode's policy
 * and status, and the tool guidance for delegation, goals, workflows, and
 * background jobs. Harness identity, the generic host tool surface,
 * file-reference words, and structured-output wording never reach the model.
 * Tool schemas still arrive natively on the wire, and every non-system channel
 * is left untouched:
 *
 * - runtime context snapshots (working directory, sandbox, approval) stay on;
 * - AGENTS.md / CLAUDE.md files are delivered by `dsh-agent-instructions` as
 *   durable user-role messages;
 * - the skill catalog and loaded skills are delivered by `dsh-tool-skill`.
 *
 * At assembly time `Your working directory is <cwd>.` is appended to the
 * persona section (once), mirroring the liangshen orientation line. A persona
 * that cannot be found keeps the assembled prompt unchanged and warns once
 * instead of sending an empty system message.
 */

/** Cordis plugin name used by loader diagnostics. */
export const name = 'pi-prompt'

/** Prompt assembly must exist before the section filter can register. */
export const inject = ['systemPrompt']

/** Section names that may carry the preset persona, newest spelling first. */
export const PERSONA_SECTION_NAMES = ['deployment:persona-prefix', 'deployment:persona', 'persona']

/**
 * Prompt sections owned by the DSH capabilities mounted in this preset.
 * Keeping them preserves their behavior: plan mode's only policy text, the
 * shared delegation guidance, goal policy, workflow usage policy, and the
 * background-job guidance. Sections are only kept when currently non-empty;
 * in particular plan:policy starts rendering on first entry and the host
 * discloses exit_plan_mode when the session enters plan mode.
 */
export const CAPABILITY_SECTION_NAMES = [
  'plan:policy',
  'plan:status',
  'tool:subagent',
  'tool:goal',
  'tool:workflow',
  'tool:jobs',
]

const KEEP_SECTION_NAMES = new Set([...PERSONA_SECTION_NAMES, ...CAPABILITY_SECTION_NAMES])

/** Prefix of the orientation line appended to the persona section. */
export const WORKSPACE_LINE_PREFIX = '\n\nYour working directory is '

/** Join a cwd into the orientation line, or return undefined without a usable cwd. */
export function workspaceLine(cwd) {
  if (typeof cwd !== 'string' || cwd.length === 0) return undefined
  return `${WORKSPACE_LINE_PREFIX}${cwd}.`
}

/**
 * Append the orientation line to the persona section, once.
 * Returns the original array when there is nothing to append.
 */
export function withWorkspaceLine(sections, cwd) {
  if (!Array.isArray(sections)) return sections
  const line = workspaceLine(cwd)
  if (line === undefined) return sections
  const persona = sections.find(
    section => PERSONA_SECTION_NAMES.includes(section?.name) && typeof section?.text === 'string',
  )
  if (persona === undefined) return sections
  const suffix = line.trimStart()
  if (persona.text.includes(suffix)) return sections
  return sections.map(section => (section === persona ? { ...section, text: `${section.text}${line}` } : section))
}

/**
 * Narrow one assembled presentation to the Pi persona, the mounted
 * capabilities' guidance, and the cwd line.
 * Pure: never mutates the supplied assembly or its sections.
 *
 * @returns {{ ok: true, assembled: object } | { ok: false, reason: 'no-sections' | 'no-persona' }}
 */
export function selectPiPrompt(assembled, context) {
  if (!Array.isArray(assembled?.sections)) return { ok: false, reason: 'no-sections' }
  const kept = assembled.sections.filter((section) => {
    if (!KEEP_SECTION_NAMES.has(section?.name) || typeof section?.text !== 'string') return false
    // The persona may be empty on purpose; capability guidance is only kept
    // while the owning capability is rendering actual text.
    return PERSONA_SECTION_NAMES.includes(section.name) || section.text.trim().length > 0
  })
  if (!kept.some(section => PERSONA_SECTION_NAMES.includes(section.name))) {
    return { ok: false, reason: 'no-persona' }
  }
  const cwd = context?.session?.header?.cwd ?? context?.agent?.session?.header?.cwd
  const sections = withWorkspaceLine(kept, cwd)
  return { ok: true, assembled: { ...assembled, sections } }
}

/**
 * Register the system-prompt assembly filter.
 * @param ctx - Cordis context carrying systemPrompt.
 * @param _config - unused; the preset carries its persona in the YAML row.
 */
export function apply(ctx, _config) {
  let warned = false
  const warnOnce = (message) => {
    if (warned) return
    warned = true
    try {
      ctx.logger?.warn?.(`${name}: ${message}`)
    } catch {
      // Logger unavailable: the filter still works without diagnostics.
    }
  }

  ctx.on(
    'system-prompt/assemble',
    async (_assembly, context, next) => {
      const assembled = await next()
      const result = selectPiPrompt(assembled, context)
      if (result.ok) return result.assembled
      if (result.reason === 'no-persona') {
        warnOnce(
          `no persona section matched ${JSON.stringify(PERSONA_SECTION_NAMES)}; keeping the assembled prompt instead of sending an empty one`,
        )
        return assembled
      }
      return assembled
    },
    { prepend: true },
  )
}
