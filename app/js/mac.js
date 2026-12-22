// On a Mac the Command key does what Ctrl does elsewhere. Loaded before everything else, so all the key handlers see it.
if (/^Mac/.test(navigator.platform)) addEventListener("keydown", (e) => {
  const typing = e.target.closest?.("input, textarea, [contenteditable]"), k = e.key.toLowerCase();
  if (!e.metaKey || e.ctrlKey || !(["k", "w", "f", "enter"].includes(k) || (k === "z" && !typing))) return;
  Object.defineProperties(e, { ctrlKey: { value: true }, metaKey: { value: false } });
}, true);
