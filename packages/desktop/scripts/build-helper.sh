#!/usr/bin/env bash
# Compiles the small Swift helper that names the frontmost app and sends Cmd+V. macOS only.
set -euo pipefail
cd "$(dirname "$0")/.."
swiftc -O -target arm64-apple-macos13 -o native/saymd-helper native/helper.swift
chmod +x native/saymd-helper
