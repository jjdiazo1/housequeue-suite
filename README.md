# Housequeue

Housequeue turns a Mac into a shared jukebox. Guests request songs from their phones and Apple Music plays them on the host's Mac. Soundsystem Sala can send that Mac's audio to two speakers and compensate for the difference in delay.

| Component | What it does | Source |
|---|---|---|
| **Housequeue Web** | Hosts the queue, guest room, and QR invite on the local network. Guests join in a browser and use the host's playback session. | `src/`, `public/` |
| **Housequeue Desktop** | Opens the room in a native macOS window with fullscreen support. Starts the Web server on demand and leaves it running when the window closes. The Music bridge handles playback from the host's signed-in Music app. | `native/desktop.swift`, `native/bridge.swift`, `scripts/` |
| **Soundsystem Sala** | Separate speaker calibrator. Routes audio to Bluetooth and wired outputs, adjusts common volume, adds delay to the wired output, and optionally filters Bluetooth to bass. | `native/audio-sync/` |

Desktop has an **Abrir Soundsystem Sala** button. Soundsystem Sala is optional and can also be opened directly for listening outside Housequeue.

## Housequeue Web

On the Mac that plays music, install Node.js 24+ and the Xcode command-line tools. Open Music and sign into Apple Music.

```sh
npm ci
npm run build:bridge
npm start
```

Open `http://localhost:4317`. Guests use the QR invite on the same local network. Grant **Housequeue Bridge** Accessibility access in System Settings so it can control Music. The bridge attempts to add songs in the background. Set `HOUSEQUEUE_ALLOW_MUSIC_FOCUS=1` when starting the server if you want to permit the foreground fallback. Background queueing depends on the Music version and the controls that it exposes.

The server creates the room database and private owner links in `data/`. Keep the links private. Playback is disabled until an authorized participant enables it. Run Housequeue on a trusted local network.

## Housequeue Desktop

After installing dependencies and building the bridge, run:

```sh
python3 scripts/install-macos-launcher.py
```

Open **Housequeue** from your Applications folder. Use the green window button or **Control–Command–F** for fullscreen. Its web session is separate from your usual browser. If you already have a room, open that room's private owner link as needed. Keep the checkout at its installed path. An isolated preview can be installed with `--preview` on port 4318.

## Soundsystem Sala

Install [BlackHole 2ch](https://existential.audio/blackhole/) for the **Usar Música** mode. To build the standalone app:

```sh
native/audio-sync/build.sh "$HOME/Applications/Soundsystem Sala.app"
```

Connect a Bluetooth speaker and plug the wired speaker into the Mac's headphone output. Open **Soundsystem Sala**, select **Probar clics**, and adjust the wired delay until the two clicks line up. Select **Usar Música** to route Mac audio through BlackHole. macOS may ask for microphone permission to read the virtual input. **Detener** returns to the previous output if Soundsystem Sala still owns the route. The Bluetooth bass filter is available in music mode.

This prototype uses the first Bluetooth audio output and the built-in headphone output. A configurable list of speakers, saved settings per device, and a phone receiver are future work.

## Development

Run `npm test` for the Web and queue tests. The desktop window and calibrator require macOS for live verification. Useful contributions include testing the Music bridge across macOS versions, adding output selectors, and testing synchronization on different speakers.
