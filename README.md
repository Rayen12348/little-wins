# Little Wins

A candlelit desk for your days: write down what went well, tick off habits, read a classic, put on a record. Everything you write stays on your computer.

[![Watch the one-minute film: books fly off the shelf and circle the candle](docs/film.webp)](https://rayen12348.github.io/little-wins/)

**[Watch the one-minute film, with sound](https://rayen12348.github.io/little-wins/)**

![The room: a shelf of books, a candle and a record player](docs/room.jpg)

## Download

| | |
|---|---|
| **Windows** | [Little-Wins-windows.exe](https://github.com/Rayen12348/little-wins/releases/latest/download/Little-Wins-windows.exe) |
| **macOS**, Apple chip (M1 or newer) | [Little-Wins-mac-arm64.dmg](https://github.com/Rayen12348/little-wins/releases/latest/download/Little-Wins-mac-arm64.dmg) |
| **macOS**, Intel | [Little-Wins-mac-x64.dmg](https://github.com/Rayen12348/little-wins/releases/latest/download/Little-Wins-mac-x64.dmg) |
| **Linux**, any | [Little-Wins-linux.AppImage](https://github.com/Rayen12348/little-wins/releases/latest/download/Little-Wins-linux.AppImage) |
| **Linux**, Debian or Ubuntu | [Little-Wins-linux.deb](https://github.com/Rayen12348/little-wins/releases/latest/download/Little-Wins-linux.deb) |

### Windows
Open the file. It is not signed, so Windows may say "Windows protected your PC": choose **More info**, then **Run anyway**.

### macOS
Open the `.dmg` and drag Little Wins into Applications. It is not signed with an Apple certificate, so the first time macOS will refuse to open it: go to **System Settings, Privacy & Security**, scroll down and choose **Open Anyway**.

### Linux
AppImage:

    chmod +x Little-Wins-linux.AppImage
    ./Little-Wins-linux.AppImage

If AppImageLauncher asks whether to integrate it, either answer works. If it asks for FUSE, install `fuse2` (Arch) or `libfuse2` (Debian, Ubuntu), or add `--appimage-extract-and-run`.

Debian or Ubuntu:

    sudo apt install ./Little-Wins-linux.deb

Arch, from the source:

    sudo pacman -S electron git
    git clone https://github.com/Rayen12348/little-wins
    cd little-wins && ./install.sh

## For the record player
Playing albums from YouTube Music needs `yt-dlp`, and playing your own music folders needs `ffmpeg`. The rest works without them.

| | |
|---|---|
| Windows | `winget install yt-dlp.yt-dlp Gyan.FFmpeg` |
| macOS | `brew install yt-dlp ffmpeg` |
| Arch | `sudo pacman -S yt-dlp ffmpeg` |
| Debian, Ubuntu | `sudo apt install yt-dlp ffmpeg` |

## Where your diary is
In `Little Wins`, inside your Documents folder, as plain files. Removing the app leaves them there.

Everything it can do, and every key: [the guide](docs/GUIDE.md).
