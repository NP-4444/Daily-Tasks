# Daylight

A personal task and date planner with a soft green and light blue theme.

## Run locally

Serve this folder with a static web server (ES modules and Firebase require a
web origin; opening `index.html` directly as a file is not supported).

## Set up sign-in

1. Create a Firebase project and register a Web app in the Firebase console.
2. In **Authentication → Sign-in method**, enable **Email/Password**.
3. Copy the web app configuration into `firebase-config.js`, replacing the
   placeholder values.
4. Add the hostname you serve the app from to **Authentication → Settings →
   Authorized domains** in Firebase.

The first visit asks for an email and password and creates the account. The
browser remembers that email, and later visits ask only for the password.
Passwords are never stored by the app. Sign-in is kept in memory, so a reload
or a new visit requires the password again. Use **Sign out** to lock the
planner before leaving it open.

Firebase config values used by a web app are public; authentication security
comes from Firebase, not from hiding these values. Planner tasks and dates are
still stored locally in the browser, separated by Firebase account. They are
not uploaded or synchronized between devices. Any planner data saved before
sign-in is moved into the first Firebase account used in that browser.

## Using the planner

- Add tasks and choose their priority. Inserting a task moves existing tasks at
  that priority and below down one place.
- Add dated reminders; upcoming dates are listed soonest first, with past dates
  kept below them.
- Remove tasks and reminders with the × button beside each item.