import { test } from "node:test";
import assert from "node:assert/strict";
import { getPaneKind, getPaneTitle, getPaneFolder, isLead } from "../gh44-omnia/mods/gh44-pane/header.js";

const claude = { name: "Claude Code", agent: true, shell: false };
const zsh = { name: "zsh", agent: false, shell: true };

test("a pane is an agent when its program reports as one, a terminal otherwise, a mod without a terminal", () => {
  assert.equal(getPaneKind({ terminal: "t3", program: claude }), "agent");
  assert.equal(getPaneKind({ terminal: "t4", program: zsh }), "terminal");
  assert.equal(getPaneKind({ terminal: null, program: null }), "mod");
});

test("an agent is called by the name someone gave it, then the pane's name, then its own title", () => {
  const pane = { terminal: "t3", name: "Pane name", title: "Joke request", program: claude };
  assert.equal(getPaneTitle({ pane, labels: { "omnia.name": " Checkout bug " } }), "Checkout bug");
  assert.equal(getPaneTitle({ pane, labels: { "omnia.name": "  " } }), "Pane name");
  assert.equal(getPaneTitle({ pane: { ...pane, name: null }, labels: undefined }), "Joke request");
});

test("an agent without a title of its own falls back to its program, never to its address", () => {
  const pane = { terminal: "t3", name: null, title: "t3", program: claude };
  assert.equal(getPaneTitle({ pane, labels: undefined }), "Claude Code");
  assert.equal(getPaneTitle({ pane: { ...pane, title: "vps/t1r9" }, labels: undefined }), "Claude Code");
  assert.equal(getPaneTitle({ pane: { ...pane, title: "t1rb" }, labels: undefined }), "Claude Code");
});

test("a one-word title that only starts with t is a real title", () => {
  const pane = { terminal: "t3", name: null, title: "tests", program: claude };
  assert.equal(getPaneTitle({ pane, labels: undefined }), "tests");
  assert.equal(getPaneTitle({ pane: { ...pane, title: "top" }, labels: undefined }), "top");
});

test("a terminal is called by the pane's name, then its program, then Terminal", () => {
  const pane = { terminal: "t4", name: null, title: "gentrit@mac:~/repo", program: zsh };
  assert.equal(getPaneTitle({ pane: { ...pane, name: "Dev server" }, labels: undefined }), "Dev server");
  assert.equal(getPaneTitle({ pane, labels: undefined }), "zsh");
  assert.equal(getPaneTitle({ pane: { ...pane, program: null, title: "t4" }, labels: undefined }), "Terminal");
});

test("only the omnia.role=lead label makes a lead", () => {
  assert.equal(isLead({ labels: { "omnia.role": "lead" } }), true);
  assert.equal(isLead({ labels: { "omnia.role": "child" } }), false);
  assert.equal(isLead({ labels: undefined }), false);
});

test("the folder shows ~ for the home folder and the branch after it", () => {
  assert.equal(getPaneFolder({ cwd: "/Users/g/repo", branch: "main", home: "/Users/g" }), "~/repo · main");
  assert.equal(getPaneFolder({ cwd: "/Users/g", branch: null, home: "/Users/g" }), "~");
  assert.equal(getPaneFolder({ cwd: "/opt/x", branch: null, home: "/Users/g" }), "/opt/x");
  assert.equal(getPaneFolder({ cwd: null, branch: "main", home: "/Users/g" }), "");
});
