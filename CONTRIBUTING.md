# Contributing to CC-Switch Web

Thank you for your interest in contributing!

## Getting Started

1. Fork the repository
2. Clone your fork
3. Install dependencies:
   ```bash
   npm install
   cd client && npm install
   ```
4. Start the dev servers:
   ```bash
   # Terminal 1: Backend
   npm run dev

   # Terminal 2: Frontend (with HMR)
   cd client && npm run dev
   ```

   > **Tip:** For auto-reload during backend development: `npx nodemon server/index.js`

## Development Guidelines

- **Code style:** Follow existing patterns in the codebase
- **Commits:** Use conventional commit messages (`feat:`, `fix:`, `docs:`, etc.)
- **PRs:** Keep pull requests focused on a single change
- **Testing:** Test your changes manually before submitting

## Project Structure

- `server/` — Express backend (Node.js)
- `client/` — Vue 3 frontend (Vite + Tailwind CSS)
- `server/routes/` — API route handlers
- `client/src/components/` — Vue components

## Reporting Issues

- Use GitHub Issues for bug reports and feature requests
- Include steps to reproduce for bugs
- Include your Node.js version and OS

## Security

For security vulnerabilities, please see [SECURITY.md](SECURITY.md).
