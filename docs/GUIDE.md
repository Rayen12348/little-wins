# Little Wins

A candlelit desk with a shelf of books and a record player, as a desktop app. Every book on the shelf opens: four are yours to write in (little wins, today, notes, habits), the rest are real books to read. Grew out of the "Little Wins" artifact.

    ./install.sh            put it in the launcher and on the PATH (--remove undoes it)
    little-wins --help      everything it can do from a terminal or a hotkey
    npm test                storage and command line tests

`bin/little-wins` runs it on the system Electron (`/usr/bin/electronNN`), so on Arch there is nothing to `npm install`. Elsewhere: `npm ci`, then `npx electron .`

## The room
Click a book to take it down, Esc or the "shelf" tab to put it back. Click the candle to blow it out or light it.
Click the crate to leaf through your records, and the player to come close to it. Drag the arm onto the record: where you put it is where it plays. The knobs are power and volume.

1 to 4 the books, M the player, A the crate, Space needle up or down, B turn the record over, left/right skip a track (or leaf through the crate), up/down volume, Enter plays the record in front, Esc back.

Prefer the plain desk? Settings, desk, anything but "candlelit room". It is also what you get where 3D graphics do not work.

## Drawers
The desk has three. Click one (or D, or the wheel downwards) and it slides out; click its front or Esc and it shuts. Left/right for the next one.
Drop files or pictures into it, paste, write a slip (N), or choose a file. A picture lies there as a print, words as a slip, a web address as a luggage tag, sound as a cassette, documents as papers, anything else in a small box. Drag things about; they stay where you leave them. Click one to look at it, write on it, play it, rename it, move it to another drawer or throw it away (to the Trash). Click a drawer's name to change it. Dropping something on a shut drawer puts it in too.
What you put in is copied; the original stays where it was. A drawer is a plain folder, `drawers/1` to `3` in the diary's folder, so files put there by hand are in it as well.

## The place behind a book
Ctrl+K, "make a hiding place behind a book": take hold of a book, draw it down towards you, and choose the words that open it. From then on that book, pulled the same way, opens a tray under the shelf. A click still opens it to read, every other book only gives a little, and Ctrl+K does not mention it again.
Write notes in it (N), paste, or drop files on it. A file is encrypted, read back to be sure, and then removed from where it was, not to the Trash; on Linux its thumbnails and its line among the recent files go too. Pictures, sound, film and notes open in there, from memory. Anything else has to be taken out first, which makes it an ordinary file again.
It shuts when you leave it, when the window is hidden, and after five minutes alone. The words are kept nowhere: **if you forget them, nobody can get it back.** If the book leaves the shelf, any book will do.
It is kept in `.bindery/` in the diary's folder: files with meaningless names (AES-256-GCM, the key from your words by scrypt). Copy that folder to back it up, since the diary's own backup leaves it out; delete it to start again with nothing.
What it cannot undo: copies elsewhere (cloud, backups, snapshots, a clipboard history), a name in the `locate` index until that is next refreshed, and what an expert might recover from a disk that is not itself encrypted.

## Books
The shelf starts with classics that are free to read. The text of one is fetched from Project Gutenberg the first time it is opened, and kept.
Add any other book from the card on the upper shelf (or Ctrl+K, "add a book"): search Open Library and Project Gutenberg, or take an EPUB, PDF or text file. Searches go to those two; nothing you write does. EPUB and text open here, a PDF in your PDF viewer.
Yours stand first; when the shelf is full they take the place of the classics, which can still be found with Ctrl+K.
S or the wheel to come close to the shelf. In a book: click a page, the arrows or the wheel to turn, C contents, + and - letter size, Home your own page, Esc back on the shelf. It opens again where you stopped.
Each book is a folder in `books/` in the diary's folder: `book.json` (place, rating, thoughts), its cover and its text.

## Records
Albums come from YouTube Music (the catalogue Metrolist uses) or from a folder of music on this computer. Searches and track requests go to YouTube; nothing you write does.
Needs `yt-dlp` for YouTube Music and `ffmpeg` for folders. Tracks are fetched one at a time into a temporary folder that is emptied on quit. YouTube sometimes refuses for a while; folders always work.
The crate is `albums/` in the diary's folder: one folder per record, with `album.json` and its cover.

## Keys in the books
Ctrl+K (or ?, or the + on the edge) one box for anything, Ctrl+Z undo what was just removed,
1 to 4 the tabs (wins, today, notes, habits), N write a win (a new note in the notes tab), F or / find, Y the year, R look back, arrows turn pages, Esc close, F11 fullscreen, Ctrl+W close the window.

## Files
- `main.js` window, tray, reminder, commands. `preload.js` is all the page may ask for.
- `store.js` reads and writes the wins: `~/Documents/Little Wins/YYYY-MM/*.json` with a `.png` beside each picture.
- `planner.js` reads and writes the rest, in the same folder: `notes/*.md` (plain Markdown, `- [ ]` for boxes) and `planner.json` (habits, moods, to-dos).
- `books.js` finds books, fetches and opens them; `app/js/reader.js` and `css/reader.css` lay them out in pages; `app/js/room/library.js` binds them and puts them on the shelf; `app/room/classics.json` is the list it starts with.
- `drawers.js` keeps the drawers; `app/js/room/drawers.js` builds them and what lies in them, `app/js/thing.js` is one of those things up close.
- `nook.js` keeps the place behind a book; `app/js/room/nook.js` is the tray.
- `tools/bind.js` draws the old leather bindings of the four diaries (`app/art/old`) from `tools/bind.html`. The plain desk keeps the modern notebook (`app/art/out`).
- `albums.js` finds albums, keeps the crate and hands their sound to the page.
- `app/js/room/` the room, in three.js (`app/vendor/three`): `scene` puts it together, `shelf`, `candle` and `deck` are the things in it, `records` plays them, `sound` is what you hear, `room` is what you can do. Models and materials: `app/room/CREDITS.txt`.
- `app/` the page. The tabs are `js/{sections,today,notes,habits,days}.js` and `css/sections.css`; `js/quick.js` is the box for anything, `js/flair.js` the page turn, undo line and paper bits; `js/cards.js` and `css/desktop.css` are new too; the rest is adapted from the artifact.
- `app/fonts/` handwriting fonts, each under the SIL Open Font License (`OFL-*.txt`).

For trying things without touching the real diary: `LITTLE_WINS_DIR` and `LITTLE_WINS_PROFILE`.

## A hotkey from anywhere
Bind a key in your desktop to `little-wins --quick`: the box for anything opens over whatever you are doing.
