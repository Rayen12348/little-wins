"use strict";
const { contextBridge, ipcRenderer, webUtils } = require("electron");
const call = (name) => (...args) => ipcRenderer.invoke(name, ...args).then((r) => {
  if (r.error) throw new Error(r.error);
  return r.value;
});
contextBridge.exposeInMainWorld("desktop", {
  list: call("list"), add: call("add"), update: call("update"), remove: call("remove"),
  openFolder: call("openFolder"), exportMarkdown: call("exportMarkdown"), saveBackup: call("saveBackup"),
  listNotes: call("listNotes"), addNote: call("addNote"), updateNote: call("updateNote"), removeNote: call("removeNote"),
  albums: call("albums"), findAlbums: call("findAlbums"), addAlbum: call("addAlbum"), addAlbumFolder: call("addAlbumFolder"),
  removeAlbum: call("removeAlbum"), fetchTrack: call("fetchTrack"), trackTrouble: call("trackTrouble"),
  books: call("books"), findBooks: call("findBooks"), addBook: call("addBook"), addBookFile: call("addBookFile"), giveBookFile: call("giveBookFile"), updateBook: call("updateBook"), removeBook: call("removeBook"), bringBookBack: call("bringBookBack"), openBook: call("openBook"), bookPart: call("bookPart"),
  fromClipboard: call("fromClipboard"), drawers: call("drawers"), putChosen: call("putChosen"), writeSlip: call("writeSlip"), readSlip: call("readSlip"), rewriteSlip: call("rewriteSlip"), placeThing: call("placeThing"), moveThing: call("moveThing"), renameThing: call("renameThing"),
  nameDrawer: call("nameDrawer"), throwAway: call("throwAway"), openThing: call("openThing"), showThing: call("showThing"), openDrawer: call("openDrawer"),
  // Something dropped or pasted: a real file is copied from where it is, a picture that only exists on the clipboard is handed over whole.
  async putIn(n, file, lies) { const from = webUtils.getPathForFile(file); return from ? call("putFile")(n, from, lies) : call("putBytes")(n, file.name || "picture.png", new Uint8Array(await file.arrayBuffer()), lies); },
  // The place behind a book. A real file is taken from where it is, not copied; what is only on the clipboard is handed over.
  nook: call("nook"),
  async stash(file) { const from = webUtils.getPathForFile(file); return from ? call("nook")("put", from) : call("nook")("putBytes", file.name || "picture.png", new Uint8Array(await file.arrayBuffer())); },
  plan: call("plan"), backupRest: call("backupRest"), restoreRest: call("restoreRest"),
  getSettings: call("getSettings"), setSettings: call("setSettings"),
  hide: call("hide"), fullscreen: call("fullscreen"),
  ready: () => ipcRenderer.send("ready"),
  onCommand: (fn) => ipcRenderer.on("command", (_e, c) => fn(c)),
});
