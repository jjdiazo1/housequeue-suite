#!/usr/bin/env python3
"""Install a Dock-friendly launcher pointing at a stable Housequeue checkout."""
import argparse
import pathlib
import platform
import plistlib
import shutil
import subprocess
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--root', type=pathlib.Path, default=pathlib.Path(__file__).resolve().parents[1])
parser.add_argument('--preview', action='store_true', help='Install a separate app and room on port 4318.')
args = parser.parse_args()
root = args.root.resolve()
node = shutil.which('node')
if not node or int(subprocess.check_output([node, '-p', 'process.versions.node.split(".")[0]'], text=True)) < 24:
    raise SystemExit('Install Node.js 24 or newer first.')
for required in ['src/server.ts', 'node_modules/qrcode', 'native/Housequeue Bridge.app/Contents/MacOS/HousequeueBridge']:
    if not (root / required).exists():
        raise SystemExit(f'Missing {required}. Run npm ci and npm run build:bridge in {root}.')
home = pathlib.Path.home()
logs = home / 'Library/Logs' / ('Housequeue Preview' if args.preview else 'Housequeue')
logs.mkdir(parents=True, exist_ok=True)
label = 'com.housequeue.server.preview' if args.preview else 'com.housequeue.server'
port = 4318 if args.preview else 4317
name = 'Housequeue Preview' if args.preview else 'Housequeue'
agent = home / 'Library/LaunchAgents' / f'{label}.plist'
agent.parent.mkdir(parents=True, exist_ok=True)
config = dict(Label=label, ProgramArguments=[node, str(root / 'src/server.ts')],
              WorkingDirectory=str(root), EnvironmentVariables={'PORT': str(port), 'HOUSEQUEUE_DATA_DIR': str(root / ('work/desktop-preview/data' if args.preview else 'data')), 'PATH': '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'},
              RunAtLoad=False, StandardOutPath=str(logs / 'server.log'), StandardErrorPath=str(logs / 'server.log'))
# Do not interrupt an already running room. The new configuration applies on next login/start.
agent.write_bytes(plistlib.dumps(config))
app = home / 'Applications' / f'{name}.app'
app.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as directory:
    staged = pathlib.Path(directory) / 'Housequeue.app'
    binary = staged / 'Contents/MacOS/Housequeue'
    binary.parent.mkdir(parents=True)
    resources = staged / 'Contents/Resources'
    resources.mkdir()
    subprocess.run(['/usr/bin/swiftc', '-O', '-target', f'{platform.machine()}-apple-macosx14.0', str(pathlib.Path(__file__).resolve().parents[1] / 'native/desktop.swift'),
                    '-o', str(binary)], check=True)
    runner = resources / 'launch.sh'
    shutil.copyfile(pathlib.Path(__file__).with_name('launch-macos.sh'), runner)
    runner.chmod(0o755)
    info = staged / 'Contents/Info.plist'
    metadata = dict(CFBundleExecutable='Housequeue', CFBundlePackageType='APPL',
                    NSAppTransportSecurity={'NSAllowsLocalNetworking': True})
    iconset = pathlib.Path(directory) / 'Housequeue.iconset'
    iconset.mkdir()
    original = pathlib.Path(directory) / 'logo.png'
    subprocess.run(['/usr/bin/swift', str(pathlib.Path(__file__).with_name('render-macos-icon.swift')), str(original)], check=True)
    for size in [16, 32, 128, 256, 512]:
        for scale in [1, 2]:
            icon_name = f'icon_{size}x{size}' + ('@2x' if scale == 2 else '') + '.png'
            subprocess.run(['/usr/bin/sips', '-z', str(size * scale), str(size * scale), str(original), '--out', str(iconset / icon_name)], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(['/usr/bin/iconutil', '-c', 'icns', str(iconset), '-o', str(staged / 'Contents/Resources/Housequeue.icns')], check=True)
    metadata['CFBundleIconFile'] = 'Housequeue.icns'
    metadata.update(CFBundleIdentifier='com.housequeue.launcher.preview' if args.preview else 'com.housequeue.launcher',
                    CFBundleName=name, HousequeuePort=port, HousequeueServiceLabel=label)
    info.write_bytes(plistlib.dumps(metadata))
    subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(staged)], check=True)
    if app.exists():
        shutil.rmtree(app)
    shutil.copytree(staged, app)
print(f'Installed {app}\nDrag it into the Dock. Click to start the room and open the desktop room.')
