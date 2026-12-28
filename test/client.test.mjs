/**
 * Client-half integration test. Loads the checked-in bundle the way the
 * browser module loader does (window.__ModuleLoader__.load), mounts it against
 * a jsdom document with a fake slot service, and drives the real DOM path:
 * collapsed Think blocks auto-open, a manual collapse is respected, the
 * Settings switch toggles the feature and persists, and effect cleanup
 * disconnects the observer.
 *
 * jsdom/react/react-dom come from this package's node_modules or the
 * workspace shared .test-deps install. The suite skips cleanly when absent.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const here = dirname(fileURLToPath(import.meta.url))

const requireRoots = [
  join(here, '..', 'package.json'),
  join(here, '..', '..', '.test-deps', 'package.json'),
]
  .map((p) => {
    try { return createRequire(p) } catch { return undefined }
  })
  .filter(Boolean)

function requireFrom(specifier) {
  for (const req of requireRoots) {
    try { return req(specifier) } catch { /* try next root */ }
  }
  return undefined
}

const jsdom = requireFrom('jsdom')
const react = requireFrom('react')
const reactDom = requireFrom('react-dom')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitFor(pred, { timeout = 1200, interval = 25 } = {}) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    let value = false
    try { value = pred() } catch { value = false }
    if (value) return true
    await sleep(interval)
  }
  try { return pred() } catch { return false }
}

/**
 * Fresh jsdom window, module registration, and factory exports per test.
 * initialStorage is an optional array of [key, value] pairs.
 */
function boot(initialStorage) {
  const { JSDOM } = jsdom
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'http://127.0.0.1:3080/',
    pretendToBeVisual: true,
  })
  const { window } = dom
  globalThis.window = window
  globalThis.document = window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true

  if (initialStorage) {
    for (const [key, value] of initialStorage) window.localStorage.setItem(key, value)
  }

  let registration = null
  window.__ModuleLoader__ = { load: (entry) => { registration = entry } }

  const source = readFileSync(join(here, '..', 'lib', 'client.js'), 'utf8')
  const evaluate = new Function(
    'window', 'document', 'Node', 'MutationObserver', 'fetch', 'console', 'setTimeout', 'clearTimeout',
    source,
  )
  evaluate(
    window,
    window.document,
    window.Node,
    window.MutationObserver,
    window.fetch ? window.fetch.bind(window) : undefined,
    console,
    window.setTimeout.bind(window),
    window.clearTimeout.bind(window),
  )

  assert.ok(registration, 'bundle registers itself with the module loader')

  const reactRequire = (specifier) => {
    if (specifier === 'react') return react
    if (specifier === 'react-dom') return reactDom
    throw new Error('unexpected require: ' + specifier)
  }
  const exports = registration.factory(reactRequire)
  return { dom, window, document: window.document, exports, registration }
}

/** Minimal client context: effect runs immediately, slots capture registration. */
function fakeCtx() {
  const state = { injectedSlot: null, registered: null, cleanups: [] }
  const ctx = {
    effect(fn) {
      const cleanup = fn()
      state.cleanups.push(cleanup)
      return cleanup
    },
    slots: {
      inject(slot, factory) {
        state.injectedSlot = slot
        const reg = factory()
        state.registered = reg
        return reg
      },
      register(options, component) {
        return { options, component }
      },
    },
    logger: { info() {}, warn() {} },
  }
  return { ctx, state }
}

/**
 * Stand-in for a host Think block. The row click listener mirrors the host's
 * React onToggle: it flips data-expanded / data-open / aria-expanded and
 * mounts or unmounts the body, exactly as DisclosureRow + ReasoningRow do.
 */
function makeThink(doc, { expanded = false, text = 'We still need to check the grid keyboard id and the frame payload literal.' } = {}) {
  const root = doc.createElement('div')
  root.setAttribute('data-variant', 'think')
  root.setAttribute('data-state', 'ok')
  if (expanded) root.setAttribute('data-expanded', 'true')

  const wrapper = doc.createElement('div')
  wrapper.className = 'smN4VW_root'
  if (expanded) wrapper.setAttribute('data-open', 'true')

  const header = doc.createElement('div')
  header.className = 'smN4VW_header'
  header.setAttribute('data-disclosure-header', 'true')
  header.innerHTML =
    '<div class="smN4VW_row kGRPZa_row" data-disclosure-row="true" data-expandable="true" role="button" tabindex="0" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
      '<span class="smN4VW_leading kGRPZa_leading"><svg width="14" height="14" aria-hidden="true"></svg></span>' +
      '<span class="g68uvG_root"><span class="g68uvG_content"><span class="g68uvG_text smN4VW_title kGRPZa_title">Think</span></span></span>' +
    '</div>'

  const row = header.querySelector('[data-disclosure-row]')
  wrapper.appendChild(header)

  let body = null
  if (expanded) {
    body = doc.createElement('div')
    body.className = 'kGRPZa_thinkBody'
    const md = doc.createElement('div')
    md.className = 'ravjaa_markdown ravjaa_compact'
    md.textContent = text
    body.appendChild(md)
    wrapper.appendChild(body)
  }
  root.appendChild(wrapper)

  row.addEventListener('click', () => {
    const willOpen = !root.hasAttribute('data-expanded')
    if (willOpen) {
      root.setAttribute('data-expanded', 'true')
      wrapper.setAttribute('data-open', 'true')
      row.setAttribute('aria-expanded', 'true')
      if (!body) {
        body = doc.createElement('div')
        body.className = 'kGRPZa_thinkBody'
        const md = doc.createElement('div')
        md.className = 'ravjaa_markdown ravjaa_compact'
        md.textContent = text
        body.appendChild(md)
        wrapper.appendChild(body)
      }
    } else {
      root.removeAttribute('data-expanded')
      wrapper.removeAttribute('data-open')
      row.setAttribute('aria-expanded', 'false')
      if (body) {
        body.remove()
        body = null
      }
    }
  })

  return {
    root,
    row,
    wrapper,
    get body() { return body },
  }
}

const describeOrSkip = jsdom ? describe : describe.skip

describeOrSkip('dsh-plugin-auto-expand-think client bundle', () => {
  it('exports the contract and registers into the display settings slot', () => {
    const { exports } = boot()
    const { ctx, state } = fakeCtx()
    exports.apply(ctx)

    assert.equal(exports.name, 'dsh-plugin-auto-expand-think')
    assert.deepEqual(exports.inject, ['slots'])
    assert.equal(typeof exports.apply, 'function')

    assert.equal(state.injectedSlot, 'settings.general.group.display.item')
    assert.equal(state.registered.options.name, 'settings.general.group.display.item')
    assert.equal(state.registered.options.id, 'auto-expand-think')
    assert.equal(state.registered.options.order, 40)
    assert.equal(typeof state.registered.component, 'function')
  })

  it('auto-expands a collapsed Think block as it appears (default on)', async () => {
    const { document, exports } = boot()
    const { ctx } = fakeCtx()
    exports.apply(ctx)

    const think = makeThink(document, { expanded: false })
    document.body.appendChild(think.root)

    const opened = await waitFor(() => think.root.getAttribute('data-expanded') === 'true')
    assert.ok(opened, 'a newly appearing collapsed block is auto-expanded')
    assert.equal(think.row.getAttribute('aria-expanded'), 'true')
    assert.ok(think.wrapper.hasAttribute('data-open'), 'data-open is set on the disclosure root')
    assert.ok(think.body, 'the expanded body renders through the host toggle')
  })

  it('does not re-open a block the user manually collapsed, but still opens new ones', async () => {
    const { window, document, exports } = boot()

    // jsdom events are always untrusted and isTrusted is a non-configurable IDL
    // getter, so capture the engine's document click listener and deliver the
    // trusted capture-phase half of a user gesture directly. The real
    // think.row.click() below runs the host/fixture toggle; its synthetic event
    // is untrusted, so the engine's own listener ignores it for marking.
    const realAdd = document.addEventListener.bind(document)
    let clickCapture = null
    document.addEventListener = (type, fn, capture) => {
      if (type === 'click' && capture === true) clickCapture = fn
      return realAdd(type, fn, capture)
    }

    const { ctx } = fakeCtx()
    exports.apply(ctx)

    const think = makeThink(document, { expanded: false })
    document.body.appendChild(think.root)
    assert.ok(await waitFor(() => think.root.hasAttribute('data-expanded')))

    // Trusted capture phase marks the block user-owned; the host toggle collapses.
    assert.equal(typeof clickCapture, 'function', 'engine registered a capture click listener')
    clickCapture({ isTrusted: true, target: think.row })
    think.row.click()

    assert.equal(think.root.hasAttribute('data-expanded'), false, 'the host toggle collapses immediately')
    assert.equal(think.row.getAttribute('aria-expanded'), 'false')

    await sleep(240) // let the debounced observer scan after the collapse mutations
    assert.equal(think.root.hasAttribute('data-expanded'), false, 'the plugin does not fight a manual collapse')
    assert.equal(think.wrapper.hasAttribute('data-open'), false)
    assert.equal(think.body, null)

    // The engine stays active for a newly appearing, untouched block.
    const second = makeThink(document, { expanded: false })
    document.body.appendChild(second.root)
    assert.ok(await waitFor(() => second.root.hasAttribute('data-expanded')), 'new blocks still auto-expand')
    assert.equal(think.root.hasAttribute('data-expanded'), false, 'the manually collapsed block stays collapsed')
  })

  it('is off with stored 0 and the settings switch enables it and persists', async () => {
    const { window, document, exports } = boot([['dsh-plugin-auto-expand-think', '0']])
    const { ctx, state } = fakeCtx()
    exports.apply(ctx)

    const think = makeThink(document, { expanded: false })
    document.body.appendChild(think.root)
    await sleep(240)
    assert.equal(think.root.hasAttribute('data-expanded'), false, 'disabled: a collapsed block is left alone')

    const React = requireFrom('react')
    const ReactDOM = requireFrom('react-dom')
    const act = React.act || requireFrom('react-dom/test-utils').act

    const container = document.createElement('div')
    document.body.appendChild(container)
    const mount = ReactDOM.createRoot(container)
    await act(async () => {
      mount.render(React.createElement(state.registered.component))
    })

    const sw = container.querySelector('[role="switch"]')
    assert.ok(sw, 'the settings row renders a switch')
    assert.equal(sw.getAttribute('aria-checked'), 'false', 'switch reflects the stored off state')
    assert.ok(container.textContent.includes('Auto-expand thinking'), 'row shows its title')

    await act(async () => { sw.click() })

    assert.equal(window.localStorage.getItem('dsh-plugin-auto-expand-think'), '1', 'enabling persists 1')
    assert.equal(sw.getAttribute('aria-checked'), 'true')

    assert.ok(await waitFor(() => think.root.hasAttribute('data-expanded')), 'enabling expands the waiting block')
    assert.equal(think.row.getAttribute('aria-expanded'), 'true')

    await act(async () => { mount.unmount() })
  })

  it('disconnects the observer and removes listeners on effect cleanup', async () => {
    const { document, exports } = boot()
    const { ctx, state } = fakeCtx()
    exports.apply(ctx)

    const first = makeThink(document, { expanded: false })
    document.body.appendChild(first.root)
    assert.ok(await waitFor(() => first.root.hasAttribute('data-expanded')))

    for (const cleanup of state.cleanups) cleanup()

    const second = makeThink(document, { expanded: false })
    document.body.appendChild(second.root)
    await sleep(240)
    assert.equal(second.root.hasAttribute('data-expanded'), false, 'no auto-expand after the observer is disconnected')
  })
})
