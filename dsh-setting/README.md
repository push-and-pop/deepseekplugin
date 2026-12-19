# dsh-setting

A DeepSeek Harness plugin that adds three local capabilities to DSH `0.3.0-rc.3`:

- per-provider custom HTTP headers and **User-Agent** overrides in **Settings → Models**;
- permanent **Delete session** for cold or loaded-but-idle sessions, with a second confirmation and subagent-tree cascade;
- **Settings → Remote access**: private phone access through Tailscale Serve and the built-in one-use QR login.

Each configured provider card gets a collapsible **Headers & User-Agent** editor. Users can edit the provider's User-Agent, add, edit, delete, reset, and reveal sensitive header values without leaving the Models page. A count badge shows how many items the provider has configured.

## Behavior

| Setting | Providers | Stored in | Applied to |
| --- | --- | --- | --- |
| Custom headers | Third-party / custom pi-ai routes, including provider rows | The provider profile's native `headers` field | Inference and model discovery through `llm-pi-ai` |
| Custom headers | DeepSeek API (`deepseek-official`) and DeepSeek Account (`deepseek-account`) | `dsh-setting` plugin config (`headers.<provider>`) | Model inference and model-discovery requests for that provider |
| User-Agent | Every provider | `dsh-setting` plugin config (`userAgents.<provider>`) | Model inference and model-discovery requests for that provider |

Pi-ai routes use the provider's native header field, so edits also participate in its existing schema validation and model-discovery requests. DeepSeek headers and all User-Agent overrides are applied inside a scoped `llm/stream` context: the Host captures the provider's live config before dispatch and the scoped fetch interceptor applies the values to the outgoing request. A User-Agent override lands after pi-ai and its SDK have set their attribution/user-agent headers. The Host also wraps the LLM runtime's `discoverModels` entry with the same provider-scoped context, so the Models page's **Fetch available models** action uses the same User-Agent and central header overrides. Fetch calls made outside those entry points are untouched.

The installed DSH `0.3.0-rc.3` pi-ai profile schema has no native `userAgent` field. Values entered in this plugin are therefore stored in `dsh-setting`'s own `userAgents` mapping, not in `llm-pi-ai`. Older profile files may still contain a raw `userAgent` property under a provider from a source-build experiment; the current pi-ai adapter and this plugin do not read that property. Use the **User-Agent** row in this editor instead.

Existing effective headers are listed. Inherited headers from a lower configuration layer are marked **Inherited** and can be overridden but not deleted; an overridden header can be **Reset** to the inherited value. User-defined headers can be deleted. A blank User-Agent uses the app default. If a lower plugin-config layer already sets a User-Agent, choosing **Reset** restores that inherited value; clearing the field while editing stores an override that uses the app default.

Only valid single-line HTTP header names and values are accepted. Duplicate names are compared case-insensitively. Adding `User-Agent` as a custom header is rejected because it has its own field; new hop-by-hop transport headers are also rejected. Existing transport fields already present in a pi-ai provider profile can still be edited or removed so deployment-supplied entries are not locked. Sensitive-looking header names (`Authorization`, `Cookie`, `X-Api-Key`, `*token*`, `*secret*`, `*password*`) are masked in the list and masked by default when editing. Long non-sensitive values are shown on one line with a hover title and are fully visible while editing.

Header and User-Agent values are plain configuration, not credential records. Avoid placing reusable secrets there when a provider's `apiKeyEnv` credential reference is available.

## Session deletion

Right-click a session in the sidebar and choose **删除会话 / Delete session**, then confirm. The Host route is owner-authenticated and requires `POST /dsh-setting/sessions/delete`. It computes the actual `origin: 'subagent'` descendants (forks are not children and are kept), refuses ambiguous or cyclic trees, and refuses a tree with reported workspace activity or a running agent.

The session directories are deleted by first renaming each session-owned directory inside the persistence root to a private staging name (rolling back prepared renames if one fails), then removing workspace references, archive/pin entries, header caches, and persistence memo entries, and finally emitting `api-session/removed` so connected clients hide the rows. The staged directory is then removed; deletion is permanent, not an archive.

DSH may keep a session's Agent loaded after its tab is no longer visible, and a restart can restore it again, so switching away or restarting does not always make the session cold. For a loaded but **idle** Agent whose Session and model state are quiescent, the delete releases the Agent through the owning AgentLoop's actual teardown capability (the same disposer an `AgentHandle` would provide), then verifies that both the Agent and live Session are gone before staging the files. The installed rc.3 session-controller discards the `AgentHandle` it receives, so the plugin pairs the insertion-ordered Agent registry with the AgentLoop's live-disposer set; if those lists do not match exactly, or a loaded Agent/Session cannot be matched to the right disposer, the request returns "in use" instead. A running agent, a pending resume, reported workspace activity, or a session that gets resumed again during the operation is still refused with no files changed. The original source-build implementation's built-in delete performs the same ownership-based release.

## Remote access

Open **Settings → Remote access**. The page checks `tailscale status --json`, then **Enable remote access** starts a foreground `tailscale serve --https=8443 http://127.0.0.1:<DSH port>` child owned by the Host. The plugin refuses an occupied port or Funnel listener and verifies the private Serve proxy before advertising the origin. When enabled it temporarily hooks `webApp.getAdvertisedUrl()` and the Connection source policy for that exact `https://<machine>.ts.net:8443` origin, so the already-installed built-in Remote login can issue its one-use QR invitation and its normal cookie authentication. Starting a phone login requires Tailscale on the phone and HTTPS/MagicDNS enabled for the tailnet.

The settings page shows a scannable QR matrix generated locally by `qrcode-generator`; it also shows a countdown, refreshes via the built-in one-use ticket, and can disable the listener again. Disabling cancels the current invitation, stops the Serve child, removes the managed-origin hooks, and restores the local advertised URL. No session cookies or device secrets are saved by this plugin. The only saved state is the enabled boolean in `$DSH_HOME/state/dsh-setting-remote.json`.

### Long-lived login cookie

The installed built-in Remote login defaults to a 30-day absolute cookie lifetime. This profile sets `cookieMaxAgeDays: 1000000` on the `remote-connection` row in `$DSH_HOME/profiles/desktop/cordis.patch.yml` (about 2,739 years). That is a profile setting, not something bundle installation writes, and the built-in Remote plugin must be reloaded or DSH restarted after changing it. New QR logins and renewals then receive `Max-Age=86400000000` from the Host.

Modern browsers may cap one `Set-Cookie` lifetime to 400 days even when the Host asks for longer. To keep the login sliding, the Client half adds a best-effort renewal: on a normal page load over the Tailscale HTTPS origin it creates one owner-only one-use ticket through the built-in Remote RPC, immediately exchanges that ticket from the same browser, and receives the built-in Remote v3 renewal cookie for the same login. It does this at most once per 24 hours using browser `localStorage`; if storage is unavailable it tries on each visit. It never prints or uploads the ticket, and failure leaves the existing cookie usable. The login therefore stays valid without rescanning as long as that browser visits the remote URL before its cookie retention ends (for a capped browser, before roughly 400 days); a browser that is never opened again until its cookie is gone must scan a new QR code. The first page load after enabling this lifetime also upgrades an existing still-valid shorter cookie. A revoked or cleared credential cannot be renewed, so a fresh QR scan is still required in those cases.

### Connected devices and clearing old connections

While Remote access is running, the same page shows the directory from the built-in Device Hub: device name/kind, whether it is online or offline, the current-browser/this-computer badges, and its last sign-in time. The list refreshes every five seconds and has a manual **Refresh** button.

Each other browser has **Sign out**. **Clear other connections** signs out every other browser in one confirmed operation; the current browser and this computer are excluded. Both actions call the parent Host's `/dsh-setting/remote/devices/revoke` route. That owner-authenticated route invokes Device Hub's registered logout coordinator directly, which matters on the local Desktop window because its token-authenticated peer is not itself an identified Device Hub device and the normal RPC would refuse with `device-hub/device-required`. The coordinator revokes the Remote login credentials, closes the revoked Peers/WebSockets, and marks offline devices signed out as well. Those browsers receive `401` on their next request and must scan a new QR code; the current browser stays signed in. A signed-out device can appear again only after a fresh login.

The management endpoints (`/dsh-setting/remote/status`, `/start`, `/stop`, `/qr`) require an authenticated owner **and** a loopback-host request, so a remote browser cannot change its own access. Session deletion remains available to authenticated owners through the remote connection.

## Install

From a checkout of this folder, install it as a local DSH bundle through **Plugins → Add plugin**, or use Plugin Manager with the absolute package directory as the installation target. The package is linked as `@local/dsh-setting` and inserts the `dsh-setting` Host row.

Runtime requirements:

- DSH `0.3.0-rc.3` (declared through `engines.dsh`).
- The Models settings page with its `settings.models.provider-card` slot.
- The npm dependencies `@deepseek-ai/schemastery@3.20.1` and `qrcode-generator@2.0.4`, installed in this folder.
- Tailscale for the Remote access page (optional: the page reports when it is not installed or signed in).

## Development

```powershell
# from this folder, using the Node executable bundled with DSH
node --test tests/*.test.mjs
node --check index.js
node --check client.js
```

The 24 Host tests cover field and User-Agent validation, reserved names, duplicate-safe map replacement, concurrent AsyncLocalStorage isolation, the scoped fetch interceptor, User-Agent precedence over SDK headers, model-discovery overrides, waterfall behavior, live config reads, and cleanup. They also cover managed-origin request matching, origin-hook install/restore, Tailscale status and Serve configuration parsing, the foreground-controller start/stop lifecycle, session-tree deletion, release of an idle loaded Agent through the matching ownership disposer, fork preservation, workspace-reference cleanup, and busy/unowned/unknown rejection. They use temporary directories and a fake process driver and never contact a model provider or change the network.

## Files

- `index.js` — Host Config schema, pi-ai header waterfall, scoped stream/fetch request overrides.
- `lib/headers.js` — validation, header and User-Agent attachment, context-bound stream iteration, fetch interceptor.
- `lib/session-delete.js` — idle-Agent release, session-tree staging/deletion, workspace cleanup, and the owner route.
- `lib/tailscale.js` — Tailscale CLI status parsing and the foreground Serve child lifecycle.
- `lib/remote-access.js` — active-origin hooks, remote settings routes, persisted enabled state, and QR matrices.
- `lib/http.js` — bounded JSON bodies and local-owner route guards.
- `client.js` — Models-page provider cards, sidebar delete menu and confirmation dialog, Remote access settings page, and English/Chinese copy.
- `cordis.patch.yml` — bundle insertion.
- `locale/*.json`, `icon.svg`, `docs/DETAIL.md` — Plugin Manager metadata and display resources.

## Limitations

- The scoped override covers model inference and the Models page's `llm.discoverModels` request. Background or internal provider requests outside those two entry points are not intercepted.
- Header and User-Agent values must be Latin-1 single-line text.
- Removing the last header or User-Agent entry clears its now-empty container from the edited layer. If a provider or route is removed by some other configuration change, values stored for it in `dsh-setting`'s own config remain inactive until the route returns or they are cleared from configuration. Pi-ai headers live in the provider profile and follow its lifecycle.
- The UI is implemented for the current Models-page provider-card slot, its provider-row namespace mapping, and the three adapter namespaces used by DSH `0.3.0-rc.3`: `llm-pi-ai`, `llm-deepseek`, and `llm-deepseek-account`.
- Session deletion cannot remove a running Agent or one whose teardown capability cannot be matched safely. Its idle-release path relies on rc.3's insertion-ordered `agentLoop.ownership.liveAgents` set; re-test after a DSH upgrade. It also does not clear every possible derived search cache; `api-session/removed` updates connected clients and workspace references are cleared.
- Remote access uses in-memory hooks on rc.3 internals (`webApp.getAdvertisedUrl`, `connection.isTrustedRequest`) instead of modifying the installed runtime. Re-test after a DSH upgrade: if those names or their contracts change, enabling may fail or remote requests may be rejected.
- A browser cookie cannot be literally immortal: the Host cookie is set to roughly 2,739 years, browsers commonly cap it at 400 days, and the client's silent renewal only works while a valid cookie still exists and the Tailscale HTTPS page is loaded. Use the remote URL at least once within that browser's retention period to keep it alive indefinitely in practice.
- Device listing and sign-out depend on Device Hub's `list` / runtime logout coordinator shapes in `0.3.0-rc.3`; the local-Desktop revoke route uses that coordinator because the normal RPC requires an identified calling device. Re-test after a DSH upgrade.
- Tailscale Serve uses fixed HTTPS port `8443` and refuses to overwrite an existing listener. The plugin does not install Tailscale or enable HTTPS/MagicDNS for the tailnet.
