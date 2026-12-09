// What the agent did since your last prompt (the Steps), from its transcript. Pure.
import { toRecord, toText } from "../guards.js";
import { toTypedPrompt, HC_NOTE } from "./terminal-prompts.js";
import { toShortLine } from "./short-line.js";
import { NOT_TYPED, SLASH_COMMAND, COMMAND_ARGS, toList, parseLine } from "./transcript-lines.js";
import { toToolActivity } from "./transcript.js";

/** @typedef {import("./transcript.js").ToolActivity} ToolActivity */

// What the agent did since your last prompt: the prompt, then each short note it wrote and
// each call it described (a command's description, a skill, a sub-agent), from its transcript.
// count: how many times the agent did it (a step done again moves to its newest place).
/** @typedef {{ title: string, at: number | null, count: number }} WorkEvent */
// current: the newest thing the agent did since the prompt (a call or a note), for the header's live
// line. lastNote: its newest note's first sentence. children: the child agents it started (omnia-child --name).
/** @typedef {({ kind: "tool", name: string } & ToolActivity) | { kind: "note", text: string }} CurrentAction */
/**
 * @typedef {{ prompt: string, promptAt: number | null, events: WorkEvent[], current: CurrentAction | null, lastNote: string,
 *   children: string[] }} Work
 */
/** @type {Work} */
export const NO_WORK = { prompt: "", promptAt: null, events: [], current: null, lastNote: "", children: [] };
const MAX_STEP = 90;
// A note's first sentence: up to its first ".", "!" or "?" before a space, or its line end. A question
// or exclamation keeps its mark; a period goes.
const FIRST_SENTENCE = /^(.+?)(?:\.(?:\s|$)|([?!])(?:\s|$)|\n|$)/;
const CHILD_NAME = /\bomnia-child\b[^\n]*?--name[= ]+["']?([\w.-]+)/;

/** @param {unknown} value */
const toMs = (value) => {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

/** @param {string} text */
const toStepTitle = (text) => {
  const plain = text.replace(/[*_`#>]+/g, "").trim();
  const match = FIRST_SENTENCE.exec(plain);
  const sentence = match ? `${match[1]}${match[2] ?? ""}` : plain;
  return toShortLine({ text: sentence, max: MAX_STEP });
};

// A typed prompt as one line: a slash command keeps its name ("/gh44-clarify THU-5091").
/** @param {string} content */
const toPromptLine = (content) => {
  if (SLASH_COMMAND.test(content)) {
    const name = /<command-name>([\s\S]*?)<\/command-name>/.exec(content)?.[1]?.trim() ?? "";
    const args = (COMMAND_ARGS.exec(content)?.[1] ?? "").trim();
    return toShortLine({ text: `${name} ${args}`, max: MAX_STEP });
  }
  // A note from another agent (hc) is a prompt too; Claude Code's own notices are not.
  const typed = toTypedPrompt(content) ?? HC_NOTE.exec(content)?.[1]?.trim() ?? "";
  return typed ? toShortLine({ text: typed, max: MAX_STEP }) : "";
};

// A tool call as a step, only when it says what it is for.
/** @param {{ name: string, input: Record<string, any> }} params */
const toToolStep = ({ name, input }) => {
  if (name === "Skill") return toText(input.skill) ? `Run /${toText(input.skill)}` : "";
  return toStepTitle(toText(input.description));
};

// The transcript's lines from the last prompt on (client.js keeps them): the prompt, then its work.
/** @param {string} text @returns {Work} */
export function readWork(text) {
  /** @type {Work} */
  const work = { ...NO_WORK, events: [], children: [] };
  for (const line of text.split("\n")) {
    const entry = parseLine(line);
    if (!entry) continue;
    const content = entry.message?.content;
    if (entry.type === "user" && typeof content === "string") {
      if (entry.isMeta === true || entry.isCompactSummary === true || NOT_TYPED.test(content)) continue;
      const prompt = toPromptLine(content);
      if (!prompt) continue;
      work.prompt = prompt;
      work.promptAt = toMs(entry.timestamp);
      work.events = [];
      work.current = null;
      work.lastNote = "";
      continue;
    }
    if (entry.type !== "assistant") continue;
    const at = toMs(entry.timestamp);
    for (const part of toList(content)) {
      if (part?.type === "tool_use") {
        const name = toText(part.name);
        const input = toRecord(part.input);
        const child = CHILD_NAME.exec(toText(input.command))?.[1];
        if (child && !work.children.includes(child)) work.children.push(child);
        work.current = { kind: "tool", name, ...toToolActivity({ name, input, children: work.children }) };
      }
      if (part?.type === "text" && toStepTitle(toText(part.text))) {
        work.lastNote = toStepTitle(toText(part.text));
        work.current = { kind: "note", text: work.lastNote };
      }
      const title = part?.type === "text" ? toStepTitle(toText(part.text))
        : part?.type === "tool_use" ? toToolStep({ name: toText(part.name), input: toRecord(part.input) }) : "";
      // The same step said twice in a row is one; said again later, it moves to the end and counts.
      if (!title || work.events.at(-1)?.title === title) continue;
      const earlier = work.events.findIndex((event) => event.title === title);
      const count = earlier === -1 ? 1 : (work.events[earlier]?.count ?? 0) + 1;
      if (earlier !== -1) work.events.splice(earlier, 1);
      work.events.push({ title, at, count });
    }
  }
  return work;
}
