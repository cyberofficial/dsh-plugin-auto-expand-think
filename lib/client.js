/*
 * Browser half of dsh-plugin-auto-expand-think - a client-only plugin.
 *
 * Think (assistant reasoning) blocks render collapsed; the reader opens each
 * one with its disclosure header. This plugin adds a switch to
 * Settings > General > Display ("Auto-expand thinking") and, while it is on,
 * opens every collapsed Think block as it appears - the streaming tail, and
 * blocks rendered when an old session is opened or scrolled into view - by
 * invoking the host's own disclosure toggle: a synthetic click on the row the
 * host marks [data-disclosure-row][role="button"] (or its leading button). It
 * never writes React state or manipulates the body directly.
 *
 * Respecting the reader: a real user gesture (event.isTrusted) on a Think
 * header - pointer click or Enter/Space on the focused row - marks that block
 * user-owned. From then on the plugin leaves it alone, so a block the reader
 * collapsed stays collapsed. The plugin's own synthetic click is untrusted
 * (isTrusted === false) and never sets that marker.
 *
 * State: localStorage 'dsh-plugin-auto-expand-think' - '1' on, '0' off. When the
 * key is absent the feature defaults to ON, because opening blocks is the
 * plugin's purpose; the switch persists an explicit off. The settings row and
 * the observer share one module-level state and a listener set.
 *
 * Sections: constants - storage - state - DOM helpers - engine - settings row
 * - lifecycle.
 */

window.__ModuleLoader__.load({
  id: 'dsh-plugin-auto-expand-think',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const Fragment = React.Fragment
    const exports = {}

    const PLUGIN_ID = 'dsh-plugin-auto-expand-think'
    const STORE_KEY = 'dsh-plugin-auto-expand-think'
    const SETTINGS_SLOT = 'settings.general.group.display.item'
    const ROW_ID = 'auto-expand-think'

    /** Reasoning disclosure root; ReasoningRow renders data-variant="think". */
    const THINK_ROOT = '[data-variant="think"]'

    /**
     * The host's clickable disclosure control, most specific first:
     * the whole header row in expandOnRowClick mode (Think uses this), then a
     * leading icon button for the button mode, then generic ARIA fallbacks.
     */
    const TOGGLE_SELECTOR = [
      '[data-disclosure-row][role="button"]',
      '[data-disclosure-header] button[aria-expanded]',
      'button[aria-expanded]',
      '[role="button"][aria-expanded]',
    ].join(',')

    /** Coalesce the mutation bursts streaming and expansion produce. */
    const SCAN_DEBOUNCE_MS = 60

    /** A clicked root stays pending this long before the guard self-clears. */
    const PENDING_TTL_MS = 700

    const TITLE = 'Auto-expand thinking'
    const DESCRIPTION = 'Open Think (reasoning) blocks automatically as they appear. You can still collapse any block yourself; blocks you collapse stay collapsed.'

    /* ------------------------------------------------------------- storage */

    function readStore() {
      try {
        return window.localStorage.getItem(STORE_KEY)
      } catch {
        return null
      }
    }

    function writeStore(value) {
      try {
        window.localStorage.setItem(STORE_KEY, value)
      } catch {
        /* private mode / disabled storage: best effort */
      }
    }

    /** Default ON when unset; only an explicit '0' disables. */
    function loadEnabled() {
      const raw = readStore()
      if (raw === null) return true
      return raw === '1'
    }

    /* --------------------------------------------------------------- state */

    let enabled = loadEnabled()

    /** Mounted settings-row React setters, kept in sync on every change. */
    const listeners = new Set()

    function setEnabled(next) {
      const value = next === true
      if (value === enabled) return
      enabled = value
      writeStore(value ? '1' : '0')
      for (const notify of Array.from(listeners)) {
        try {
          notify(value)
        } catch {
          /* one broken subscriber never blocks the others */
        }
      }
      // Turning on reconciles blocks already on screen. Turning off deliberately
      // leaves currently open blocks open and only stops future auto-clicks.
      if (value) requestScan()
    }

    /* ---------------------------------------------------------- DOM helpers */

    /** The disclosure control for a Think root, or null for an exotic node. */
    function resolveToggle(root) {
      if (!root || typeof root.querySelector !== 'function') return null
      return root.querySelector(TOGGLE_SELECTOR)
    }

    /** Expanded when the root carries data-expanded, with an ARIA fallback. */
    function isExpanded(root) {
      if (root.hasAttribute && root.hasAttribute('data-expanded')) return true
      const toggle = resolveToggle(root)
      return !!toggle && toggle.getAttribute('aria-expanded') === 'true'
    }

    /**
     * Outermost Think roots. A nested match (none in the current host, but
     * guarded) is handled by its ancestor so one block is never clicked twice.
     */
    function thinkRoots(doc) {
      const all = Array.from(doc.querySelectorAll(THINK_ROOT))
      return all.filter((root) => {
        const parent = root.parentElement
        if (!parent || typeof parent.closest !== 'function') return true
        return parent.closest(THINK_ROOT) === null
      })
    }

    /* --------------------------------------------------------------- engine */

    /** Roots a real user has manually toggled; the plugin never re-clicks them. */
    const userToggled = new WeakSet()

    /** Roots the plugin has clicked but not yet seen expanded (double-click guard). */
    const pending = new WeakSet()
    const pendingTimers = new Set()

    let docRef = null
    let observer = null
    let scanTimer = 0

    function clearScanTimer() {
      if (scanTimer) {
        clearTimeout(scanTimer)
        scanTimer = 0
      }
    }

    function requestScan() {
      if (!docRef || scanTimer) return
      scanTimer = setTimeout(() => {
        scanTimer = 0
        scan()
      }, SCAN_DEBOUNCE_MS)
    }

    /** Open every collapsed, user-untouched Think root. Idempotent and guarded. */
    function scan() {
      if (!docRef || !enabled) return
      let roots
      try {
        roots = thinkRoots(docRef)
      } catch {
        return
      }
      for (const root of roots) {
        if (userToggled.has(root)) continue
        if (isExpanded(root)) {
          pending.delete(root)
          continue
        }
        if (pending.has(root)) continue
        const toggle = resolveToggle(root)
        if (!toggle) continue
        pending.add(root)
        try {
          // The host's own onClick toggles React state; detail === 0 for a
          // synthetic click skips its text-selection guard and always toggles.
          toggle.click()
        } catch {
          /* node without a working click: the TTL guard releases it below */
        }
        const timer = setTimeout(() => {
          pending.delete(root)
          pendingTimers.delete(timer)
        }, PENDING_TTL_MS)
        pendingTimers.add(timer)
      }
    }

    /** Mark a root user-owned from a real pointer activation on its header. */
    function onUserGesture(event) {
      if (!event || event.isTrusted !== true) return
      const target = event.target
      if (!target || typeof target.closest !== 'function') return
      let row = null
      try {
        row = target.closest(TOGGLE_SELECTOR)
      } catch {
        row = null
      }
      if (!row) return
      const root = typeof row.closest === 'function' ? row.closest(THINK_ROOT) : null
      if (root) userToggled.add(root)
    }

    /** Mark a root user-owned from a real keyboard activation (Enter/Space). */
    function onUserKeyDown(event) {
      if (!event || event.isTrusted !== true) return
      if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return
      const target = event.target
      if (!target || typeof target.closest !== 'function') return
      let row = null
      try {
        row = target.closest(TOGGLE_SELECTOR)
      } catch {
        row = null
      }
      if (!row) return
      const root = typeof row.closest === 'function' ? row.closest(THINK_ROOT) : null
      if (root) userToggled.add(root)
    }

    function startEngine(doc) {
      docRef = doc
      try {
        doc.addEventListener('click', onUserGesture, true)
        doc.addEventListener('keydown', onUserKeyDown, true)
      } catch {
        /* no event target: observer/scan still run where supported */
      }
      if (typeof MutationObserver === 'function' && doc.documentElement) {
        observer = new MutationObserver(() => requestScan())
        observer.observe(doc.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-expanded', 'data-open', 'aria-expanded', 'data-state'],
        })
      }
      // Blocks already rendered when the client module loads (HMR, or a session
      // opened before the observer connected) produce no future mutation.
      requestScan()
      return function stopEngine() {
        if (observer) {
          try { observer.disconnect() } catch { /* already gone */ }
          observer = null
        }
        try {
          doc.removeEventListener('click', onUserGesture, true)
          doc.removeEventListener('keydown', onUserKeyDown, true)
        } catch {
          /* ignore */
        }
        clearScanTimer()
        for (const timer of pendingTimers) clearTimeout(timer)
        pendingTimers.clear()
        docRef = null
      }
    }

    /* --------------------------------------------------------- settings row */

    const CSS_TAG = 'dsh-plugin-auto-expand-think/settings.css'

    // Copied under the dsh-think prefix from the host Switch primitive and the
    // action-cards settings row (ui-primitives Switch.module.css and
    // ui-action-cards SettingsRow.module.css), keeping only --dsw-alias tokens.
    const CSS = [
      '.dsh-think-row{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2);}',
      '.dsh-think-row-text{flex:1;min-width:0;display:flex;flex-direction:column;}',
      '.dsh-think-title{font-size:14px;line-height:20px;color:var(--dsw-alias-label-primary);}',
      '.dsh-think-desc{margin-top:4px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.dsh-think-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l3);cursor:pointer;}',
      '.dsh-think-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary);}',
      '.dsh-think-switch:disabled{cursor:default;opacity:0.5;}',
      '.dsh-think-switch:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px;}',
      '.dsh-think-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground);transition:transform 120ms ease;}',
      '.dsh-think-switch[aria-checked="false"] .dsh-think-thumb{background:var(--dsw-alias-switch-thumb);}',
      '.dsh-think-switch[aria-checked="true"] .dsh-think-thumb{transform:translateX(16px);}',
    ].join('')

    /** One General > Display preference row: title, description, and a Switch. */
    function SettingsRow() {
      const [checked, setChecked] = React.useState(enabled)
      React.useEffect(() => {
        const notify = (value) => setChecked(value)
        listeners.add(notify)
        // Catch a change made while this instance was mounting.
        setChecked(enabled)
        return () => {
          listeners.delete(notify)
        }
      }, [])
      const onChange = (next) => setEnabled(next)
      return h(
        Fragment,
        null,
        h('style', { 'data-plugin-css': CSS_TAG }, CSS),
        h(
          'div',
          { className: 'dsh-think-row' },
          h(
            'div',
            { className: 'dsh-think-row-text' },
            h('div', { className: 'dsh-think-title' }, TITLE),
            h('div', { className: 'dsh-think-desc' }, DESCRIPTION),
          ),
          h(
            'button',
            {
              type: 'button',
              role: 'switch',
              className: 'dsh-think-switch',
              'aria-checked': checked ? 'true' : 'false',
              'aria-label': TITLE,
              onClick: () => onChange(!checked),
            },
            h('span', { className: 'dsh-think-thumb', 'aria-hidden': 'true' }),
          ),
        ),
      )
    }

    /* ------------------------------------------------------------- lifecycle */

    exports.name = PLUGIN_ID
    exports.inject = ['slots']
    exports.apply = (ctx) => {
      const doc = typeof document !== 'undefined' ? document : null
      if (doc) {
        ctx.effect(() => {
          const stop = startEngine(doc)
          return () => stop()
        }, PLUGIN_ID + ': auto-expand engine')
      }
      // The settings row is a root list slot; the reactive inject waits for the
      // Settings > General > Display owner and re-registers if it collapses.
      try {
        ctx.slots.inject(SETTINGS_SLOT, () => ctx.slots.register({
          name: SETTINGS_SLOT,
          id: ROW_ID,
          order: 40,
        }, SettingsRow))
      } catch {
        /* settings slot unavailable in this profile: the engine still runs */
      }
    }

    return exports
  },
})
