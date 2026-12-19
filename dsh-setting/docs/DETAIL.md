# Model provider headers and User-Agent

Adds a **Headers & User-Agent** editor to every configured provider card in **Settings → Models**. Expand the editor on a card, set the provider's User-Agent and HTTP headers, and save them for that provider only.

## Usage

1. Open **Settings → Models**.
2. Expand **Headers & User-Agent** on a provider card. The count badge includes configured headers and a configured User-Agent.
3. Use **Set** or **Edit** on the **User-Agent** row, enter a single-line value, and choose **Save**. Leave it empty to use the app default. **Delete** clears the override; **Reset** restores a value inherited from a lower plugin-config layer.
4. For headers, choose **Add header**, enter a header name and value, and choose **Save**. Use **Edit** to change a value, **Delete** to remove a user-defined header, or **Reset** to restore an inherited value.

Header names are matched case-insensitively. Saving a name that already exists is refused so that duplicate spellings cannot drift apart. New headers cannot use `User-Agent` (edit it in its own row) or reserved transport fields (`Host`, `Connection`, `Content-Length`, `Transfer-Encoding`, and related hop-by-hop names). Existing transport fields already present in a pi-ai provider profile stay editable or removable, as a deployment may have supplied them.

Sensitive-looking header names such as `Authorization`, `Cookie`, and `X-Api-Key` are masked in the list and in the value editor until **Show** is pressed.

## Where values are stored and applied

- **Third-party and custom providers (pi-ai), headers:** the editor edits `headers` on that provider's own `llm-pi-ai` profile (or its provider-row profile). The native adapter sends these headers with inference requests and model discovery.
- **DeepSeek API and DeepSeek Account, headers:** those routes have no arbitrary-header field in their provider profile, so values are stored in `dsh-setting` plugin configuration under `headers.<provider>` and attached to that provider's model inference requests.
- **User-Agent, every provider:** stored in `dsh-setting` plugin configuration under `userAgents.<provider>`. The installed DSH `0.3.0-rc.3` pi-ai profile schema has no native `userAgent` field, so a raw `userAgent` key left in an older pi-ai profile is not read. This plugin applies its User-Agent override to outgoing requests inside the provider's model stream and its `llm.discoverModels` call, after SDK and adapter headers are set. The Models page's **Fetch available models** action therefore sends the same override. Leaving the row at its app default sends no override from this plugin.

DeepSeek headers are also attached during model discovery through `llm.discoverModels`. Background or internal provider requests made outside these two entry points are not intercepted.

Header and User-Agent values are ordinary configuration, not credential records. They are stored as plain text; use a credential reference instead when a value should live in the credential store.

## Compatibility and removal

The package targets DSH `0.3.0-rc.3` and uses the `settings.models.provider-card` extension slot. Disabling or removing the plugin removes the editors and the request-header/User-Agent behavior while leaving headers stored in provider profiles in place. Values stored in `dsh-setting`'s own configuration remain in the profile document as inactive configuration so that re-enabling the plugin restores them.

## Session deletion

Right-click a session in the sidebar and choose **删除会话 / Delete session**. The confirmation dialog explains that the selected session and its real subagent descendants will be permanently removed; the session that is merely forked from it is not part of the deletion tree and remains. Cancelling or pressing Escape closes the dialog without changing any files.

The installed runtime has no session-delete service. The plugin therefore implements an owner-authenticated Host route that stages the session directories inside their persistence root, clears workspace membership/archive/pin state and header caches, emits the existing `api-session/removed` event so the sidebar updates, and removes the staged directories. DSH can keep an Agent loaded even after switching away or restarting, so a loaded idle Agent is first released through the `dispose` capability held by the owning AgentLoop (the same function returned in its `AgentHandle`). The installed session-controller discards that handle, so the plugin resolves the matching function by equal-length insertion order of `ctx.agents.list()` and `agentLoop.ownership.liveAgents`; any mismatch, a running Agent, a live Session without its matching Agent, or reported workspace activity is refused with no files changed. After teardown it verifies the Agent and live Session are absent before renaming any files.

## Tailscale remote access

The **Remote access** settings section is local-owner only. Enabling checks the local Tailscale CLI, requires the current web listener to be a loopback HTTP origin, refuses an occupied Serve port or Funnel, and starts the foreground Serve process to `https://<MagicDNS name>:8443`. The plugin advertises that origin only after the foreground proxy is observed. It uses the installed built-in Remote login service for QR tickets and cookie authentication; the plugin itself never stores browser cookies or device secrets. It saves only `{"version":1,"enabled":true|false}` under `$DSH_HOME/state/dsh-setting-remote.json` so the setting can be restored.

While an origin is active, the plugin installs narrow in-memory hooks: `webApp.getAdvertisedUrl()` returns the active Tailscale HTTPS origin, and `connection.isTrustedRequest()` additionally accepts a same-authority, same-origin request for exactly that origin while still delegating all other sources to the original connection check. Disabling removes the hooks, cancels the pending ticket, and stops Serve. Existing authentication remains required; this is not an unauthenticated tunnel. Tailscale must be installed, running and signed in, and HTTPS/MagicDNS must be enabled for the tailnet.

The Desktop profile overrides built-in Remote's `cookieMaxAgeDays` from its 30-day default to `1000000` (about 2,739 years). Because Chromium-family browsers cap a single cookie's lifetime to 400 days, the Client half also performs a best-effort sliding renewal when the app is loaded over Tailscale HTTPS: at most once per 24 hours it asks the built-in Remote RPC for a one-use owner ticket, then immediately exchanges that ticket from the same browser. The built-in Remote service recognizes its existing cookie and returns a v3 renewal cookie with the same login identity, so normal visits keep the login alive without another scan. Failure is silent and leaves the current cookie intact; a revoked, cleared, or retained-expired cookie cannot renew and needs a new QR scan. The keepalive does not run in the local `127.0.0.1` Desktop window or over the `dsh-app:` protocol.

The **Connected devices** card reads the built-in Device Hub directory and shows online/offline presence, identity details and last sign-in. It refreshes every five seconds and also has a manual refresh. **Sign out** revokes the selected browser; **Clear other connections** confirms and revokes every listed browser except the current browser and this computer. Because the local Desktop window has no identified Device Hub login, the plugin's Host route `/dsh-setting/remote/devices/revoke` uses Device Hub's registered logout coordinator directly instead of the owner RPC's `requestLogout` path. The route still requires an authenticated owner, refuses the calling device, and lets Device Hub's credential issuers do the actual revocation. Revoked browsers lose their cookies' validity immediately and remain listed only if the directory still retains a disconnected row.

This implementation targets the public extension services and a small set of documented runtime internals in `0.3.0-rc.3`. It does not modify `app.asar` or rebuild built-in packages. Recheck it after a DSH upgrade.
