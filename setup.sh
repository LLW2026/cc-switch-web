#!/bin/bash
set -e

echo "=== CC-Switch Web Setup ==="

# Install server dependencies
echo "Installing server dependencies..."
npm install

# Install client dependencies and build
echo "Installing client dependencies..."
cd client && npm install && npm run build && cd ..

# Create data directory
mkdir -p data
chmod 700 data

echo ""
echo "Setup complete! Start with:"
echo "  npm start"
echo ""
echo "Then open http://localhost:9100 in your browser."
