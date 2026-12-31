#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../docs"
node build.cjs
