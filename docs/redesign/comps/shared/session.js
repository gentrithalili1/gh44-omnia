// Shared runtime for both comps: one store, one session per agent, two presentations.
// Default and clean mode render the same entries array, and both inputs append to it,
// the way both modes in Omnia would talk to the same terminal with hc send.

(function () {
  const data = window.OMNIA_DATA;
  const listeners = [];

  const ICONS = {
    plus: '<path d="M8 3v10M3 8h10"/>',
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/>',
    gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M3.6 12.4l1.3-1.3M11.1 4.9l1.3-1.3"/>',
    terminal: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M5 6.8 7 8.3 5 9.8M8.5 10h2.5"/>',
    clean: '<path d="M3 4.5h10M3 8h7M3 11.5h8.5"/>',
    overview: '<path d="M2.8 4.6 4 5.8l2.2-2.3M8.5 4.7h4.7M2.8 10.1 4 11.3l2.2-2.3M8.5 10.2h4.7"/>',
    changes: '<path d="M5 2.5v5M2.5 5h5M9 12h4.5"/><rect x="1.5" y="1.5" width="13" height="13" rx="2" opacity=".0"/>',
    factory: '<path d="M8 2.2 14 5 8 7.8 2 5z"/><path d="M2 8.2l6 2.8 6-2.8M2 11.2 8 14l6-2.8"/>',
    right: '<path d="M6 4l4 4-4 4"/>',
    down: '<path d="M4 6l4 4 4-4"/>',
    inbox: '<path d="M2 9h3.2l1 1.8h3.6l1-1.8H14"/><path d="M2 9l1.8-5.5h8.4L14 9v4.5H2z"/>',
    x: '<path d="M4 4l8 8M12 4l-8 8"/>',
    branch: '<circle cx="5" cy="3.8" r="1.4"/><circle cx="5" cy="12.2" r="1.4"/><circle cx="11" cy="5.2" r="1.4"/><path d="M5 5.2v5.6M11 6.6c0 3-6 1.8-6 4.2"/>',
    panel: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M10 3v10"/>',
    drawer: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 9.5h12"/>',
    send: '<path d="M8 13V3.5M4 7l4-4 4 4"/>',
    external: '<path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4"/>',
    note: '<path d="M3 13.5h10M4 10.6 10.6 4l1.5 1.5L5.5 12H4z"/>',
    contrast: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v11a5.5 5.5 0 0 0 0-11z" fill="currentColor"/>',
    tree: '<path d="M4 2.5v9h4M4 7h4"/><circle cx="11" cy="7" r="1.5"/><circle cx="11" cy="11.5" r="1.5"/>',
    folder: '<path d="M2 4.5h4l1.2 1.5H14v6.5H2z"/>',
    check: '<path d="M3.5 8.5l3 3 6-7"/>',
    sliders: '<path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6"/><circle cx="10" cy="4.5" r="1.5"/><circle cx="6" cy="11.5" r="1.5"/>',
    up: '<path d="M4 10l4-4 4 4"/>',
  };

  function icon(name, cls) {
    return '<svg class="ico ' + (cls || "") + '" viewBox="0 0 16 16" aria-hidden="true">' + (ICONS[name] || "") + "</svg>";
  }

  // Plain glyph set (D4 default). Shape carries the state, color repeats it.
  function glyph(state, label) {
    const t = label ? '<title>' + label + '</title>' : "";
    switch (state) {
      case "working":
        return '<svg class="glyph working" viewBox="0 0 14 14" role="img" aria-label="Working">' + t +
          '<circle cx="7" cy="7" r="5" fill="none" stroke="var(--gh44-border)" stroke-width="1.6"/>' +
          '<path class="arc" d="M7 2a5 5 0 0 1 5 5" fill="none" stroke="var(--o-working)" stroke-width="1.6" stroke-linecap="round"/></svg>';
      case "quiet":
        return '<svg class="glyph" viewBox="0 0 14 14" role="img" aria-label="Working, quiet">' + t +
          '<circle cx="7" cy="7" r="5" fill="none" stroke="var(--o-working)" stroke-width="1.6" stroke-dasharray="2 2.6"/></svg>';
      case "needs":
        return '<svg class="glyph" viewBox="0 0 14 14" role="img" aria-label="Needs you">' + t +
          '<circle cx="7" cy="7" r="6" fill="var(--o-needs)"/><path d="M7 3.8v3.8" stroke="var(--gh44-bg)" stroke-width="1.7" stroke-linecap="round"/><circle cx="7" cy="10" r="1" fill="var(--gh44-bg)"/></svg>';
      case "blocked":
        return '<svg class="glyph" viewBox="0 0 14 14" role="img" aria-label="Blocked">' + t +
          '<rect x="1.2" y="1.2" width="11.6" height="11.6" rx="2.5" fill="var(--o-blocked)"/><path d="M4.6 4.6l4.8 4.8M9.4 4.6 4.6 9.4" stroke="var(--gh44-bg)" stroke-width="1.6" stroke-linecap="round"/></svg>';
      case "done":
        return '<svg class="glyph" viewBox="0 0 14 14" role="img" aria-label="Done">' + t +
          '<circle cx="7" cy="7" r="5.2" fill="none" stroke="var(--o-done)" stroke-width="1.6"/><path d="M4.6 7.2 6.3 8.9 9.5 5.3" fill="none" stroke="var(--o-done)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      case "todo":
        return '<svg class="glyph" viewBox="0 0 14 14" role="img" aria-label="To do">' + t +
          '<circle cx="7" cy="7" r="5" fill="none" stroke="var(--gh44-fg-faint)" stroke-width="1.4" stroke-dasharray="2.2 2.2"/></svg>';
      default:
        return '<svg class="glyph" viewBox="0 0 14 14" role="img" aria-label="Idle">' + t +
          '<circle cx="7" cy="7" r="5" fill="none" stroke="var(--o-idle)" stroke-width="1.6"/></svg>';
    }
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function inline(s) {
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }

  function markdown(s) {
    return s.split(/\n\n+/).map(function (block) {
      const lines = block.split("\n");
      if (lines.every(function (l) { return /^- /.test(l); })) {
        return "<ul>" + lines.map(function (l) { return "<li>" + inline(l.slice(2)) + "</li>"; }).join("") + "</ul>";
      }
      return "<p>" + inline(block).replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }

  const STATE_WORD = { working: "Working", needs: "Needs you", blocked: "Blocked", done: "Done", idle: "Idle" };
  const REASON_ORDER = { Permission: 0, Error: 1, Question: 2 };

  function minutes(since) {
    const m = /^(\d+)(m|h)$/.exec(since || "");
    if (!m) return 0;
    return m[2] === "h" ? Number(m[1]) * 60 : Number(m[1]);
  }

  const O = {
    data: data,
    icon: icon,
    glyph: glyph,
    esc: esc,
    markdown: markdown,
    STATE_WORD: STATE_WORD,

    on: function (fn) { listeners.push(fn); },
    emit: function () { listeners.forEach(function (fn) { fn(); }); },

    agent: function (id) { return data.agents.find(function (a) { return a.id === id; }); },
    space: function (id) { return data.spaces.find(function (s) { return s.id === id; }); },
    children: function (id) { return data.agents.filter(function (a) { return a.parent === id; }); },
    roots: function (spaceId) { return data.agents.filter(function (a) { return a.space === spaceId && !a.parent; }); },
    lead: function (a) { return a.parent ? O.agent(a.parent) : a; },
    label: function (a) { return a.n ? a.n + " · " + a.name : a.name; },
    glyphFor: function (a) { return glyph(a.quiet ? "quiet" : a.state, STATE_WORD[a.state]); },

    // Attention queue: permission, error, question; longest wait first
    needs: function () {
      return data.agents
        .filter(function (a) { return a.state === "needs" || a.state === "blocked"; })
        .sort(function (x, y) {
          return (REASON_ORDER[x.reason] - REASON_ORDER[y.reason]) || (minutes(y.since) - minutes(x.since));
        });
    },

    spaceCounts: function (spaceId) {
      const c = { working: 0, needs: 0, blocked: 0, done: 0, idle: 0 };
      data.agents.forEach(function (a) { if (a.space === spaceId) c[a.state] += 1; });
      return c;
    },

    countsLine: function (c) {
      const parts = [];
      if (c.needs) parts.push(c.needs + " need you");
      if (c.blocked) parts.push(c.blocked + " blocked");
      if (c.working) parts.push(c.working + " working");
      if (c.done) parts.push(c.done + " done");
      if (c.idle) parts.push(c.idle + " idle");
      return parts.join(" · ");
    },

    pendingAsk: function (id) {
      const s = data.sessions[id] || [];
      return s.find(function (e) { return e.k === "ask"; });
    },

    // Same session: both modes call this
    send: function (id, text) {
      const s = data.sessions[id] || (data.sessions[id] = []);
      const a = O.agent(id);
      for (let i = s.length - 1; i >= 0; i -= 1) if (s[i].k === "status") s.splice(i, 1);
      s.push({ k: "user", text: text });
      s.push({ k: "status", text: "Working… (0s · esc to interrupt)" });
      if (a) { a.state = "working"; a.reason = null; a.quiet = false; a.note = "Working on your message"; a.since = "0m"; }
      O.emit();
      setTimeout(function () {
        for (let i = s.length - 1; i >= 0; i -= 1) if (s[i].k === "status") s.splice(i, 1);
        // Quote the first line only: bold markup must not span lines, or it renders as raw **
        const first = text.split("\n")[0].replace(/[:\s]+$/, "");
        s.push({ k: "say", text: "Got it. Continuing with that: **" + first.slice(0, 60) + (first.length > 60 ? "…" : "") + "**" });
        if (a) { a.state = "idle"; a.note = "Turn ended"; }
        O.emit();
      }, 1400);
    },

    // Clean-mode fallback for permission prompts: hc keys on the same terminal
    answer: function (id, choice) {
      const s = data.sessions[id];
      const idx = s.findIndex(function (e) { return e.k === "ask"; });
      if (idx < 0) return;
      const ask = s[idx];
      const a = O.agent(id);
      if (choice === "deny") {
        s.splice(idx, 1, { k: "say", text: "Understood, I won't run it. Tell me what to do instead." });
        if (a) { a.state = "idle"; a.reason = null; a.note = "Waiting for direction"; }
      } else {
        s.splice(idx, 1,
          { k: "tool", name: ask.tool, arg: ask.cmd.replace(/\\\n\s*/g, ""), out: ["parsed 38.2 MB in 0.11s: 412 prompts, 1,906 replies"] },
          { k: "say", text: "Fast enough: 0.11s for the full file, about 4ms per new turn. Next I wire it into a mod pane." },
          { k: "status", text: "Working… (2s · esc to interrupt)" });
        if (a) { a.state = "working"; a.reason = null; a.note = "Wiring parser into a mod pane"; a.since = "0m"; }
      }
      const t = data.tasks[a && a.task];
      if (t) {
        t.decisions.forEach(function (d) { if (d.from === id && d.state === "open") { d.state = "answered"; d.answer = choice === "deny" ? "Denied" : "Allowed"; d.by = "you"; } });
        t.steps.forEach(function (st) { if (st.owner === id && st.state === "needs") st.state = "working"; });
      }
      O.emit();
    },

    renderTerminal: function (el, id) {
      const s = data.sessions[id] || [];
      const html = s.map(function (e) {
        switch (e.k) {
          case "user": return '<span class="t-user">' + esc(e.text) + "</span>";
          case "report": return '<span class="t-user t-report">' + esc(e.text) + "</span>";
          case "think": return '<span class="t-think">✻ ' + esc(e.text) + "</span>";
          case "say": return '<span class="t-say">' + inline(e.text).replace(/<\/?code>/g, "`").replace(/\n/g, "\n  ") + "</span>";
          case "tool": return '<span class="t-tool"><b>' + esc(e.name) + "</b>(" + esc(e.arg) + ")</span>" +
            (e.out || []).map(function (o, i) { return '<span class="t-out">  ' + (i === 0 ? "⎿  " : "   ") + esc(o) + "</span>"; }).join("");
          case "ask":
            return '<span class="t-ask"><span class="q">' + esc(e.tool) + " command</span>\n\n  " + esc(e.cmd) + "\n\n" +
              "Do you want to proceed?\n" +
              '<span class="opt sel">❯ 1. Yes</span>\n' +
              '<span class="opt">  2. Yes, and don\'t ask again for python3 commands</span>\n' +
              '<span class="opt">  3. No, and tell Claude what to do differently (esc)</span></span>';
          case "status": return '<span class="t-status"><span class="spin">✻</span> ' + esc(e.text) + "</span>";
          default: return "";
        }
      }).join("");
      el.innerHTML = html;
      el.scrollTop = el.scrollHeight;
    },

    renderClean: function (el, id) {
      const s = data.sessions[id] || [];
      const a = O.agent(id);
      let html = "";
      s.forEach(function (e) {
        if (e.k === "user") html += '<div class="c-user">' + esc(e.text) + "</div>";
        else if (e.k === "report") {
          const m = /\[omnia\] child (\S+) \((\w+)\) (done|blocked|needs-permission): (.*)/.exec(e.text);
          if (m) {
            const st = m[3] === "done" ? "done" : m[3] === "blocked" ? "blocked" : "needs";
            const child = O.agent(m[2]);
            html += '<div class="c-report">' + glyph(st) + "<span><strong>" + esc(child ? O.label(child) : m[1]) + "</strong> " + esc(m[3].replace("-", " ")) + ": " + esc(m[4]) + "</span></div>";
          }
        } else if (e.k === "say") html += '<div class="c-say">' + markdown(e.text) + "</div>";
        else if (e.k === "ask") {
          html += '<div class="c-ask" role="group" aria-label="Permission needed">' +
            "<h4>" + glyph("needs") + " " + esc(a ? O.label(a) : "") + " wants to run " + esc(e.tool) + "</h4>" +
            '<div class="cmd">' + esc(e.cmd) + "</div>" +
            '<div class="row">' +
            '<button class="btn primary" data-answer="once">Allow once <kbd>1</kbd></button>' +
            '<button class="btn" data-answer="session">Allow python3 for this session <kbd>2</kbd></button>' +
            '<button class="btn ghost" data-answer="deny">Deny <kbd>3</kbd></button>' +
            '<button class="btn ghost" data-answer="terminal">' + icon("terminal") + " Open in terminal <kbd>⌘\\</kbd></button>" +
            "</div>" +
            '<div class="why">' + esc(e.why) + " Your answer goes to the same terminal as keys (hc keys).</div></div>";
        }
      });
      if (a && a.state === "working") {
        html += '<div class="c-working">' + glyph(a.quiet ? "quiet" : "working") + (a.quiet ? "Working, no output for " + a.since : "Working · " + a.since) + "</div>";
      }
      el.innerHTML = '<div class="c-col">' + html + "</div>";
      el.scrollTop = el.scrollHeight;
    },

    toast: function (text) {
      let t = document.querySelector(".toast");
      if (!t) {
        t = document.createElement("div");
        t.className = "toast";
        t.setAttribute("role", "status");
        t.setAttribute("aria-live", "polite");
        document.body.appendChild(t);
      }
      t.textContent = text;
      t.classList.add("show");
      clearTimeout(O._toastTimer);
      O._toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
    },

    isTyping: function (e) {
      const el = e.target;
      return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    },

    // "mod" accepts ⌘ or ⌃, so keys the browser reserves still work with ⌃
    match: function (e, combo) {
      const parts = combo.toLowerCase().split("+");
      const key = parts.pop();
      const wantMod = parts.indexOf("mod") >= 0;
      const wantShift = parts.indexOf("shift") >= 0;
      const wantAlt = parts.indexOf("alt") >= 0;
      const hasMod = e.metaKey || e.ctrlKey;
      if (wantMod !== hasMod || wantShift !== e.shiftKey || wantAlt !== e.altKey) return false;
      const k = e.key.toLowerCase();
      return k === key || e.code.toLowerCase() === "key" + key || (key === "\\" && e.code === "Backslash") || e.code.toLowerCase() === "digit" + key;
    },
  };

  // Theme: shared with the decision page through localStorage and postMessage
  function applyTheme(v) {
    document.documentElement.classList.remove("dark", "light");
    document.documentElement.classList.add(v === "light" ? "light" : "dark");
  }
  applyTheme(localStorage.getItem("omnia-decision.theme") || "dark");
  window.addEventListener("message", function (e) {
    if (e.data && e.data.omnia === "theme") applyTheme(e.data.value);
  });

  // Keys 1 and 2 switch directions on the decision page when nothing is being typed
  document.addEventListener("keydown", function (e) {
    if (O.isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const inAsk = document.activeElement && document.activeElement.closest && document.activeElement.closest(".c-ask, .tray-list");
    if (inAsk) return;
    if ((e.key === "1" || e.key === "2") && window.parent !== window) {
      window.parent.postMessage({ omnia: "switch", to: e.key === "1" ? "a" : "b" }, "*");
    }
  });

  window.Omnia = O;
})();
