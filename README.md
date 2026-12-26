# Emergenz — Full-Stack Developer Workspace

Emergenz is a responsive, browser-based developer workspace for creating, editing, running, and managing code from one interface.

## Features

- Multi-file browser workspace and code editor
- Run and preview supported files
- GitHub sign-in using OAuth
- Browse repositories and commit files through a server-side GitHub API proxy
- Account-scoped cloud workspace storage using SQLite
- Optional AI assistant through an OpenAI-compatible API endpoint
- Responsive interface for desktop and mobile

## Technology

- Frontend: HTML, CSS, JavaScript
- Backend: Node.js, Express
- Database/session storage: SQLite
- Integrations: GitHub OAuth/API; optional AI provider; Piston code execution service

## Project structure

```text
.
├── public/
│   └── index.html
├── data/                 # Created at runtime; ignored by Git
├── .env.example
├── .gitignore
├── package.json
├── server.js
├── README.md
├── LICENSE
└── SECURITY.md
```

## Run locally

**Requirements:** Node.js 20 or newer and npm.

1. Clone this repository:
   ```bash
   git clone https://github.com/YOUR-USERNAME/emergenz-developer-workspace.git
   cd emergenz-developer-workspace
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your environment file:
   ```bash
   cp .env.example .env
   ```
   On Windows PowerShell, use `Copy-Item .env.example .env`.
4. Set `SESSION_SECRET` in `.env` to a unique random string of at least 32 characters.
5. Start the application:
   ```bash
   npm start
   ```
6. Open `http://localhost:3000`.

## Optional GitHub OAuth setup

GitHub sign-in is optional for local-only use. To enable it:

1. Create an OAuth App in GitHub Developer Settings.
2. For local development, set the callback URL to:
   `http://localhost:3000/api/auth/github/callback`
3. Put the OAuth client ID and secret in `.env`.
4. Ensure `GITHUB_CALLBACK_URL` matches the callback URL configured in GitHub.
5. Restart the server and use the GitHub sign-in option in Emergenz.

For deployment, use your HTTPS domain for `APP_ORIGIN` and the OAuth callback URL. Never commit `.env` or expose OAuth secrets in frontend code.

## Optional AI integration

The AI assistant requires a trusted OpenAI-compatible chat-completions endpoint. Configure `AI_API_URL`, `AI_API_KEY`, and `AI_MODEL` on the server. Keep the API key exclusively in server-side environment variables.

## Validation

Run the server syntax check with:

```bash
npm run check
```

Then test the application locally, including mobile layout, file editing, preview/run, OAuth, cloud save/load, and API error states.

## Security and deployment notes

- Use HTTPS in production and a strong, unique `SESSION_SECRET`.
- Keep `.env`, database files, session data, and user workspace data out of Git.
- Use a host with persistent storage for SQLite, and back up the `data/` directory securely.
- Review third-party code execution and AI provider privacy implications before sending source code.
- This is a project you deploy and operate; publishing the repository does not automatically host the application.
- Review `SECURITY.md` before accepting public use.

## Current limitations

This repository is a deployable starter, not a managed hosted service. GitHub OAuth and AI features require your own configuration. SQLite is intended for a small single-instance deployment; larger deployments may need a managed database and additional operational safeguards.

## Author

Created and developed as the **Emergenz** project.
