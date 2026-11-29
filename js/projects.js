/* Every project is one app on the desktop.
   To add a piece: add an entry here. Its code is read live from its GitHub repo,
   so pushing to that repo updates the site; nothing is copied in.

   id      short name used in the page address (#diary)
   name    label under the icon and in the window title
   icon    which drawing to use (see ICONS in desktop.js)
   repo    GitHub owner/name; it must be public for the site to read it
   branch  branch to read from
   entry   the file to run when the app opens
   notes   a Markdown file in the repo shown in the Notes tab (optional; empty if missing)
   files   fallback list of files, used only if GitHub's file listing is unavailable
   size    window width and height on a desktop screen */
export const PROJECTS = [
  {
    id: 'diary', name: 'Diary', icon: 'diary',
    repo: 'maiyasaliha/TheDiary', branch: 'main', entry: 'program.py', notes: 'NOTES.md',
    files: ['program.py', 'diary.py', 'memory_engine.py', 'retelling.py', 'confabulator.py'],
    size: [680, 480]
  }
];
