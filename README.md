# dsh-plugin-auto-expand-think

A DeepSeek Harness plugin that automatically opens **Think** (assistant
reasoning) blocks when they appear in the chat, with a settings switch.

- **Settings > General > Display > Auto-expand thinking** controls the
  feature. It is on by default; turn it off to keep reasoning collapsed.
- The setting persists in the browser (localStorage) and applies to all
  sessions.
- Blocks you collapse yourself stay collapsed; the plugin only opens
  untouched blocks, by invoking the host's own disclosure toggle. It never
  edits message content.
- Browser-side only: the host half is a no-op, and uninstalling restores the
  default behavior.

## Install

In DSH: **Plugins > Add plugin > local directory**, and point at this folder.
Open a new session afterwards. The switch appears in
**Settings > General > Display**.

## Test

Run **npm test** (node test/client.test.mjs). The suite uses jsdom and
react-dom from this package's devDependencies or the workspace shared
**.test-deps** install; it skips cleanly when they are unavailable.
