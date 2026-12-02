#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p "native/Housequeue Bridge.app/Contents/MacOS"
swiftc -target "$(uname -m)-apple-macosx14.0" native/bridge.swift -o 'native/Housequeue Bridge.app/Contents/MacOS/HousequeueBridge'
codesign --force --sign - 'native/Housequeue Bridge.app'
