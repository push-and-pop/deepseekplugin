/**
 * pi-tools — publishes only the Pi preset's selected tools to its Agents.
 *
 * A preset normally sees every registration its own scope and its ancestors
 * offer. Other profile plugins also put tools on every Agent's scope (for
 * example the desktop `cua_run_code` tool), so removing tools one agent at a
 * time cannot produce a precise Pi catalogue: a scoped `tools.restrict()`
 * mask only hides inherited tools, while a tool registered on the Agent's own
 * scope stays visible.
 *
 * Instead this plugin selects a small execution-host registry for the Pi
 * preset's generation scope. `ToolsService.getAll()` and `.get()` resolve
 * through that host for every Agent bound to the generation. The host keeps
 * the selected Pi tools and drops every other name, regardless of the scope
 * that registered it. The host lives and dies with the mounted generation,
 * so other modes and the host itself remain untouched.
 *
 * Keeping the full selection filter (rather than a snapshot of currently
 * visible names) also makes lifecycle additions deterministic:
 * `exit_plan_mode` becomes visible exactly when plan mode offers it, because
 * its name is on the list, while future unrelated host tools stay hidden.
 */

/** Cordis plugin name used by loader diagnostics. */
export const name = 'pi-tools'

/** The tools registry must exist before the preset host can be selected. */
export const inject = ['tools']

/**
 * Pi's selected surface mapped onto DSH's built-in tool names.
 * `read_image` is DSH's native image read; `glob` covers pi's find/ls.
 */
export const DEFAULT_ALLOWED_TOOLS = [
  'read',
  'read_image',
  'write',
  'edit',
  'bash',
  'pwsh',
  'grep',
  'glob',
  'skill',
  // Delegation control and the three Pi delegation routes.
  'subagent',
  'subagent_strong',
  'subagent_fork',
  'send_message',
  'list_agents',
  'wait_agent',
  // Scripted orchestration, durable goals, todo, clarification, plan exit.
  'workflow',
  'get_goal',
  'create_goal',
  'update_goal',
  'todo_write',
  'ask_user_question',
  'exit_plan_mode',
  // Background job controls (the workflow tool can run in the background).
  'job_output',
  'job_list',
  'job_kill',
]

/** Validate and normalize the configured allowlist. */
export function resolveAllowedTools(config, fallback = DEFAULT_ALLOWED_TOOLS) {
  const raw = config?.allowedTools
  if (raw === undefined) return [...fallback]
  if (!Array.isArray(raw) || raw.length === 0 || raw.some(item => typeof item !== 'string' || item.trim() === '')) {
    throw new TypeError(`${name}: allowedTools must be a non-empty array of tool names`)
  }
  return [...new Set(raw.map(item => item.trim()))]
}

/**
 * The view a `tools.setHosts()` selection offers. It forwards allowed entries
 * unchanged (so the model step's declaration identity still matches the
 * selected root's definition), and hides everything else from both listing
 * and lookup. Hiding a lookup also makes direct calls to a hidden tool fail as
 * an ordinary unknown tool instead of bypassing the model-visible catalogue.
 */
export class PiToolView {
  constructor(allowed) {
    this.allowed = allowed instanceof Set ? allowed : new Set(allowed)
  }

  /**
   * Include the selected root, as `tools.setHosts()` supplies it.
   * @param roots - live `get`/`getAll` view of the scope's selected root.
   * @returns the disposer that detaches the view.
   */
  include(roots) {
    if (this.roots !== undefined) throw new Error(`${name}: the Pi tool view includes one root`)
    this.roots = roots
    return () => {
      if (this.roots === roots) this.roots = undefined
    }
  }

  /** The view owns no tools; its entries come only from the included root. */
  register() {
    throw new Error(`${name}: the Pi tool view has no tools of its own`)
  }

  get(name, scope) {
    if (!this.allowed.has(name)) return undefined
    return this.roots?.get(name, scope)
  }

  getAll(scope) {
    const definitions = this.roots?.getAll(scope) ?? []
    return definitions.filter(definition => this.allowed.has(definition?.name))
  }
}

/**
 * Select the filtered tool view for this preset generation.
 * @param ctx - Cordis context of the Pi preset-scoped plugin.
 * @param config - optional `{ allowedTools?: string[] }`.
 */
export function apply(ctx, config) {
  const allowed = resolveAllowedTools(config)
  ctx.tools.setHosts(new PiToolView(allowed))
}
