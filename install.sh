#!/bin/sh
# Puts Little Wins in the app launcher and on the PATH, for this user only. `./install.sh --remove` undoes it (your wins stay).
set -e
here=$(dirname "$(readlink -f "$0")")
bin=$HOME/.local/bin/little-wins
data=${XDG_DATA_HOME:-$HOME/.local/share}
desk=$data/applications/little-wins.desktop
icon=$data/icons/hicolor/512x512/apps/little-wins.png
if [ "$1" = "--remove" ]; then rm -f "$bin" "$desk" "$icon"; echo "removed"; exit 0; fi
mkdir -p "$(dirname "$bin")" "$(dirname "$desk")" "$(dirname "$icon")"
ln -sfn "$here/bin/little-wins" "$bin"
cp "$here/icon.png" "$icon"
cat > "$desk" <<D
[Desktop Entry]
Type=Application
Name=Little Wins
GenericName=Diary
Comment=A pocket diary for the good moments
Exec="$here/bin/little-wins" %F
Icon=little-wins
Terminal=false
Categories=Utility;
Keywords=diary;journal;notes;wins;gratitude;
StartupWMClass=little-wins
Actions=write;clip;snap;random;

[Desktop Action write]
Name=Write a win
Exec="$here/bin/little-wins" --write

[Desktop Action clip]
Name=Keep the clipboard
Exec="$here/bin/little-wins" --clip

[Desktop Action snap]
Name=Snap part of the screen
Exec="$here/bin/little-wins" --snap

[Desktop Action random]
Name=Show me an old one
Exec="$here/bin/little-wins" --random
D
command -v update-desktop-database >/dev/null && update-desktop-database "$(dirname "$desk")" 2>/dev/null || true
echo "installed: search for Little Wins in your launcher, or run little-wins"
