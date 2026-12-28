# Auto-expand thinking

Think blocks (the assistant's reasoning, shown with a **Think** header) are
normally collapsed when they appear in the chat. This plugin opens them
automatically and adds a switch to control it.

## Where the switch is

Open **Settings > General > Display** and find **Auto-expand thinking**. The
switch is on by default. Turn it off to keep Think blocks collapsed until you
open them yourself; the choice is remembered in this browser.

## How it behaves

- While on, every collapsed Think block opens as it appears: the live
  streaming reasoning tail, and blocks rendered when you open an old session
  or scroll through the transcript.
- If you collapse a block yourself, the plugin leaves that block collapsed.
  It will not re-open a block you manually toggled. New blocks are still
  opened automatically.
- Turning the switch off stops future automatic opens. Blocks that are
  already open stay open; the plugin never force-closes content.
- The plugin only invokes the same disclosure toggle you click yourself; it
  does not modify message content. It is browser-side only, and uninstalling
  it restores the default collapsed behavior completely.

## Notes

- The preference is stored per browser (localStorage key
  **dsh-plugin-auto-expand-think**) and applies to every session.
- Keyboard users can still toggle a focused Think header with Enter or Space;
  a manual keyboard toggle is respected the same way as a pointer click.
- If a long transcript virtualizes a block out of view and it is later
  remounted, a block you had collapsed may be treated as a newly appearing
  block; toggling it once more marks it as manually handled for that view.
