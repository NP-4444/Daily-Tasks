# TidyUp

A personal task and date planner with a soft green and light blue theme.

## Run locally

The website starts automatically when this VS Code workspace opens. The
background task keeps the web server attached to VS Code, checks whether
TidyUp is already serving on port 8000, and reports startup errors instead of
claiming success. In remote VS Code workspaces, port 8000 is forwarded and
opened automatically. If automatic tasks are blocked by workspace trust, run
**Start TidyUp website** from the VS Code task list.
Opening `index.html` directly as a file is not supported because ES modules and
Firebase require a web origin.

Run `node scripts/check-website.mjs` to verify that the page has a single app
entry point, initializes Firebase only once, and keeps authentication
persistent across reloads. The server is available while the VS Code host is
running; it cannot stay available if the host or workspace is stopped.

## Set up sign-in

1. Create a Firebase project and register a Web app in the Firebase console.
2. In **Authentication → Sign-in method**, enable **Email/Password**.
3. Add the hostname used to serve the app to **Authentication → Settings →
   Authorized domains**.
4. Copy the web app configuration into `firebase-config.js`.

## Using the planner

- Add tasks and choose their priority. Inserting a task moves existing tasks at
  that priority and below down one place.
- Add dated reminders; upcoming dates are listed soonest first, with past dates
  kept below them.
- Remove tasks and reminders with the × button beside each item.
