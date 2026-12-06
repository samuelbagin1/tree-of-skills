# Tree of Skills

A local dashboard for browsing and grouping your Codex and Claude Code skills. Built with React, Vite, Tailwind CSS, shadcn/ui, and Vercel UI SDK tabs.

## Open from the Mac Dock

Open **Tree of Skills.app** in Finder, or drag it to the app side of the Dock. The launcher starts the local server using your installed Node.js and opens the dashboard in its own window. Closing the window stops the server. Daily use takes no Terminal or npm commands.

Keep the built project and its dependencies on disk. To recreate the launcher after a fresh checkout, build the dashboard using the commands below, then run `sh macos/build-app.sh` on a Mac with Xcode Command Line Tools.

## Run in a browser

Use Node.js 22.12 or newer.

```sh
npm install
npm run build
npm start
```

Open <http://127.0.0.1:4173>. For development, run `npm run dev`. The normal server and dev server bind to `127.0.0.1`.

On a fresh checkout, use `npm run seed` once to generate the starter graph from your own skill library, or choose **Run curator** in the dashboard. The generated graph and any edits to the curator prompt are stored locally under `data/` and ignored by Git.

The interface uses the AstraUltra dark design tokens. To use the optional Helvetica Now fonts from your local design-system package, place its `fonts.css` and referenced font files together in `src/design-system.local/` before building. Git ignores that directory, and builds without it use the system font stack.

## Browse the library

- **Filesystem** scans your home directory on page load. It shows `~/.codex/skills`, `~/.claude/skills`, the skill-bearing paths in their plugin caches, and the shared Codex directory `~/.agents/skills`. Skill links and cached copies appear at their installed paths. Select a `SKILL.md` file to read its description in the side pane, then choose **Detail** for the full file, including Markdown tables. Select an MCP configuration file to see its server switches. Use **Rescan installed skills** to reload skills and MCP configuration during a session.
- **Graph** renders `data/communities.md` as a pannable tree. Drag the canvas or use a trackpad to move left, right, up, or down. Select a community and topic to reveal the connected skills. Select a skill to show the fixed preview, then choose **Detail** for the full file. Double-click a community or topic, or press `F2` with its node focused, to edit its name and description. New paths appear under **Unassigned** until they are classified.
- **Search** opens from the navbar or with `⌘K` / `Ctrl+K`. Name matches appear first, followed by matching content lines and known repository sources. Search also accepts author names, GitHub handles, and GitHub URLs.
- **MCP** lists configured servers and provides the same switches as the MCP branch in Graph and the configuration entries in Filesystem. Codex settings apply to the scope shown for the server. Claude Code switches apply to the project containing this app. Start a new CLI session to use the saved settings.

## Run the curator

Edit the agent prompt in **Settings** or in `data/agent.md`. The dashboard uses `data/agent.default.md` until a local prompt is saved. Open **Run curator** and choose **Claude Code CLI** or **Codex CLI**. The chosen CLI must be available on the server’s `PATH` and configured with its account or model. The dashboard passes the saved prompt, skill names, folder names, and short descriptions to the CLI. The selected CLI can send that input to its model provider. Browsing and editing work locally without running either CLI.

The curator must return one assignment for each inventory entry. The dashboard validates the result and writes `data/communities.md` only after classification succeeds. The Markdown graph uses level-two headings for communities, level-three headings for topics, blockquotes for descriptions, and `skill:` links for installed paths. Reload or rescan after editing the file directly. If the file is absent, `npm run seed` generates a starter graph from the current inventory without invoking a model.
