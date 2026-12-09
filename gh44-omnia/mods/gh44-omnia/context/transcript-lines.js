// A Claude transcript's lines as transcript.js and work.js read them: one JSONL line, a content list,
// and the user lines that are not typed prompts. Pure.

// User lines Claude Code writes itself: shell and slash-command output.
export const NOT_TYPED = /^\s*<(bash-input|bash-stdout|bash-stderr|local-command-stdout|local-command-stderr)>/;
// A slash command's record: only its args are what you typed ("/debug <Slack link>").
export const SLASH_COMMAND = /^\s*<command-(?:name|message|args)>/;
export const COMMAND_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;

/** @param {unknown} value @returns {any[]} */
export const toList = (value) => (Array.isArray(value) ? value : []);

/** @param {string} line @returns {Record<string, any> | null} */
export const parseLine = (line) => {
  try {
    const value = JSON.parse(line);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};
