/**
 * Host half of dsh-plugin-auto-expand-think.
 *
 * There is intentionally nothing here: opening Think blocks and the settings
 * switch are pure browser-side concerns (a MutationObserver that invokes the
 * host's own disclosure toggle, plus one row in Settings > General > Display),
 * so the plugin ships no routes, listeners, services, or host-side state. The
 * cordis patch row exists so the harness installs this package and the client
 * module host pairs it with the package's dsh.client bundle (lib/client.js),
 * where all behavior lives.
 *
 * @module dsh-plugin-auto-expand-think
 */

/** Plugin name used for the cordis row and log lines. */
export const name = 'dsh-plugin-auto-expand-think'

/** No service dependencies. */
export const inject = []

/**
 * Mount the plugin. A no-op: every behavior is in the browser half.
 * @param {import('@deepseek-ai/cordis').Context} _ctx
 */
export function apply(_ctx) {
  // Client-only plugin; nothing to do on the host.
}
