#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js is not installed. Get it from https://nodejs.org"; exit 1; }
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)" || { echo "Node.js 22.18 or newer is needed."; exit 1; }
echo "Checking dependencies..."
npm install --no-audit --no-fund
npm run dev
