/* ═══════════════════════════════════════════════════════════════════
   Edit mode. Injected only by tools/edit-server.py — never on the live site.

   Press E (or the button, bottom right) to make the text editable. While
   editing, clicks do not open cards or follow links: open a card first,
   then switch editing on. Changed blocks get a yellow wash. "Send to
   Claude" posts each changed block — its source file, its text before and
   after — to the local server, which queues it in edits/pending/.
   Run /apply-edits in Claude Code; the page reloads itself when the queue
   empties.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var page = location.pathname.replace(/^\//, "") || "index.html";
  if (/\/$/.test(page)) page += "index.html";
  var isBoard = page === "index.html";

  var css = document.createElement("style");
  css.textContent =
    ".em-bar{position:fixed;right:12px;bottom:12px;z-index:99999;display:flex;gap:6px;align-items:center;" +
    "font:12px/1.2 ui-monospace,Menlo,monospace;background:#fff;color:#000;border:1px solid #000;padding:6px 8px}" +
    ".em-bar button{font:inherit;background:#fff;color:#000;border:1px solid #000;padding:3px 7px;cursor:pointer}" +
    ".em-bar button[disabled]{opacity:.35;cursor:default}" +
    ".em-bar button.em-on{background:#000;color:#fff}" +
    ".em-bar .em-msg{padding:0 4px;white-space:nowrap}" +
    "body.em-editing [data-em]{outline:1px dashed rgba(0,90,255,.45);outline-offset:2px;cursor:text}" +
    "body.em-editing [data-em]:focus{outline:1.5px solid #005aff}" +
    "[data-em].em-dirty{background:rgba(255,220,0,.35)!important}" +
    "body.em-editing .card--open{cursor:text}";
  document.head.appendChild(css);

  /* ── which source file a block comes from ───────────────────────── */
  function sourceOf(el) {
    if (!isBoard) return { file: page, block: "" };
    var md = el.closest("[data-md]");
    if (md) return { file: "content/" + md.dataset.md + ".md", block: "masthead card" };
    var card = el.closest("[data-card]");
    if (card) return { file: "content/" + card.dataset.card + ".md", block: "card title (# heading)" };
    var panel = el.closest("[data-panel]");
    if (panel) return { file: "content/" + panel.dataset.panel + ".md", block: "opened card" };
    return { file: "index.html", block: "static markup" };
  }

  function candidates() {
    if (isBoard) {
      return Array.prototype.slice.call(
        document.querySelectorAll(
          "[data-md] p, [data-md] li, [data-card], [data-panel] h2, [data-panel] .card__body > p, .masthead h1, .masthead h2"
        )
      );
    }
    return Array.prototype.slice.call(
      document.querySelectorAll("h1, h2, h3, h4, p, li, figcaption, blockquote")
    ).filter(function (el) {
      return !el.closest(".em-bar") && !el.parentElement.closest("p, li, blockquote") && el.textContent.trim();
    });
  }

  var tracked = []; /* [{el, before, beforeHtml, src}] */
  var editing = false;

  function snapshot() {
    candidates().forEach(function (el) {
      if (el.hasAttribute("data-em")) return;
      el.setAttribute("data-em", "");
      tracked.push({ el: el, before: el.innerText.trim(), beforeHtml: el.innerHTML.trim(), src: sourceOf(el) });
    });
  }

  function changed() {
    return tracked.filter(function (t) {
      return t.el.isConnected && t.el.innerText.trim() !== t.before;
    });
  }

  function setEditing(on) {
    editing = on;
    if (on) snapshot(); /* panels are built late; pick up anything new */
    document.body.classList.toggle("em-editing", on);
    tracked.forEach(function (t) {
      if (on) t.el.setAttribute("contenteditable", "plaintext-only");
      else t.el.removeAttribute("contenteditable");
    });
    toggle.classList.toggle("em-on", on);
    toggle.textContent = on ? "Editing: on (E)" : "Edit (E)";
    refresh();
  }

  /* ── while editing, the site's own click and key handlers stand down ── */
  ["click", "keydown", "dblclick", "pointerdown"].forEach(function (type) {
    window.addEventListener(
      type,
      function (e) {
        if (!editing || e.target.closest(".em-bar")) return;
        var inEdit = e.target.closest && e.target.closest("[contenteditable]");
        if (type === "keydown" && !inEdit) return; /* let E and Escape reach us below */
        if (type === "click" && e.target.closest("a, .more, .paper, .post")) e.preventDefault();
        if (inEdit || type === "click") e.stopPropagation();
      },
      true
    );
  });

  document.addEventListener("input", refresh, true);

  document.addEventListener(
    "keydown",
    function (e) {
      var typing = e.target.closest && e.target.closest("[contenteditable], input, textarea");
      if (typing) {
        if (e.key === "Escape") e.target.blur();
        return;
      }
      if ((e.key === "e" || e.key === "E") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setEditing(!editing);
      }
    },
    true
  );

  /* ── the bar ────────────────────────────────────────────────────── */
  var bar = document.createElement("div");
  bar.className = "em-bar";
  var msg = document.createElement("span");
  msg.className = "em-msg";
  var toggle = document.createElement("button");
  var undo = document.createElement("button");
  undo.textContent = "Undo all";
  var send = document.createElement("button");
  send.textContent = "Send to Claude";
  var add = document.createElement("button");
  add.textContent = "+ Update";
  add.title = "Add a new bullet at the top of Current thoughts & Updates";
  bar.append(msg, toggle, add, undo, send);
  if (!isBoard || !document.querySelector("[data-md=updates] ul")) add.hidden = true;
  document.body.appendChild(bar);
  /* the site closes an open card on any outside click; the bar is not "outside" */
  ["click", "pointerdown", "mousedown"].forEach(function (type) {
    bar.addEventListener(type, function (e) {
      e.stopPropagation();
    });
  });

  toggle.onclick = function () {
    setEditing(!editing);
  };
  /* a new bullet at the top of the updates card; it is sent as an addition */
  add.onclick = function () {
    var ul = document.querySelector("[data-md=updates] ul");
    if (!ul) return;
    if (!editing) setEditing(true);
    var li = document.createElement("li");
    li.setAttribute("data-em", "");
    li.setAttribute("contenteditable", "plaintext-only");
    ul.insertBefore(li, ul.firstChild);
    tracked.push({
      el: li,
      before: "",
      beforeHtml: "",
      isNew: true,
      src: { file: "content/updates.md", block: "NEW bullet: add as the first bullet of the list" },
    });
    var card = ul.closest("[data-md]");
    if (card) card.scrollTop = 0;
    li.focus();
    refresh();
  };

  undo.onclick = function () {
    changed().forEach(function (t) {
      if (t.isNew) t.el.remove();
      else t.el.innerHTML = t.beforeHtml;
    });
    tracked = tracked.filter(function (t) {
      return t.el.isConnected;
    });
    refresh();
  };

  function refresh() {
    var n = 0;
    tracked.forEach(function (t) {
      var dirty = t.el.isConnected && t.el.innerText.trim() !== t.before;
      t.el.classList.toggle("em-dirty", dirty);
      if (dirty) n++;
    });
    if (!waiting) msg.textContent = n ? n + " changed" : "";
    send.disabled = !n || waiting;
    add.disabled = waiting;
    undo.disabled = !n || waiting;
  }

  var waiting = false;

  send.onclick = function () {
    var edits = changed().map(function (t) {
      return {
        file: t.src.file,
        block: t.src.block,
        tag: t.el.tagName.toLowerCase(),
        kind: t.isNew ? "add" : "change",
        before: t.before,
        after: t.el.innerText.trim(),
        before_html: t.beforeHtml,
      };
    });
    if (!edits.length) return;
    send.disabled = true;
    fetch("/__edit/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: page, edits: edits }),
    })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then(function () {
        setEditing(false);
        waiting = true;
        msg.textContent = "Sent " + edits.length + ". Run /apply-edits — this page reloads when done.";
        refresh();
        poll();
      })
      .catch(function (err) {
        msg.textContent = "Send failed (" + err.message + "). Is the edit server running?";
        refresh();
      });
  };

  function poll() {
    setTimeout(function () {
      fetch("/__edit/status")
        .then(function (r) {
          return r.json();
        })
        .then(function (s) {
          if (s.pending === 0) location.reload();
          else poll();
        })
        .catch(poll);
    }, 2000);
  }

  /* if a batch is already waiting from before a reload, say so */
  fetch("/__edit/status")
    .then(function (r) {
      return r.json();
    })
    .then(function (s) {
      if (s.pending) {
        waiting = true;
        msg.textContent = s.pending + " batch(es) waiting for /apply-edits.";
        refresh();
        poll();
      }
    })
    .catch(function () {});

  setEditing(false);
})();
