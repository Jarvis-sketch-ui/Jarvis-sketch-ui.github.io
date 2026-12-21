#!/bin/bash
# Homeworker-Drucker: druckt fertige Hausaufgaben von allein. Läuft auf dem Mac im Hintergrund.
# Einrichten:  bash drucker.sh DEIN-SCHLÜSSEL      Entfernen:  bash drucker.sh weg
set -u
DIR="$HOME/.homeworker"; PLIST="$HOME/Library/LaunchAgents/de.homeworker.drucker.plist"; LABEL="de.homeworker.drucker"
stop() { launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null || true; }

if [ "${1:-}" = "weg" ]; then stop; rm -f "$PLIST" "$DIR/run.sh" "$DIR/config" "$DIR/fertig" "$DIR/log"; rmdir "$DIR" 2>/dev/null; echo "Homeworker druckt auf diesem Mac nicht mehr."; exit 0; fi
KEY="${1:-}"
if ! [[ "$KEY" =~ ^[A-Za-z0-9_-]{8,}$ ]]; then echo "Es fehlt der Schlüssel. Kopiere den Befehl noch einmal aus der App."; exit 1; fi
if [ "$(uname)" != "Darwin" ]; then echo "Der Helfer läuft nur auf dem Mac."; exit 1; fi

printers=(); while IFS= read -r p; do [ -n "$p" ] && printers+=("$p"); done < <({ LC_ALL=C lpstat -a 2>/dev/null | awk '{print $1}'; [ -n "$(LC_ALL=C lpstat -a 2>/dev/null)" ] || lpstat -e 2>/dev/null; } | awk '!x[$0]++')
if [ ${#printers[@]} -eq 0 ]; then echo "Auf diesem Mac ist kein Drucker eingerichtet."; echo "Füge ihn in den Systemeinstellungen unter Drucker und Scanner hinzu und führe den Befehl noch einmal aus."; exit 1; fi
PRINTER="${printers[0]}"
if [ ${#printers[@]} -gt 1 ]; then
  echo "Welcher Drucker soll es sein?"; i=1; for p in "${printers[@]}"; do echo "  $i) $p"; i=$((i+1)); done
  printf "Zahl eingeben: "; read -r n < /dev/tty
  if [[ "$n" =~ ^[0-9]+$ ]] && [ "$n" -ge 1 ] && [ "$n" -le ${#printers[@]} ]; then PRINTER="${printers[$((n-1))]}"; else echo "Diese Zahl gibt es nicht."; exit 1; fi
fi

mkdir -p "$DIR" "$HOME/Library/LaunchAgents"; chmod 700 "$DIR"; touch "$DIR/fertig" "$DIR/log"
printf 'KEY=%q\nPRINTER=%q\n' "$KEY" "$PRINTER" > "$DIR/config"; chmod 600 "$DIR/config"
cat > "$DIR/run.sh" <<'RUN'
#!/bin/bash
# holt fertige Seiten und druckt sie in bester Qualität
DIR="$HOME/.homeworker"; . "$DIR/config"; URL="https://hkdbflfjtlwsgopiaoab.supabase.co/functions/v1/mcp/print/$KEY"
LOCK="$DIR/lock"; [ -d "$LOCK" ] && [ -n "$(find "$LOCK" -maxdepth 0 -mmin +10 2>/dev/null)" ] && rmdir "$LOCK"; mkdir "$LOCK" 2>/dev/null || exit 0
T="$(mktemp -d)"; trap 'rm -rf "$T"; rmdir "$LOCK" 2>/dev/null' EXIT
[ "$(wc -c < "$DIR/log" 2>/dev/null || echo 0)" -gt 100000 ] && : > "$DIR/log"
for _ in $(seq 1 30); do
  code="$(curl -sS -m 90 -D "$T/kopf" -o "$T/seite.pdf" -w '%{http_code}' "$URL" 2>>"$DIR/log")" || exit 0
  [ "$code" = "200" ] || exit 0
  job="$(tr -d '\r' < "$T/kopf" | awk -F': ' 'tolower($1)=="x-job"{print $2}')"
  [[ "$job" =~ ^[A-Za-z0-9:_-]+$ ]] || exit 0
  [ "$(head -c 4 "$T/seite.pdf")" = "%PDF" ] || exit 0
  # schon gedruckt, nur die Bestätigung ging verloren → nicht doppelt drucken
  if ! grep -qxF "$job" "$DIR/fertig"; then
    lp -d "$PRINTER" -t "Homeworker" -n 1 -o media=A4 -o sides=one-sided -o print-scaling=none -o print-quality=5 -o cupsPrintQuality=High "$T/seite.pdf" >>"$DIR/log" 2>&1 || exit 1
    echo "$job" >> "$DIR/fertig"; tail -n 300 "$DIR/fertig" > "$T/f" && cat "$T/f" > "$DIR/fertig"
  fi
  curl -sS -m 30 -o /dev/null -G --data-urlencode "ok=$job" "$URL" 2>>"$DIR/log" || exit 0
done
RUN
chmod 700 "$DIR/run.sh"
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/run.sh</string></array>
<key>StartInterval</key><integer>180</integer><key>RunAtLoad</key><true/>
</dict></plist>
XML
stop; launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl load "$PLIST"
code="$(curl -sS -m 40 -o /dev/null -w '%{http_code}' "https://hkdbflfjtlwsgopiaoab.supabase.co/functions/v1/mcp/print/$KEY?ok=hallo" 2>/dev/null)"
if [ "$code" = "200" ]; then echo; echo "Fertig. Homeworker druckt ab jetzt von allein auf: $PRINTER"; echo "Mach jetzt in der App mit dem Testblatt weiter."; else echo "Der Schlüssel stimmt nicht oder das Internet fehlt. Kopiere den Befehl noch einmal aus der App."; stop; rm -f "$PLIST"; exit 1; fi
