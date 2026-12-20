// Pure, so tests/ can load it.
// The prototype's synthetic world, copied from docs/redesign/comps/shared/data.js (DEMO_SHARED) and
// comps/b/desk-data.js (DEMO_B) by a script, so Desk's demo mode shows the comp's scene. model/demo.js
// turns it into Herdr's shapes. Nothing here is real usage data. Do not edit by hand: re-run
// tools/desk-port-demo.mjs when the comp changes.
/* eslint-disable */

export const DEMO_SHARED = {
  "spaces": [
    {
      "id": "omnia",
      "name": "gh44-omnia",
      "branch": "omnia-v2",
      "color": "seafoam",
      "machine": "local"
    },
    {
      "id": "theme",
      "name": "gh44-theme",
      "branch": "state-tokens",
      "color": "rose",
      "machine": "local"
    },
    {
      "id": "brain",
      "name": "gh44-brain",
      "branch": "main",
      "color": "sage",
      "machine": "local"
    },
    {
      "id": "mods",
      "name": "herdr-mods",
      "branch": "pane-header-fix",
      "color": "clay",
      "machine": "mini"
    }
  ],
  "agents": [
    {
      "id": "t41",
      "space": "omnia",
      "name": "Omnia redesign",
      "role": "lead",
      "parent": null,
      "state": "working",
      "note": "Waiting on 3 children",
      "since": "14m",
      "task": "T1",
      "ctx": "61k"
    },
    {
      "id": "t42",
      "space": "omnia",
      "n": 1,
      "name": "audit",
      "parent": "t41",
      "state": "done",
      "note": "01-audit.md written, 253 lines",
      "since": "1h",
      "task": "T1",
      "ctx": "88k"
    },
    {
      "id": "t43",
      "space": "omnia",
      "n": 2,
      "name": "clean-view",
      "parent": "t41",
      "state": "needs",
      "reason": "Permission",
      "note": "Bash · python3 readview.py",
      "since": "6m",
      "task": "T1",
      "ctx": "42k"
    },
    {
      "id": "t44",
      "space": "omnia",
      "n": 3,
      "name": "task-doc",
      "parent": "t41",
      "state": "working",
      "note": "Writing bin/omnia-task",
      "since": "4m",
      "task": "T1",
      "ctx": "37k"
    },
    {
      "id": "t45",
      "space": "omnia",
      "n": 4,
      "name": "directions",
      "parent": "t41",
      "state": "working",
      "note": "Drafting 03-directions.md",
      "since": "9m",
      "task": "T1",
      "ctx": "54k"
    },
    {
      "id": "t46",
      "space": "omnia",
      "name": "fix new-agent focus",
      "parent": null,
      "state": "idle",
      "note": "Turn ended",
      "since": "38m",
      "task": "T3",
      "ctx": "19k"
    },
    {
      "id": "t51",
      "space": "theme",
      "name": "State tokens",
      "role": "lead",
      "parent": null,
      "state": "working",
      "note": "Waiting on 2 children",
      "since": "22m",
      "task": "T2",
      "ctx": "33k"
    },
    {
      "id": "t52",
      "space": "theme",
      "n": 1,
      "name": "build-states",
      "parent": "t51",
      "state": "working",
      "note": "Editing scripts/build.mjs",
      "since": "3m",
      "task": "T2",
      "ctx": "28k"
    },
    {
      "id": "t53",
      "space": "theme",
      "n": 2,
      "name": "herdr-theme",
      "parent": "t51",
      "state": "blocked",
      "reason": "Error",
      "note": "Herdr rejects theme key needs_you",
      "since": "11m",
      "task": "T2",
      "ctx": "24k"
    },
    {
      "id": "t61",
      "space": "brain",
      "name": "learn tidy",
      "parent": null,
      "state": "needs",
      "reason": "Question",
      "note": "Merge two sections of code.md?",
      "since": "2m",
      "task": "T4",
      "ctx": "15k"
    },
    {
      "id": "t62",
      "space": "brain",
      "name": "address-review #171",
      "parent": null,
      "state": "done",
      "note": "3 threads resolved, pushed",
      "since": "52m",
      "task": "T5",
      "ctx": "47k"
    },
    {
      "id": "t71",
      "space": "mods",
      "name": "pane header context",
      "parent": null,
      "state": "working",
      "quiet": true,
      "note": "Quiet for 12m",
      "since": "12m",
      "task": "T6",
      "ctx": "71k"
    }
  ],
  "terminals": [
    {
      "id": "t80",
      "space": "omnia",
      "name": "omnia-decision",
      "cmd": "python3 -m http.server 4444",
      "port": 4444
    },
    {
      "id": "t81",
      "space": "theme",
      "name": "theme-watch",
      "cmd": "node scripts/build.mjs --watch",
      "port": null
    }
  ],
  "closed": [
    {
      "id": "t39",
      "name": "spike read-view",
      "space": "omnia",
      "ago": "3h"
    },
    {
      "id": "t33",
      "name": "oncall triage",
      "space": "brain",
      "ago": "6h"
    }
  ],
  "views": [
    {
      "id": "spaces",
      "name": "Spaces",
      "key": "⌃1"
    },
    {
      "id": "status",
      "name": "Status",
      "key": "⌃2"
    },
    {
      "id": "review",
      "name": "Review",
      "key": "⌃3",
      "custom": true
    }
  ],
  "tasks": {
    "T1": {
      "title": "Omnia redesign",
      "objective": "Decide Omnia's standalone direction and land its design foundation.",
      "lead": "t41",
      "updated": "9 min ago",
      "steps": [
        {
          "title": "Audit the current system",
          "state": "done",
          "owner": "t42",
          "at": "Dec 17"
        },
        {
          "title": "Design foundation input",
          "state": "done",
          "owner": "t41",
          "at": "Dec 17"
        },
        {
          "title": "Clean view: transcript in a mod pane",
          "state": "needs",
          "owner": "t43"
        },
        {
          "title": "Task doc CLI (omnia-task)",
          "state": "working",
          "owner": "t44"
        },
        {
          "title": "Two directions and comps",
          "state": "working",
          "owner": "t45"
        },
        {
          "title": "Pick a direction",
          "state": "todo",
          "owner": "you"
        },
        {
          "title": "Phase 3: tokens PR in gh44-theme",
          "state": "todo",
          "owner": null
        }
      ],
      "decisions": [
        {
          "q": "Allow 2 · clean-view to run readview.py on a transcript?",
          "state": "open",
          "from": "t43"
        },
        {
          "q": "Platform: Herdr layout (A), own app (B) or hybrid (C)",
          "state": "answered",
          "answer": "A, Herdr layout",
          "by": "you"
        },
        {
          "q": "Where tasks live",
          "state": "answered",
          "answer": "hc docs",
          "by": "you"
        }
      ],
      "blockers": [],
      "next": "Lead merges the children's commits, then asks you to pick a direction.",
      "activity": [
        {
          "who": "t42",
          "what": "finished: 01-audit.md",
          "ago": "1h"
        },
        {
          "who": "t43",
          "what": "asked for permission",
          "ago": "6m"
        },
        {
          "who": "t45",
          "what": "committed 03-directions.md draft",
          "ago": "9m"
        }
      ]
    },
    "T2": {
      "title": "State tokens",
      "objective": "Add state, diff and focus aliases to tokens.json and emit them to every integration.",
      "lead": "t51",
      "updated": "11 min ago",
      "steps": [
        {
          "title": "states block in tokens.json",
          "state": "done",
          "owner": "t52",
          "at": "Dec 18"
        },
        {
          "title": "Emit --gh44-state-* in gh44.css",
          "state": "working",
          "owner": "t52"
        },
        {
          "title": "Herdr theme reads states",
          "state": "blocked",
          "owner": "t53"
        },
        {
          "title": "Open PR",
          "state": "todo",
          "owner": "t51"
        }
      ],
      "decisions": [],
      "blockers": [
        {
          "what": "Herdr rejects unknown theme key needs_you",
          "from": "t53",
          "since": "11m"
        }
      ],
      "next": "Fall back to blocked for needs-you in Herdr, or wait for a Herdr key (D5).",
      "activity": [
        {
          "who": "t53",
          "what": "failed: herdr theme validate",
          "ago": "11m"
        }
      ]
    }
  },
  "changes": {
    "T1": [
      {
        "agent": "t44",
        "status": "ready",
        "files": [
          {
            "path": "gh44-omnia/bin/omnia-task",
            "add": 88,
            "del": 0,
            "isNew": true,
            "diff": "omniaTask"
          },
          {
            "path": "tests/omnia-task.test.js",
            "add": 64,
            "del": 0,
            "isNew": true
          }
        ]
      },
      {
        "agent": "t43",
        "status": "working",
        "files": [
          {
            "path": "gh44-omnia/mods/gh44-clean/main.js",
            "add": 142,
            "del": 0,
            "isNew": true,
            "diff": "clean"
          },
          {
            "path": "gh44-omnia/mods/gh44-clean/transcript.js",
            "add": 96,
            "del": 0,
            "isNew": true
          }
        ]
      },
      {
        "agent": "t45",
        "status": "working",
        "files": [
          {
            "path": "docs/redesign/03-directions.md",
            "add": 412,
            "del": 0,
            "isNew": true
          }
        ]
      },
      {
        "agent": "t42",
        "status": "committed",
        "commit": "0c3d929",
        "files": [
          {
            "path": "docs/redesign/01-audit.md",
            "add": 253,
            "del": 0
          }
        ]
      }
    ],
    "T2": [
      {
        "agent": "t52",
        "status": "working",
        "files": [
          {
            "path": "palette/tokens.json",
            "add": 9,
            "del": 0
          },
          {
            "path": "scripts/build.mjs",
            "add": 31,
            "del": 6
          }
        ]
      }
    ]
  },
  "diffs": {
    "omniaTask": [
      [
        "hunk",
        "@@ -0,0 +1,88 @@"
      ],
      [
        "add",
        "#!/usr/bin/env bash"
      ],
      [
        "add",
        "# omnia-task: read and update the task doc of this lead."
      ],
      [
        "add",
        "# Usage: omnia-task step <n> done|working|blocked [--note <text>]"
      ],
      [
        "add",
        "set -euo pipefail"
      ],
      [
        "add",
        ""
      ],
      [
        "add",
        "doc=\"omnia.task.$(hc label get \"$HC_TERMINAL_ID\" omnia.task)\""
      ],
      [
        "add",
        "current=$(hc doc get \"$doc\" --json)"
      ],
      [
        "add",
        "version=$(jq -r .version <<<\"$current\")"
      ],
      [
        "add",
        ""
      ],
      [
        "add",
        "next=$(jq --arg n \"$2\" --arg s \"$3\" \\"
      ],
      [
        "add",
        "  '.data.steps[($n|tonumber)-1].state = $s' <<<\"$current\")"
      ],
      [
        "add",
        "hc doc set \"$doc\" --if-version \"$version\" --data \"$next\""
      ]
    ],
    "clean": [
      [
        "hunk",
        "@@ -0,0 +1,142 @@"
      ],
      [
        "add",
        "// Clean mode: renders the focused agent's transcript, same session."
      ],
      [
        "add",
        "const session = labels[\"revive.session\"];"
      ],
      [
        "add",
        "const file = projectPath(labels[\"revive.cwd\"], session);"
      ],
      [
        "add",
        "const entries = readTail(file).filter(isPromptOrReply);"
      ],
      [
        "ctx",
        ""
      ],
      [
        "add",
        "function send(text) {"
      ],
      [
        "add",
        "  run(\"hc\", [\"send\", focused.id, text]);"
      ],
      [
        "add",
        "}"
      ]
    ]
  },
  "sessions": {
    "t41": [
      {
        "k": "user",
        "text": "Lead the Omnia redesign phase 2. Children for the audit follow-ups: clean view spike, task doc CLI, the two directions. Keep me posted as a table."
      },
      {
        "k": "think",
        "text": "Thought for 6s"
      },
      {
        "k": "say",
        "text": "I'll split this into three children and keep the plan in the task doc."
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "omnia-child --name clean-view \"Spike clean mode: render the transcript in a mod pane\"",
        "out": [
          "started 2 · clean-view (t43)"
        ]
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "omnia-child --name task-doc \"Write bin/omnia-task over hc docs\"",
        "out": [
          "started 3 · task-doc (t44)"
        ]
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "omnia-child --name directions \"Write 03-directions.md and comps\"",
        "out": [
          "started 4 · directions (t45)"
        ]
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "omnia-task step 3 working && omnia-task step 4 working && omnia-task step 5 working",
        "out": [
          "task T1 updated (v14)"
        ]
      },
      {
        "k": "report",
        "text": "[omnia] child audit (t42) done: docs/redesign/01-audit.md written, 253 lines."
      },
      {
        "k": "say",
        "text": "**1 · audit** is done. Three children are working:\n\n- **2 · clean-view**: needs your permission to run `readview.py`\n- **3 · task-doc**: writing `bin/omnia-task`\n- **4 · directions**: drafting the doc and comps"
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "hc wait --children any",
        "out": [
          "waiting…"
        ]
      },
      {
        "k": "status",
        "text": "Waiting on children… (14m 02s · hc wait --children any)"
      }
    ],
    "t42": [
      {
        "k": "user",
        "text": "Audit the current Omnia: mods, CLIs, labels, Herdr limits. Read-only. Write docs/redesign/01-audit.md."
      },
      {
        "k": "tool",
        "name": "Read",
        "arg": "gh44-omnia/RECIPE.md",
        "out": [
          "Read 1,204 lines"
        ]
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "hc schema | jq '.methods | length'",
        "out": [
          "61"
        ]
      },
      {
        "k": "say",
        "text": "The audit is written. Main finding: there is no task entity, so Overview can only show what one agent does right now. Everything else (labels, `hc send`, `terminal.list`, docs) is already there for a new shell."
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "git commit -m \"docs: Omnia redesign phase 1 audit\"",
        "out": [
          "[omnia-v2 0c3d929] docs: Omnia redesign phase 1 audit",
          " 1 file changed, 253 insertions(+)"
        ]
      },
      {
        "k": "say",
        "text": "Committed as `0c3d929`. Done."
      }
    ],
    "t43": [
      {
        "k": "user",
        "text": "Spike clean mode: render the transcript in a mod pane"
      },
      {
        "k": "say",
        "text": "I'll read the session id from the `revive.session` label and parse the JSONL with the existing read-view parser first, to check speed on a large transcript."
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "hc label get t41 revive.session",
        "out": [
          "7f3e2c1a-5d0b-4e8f-9a61-2c4d8b0e7f13"
        ]
      },
      {
        "k": "tool",
        "name": "Read",
        "arg": "~/Code/Gentrit/gh44-omnia-spikes/read-view/readview.py",
        "out": [
          "Read 214 lines"
        ]
      },
      {
        "k": "say",
        "text": "The parser already splits prompt, reply, tool, child and notice blocks. Next I run it on the lead's transcript, which is 38 MB."
      },
      {
        "k": "ask",
        "kind": "permission",
        "tool": "Bash",
        "cmd": "python3 ~/Code/Gentrit/gh44-omnia-spikes/read-view/readview.py \\\n  --session 7f3e2c1a --cwd ~/.herdr/worktrees/gh44-omnia/omnia-v2 --blocks prompt,reply",
        "why": "Runs a script outside this worktree. Claude Code waits for your answer."
      }
    ],
    "t44": [
      {
        "k": "user",
        "text": "Write bin/omnia-task over hc docs"
      },
      {
        "k": "say",
        "text": "Plan: one doc per task, `omnia.task.<id>`, written with compare-and-set so a lead and the UI never overwrite each other."
      },
      {
        "k": "tool",
        "name": "Write",
        "arg": "gh44-omnia/bin/omnia-task",
        "out": [
          "Wrote 88 lines"
        ]
      },
      {
        "k": "tool",
        "name": "Write",
        "arg": "tests/omnia-task.test.js",
        "out": [
          "Wrote 64 lines"
        ]
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "node --test tests/omnia-task.test.js",
        "out": [
          "✔ step updates use --if-version (12ms)",
          "✔ retries once on version conflict (9ms)",
          "ℹ pass 2  fail 0"
        ]
      },
      {
        "k": "status",
        "text": "Working… (4m 12s · ↓ 2.4k tokens · esc to interrupt)"
      }
    ],
    "t45": [
      {
        "k": "user",
        "text": "Write 03-directions.md and comps"
      },
      {
        "k": "say",
        "text": "Two directions that differ in structure: one keeps the whole roster in view, the other keeps one task in view and brings attention to you."
      },
      {
        "k": "tool",
        "name": "Write",
        "arg": "docs/redesign/03-directions.md",
        "out": [
          "Wrote 412 lines"
        ]
      },
      {
        "k": "status",
        "text": "Working… (9m 40s · ↓ 6.1k tokens · esc to interrupt)"
      }
    ],
    "t46": [
      {
        "k": "user",
        "text": "New agent box loses focus after picking a checkout. Fix it."
      },
      {
        "k": "tool",
        "name": "Read",
        "arg": "gh44-omnia/mods/gh44-agents/newAgentBox.js",
        "out": [
          "Read 2,170 lines"
        ]
      },
      {
        "k": "say",
        "text": "The checkout picker closes and returns focus to the list, not the field. I restore focus to the task field in `closePicker()`. Ready to commit when you are."
      }
    ],
    "t51": [
      {
        "k": "user",
        "text": "Lead: add state tokens to gh44-theme per 02-design-foundation-input.md section 2."
      },
      {
        "k": "say",
        "text": "Two children: **1 · build-states** for tokens.json and gh44.css, **2 · herdr-theme** for the Herdr themes."
      },
      {
        "k": "report",
        "text": "[omnia] child herdr-theme (t53) blocked: herdr theme validate rejects key needs_you."
      },
      {
        "k": "say",
        "text": "**2 · herdr-theme** is blocked: Herdr does not accept a `needs_you` key. Options: map needs-you to `blocked` in Herdr only, or wait for Herdr to add the key. That is decision D5."
      },
      {
        "k": "status",
        "text": "Waiting on children… (22m 10s · hc wait --children any)"
      }
    ],
    "t52": [
      {
        "k": "user",
        "text": "Add the states block to tokens.json and emit --gh44-state-* in gh44.css"
      },
      {
        "k": "tool",
        "name": "Edit",
        "arg": "palette/tokens.json",
        "out": [
          "Added 9 lines"
        ]
      },
      {
        "k": "status",
        "text": "Working… (3m 02s · esc to interrupt)"
      }
    ],
    "t53": [
      {
        "k": "user",
        "text": "Make herdrTheme() read states and add needs_you"
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "herdr-app theme validate herdr/gh44-dark.json",
        "out": [
          "error: unknown key \"needs_you\" in theme.agent",
          "exit 1"
        ]
      },
      {
        "k": "say",
        "text": "Herdr rejects the key. I stopped here: mapping needs-you to `blocked` would make it look like an error, which the foundation doc rules out. Which way do you want?"
      }
    ],
    "t61": [
      {
        "k": "user",
        "text": "/gh44-learn tidy"
      },
      {
        "k": "say",
        "text": "The core CLAUDE.md plus rules is 163 lines, 3 over budget. `rules/code.md` has two sections that say the same thing about hooks:\n\n- *Components*: \"Avoid useEffect\"\n- *Data layer*: \"Fetch through a data hook\"\n\nMerge them into one *Data and effects* section? That saves 4 lines."
      }
    ],
    "t62": [
      {
        "k": "user",
        "text": "/gh44-address-review #171"
      },
      {
        "k": "say",
        "text": "3 threads resolved, tests pass, pushed to `feat/layout-recipe`."
      }
    ],
    "t71": [
      {
        "k": "user",
        "text": "Pane header: show context size from the transcript without ps eww"
      },
      {
        "k": "tool",
        "name": "Bash",
        "arg": "ssh mini 'ls ~/.claude/projects | wc -l'",
        "out": [
          "214"
        ]
      },
      {
        "k": "status",
        "text": "Working… (12m 31s · no output for 12m)"
      }
    ]
  }
};

export const DEMO_B = {
  "views": [
    {
      "id": "week",
      "name": "This week",
      "sections": [
        {
          "id": "s-omnia",
          "name": "Omnia v2",
          "color": "seafoam",
          "parentId": null
        },
        {
          "id": "s-review",
          "name": "Reviews",
          "color": "sky",
          "parentId": "s-omnia"
        },
        {
          "id": "s-theme",
          "name": "Theme",
          "color": "rose",
          "parentId": null,
          "rules": [
            {
              "field": "space",
              "op": "is",
              "value": "theme"
            }
          ]
        },
        {
          "id": "s-chores",
          "name": "Chores",
          "color": "ochre",
          "parentId": null
        }
      ]
    }
  ],
  "membership": {
    "week": {
      "t41": "s-omnia",
      "t46": "s-omnia",
      "t62": "s-review",
      "t61": "s-chores",
      "t71": "s-chores"
    }
  },
  "worktrees": {
    "omnia": [
      {
        "b": "omnia-v2",
        "cur": true
      },
      {
        "b": "main"
      }
    ],
    "theme": [
      {
        "b": "state-tokens",
        "cur": true,
        "behind": 3
      }
    ],
    "brain": [
      {
        "b": "main",
        "cur": true
      }
    ],
    "mods": [
      {
        "b": "pane-header-fix",
        "cur": true
      }
    ]
  },
  "shells": {
    "t80": [
      "$ python3 -m http.server 4444 --directory docs/redesign/comps",
      "Serving HTTP on :: port 4444 (http://[::]:4444/) ...",
      "::1 - - [18/Dec/2026 17:02:11] \"GET / HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:02:11] \"GET /gh44.css HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:02:11] \"GET /shared/base.css HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:02:12] \"GET /direction-a.html HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:04:40] \"GET /direction-b.html HTTP/1.1\" 200 -"
    ],
    "t81": [
      "$ node scripts/build.mjs --watch",
      "watching palette/tokens.json",
      "built 14 integrations in 182ms",
      "change palette/tokens.json",
      "built 14 integrations in 176ms"
    ]
  }
};

// Synthetic diffs for files the shared data has no diff for (comps/b/desk-data.js genericDiff).
/** @param {{ path: string, add: number, del: number }} params @returns {string[][]} */
export const getGenericDiff = ({ path, add, del }) => {
  const lines = [["hunk", "@@ -" + (del ? "12," + del : "0,0") + " +" + (del ? "12," : "1,") + add + " @@"]];
  const file = path.split("/").pop() ?? path;
  if (/\.md$/.test(path)) {
    lines.push(["add", "## " + file.replace(/\.md$/, "")], ["add", ""],
      ["add", "Synthetic diff for the comp: the real Changes reads git in the agent's worktree."]);
  } else if (/\.json$/.test(path)) {
    lines.push(["ctx", "  \"roles\": {"], ["add", "  \"states\": {"], ["add", "    \"working\": \"sky\","],
      ["add", "    \"needs-you\": \"ochre\","], ["add", "    \"blocked\": \"red\","], ["add", "  },"]);
  } else {
    if (del) lines.push(["del", "const STATE_WORKING = \"ochre\";"]);
    lines.push(["add", "// " + file + ": synthetic diff for the comp"],
      ["add", "export function read(states) {"], ["add", "  return states.map((s) => s.trim());"], ["add", "}"]);
  }
  return lines;
};
