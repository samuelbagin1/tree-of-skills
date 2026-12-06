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

## Browse the library

- **Filesystem** scans your home directory on page load. It shows `~/.codex/skills`, `~/.claude/skills`, the skill-bearing paths in their plugin caches, and the shared Codex directory `~/.agents/skills`. Skill links are followed and appear at their installed paths. Cached copies have their own entries. Supporting files appear under the folders that contain them. Select **Rescan installed skills** in the header to pick up additions and removals during a session.
- **Communities** renders `data/communities.md` as a tree. Select a community, then a topic, then a skill to preview its `SKILL.md`. New paths appear under **Unassigned** until they are classified. Use **Find a skill** or `⌘K` / `Ctrl+K` to search the whole inventory.

## Run the curator

Edit the agent prompt in **Settings** or in `data/agent.md`. The dashboard uses `data/agent.default.md` until a local prompt is saved. Open **Run curator** and choose **Claude Code CLI** or **Codex CLI**. The chosen CLI must be available on the server’s `PATH` and configured with its account or model. The dashboard passes the saved prompt, skill names, folder names, and short descriptions to the CLI. The selected CLI can send that input to its model provider. Browsing and editing work locally without running either CLI.

The curator must return one assignment for each inventory entry. The dashboard validates the result and writes `data/communities.md` only after classification succeeds. The Markdown graph uses level-two headings for communities, level-three headings for topics, and `skill:` links for installed paths. Reload or rescan after editing the file directly. If the file is absent, `npm run seed` generates a starter graph from the current inventory without invoking a model.
