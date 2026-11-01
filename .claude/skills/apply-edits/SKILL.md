---
name: apply-edits
description: Apply the text edits Hussam made in the browser edit mode (edit.command / tools/edit-server.py) to the site's source files. Load when the user says "apply edits", "apply my edits", "I sent edits", or runs /apply-edits.
---

# Apply browser edits to the site

Edit mode queues each batch as `edits/pending/<time>.json`:

```json
{ "page": "index.html", "submitted": "…",
  "edits": [ { "file": "content/updates.md", "block": "masthead card", "tag": "li",
               "before": "rendered text before", "after": "rendered text after",
               "before_html": "<a href=…>…</a> …" } ] }
```

`before` and `after` are **rendered** text, not markdown. The markdown carries
syntax the render hides. Map the change back by hand; never paste `after` over
the line.

## Steps

1. `ls edits/pending/`. If it is empty, say so and stop.
2. For each batch, oldest first, and each edit in it:
   - Open `file`. Find the source line whose rendered text equals `before`.
   - Rewrite that line so it renders as `after`. Keep every link,
     `**bold**`, `*italic*`, `{+ aside }`, `{mark}`, and the `## Papers` /
     `## Posts` rows unless the user's new text clearly drops them.
     `before_html` shows where links and asides sat.
   - A link whose visible words changed keeps its URL. Text inside an
     aside appears after a `+` in `before`; the aside body is in `{+ … }`.
   - New lines inside an `li` mean new bullets. New lines inside a `p` mean
     new paragraphs (blank line) unless it is the deck's stacked short lines,
     which end in two spaces.
   - `block: "card title (# heading)"` → change the `# ` line. Also change the
     same title in the `index.html` fallback (`data-card="KEY"`).
   - A masthead edit (`data-md`) → also update the matching no-JS fallback in
     `index.html` if the text there matches the old wording.
   - `kind: "add"` (from the **+ Update** button) → `before` is empty. Insert a
     new `- ` bullet as the first bullet in `content/updates.md`. Write any URL
     the user typed as a link the way the file does. Keep their wording.
   - `file` ending `.html` (a blog page) → edit that HTML directly.
   - If you cannot find `before`, or the intent is ambiguous, do not guess.
     Leave that batch in `pending/` and ask the user.
3. Move each fully applied batch to `edits/applied/`. The browser page polls
   the queue and reloads itself when `pending/` is empty.
4. Report each change as `file: old → new`, one line each.
5. Do not commit or push unless the user asks. Committing means the public
   site at hussamhabib.com changes.
