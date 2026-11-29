# chm

An exhibition site for *Can't Help Myself*, a series of small programs about the ways people quietly fall apart. Each piece is presented as an ordinary app on an ordinary-looking desktop.

![The desktop with The Diary open, and the padded-room screensaver](docs/demo.png)

**Live:** https://maiyasaliha.github.io/chm

## Overview

The site looks like a plain home computer. Each artwork is an app: open it and it runs, with tabs for its source code and my artist notes. Leave the computer alone and it fades into a screensaver: a padded cell with a glass cube and a small figure trapped inside, which falls whichever way you spin the cube.

The first piece is [The Diary](https://github.com/maiyasaliha/TheDiary), a command-line diary whose entries corrupt each time they are recalled.

## Tech stack

Plain HTML, CSS and JavaScript modules, with no build step. [Pyodide](https://pyodide.org) 0.26.4 runs the Python pieces in the browser, and [three.js](https://threejs.org) r128 draws the screensaver. Both are bundled in `vendor/`, unmodified. Hosted on GitHub Pages.

## Architecture

Each project lives in its own repo. The site reads its `.py` files and `NOTES.md` from GitHub when the app is opened, so a push to the project's repo updates the site with nothing copied in. Python runs in a background worker in the visitor's browser, and anything the program writes is saved in that browser only.

```mermaid
flowchart LR
  P["js/projects.js<br/>list of pieces"] --> D["js/desktop.js<br/>icons, windows, tabs"]
  D --> G["js/github.js"]
  G -->|".py files, NOTES.md"| R[("project repo<br/>on GitHub")]
  D -->|"app tab"| X["js/runner.js<br/>terminal"]
  X -->|"input() pauses"| W["js/py-worker.js<br/>Pyodide in a worker"]
  X -.->|"fallback"| H["py/runner.py<br/>replay harness"]
  X <-->|"saved state"| L[("localStorage")]
  D -->|"right-click"| S["js/screensaver.js<br/>three.js"]
```

## Running locally

ES modules need a server, not `file://`:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

To add a piece, add an entry to `js/projects.js` pointing at its public repo and the file to run.

## Engineering decisions

- **A worker so `input()` can pause.** The page can't block waiting for typing, but a worker can. Python runs in a worker that sleeps on `Atomics.wait` until the page writes the answer into shared memory, so programs run unchanged and only once. Shared memory needs a cross-origin-isolated page, which GitHub Pages can't set headers for, so `coi-serviceworker.js` adds them.
- **Replay as a fallback.** Where isolation isn't available, the program is re-run from the start on every Enter with all the answers so far, and only the new output is shown. The clock is frozen at each step and the random seed is fixed for the session, so each replay matches the last.
- **Live code, with a fallback.** Files come from the project's repo on each visit, not from a copy. GitHub's file listing is rate-limited per visitor, so each project also lists its known files to use when the limit is hit.
- **Self-hosted runtime.** Pyodide and three.js are bundled instead of loaded from a CDN, so the site doesn't depend on another host staying up.

## Limitations

- The first visit reloads the page once, while the service worker that enables isolation installs.
- In the replay fallback, cost grows with the session: the 50th command re-runs the previous 49.
- One Python worker is shared, so only one piece can run at a time.
- Only Python standard-library programs run. Installing packages isn't supported.
- A push can take about 5 minutes to appear, because GitHub caches the raw files.
- Saved state lives in one browser and isn't shared between visitors.
