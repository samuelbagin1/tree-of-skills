#!/bin/sh
set -eu

project=$(cd "$(dirname "$0")/.." && pwd)
app="$project/Tree of Skills.app"
stage=$(mktemp -d "$project/macos/.build.XXXXXX")
trap 'rm -rf "$stage"' EXIT HUP INT TERM

/usr/bin/swiftc -parse-as-library -O -module-cache-path "$project/macos/.swift-cache" "$project/macos/Launcher.swift" -o "$stage/TreeOfSkills"
"$stage/TreeOfSkills" --make-icon "$project/src/assets/tree-of-skills-logo.png" "$stage/TreeOfSkillsIcon.icns"
cp "$project/macos/Info.plist" "$stage/Info.plist"
/usr/bin/plutil -insert TreeOfSkillsProjectPath -string "$project" "$stage/Info.plist"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
install -m 755 "$stage/TreeOfSkills" "$app/Contents/MacOS/TreeOfSkills"
install -m 644 "$stage/Info.plist" "$app/Contents/Info.plist"
install -m 644 "$stage/TreeOfSkillsIcon.icns" "$app/Contents/Resources/TreeOfSkillsIcon.icns"
rm -f "$app/Contents/Resources/AppIcon.icns"
/usr/bin/codesign --force --sign - "$app"
touch "$app"
printf '%s\n' "$app"
