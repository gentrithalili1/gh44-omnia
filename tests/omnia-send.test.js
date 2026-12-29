import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../gh44-omnia/bin/omnia-send", import.meta.url));
const HC_STUB = `#!/usr/bin/env bash
case $1 in
  get) echo '{"name":"fix-login"}' ;;
  send) printf '%s\\t%s\\n' "$2" "$3" >> "$HOME/sent.log" ;;
esac
`;

// aliveAgo: how long ago the mod wrote its alive file (null: never). isTaken: a reader takes the mail.
/** @param {{ aliveAgo: number | null, isTaken?: boolean, to?: string }} params */
const runSend = async ({ aliveAgo, isTaken = false, to = "t1" }) => {
  const home = mkdtempSync(join(tmpdir(), "omnia-send-"));
  const box = join(home, "app", "hub", "agent-mail", "t1");
  mkdirSync(join(home, ".local", "bin"), { recursive: true });
  mkdirSync(box, { recursive: true });
  writeFileSync(join(home, ".local", "bin", "hc"), HC_STUB);
  chmodSync(join(home, ".local", "bin", "hc"), 0o755);
  if (aliveAgo !== null) writeFileSync(join(box, "alive"), String(Date.now() - aliveAgo));
  const child = spawn("bash", [SCRIPT, to, "Done.\nSecond line"], {
    env: { ...process.env, HOME: home, HERDR_APP_HOME: join(home, "app"), HC_TERMINAL_ID: "t7", OMNIA_SEND_TAKE_SECONDS: "2" },
  });
  /** @type {string[]} */
  const mail = [];
  const reader = setInterval(() => {
    if (!isTaken) return;
    for (const name of readdirSync(box).filter((n) => n.endsWith(".msg"))) {
      mail.push(readFileSync(join(box, name), "utf8"));
      rmSync(join(box, name));
    }
  }, 20);
  const status = await new Promise((resolve) => child.on("close", resolve));
  clearInterval(reader);
  const log = join(home, "sent.log");
  return { status, mail, typed: existsSync(log) ? readFileSync(log, "utf8") : "", left: readdirSync(box).filter((n) => n !== "alive") };
};

test("with the mod running, the message goes to the mailbox and nothing is typed", async () => {
  assert.deepEqual(await runSend({ aliveAgo: 0, isTaken: true }),
    { status: 0, mail: ['<hc from="t7 fix-login">Done.\nSecond line</hc>'], typed: "", left: [] });
});

test("without the mod, or with one that stopped, it types with hc send", async () => {
  for (const aliveAgo of [null, 60_000]) {
    assert.deepEqual(await runSend({ aliveAgo }), { status: 0, mail: [], typed: "t1\tDone.\nSecond line\n", left: [] });
  }
});

test("a message nobody takes is taken back and typed once", async () => {
  assert.deepEqual(await runSend({ aliveAgo: 0 }), { status: 0, mail: [], typed: "t1\tDone.\nSecond line\n", left: [] });
});

test("an address that is not a plain id never becomes a path", async () => {
  assert.equal((await runSend({ aliveAgo: 0, to: "../agent-mail/t1" })).typed, "../agent-mail/t1\tDone.\nSecond line\n");
});
