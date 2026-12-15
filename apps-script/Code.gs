const REMINDER_KEY_PREFIX = "tidyup_reminder_";
const MAX_REMINDERS_PER_USER = 100;

function doPost(event) {
  try {
    const request = JSON.parse(event.postData.contents || "{}");
    const user = verifyFirebaseUser_(request.idToken);
    ensureReminderTrigger_();

    if (request.action === "sync" && Array.isArray(request.reminders)) {
      request.reminders.forEach((reminder) => upsertReminder_(user, reminder));
      return jsonResponse_({ ok: true });
    }
    if (request.action === "upsert") {
      upsertReminder_(user, request.reminder);
      return jsonResponse_({ ok: true });
    }
    if (request.action === "delete") {
      deleteReminder_(user.uid, request.reminderId);
      return jsonResponse_({ ok: true });
    }

    throw new Error("Invalid request.");
  } catch (error) {
    console.error(error);
    return jsonResponse_({ ok: false });
  }
}

function verifyFirebaseUser_(idToken) {
  const apiKey = PropertiesService.getScriptProperties().getProperty("FIREBASE_API_KEY");
  if (!apiKey || typeof idToken !== "string") throw new Error("Firebase verification is not configured.");

  const response = UrlFetchApp.fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ idToken }),
      muteHttpExceptions: true,
    },
  );
  if (response.getResponseCode() !== 200) throw new Error("Firebase sign-in could not be verified.");

  const users = JSON.parse(response.getContentText()).users || [];
  if (!users[0]?.localId || !users[0]?.email || users[0].emailVerified !== true) {
    throw new Error("The signed-in account must have a verified email address.");
  }
  return { uid: users[0].localId, email: users[0].email };
}

function upsertReminder_(user, reminder) {
  if (!reminder || !/^[A-Za-z0-9_-]{1,128}$/.test(reminder.id || "")) throw new Error("Invalid reminder ID.");
  if (typeof reminder.text !== "string" || !reminder.text.trim() || reminder.text.length > 180) {
    throw new Error("Invalid reminder text.");
  }
  if (!isValidDate_(reminder.date)) throw new Error("Invalid reminder date.");

  const properties = PropertiesService.getScriptProperties();
  const key = reminderKey_(user.uid, reminder.id);
  const existingValue = properties.getProperty(key);
  const existing = existingValue ? JSON.parse(existingValue) : null;
  if (!existing && countUserReminders_(user.uid) >= MAX_REMINDERS_PER_USER) {
    throw new Error("This account has reached the reminder limit.");
  }

  let timeZone = typeof reminder.timeZone === "string" ? reminder.timeZone : "Etc/UTC";
  try {
    Utilities.formatDate(new Date(), timeZone, "yyyy-MM-dd");
  } catch {
    timeZone = "Etc/UTC";
  }

  const unchanged = existing && existing.date === reminder.date && existing.text === reminder.text;
  properties.setProperty(key, JSON.stringify({
    uid: user.uid,
    email: user.email,
    id: reminder.id,
    text: reminder.text.trim(),
    date: reminder.date,
    timeZone,
    sent: unchanged && existing.sent === true,
  }));
}

function deleteReminder_(userId, reminderId) {
  if (typeof reminderId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(reminderId)) {
    throw new Error("Invalid reminder ID.");
  }
  PropertiesService.getScriptProperties().deleteProperty(reminderKey_(userId, reminderId));
}

function countUserReminders_(userId) {
  const prefix = `${REMINDER_KEY_PREFIX}${userId}_`;
  return Object.keys(PropertiesService.getScriptProperties().getProperties())
    .filter((key) => key.startsWith(prefix)).length;
}

function reminderKey_(userId, reminderId) {
  return `${REMINDER_KEY_PREFIX}${userId}_${reminderId}`;
}

function isValidDate_(dateString) {
  if (typeof dateString !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return false;
  const date = new Date(`${dateString}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === dateString;
}

function sendDailyReminders(forceTimeCheck) {
  const properties = PropertiesService.getScriptProperties();
  const configuredRecipients = properties.getProperty("REMINDER_EMAILS");
  const allProperties = properties.getProperties();
  const now = new Date();
  const dueByEmail = {};
  const reminderKeys = [];
  const reminderMatches = [];

  Object.keys(allProperties).forEach((key) => {
    if (!key.startsWith(REMINDER_KEY_PREFIX)) return;
    reminderKeys.push(key);
    const reminder = JSON.parse(allProperties[key]);
    if (reminder.sent) return;

    const localNow = Utilities.formatDate(now, reminder.timeZone, "yyyy-MM-dd HH");
    const [localDate, localHour] = localNow.split(" ");
    if (!forceTimeCheck && localHour < "09") return;
    if (localDate !== dayBefore_(reminder.date)) return;

    reminderMatches.push({
      key,
      text: reminder.text,
      date: reminder.date,
      email: reminder.email,
      sent: reminder.sent === true,
    });
    if (!dueByEmail[reminder.email]) dueByEmail[reminder.email] = [];
    dueByEmail[reminder.email].push({ key, reminder });
  });

  const emailsSent = [];
  Object.keys(dueByEmail).forEach((email) => {
    const due = dueByEmail[email];
    const lines = due.map(({ reminder }) => `- ${reminder.text} (${reminder.date})`);
    const recipients = configuredRecipients
      ? configuredRecipients.split(",").map((address) => address.trim()).filter(Boolean)
      : [email];
    if (recipients.length === 0) return;
    MailApp.sendEmail({
      to: recipients.join(","),
      subject: "TidyUp: reminders for tomorrow",
      body: `Here are your upcoming dates:\n\n${lines.join("\n")}\n\nThis reminder was sent by TidyUp.`,
    });
    emailsSent.push(email);
    due.forEach(({ key, reminder }) => {
      reminder.sent = true;
      properties.setProperty(key, JSON.stringify(reminder));
    });
  });

  return {
    reminderKeys,
    reminderMatches,
    emailsSent,
  };
}

function dayBefore_(dateString) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function ensureReminderTrigger_() {
  const existing = ScriptApp.getProjectTriggers()
    .find((trigger) => trigger.getHandlerFunction() === "sendDailyReminders");
  if (!existing) {
    ScriptApp.newTrigger("sendDailyReminders").timeBased().everyMinutes(15).create();
  }
}

function installReminderTrigger() {
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === "sendDailyReminders")
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger("sendDailyReminders").timeBased().everyMinutes(15).create();
}

function sendDueRemindersNow() {
  const result = sendDailyReminders(true);
  Logger.log(JSON.stringify(result));
  return result;
}

function debugReminderState() {
  const properties = PropertiesService.getScriptProperties();
  const allProperties = properties.getProperties();
  const reminderKeys = Object.keys(allProperties)
    .filter((key) => key.startsWith(REMINDER_KEY_PREFIX));
  const reminders = reminderKeys.map((key) => JSON.parse(allProperties[key]));
  Logger.log(JSON.stringify({ reminderKeys, reminders }, null, 2));
  return { reminderKeys, reminders };
}

function sendTestEmail() {
  const properties = PropertiesService.getScriptProperties();
  const configuredRecipients = properties.getProperty("REMINDER_EMAILS");
  const testRecipient = properties.getProperty("TEST_EMAIL");
  const recipients = (configuredRecipients || testRecipient)
    ? (configuredRecipients || testRecipient).split(",").map((address) => address.trim()).filter(Boolean)
    : [];
  if (recipients.length === 0) {
    throw new Error("Add REMINDER_EMAILS or TEST_EMAIL to Script Properties.");
  }

  MailApp.sendEmail({
    to: recipients.join(","),
    subject: "TidyUp test email",
    body: "This confirms TidyUp email reminders can send mail from your Google account.",
  });
  Logger.log(JSON.stringify({ recipients }));
  return { recipients };
}

function jsonResponse_(body) {
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}
