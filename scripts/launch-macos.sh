#!/bin/sh
set -eu
port="$1"
label="$2"
url="http://localhost:$port"
service="gui/$(id -u)/$label"
plist="$HOME/Library/LaunchAgents/$label.plist"
healthy() {
  /usr/bin/curl --fail --silent --max-time 2 "$url/api/state" | /usr/bin/grep -q '"joinUrl"'
}
if ! healthy; then
  if ! /bin/launchctl print "$service" >/dev/null 2>&1; then
    /bin/launchctl bootstrap "gui/$(id -u)" "$plist"
  fi
  /bin/launchctl kickstart "$service"
  attempt=0
  until healthy; do
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 30 ]; then
      echo "Housequeue could not start. See ~/Library/Logs/Housequeue/server.log." >&2
      exit 1
    fi
    sleep 1
  done
fi
