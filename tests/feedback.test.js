import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { database } from "../server/db.js";
import { hashPassword } from "../server/domain.js";
import { createApp } from "../server/index.js";
import { workerTick } from "../server/worker.js";

test("anonymous feedback notifies admins and stays queued until the mail transport is available", async () => {
  process.env.DATA_DIR = "memory://";
  process.env.FEEDBACK_EMAIL = "studio@example.invalid";
  delete process.env.DATABASE_URL;
  delete process.env.SMTP_HOST;
  delete process.env.EMAIL_API_URL;
  delete process.env.ADMIN_EMAIL;

  const db = await database();
  const app = await createApp(db);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.on("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const fetchOriginal = globalThis.fetch;
  const delivered = [];

  const post = (path, body, cookie = "") => fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

  try {
    const adminId = randomUUID();
    await db.query(
      "INSERT INTO users(id,email,password,name,role,account_type) VALUES($1,$2,$3,'Admin','admin','admin')",
      [adminId, "admin@example.invalid", hashPassword("Feedback-test-password")],
    );
    const registration = await post("/auth/register", {
      name: "Feedback Test",
      email: "artist@example.invalid",
      password: "Feedback-test-password",
      accountType: "master",
      rules: true,
      consent: true,
    });
    assert.equal(registration.status, 201);
    const cookie = registration.headers.get("set-cookie").split(";")[0];
    const { user } = await registration.json();

    const anonymous = "Добавьте лампу на второе рабочее место.";
    const identified = "Хочу записаться к мастеру.";
    assert.equal((await post("/feedback", { message: anonymous, anonymous: true }, cookie)).status, 201);
    assert.equal((await post("/feedback", { message: identified, contact: "@optional", anonymous: false }, cookie)).status, 201);

    const rows = (await db.query("SELECT message,user_id FROM feedback WHERE message IN ($1,$2)", [anonymous, identified])).rows;
    assert.equal(rows.find((row) => row.message === anonymous).user_id, null);
    assert.equal(rows.find((row) => row.message === identified).user_id, user.id);
    await workerTick(db);
    assert.equal((await db.query("SELECT count(*) AS n FROM notifications WHERE user_id=$1 AND message LIKE 'Новое обращение%'", [adminId])).rows[0].n, 2);
    assert.deepEqual((await db.query("SELECT status,attempts FROM outbox WHERE kind='email.feedback'")).rows, [
      { status: "pending", attempts: 0 },
      { status: "pending", attempts: 0 },
    ]);

    process.env.EMAIL_API_URL = "https://mail.test/feedback";
    process.env.EMAIL_API_TOKEN = "test-only";
    globalThis.fetch = (url, options) => {
      if (url !== process.env.EMAIL_API_URL) return fetchOriginal(url, options);
      delivered.push(JSON.parse(options.body));
      return Promise.resolve(new Response("{}", { status: 200 }));
    };
    await workerTick(db);
    await workerTick(db);
    assert.deepEqual(delivered.map((email) => email.to), ["studio@example.invalid", "studio@example.invalid"]);
    assert.deepEqual(delivered.map((email) => email.text).sort(), [
      anonymous,
      identified + "\n\nКонтакт для ответа: @optional",
    ].sort());
    assert.equal((await db.query("SELECT count(*) AS n FROM outbox WHERE kind='email.feedback' AND status='done'")).rows[0].n, 2);
  } finally {
    globalThis.fetch = fetchOriginal;
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
});
