#!/bin/zsh
# Double-click to edit the site's text in the browser.
# Press E on the page, change any text, press "Send to Claude",
# then run /apply-edits in Claude Code. Close this window to stop.
cd "$(dirname "$0")" || exit 1
exec python3 tools/edit-server.py
