import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  createUserWithEmailAndPassword,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";

const STORAGE_KEY = "daylight-planner-v1";
const EMAIL_KEY = "daylight-planner-email";
const PRIORITY_COLOR_COUNT = 6;

const authScreen = document.querySelector("#auth-screen");
const authForm = document.querySelector("#auth-form");
const emailField = document.querySelector("#email-field");
const emailInput = document.querySelector("#email-input");
const passwordInput = document.querySelector("#password-input");
const authSubmit = document.querySelector("#auth-submit");
const emailModeButton = document.querySelector("#email-mode-button");
const passwordResetButton = document.querySelector("#password-reset-button");
const authMessage = document.querySelector("#auth-message");
const plannerContent = document.querySelector("#planner-content");
const plannerHeading = document.querySelector("#planner-heading");
const plannerFooter = document.querySelector("#planner-footer");
const signOutButton = document.querySelector("#sign-out-button");
const themeToggle = document.querySelector("#theme-toggle");
const taskForm = document.querySelector("#task-form");
const taskInput = document.querySelector("#task-input");
const prioritySelect = document.querySelector("#priority-select");
const taskList = document.querySelector("#task-list");
const taskEmpty = document.querySelector("#task-empty");
const dateForm = document.querySelector("#date-form");
const dateTaskInput = document.querySelector("#date-task-input");
const dateInput = document.querySelector("#date-input");
const dateList = document.querySelector("#date-list");
const dateEmpty = document.querySelector("#date-empty");
const connectionStatusDot = document.querySelector("#connection-status-dot");
const topbarClock = document.querySelector("#topbar-clock");

let planner = { tasks: [], dates: [] };
let plannerStorageKey = "";
let rememberedEmail = "";
let isSignUp = !rememberedEmail;
let emailVisible = !rememberedEmail;
let auth = null;
let currentUserId = "";

try {
  rememberedEmail = localStorage.getItem(EMAIL_KEY) || "";
  isSignUp = !rememberedEmail;
  emailVisible = !rememberedEmail;
} catch {
  showAuthMessage("This browser can't remember your email. You may need to enter it again next time.", true);
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  themeToggle.innerHTML = isDark
    ? '<span aria-hidden="true">☀</span>'
    : '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.4 15.2A8.6 8.6 0 0 1 8.8 3.6 8.7 8.7 0 1 0 20.4 15.2Z"/></svg>';
  themeToggle.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
  document.querySelector('meta[name="theme-color"]').content = isDark ? "#18231f" : "#f2f8f3";
}

function updateClock() {
  const now = new Date();
  topbarClock.textContent = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }).format(now);
  topbarClock.dateTime = now.toISOString();
}

function updateConnectionStatus() {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const effectiveType = connection?.effectiveType;
  const downlink = connection?.downlink;
  const saveData = connection?.saveData;

  let quality = "good";
  if (saveData || effectiveType === "slow-2g" || effectiveType === "2g" || downlink < 1) {
    quality = "poor";
  } else if (effectiveType === "3g" || downlink < 5) {
    quality = "average";
  }

  connectionStatusDot.classList.remove("is-good", "is-average", "is-poor");
  connectionStatusDot.classList.add(`is-${quality}`);
}

function updateAuthForm() {
  emailField.hidden = !emailVisible;
  emailInput.required = emailVisible;
  if (emailVisible && rememberedEmail && !emailInput.value) {
    emailInput.value = rememberedEmail;
  }
  passwordInput.autocomplete = isSignUp ? "new-password" : "current-password";
  authSubmit.textContent = isSignUp ? "Create account" : "Sign in";
  emailModeButton.textContent = rememberedEmail
    ? (emailVisible ? "Use saved email" : "Use a different email")
    : (isSignUp ? "Already have an account? Sign in" : "Create an account");
  passwordResetButton.hidden = isSignUp;
}

function showAuthMessage(message, isError = false) {
  authMessage.textContent = message;
  authMessage.classList.toggle("is-error", isError);
}

function getAuthErrorMessage(error) {
  switch (error.code) {
    case "auth/email-already-in-use":
      return "An account already uses that email. Choose “Sign in” instead.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "That email and password combination wasn't recognized.";
    case "auth/weak-password":
      return "Choose a password with at least 6 characters.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Couldn't reach Firebase. Check your connection and try again.";
    default:
      return `Authentication failed: ${error.message}`;
  }
}

function loadPlanner() {
  try {
    const storedPlanner = localStorage.getItem(plannerStorageKey);
    if (storedPlanner !== null) return parsePlanner(storedPlanner);

    const recoverableSnapshots = [
      localStorage.getItem(STORAGE_KEY),
      ...Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
        .filter((key) => key?.startsWith(`${STORAGE_KEY}:`))
        .map((key) => localStorage.getItem(key)),
    ].filter((snapshot) => snapshot !== null);

    if (recoverableSnapshots.length === 0) return { tasks: [], dates: [] };

    const recoveredPlanner = recoverableSnapshots
      .map(parsePlanner)
      .sort((a, b) => itemCount(b) - itemCount(a))[0];
    localStorage.setItem(plannerStorageKey, JSON.stringify(recoveredPlanner));
    return recoveredPlanner;
  } catch {
    showStorageNotice("Your browser couldn't load or move saved planner data. Check your storage settings.");
    return { tasks: [], dates: [] };
  }
}

function itemCount(plannerData) {
  return plannerData.tasks.length + plannerData.dates.length;
}

function parsePlanner(serializedPlanner) {
  const saved = JSON.parse(serializedPlanner || "{}");
  return {
    tasks: Array.isArray(saved.tasks) ? saved.tasks.filter(isValidTask) : [],
    dates: Array.isArray(saved.dates) ? saved.dates.filter(isValidDate) : [],
  };
}

function isValidTask(task) {
  return task && typeof task.id === "string" && typeof task.text === "string"
    && Number.isInteger(task.priority) && task.priority > 0;
}

function isValidDate(item) {
  return item && typeof item.id === "string" && typeof item.text === "string"
    && typeof item.date === "string" && !Number.isNaN(parseDate(item.date));
}

function savePlanner() {
  if (!plannerStorageKey) return;
  try {
    localStorage.setItem(plannerStorageKey, JSON.stringify(planner));
  } catch {
    showStorageNotice();
  }
}

window.addEventListener("pagehide", savePlanner);

function showStorageNotice(message = "Your browser couldn't save this change. Check your storage settings.") {
  let notice = document.querySelector("#storage-notice");
  if (!notice) {
    notice = document.createElement("p");
    notice.id = "storage-notice";
    notice.className = "storage-notice";
    notice.setAttribute("role", "status");
    notice.textContent = message;
    document.querySelector("main").prepend(notice);
  }
}

function launchConfetti() {
  const colors = ["#83b493", "#79b7d1", "#e7a25b", "#d96f68", "#b89bd3"];
  const pieces = Array.from({ length: 72 }, (_, index) => {
    const fromLeft = index % 2 === 0;
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.setProperty("--x", `${(fromLeft ? 1 : -1) * (140 + Math.random() * 420)}px`);
    piece.style.setProperty("--y", `${-80 - Math.random() * 160}px`);
    piece.style.setProperty("--rotation", `${Math.random() * 720 - 360}deg`);
    piece.style.setProperty("--delay", `${Math.random() * 180}ms`);
    piece.style.background = colors[index % colors.length];
    piece.style.left = fromLeft ? "-12px" : "calc(100vw - 2px)";
    piece.style.top = `${20 + Math.random() * (window.innerHeight * 0.65)}px`;
    document.body.append(piece);
    piece.addEventListener("animationend", () => piece.remove(), { once: true });
    return piece;
  });
  requestAnimationFrame(() => pieces.forEach((piece) => piece.classList.add("is-falling")));
}

function render() {
  renderTasks();
  renderDates();
}

function renderTasks() {
  planner.tasks.sort((a, b) => a.priority - b.priority);
  taskList.replaceChildren();

  for (const task of planner.tasks) {
    const item = document.createElement("li");
    item.className = "task-item";

    const badge = document.createElement("span");
    badge.className = `priority-badge priority-color-${(task.priority - 1) % PRIORITY_COLOR_COUNT}`;
    badge.textContent = `P${task.priority}`;

    const name = document.createElement("span");
    name.className = "task-name";
    name.textContent = task.text;

    item.append(badge, name, createDeleteButton("Remove task", (event) => {
      planner.tasks = planner.tasks.filter((entry) => entry.id !== task.id);
      planner.tasks.forEach((entry, index) => { entry.priority = index + 1; });
      savePlanner();
      render();
      launchConfetti();
    }));
    taskList.append(item);
  }

  const count = planner.tasks.length;
  document.querySelector("#task-panel-count").textContent = String(count).padStart(2, "0");
  document.querySelector("#task-list-caption").textContent = count ? "Highest priority first" : "Start wherever you are";
  taskEmpty.hidden = count > 0;
  taskList.hidden = count === 0;

  const selectedPriority = Number(prioritySelect.value) || 1;
  prioritySelect.replaceChildren();
  for (let priority = 1; priority <= count + 1; priority += 1) {
    const option = document.createElement("option");
    option.value = priority;
    option.textContent = priority;
    prioritySelect.append(option);
  }
  prioritySelect.value = Math.min(selectedPriority, count + 1);
}

function renderDates() {
  const upcomingDates = planner.dates.filter((entry) => daysFromToday(entry.date) >= 0);
  if (upcomingDates.length !== planner.dates.length) {
    planner.dates = upcomingDates;
    savePlanner();
  }

  planner.dates.sort((a, b) => parseDate(a.date) - parseDate(b.date));
  dateList.replaceChildren();

  for (const entry of planner.dates) {
    const item = document.createElement("li");
    const dayDifference = daysFromToday(entry.date);
    const color = entry.color === "green" ? "green" : "blue";
    item.className = `date-item date-color-${color}${dayDifference === 0 ? " is-today" : ""}`;

    const date = parseDate(entry.date);
    const calendar = document.createElement("span");
    calendar.className = "date-calendar";
    const month = document.createElement("span");
    month.textContent = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" }).format(date);
    const day = document.createElement("span");
    day.textContent = new Intl.DateTimeFormat(undefined, { day: "numeric", timeZone: "UTC" }).format(date);
    calendar.append(month, day);

    const detail = document.createElement("span");
    detail.className = "date-detail";
    const name = document.createElement("span");
    name.className = "date-name";
    name.textContent = entry.text;
    const meta = document.createElement("span");
    meta.className = "date-meta";
    meta.textContent = relativeDateLabel(dayDifference, date);
    detail.append(name, meta);

    item.append(calendar, detail, createDeleteButton("Remove date", () => {
      planner.dates = planner.dates.filter((dateEntry) => dateEntry.id !== entry.id);
      savePlanner();
      render();
    }));
    dateList.append(item);
  }

  const count = planner.dates.length;
  document.querySelector("#date-panel-count").textContent = String(count).padStart(2, "0");
  document.querySelector("#date-list-caption").textContent = count ? "Soonest first" : "In date order";
  dateEmpty.hidden = count > 0;
  dateList.hidden = count === 0;
}

function createDeleteButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "delete-button";
  button.setAttribute("aria-label", label);
  button.textContent = "×";
  button.addEventListener("click", onClick);
  return button;
}

function parseDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function daysFromToday(dateString) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDate(dateString) - today) / 86_400_000);
}

function relativeDateLabel(dayDifference, date) {
  if (dayDifference === 0) return "Today";
  if (dayDifference === 1) return "Tomorrow";
  if (dayDifference === -1) return "Yesterday";
  if (dayDifference < -1) return `${Math.abs(dayDifference)} days ago`;
  if (dayDifference < 7) return `In ${dayDifference} days`;
  const dateYear = new Date(date).getUTCFullYear();
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short", year: dateYear === new Date().getFullYear() ? undefined : "numeric",
    month: "short", day: "numeric", timeZone: "UTC",
  }).format(date);
}

taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = taskInput.value.trim();
  if (!text) {
    taskInput.focus();
    return;
  }

  const priority = Number(prioritySelect.value) || planner.tasks.length + 1;
  planner.tasks.forEach((task) => {
    if (task.priority >= priority) task.priority += 1;
  });
  planner.tasks.push({ id: crypto.randomUUID(), text, priority });
  savePlanner();
  taskForm.reset();
  render();
  taskInput.focus();
});

dateForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = dateTaskInput.value.trim();
  if (!text || !dateInput.value) return;

  planner.dates.push({
    id: crypto.randomUUID(),
    text,
    date: dateInput.value,
    color: document.querySelector("input[name='color']:checked").value,
  });
  savePlanner();
  dateForm.reset();
  render();
  dateTaskInput.focus();
});

emailModeButton.addEventListener("click", () => {
  if (rememberedEmail) {
    emailVisible = !emailVisible;
    isSignUp = false;
    emailInput.value = emailVisible ? "" : rememberedEmail;
  } else {
    isSignUp = !isSignUp;
  }
  showAuthMessage("");
  updateAuthForm();
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!auth) {
    showAuthMessage("Firebase isn't configured yet. Follow the setup steps in README.md.", true);
    return;
  }

  const email = (emailVisible ? emailInput.value : rememberedEmail).trim();
  const password = passwordInput.value;
  if (!email) {
    showAuthMessage("Enter an email address to continue.", true);
    emailInput.focus();
    return;
  }

  authSubmit.disabled = true;
  showAuthMessage("");
  try {
    if (isSignUp) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }

    rememberedEmail = email;
    isSignUp = false;
    emailVisible = false;
    emailInput.value = email;
    try {
      localStorage.setItem(EMAIL_KEY, email);
    } catch {
      showStorageNotice("Your account is signed in, but this browser couldn't remember your email.");
    }
    passwordInput.value = "";
    updateAuthForm();
  } catch (error) {
    showAuthMessage(getAuthErrorMessage(error), true);
  } finally {
    authSubmit.disabled = false;
  }
});

passwordResetButton.addEventListener("click", async () => {
  if (!auth) return;
  const email = (emailVisible ? emailInput.value : rememberedEmail).trim();
  if (!email) {
    showAuthMessage("Enter your email address first.", true);
    emailInput.focus();
    return;
  }

  passwordResetButton.disabled = true;
  try {
    await sendPasswordResetEmail(auth, email);
    showAuthMessage("Password reset email sent. Check your inbox.");
  } catch (error) {
    showAuthMessage(getAuthErrorMessage(error), true);
  } finally {
    passwordResetButton.disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  if (!auth) return;
  signOutButton.disabled = true;
  try {
    await signOut(auth);
  } catch (error) {
    showAuthMessage(`Sign out failed: ${error.message}`, true);
  } finally {
    signOutButton.disabled = false;
  }
});

async function showSignedInPlanner(user) {
  if (!user) {
    currentUserId = "";
    plannerStorageKey = "";
    planner = { tasks: [], dates: [] };
    plannerContent.hidden = true;
    plannerHeading.hidden = true;
    plannerFooter.hidden = true;
    authScreen.hidden = false;
    signOutButton.hidden = true;
    passwordInput.value = "";
    updateAuthForm();
    return;
  }

  rememberedEmail = user.email || rememberedEmail;
  currentUserId = user.uid;
  plannerStorageKey = `${STORAGE_KEY}:${user.uid}`;
  planner = loadPlanner();
  render();
  authScreen.hidden = true;
  plannerContent.hidden = false;
  plannerHeading.hidden = false;
  plannerFooter.hidden = false;
  signOutButton.hidden = false;
}

async function startFirebaseAuth() {
  const requiredConfig = ["apiKey", "authDomain", "projectId", "appId"];
  const hasConfig = requiredConfig.every((key) => {
    const value = firebaseConfig[key];
    return typeof value === "string" && value.length > 0 && !value.startsWith("YOUR_");
  });
  if (!hasConfig) {
    showAuthMessage("Add your Firebase web app config to firebase-config.js to enable sign-in.", true);
    authSubmit.disabled = true;
    return;
  }

  try {
    authSubmit.disabled = true;
    auth = getAuth(initializeApp(firebaseConfig));
    await setPersistence(auth, browserLocalPersistence);
    onAuthStateChanged(auth, showSignedInPlanner, (error) => {
      showAuthMessage(`Couldn't check your sign-in: ${error.message}`, true);
    });
    authSubmit.disabled = false;
  } catch (error) {
    authSubmit.disabled = true;
    showAuthMessage(`Couldn't initialize persistent sign-in: ${error.message}`, true);
  }
}

themeToggle.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(nextTheme);
});

applyTheme("dark");
updateClock();
setInterval(updateClock, 30_000);
updateAuthForm();
updateConnectionStatus();
const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
connection?.addEventListener("change", updateConnectionStatus);
window.addEventListener("online", updateConnectionStatus);
window.addEventListener("offline", updateConnectionStatus);
startFirebaseAuth();
