#!/bin/bash
cd "$(dirname "$0")"

# Create data directory if needed
mkdir -p data

# Build frontend if dist doesn't exist
if [ ! -d "client/dist" ]; then
  echo "Building frontend..."
  cd client && npm run build && cd ..
fi

echo "Starting CC-Switch Web..."
exec node server/index.js
