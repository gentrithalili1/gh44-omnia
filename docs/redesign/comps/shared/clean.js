// Clean mode, round 1: replaces Omnia.renderClean with the terminal-look version (shared/clean.css).
// Load after session.js. Same session entries as the terminal; shows only prompts, replies, child
// reports, a pending permission prompt and a working line.
//
// Markup a comp needs:
//   <div class="tclean" id="out"></div>       → Omnia.renderClean(el, agentId)
//   Omnia.cleanInputHTML(label)               → the prompt-line input (#cleanIn) and its hint
// Permission keys render as <button data-answer="once|session|deny|terminal">.

(function () {
  const O = window.Omnia;
  const esc = O.esc;

  function reportLine(text) {
    const m = /\[omnia\] child (\S+) \((\w+)\) (done|blocked|needs-permission): (.*)/.exec(text);
    if (!m) return "";
    const st = m[3] === "done" ? "done" : m[3] === "blocked" ? "blocked" : "needs";
    const child = O.agent(m[2]);
    return '<div class="tc-report">' + O.glyph(st) + "<span><strong>" + esc(child ? O.label(child) : m[1]) + "</strong> " +
      esc(m[3].replace("-", " ")) + ": " + esc(m[4]) + "</span></div>";
  }

  function askBlock(a, e) {
    return '<div class="tc-ask" role="group" aria-label="Permission needed">' +
      '<div class="q">' + O.glyph("needs") + esc(a ? O.label(a) : "") + " wants to run " + esc(e.tool) + "</div>" +
      '<div class="cmd">' + esc(e.cmd) + "</div>" +
      '<div class="keys">' +
      '<button class="tc-key primary" data-answer="once"><b>1</b> Allow once</button>' +
      '<button class="tc-key" data-answer="session"><b>2</b> Allow python3 this session</button>' +
      '<button class="tc-key" data-answer="deny"><b>3</b> Deny</button>' +
      '<button class="tc-key" data-answer="terminal"><b>⌘\\</b> Open in terminal</button>' +
      "</div>" +
      '<div class="why">' + esc(e.why) + " Keys go to the same terminal (hc keys).</div></div>";
  }

  O.renderClean = function (el, id) {
    const s = O.data.sessions[id] || [];
    const a = O.agent(id);
    let html = "";
    s.forEach(function (e) {
      if (e.k === "user") html += '<div class="tc-prompt"><span class="chev">❯</span><span>' + esc(e.text) + "</span></div>";
      else if (e.k === "report") html += reportLine(e.text);
      else if (e.k === "say") html += '<div class="tc-reply"><span class="dot">●</span><div class="body">' + O.markdown(e.text) + "</div></div>";
      else if (e.k === "ask") html += askBlock(a, e);
    });
    if (a && a.state === "working") {
      html += '<div class="tc-working">' + O.glyph(a.quiet ? "quiet" : "working") + (a.quiet ? "Working, no output for " + a.since : "Working · " + a.since) + "</div>";
    }
    el.innerHTML = '<div class="tc-col">' + html + "</div>";
    el.scrollTop = el.scrollHeight;
  };

  O.cleanInputHTML = function (label) {
    return '<label class="tc-input"><span class="chev">❯</span><textarea id="cleanIn" rows="1" aria-label="Message ' + esc(label) + '" placeholder=""></textarea></label>' +
      '<div class="tc-hint"><span>Clean view of ' + esc(label) + " · same session · hc send</span><span>↵ send · ⇧↵ new line · ⌘\\ terminal</span></div>";
  };
})();
