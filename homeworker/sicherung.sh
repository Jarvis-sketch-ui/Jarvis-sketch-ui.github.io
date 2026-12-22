#!/bin/bash
# Homeworker-Sicherung: legt Hausaufgaben, GoodNotes-Hefte, Bücher und Lernsachen von allein auf deine Festplatte.
# Einrichten:  bash sicherung.sh DEIN-SCHLÜSSEL      Entfernen:  bash sicherung.sh weg   (die Dateien auf der Platte bleiben)
set -u
DIR="${HOME:?}/.homeworker"; LABEL="de.homeworker.sicherung"; PLIST="${HOME:?}/Library/LaunchAgents/$LABEL.plist"
SERVER="${HOMEWORKER_SERVER:-https://hkdbflfjtlwsgopiaoab.supabase.co/functions/v1/extra/sicherung}"; VOL="${HOMEWORKER_VOLUMES:-/Volumes}"
stop() { launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null || true; }

if [ "${1:-}" = "weg" ]; then stop; rm -f "${PLIST:?}" "${DIR:?}/sicherung.sh" "${DIR:?}/sicherung.conf" "${DIR:?}/sicherung.log"; rmdir "$DIR" 2>/dev/null; echo "Die Sicherung ist aus. Was schon auf der Platte liegt, bleibt dort."; exit 0; fi
KEY="${1:-}"
if ! [[ "$KEY" =~ ^[0-9a-f]{48}$ ]]; then echo "Es fehlt der Schlüssel. Kopiere den Befehl noch einmal aus der App."; exit 1; fi
if [ "$(uname)" != "Darwin" ] && [ -z "${HOMEWORKER_VOLUMES:-}" ]; then echo "Das hier ist der Befehl für den Mac. Für Windows gibt es in der App einen eigenen."; exit 1; fi

# angesteckte Platten: alles außer der eingebauten und außer geöffneten Installations-Images
disks=(); boot="$(df -P / | awk 'NR==2{print $1}')"
for v in "$VOL"/*; do
  [ -d "$v" ] && [ ! -L "$v" ] || continue
  [ "$(df -P "$v" 2>/dev/null | awk 'NR==2{print $1}')" = "$boot" ] && [ -z "${HOMEWORKER_VOLUMES:-}" ] && continue
  if command -v diskutil >/dev/null; then diskutil info "$v" 2>/dev/null | grep -Eq 'Protocol: +Disk Image' && [ -z "${HOMEWORKER_IMAGES:-}" ] && continue; fi
  disks+=("$v")
done
if [ ${#disks[@]} -eq 0 ]; then echo "Ich finde keine angesteckte Festplatte."; echo "Steck sie an, warte, bis sie im Finder erscheint, und führe den Befehl noch einmal aus."; exit 1; fi
DISK="${disks[0]}"
if [ ${#disks[@]} -gt 1 ]; then
  echo "Auf welche Platte soll die Sicherung?"; i=1; for v in "${disks[@]}"; do echo "  $i) $(basename "$v")"; i=$((i+1)); done
  printf "Zahl eingeben: "; read -r n < "${HOMEWORKER_TTY:-/dev/tty}"
  if [[ "$n" =~ ^[0-9]+$ ]] && [ "$n" -ge 1 ] && [ "$n" -le ${#disks[@]} ]; then DISK="${disks[$((n-1))]}"; else echo "Diese Zahl gibt es nicht."; exit 1; fi
fi
if ! mkdir -p "$DISK/Homeworker/.homeworker" 2>/dev/null || ! touch "$DISK/Homeworker/.homeworker/probe" 2>/dev/null; then
  echo "Auf „$(basename "$DISK")“ kann der Mac nicht schreiben."
  if diskutil info "$DISK" 2>/dev/null | grep -qi ntfs; then echo "Die Platte ist für Windows eingerichtet (NTFS). Steck sie an einen Windows-Computer und nimm den Windows-Befehl aus der App. Bitte nicht neu formatieren, das löscht alles darauf."
  else echo "Hat der Mac gefragt, ob das Terminal auf die Platte darf? Dann erlaube es: Systemeinstellungen, Datenschutz und Sicherheit, Dateien und Ordner."; fi
  exit 1
fi
rm -f "${DISK:?}/Homeworker/.homeworker/probe"

ID="$(cat "$DISK/Homeworker/.homeworker/id" 2>/dev/null)"; if ! [[ "$ID" =~ ^[0-9a-f]{16}$ ]]; then ID="$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"; echo "$ID" > "$DISK/Homeworker/.homeworker/id"; fi
mkdir -p "$DIR" "$HOME/Library/LaunchAgents"; chmod 700 "$DIR"
printf 'KEY=%q\nID=%q\nSERVER=%q\nVOL=%q\n' "$KEY" "$ID" "$SERVER" "$VOL" > "$DIR/sicherung.conf"; chmod 600 "$DIR/sicherung.conf"
cat > "$DIR/sicherung.sh" <<'RUN'
#!/bin/bash
# holt alles Neue und legt es auf die Platte; ist sie nicht angesteckt, passiert nichts
DIR="${HOME:?}/.homeworker"; . "$DIR/sicherung.conf"; URL="$SERVER/$KEY"; LOG="$DIR/sicherung.log"; JETZT="${1:-}"
[ "$(wc -c < "$LOG" 2>/dev/null || echo 0)" -gt 200000 ] && : > "$LOG"
melde() { curl -sS -m 30 -o /dev/null "$URL/stand" "$@" 2>>"$LOG"; }
ROOT=""
for v in "$VOL"/*; do
  [ -d "$v/Homeworker" ] || continue
  if got="$(cat "$v/Homeworker/.homeworker/id" 2>/dev/null)"; then [ "$got" = "$ID" ] && ROOT="$v/Homeworker" && break; else zu=1; fi
done
if [ -z "$ROOT" ]; then [ -n "${zu:-}" ] && melde -d fehler=zugriff; exit 0; fi
S="$ROOT/.homeworker"
# höchstens alle 20 Minuten (Anstecken und Zeitplan lösen oft kurz hintereinander aus)
[ "$JETZT" != "jetzt" ] && [ -n "$(find "$S/zuletzt" -mmin -20 2>/dev/null)" ] && exit 0
LOCK="$DIR/sicherung.lock"; [ -d "$LOCK" ] && [ -n "$(find "$LOCK" -maxdepth 0 -mmin +180 2>/dev/null)" ] && rmdir "$LOCK"; mkdir "$LOCK" 2>/dev/null || exit 0
LISTE="$S/neu.liste"; TUN="$S/neu.tun"; DATEI="$S/neu.datei"; TEIL="$S/neu.teil"; NSTAND="$S/neu.stand"
trap 'rm -f "${LISTE:?}" "${TUN:?}" "${DATEI:?}" "${TEIL:?}" "${NSTAND:?}"; rmdir "$LOCK" 2>/dev/null' EXIT
if ! touch "$S/stand" 2>/dev/null; then melde -d fehler=schreiben; exit 1; fi
command -v caffeinate >/dev/null && caffeinate -i -w $$ &

curl -fsS -m 300 -o "$LISTE" "$URL" 2>>"$LOG" || exit 1
frei() { df -k "$ROOT" | awk 'NR==2{printf "%.0f", $4*1024}'; }
hole() { # Schlüssel, Stücke, Größe → $DATEI
  local i=0; : > "$DATEI" || return 1
  while [ "$i" -lt "$2" ]; do curl -fsSL -m 3600 --retry 2 -o "$TEIL" -G --data-urlencode "k=$1" --data-urlencode "teil=$i" "$URL/datei" 2>>"$LOG" || return 1; cat "$TEIL" >> "$DATEI" || return 1; i=$((i+1)); done
  [ "$3" -eq 0 ] || [ "$(wc -c < "$DATEI" | tr -d ' ')" = "$3" ]
}
tag() { if [ "$(uname)" = "Darwin" ]; then stat -f %Sm -t %Y-%m-%d "$1"; else date -r "$1" +%F; fi; }

# Liste mit dem Stand auf der Platte vergleichen: neu, geändert, umbenannt, da
STAND="$S/stand" awk -F '\t' -v OFS='\t' 'BEGIN { alt = ENVIRON["STAND"]; while ((getline z < alt) > 0) { split(z, a, "\t"); e[a[1]] = a[2]; r[a[1]] = a[3] } } { w = !($1 in e) ? "neu" : e[$1] != $2 ? "neu" : r[$1] != $6 ? "um" : "da"; print w, $1, $2, $3, $4, $5, (($1 in r) ? r[$1] : "-"), $6 }' "$LISTE" > "$TUN"
neu=0; fehl=0
while IFS=$'\t' read -r was key etag gr teile alt vorher rel; do
  case "$rel" in ''|/*|../*|*/../*|*/..) continue;; esac
  z="$ROOT/$rel"
  if [ "$was" = "um" ]; then if [ -e "$ROOT/$vorher" ] && [ ! -e "$z" ]; then mkdir -p "$(dirname "$z")" && mv "$ROOT/$vorher" "$z" && printf '%s\t%s\t%s\n' "$key" "$etag" "$rel" >> "$S/stand"; continue; fi; was=neu; fi
  [ "$was" = "da" ] && [ -e "$z" ] && continue
  if [ "$(frei)" -lt $((gr + 1000000000)) ]; then melde -d fehler=voll; exit 1; fi
  if ! hole "$key" "$teile" "$gr"; then fehl=$((fehl+1)); echo "$(date '+%F %T') nicht geholt: $rel" >> "$LOG"; [ "$fehl" -ge 8 ] && break; continue; fi
  mkdir -p "$(dirname "$z")" || break
  # von Heften bleibt pro Tag eine frühere Fassung liegen (die letzten 30)
  if [ "$alt" = "1" ] && [ -e "$z" ]; then
    d="$(tag "$z")"; n="$(basename "$rel" .goodnotes)"; a="$(dirname "$z")/Frühere Stände"
    if [ "$d" != "$(date +%F)" ]; then mkdir -p "$a" && mv -f "$z" "$a/$n vom $d.goodnotes"; ls -1 "$a" | grep -F "$n vom " | sort -r | tail -n +31 | while IFS= read -r f; do rm -f "${a:?}/${f:?}"; done; fi
  fi
  mv -f "$DATEI" "$z" || break
  printf '%s\t%s\t%s\n' "$key" "$etag" "$rel" >> "$S/stand"; neu=$((neu+1))
  case "$key" in heft/*) curl -sS -m 60 -o /dev/null "$URL/heft" --data-urlencode "id=$key" --data-urlencode "etag=$etag" 2>>"$LOG";; esac
done < "$TUN"
# Stand aufräumen: pro Datei nur die letzte Zeile
awk -F '\t' '{ l[$1] = $0; if (!($1 in o)) o[$1] = ++n; k[o[$1]] = $1 } END { for (i = 1; i <= n; i++) print l[k[i]] }' "$S/stand" > "$NSTAND" && mv -f "$NSTAND" "$S/stand"
[ "$fehl" -eq 0 ] && touch "$S/zuletzt"
melde --data-urlencode "platte=$(basename "$(dirname "$ROOT")")" -d "dateien=$(wc -l < "$S/stand" | tr -d ' ')" -d "neu=$neu" -d "bytes=$(du -sk "$ROOT" | awk '{printf "%.0f", $1*1024}')" -d "frei=$(frei)"
[ "$JETZT" = "jetzt" ] && echo "$neu neue Dateien gesichert.$([ "$fehl" -gt 0 ] && echo " $fehl haben nicht geklappt, sie kommen beim nächsten Mal.")"
exit 0
RUN
chmod 700 "$DIR/sicherung.sh"; touch "$DIR/sicherung.log"
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/sicherung.sh</string></array>
<key>StartInterval</key><integer>3600</integer><key>StartOnMount</key><true/><key>RunAtLoad</key><true/>
</dict></plist>
XML
code="$(curl -sS -m 60 -o /dev/null -w '%{http_code}' "$SERVER/$KEY" 2>/dev/null)"
if [ "$code" != "200" ]; then echo "Der Schlüssel stimmt nicht oder das Internet fehlt. Kopiere den Befehl noch einmal aus der App."; rm -f "${PLIST:?}" "${DIR:?}/sicherung.conf" "${DIR:?}/sicherung.sh"; exit 1; fi
echo "Die erste Sicherung auf „$(basename "$DISK")“ läuft. Das kann ein paar Minuten dauern …"
/bin/bash "$DIR/sicherung.sh" jetzt
stop; launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl load "$PLIST"
echo; echo "Fertig. Ab jetzt sichert Homeworker von allein, sobald die Platte angesteckt ist."
echo "Fragt der Mac später, ob „bash“ auf die Platte zugreifen darf, tippe auf Erlauben."
