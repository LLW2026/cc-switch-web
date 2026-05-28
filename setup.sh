#!/bin/bash
set -e

echo "=== CC-Switch Web Setup ==="

# Install server dependencies
echo "Installing server dependencies..."
npm install

# Install client dependencies and build
echo "Installing client dependencies..."
cd client && npm install && npm run build && cd ..

# Create config.json if not exists
if [ ! -f config.json ]; then
  cp config.example.json config.json
  echo ""
  echo "Created config.json — please edit it with your machine details:"
  echo "  vim config.json"
fi

echo ""
echo "Setup complete! Start with:"
echo "  npm start"
echo ""
echo "Then open http://localhost:9100 in your browser."
