#!/bin/sh
# Videos and pictures from a USB stick. Sourced by videoads-flag.sh (the watcher), which calls usb_tick at every
# check. Needs $ASSETS_DIR and $APP_DIR.
#
# The first folder named $USB_FOLDER_DEFAULT (or settings.json "usbFolder"; "" switches this off) in
# the top level of a USB drive is used. Its videos are listed in assets/usb.json, which both
# screensavers read: while the list is not empty, only these videos are played.
#
# The QML screensaver reads the files where they are. The web screensaver can only read files inside
# its own app directory, so the folder is also bind-mounted read-only as usb/ there. Read-only so
# that removing or updating the app can't delete anything on the stick. App jails get their own copy
# of the mount (shared propagation), and on webOS 25 the read-only remount does not reach those.

USB_FOLDER_DEFAULT="ScrSaver"
USB_ROOTS="${USB_ROOTS:-/tmp/usb}"   # webOS mounts drives as /tmp/usb/sda/sda1 (or /tmp/usb/sda)
USB_VA_DIR="${USB_VA_DIR:-/usr/palm/applications/com.webos.app.videoads}"
USB_LEGACY_DIR="${USB_LEGACY_DIR:-/media/developer/apps/usr/palm/applications/org.aabytt.webos.custom-screensaver-aerial.player}"
usb_current=

usb_mounted() {
    grep -qs " $1 " /proc/mounts
}

usb_folder_name() {
    if grep -qs '"usbFolder" *:' "$ASSETS_DIR/settings.json"; then
        sed -n 's/.*"usbFolder" *: *"\([^"]*\)".*/\1/p' "$ASSETS_DIR/settings.json" | head -n 1
    else
        echo "$USB_FOLDER_DEFAULT"
    fi
}

usb_lower() {
    echo "$1" | tr '[:upper:]' '[:lower:]'
}

# Prints the folder on the first drive that has it; upper / lower case doesn't matter
usb_find() {
    name="$(usb_folder_name)"
    case "$name" in ''|.|..|*/*) return 1 ;; esac
    name="$(usb_lower "$name")"
    for d in "$USB_ROOTS"/*/*/* "$USB_ROOTS"/*/*; do
        [ -d "$d" ] && [ "$(usb_lower "${d##*/}")" = "$name" ] && { echo "$d"; return 0; }
    done
    return 1
}

# Prints usb.json for folder $1 ("" = no folder). Names with " or \ or control characters are left
# out, as they would break the JSON. Hidden files (macOS "._" files) don't match the *.
usb_list() {
    printf '{"base":"%s","videos":[' "$1"
    sep=
    if [ -n "$1" ]; then
        for f in "$1"/*; do
            [ -f "$f" ] || continue
            n="${f##*/}"
            case "$n" in *[\"\\]*|*[[:cntrl:]]*) continue ;; esac
            case "$n" in
                *.[mM][pP]4|*.[mM]4[vV]|*.[mM][oO][vV]|*.[mM][kK][vV]|*.[wW][eE][bB][mM]|*.[tT][sS]|*.[jJ][pP][gG]|*.[jJ][pP][eE][gG]|*.[pP][nN][gG]) ;;
                *) continue ;;
            esac
            printf '%s"%s"' "$sep" "$n"
            sep=,
        done
    fi
    printf ']}\n'
}

usb_unmount() {
    for t in "$APP_DIR/usb" "$USB_VA_DIR/usb" "$USB_LEGACY_DIR/usb" "$ASSETS_DIR/usb"; do
        tries=0
        while usb_mounted "$t" && [ $tries -lt 5 ]; do
            umount -l "$t" 2>/dev/null || break
            tries=$((tries + 1))
        done
    done
}

# Makes the mount at $1 read-only, or removes it
usb_readonly() {
    mount -o remount,bind,ro "$1" 2>/dev/null && return 0
    umount -l "$1" 2>/dev/null
    echo "aerial-usb: could not mount $1 read-only, left unmounted"
    return 1
}

# Mounts folder $1 as usb/ in every mounted web screensaver directory
usb_mount() {
    for dir in "$APP_DIR" "$USB_VA_DIR" "$USB_LEGACY_DIR"; do
        usb_mounted "$dir" || continue
        usb_mounted "$dir/usb" && continue
        mkdir -p "$dir/usb" 2>/dev/null || continue
        mount --bind "$1" "$dir/usb" 2>/dev/null || continue
        usb_readonly "$dir/usb" || continue
        # Mounts can show up in assets/ too (propagation), and there with their own flags
        if usb_mounted "$ASSETS_DIR/usb"; then
            usb_readonly "$ASSETS_DIR/usb" || true
        fi
    done
}

usb_tick() {
    found="$(usb_find || true)"
    if [ "$found" != "$usb_current" ] || [ -z "$found" ]; then
        usb_unmount
        usb_current="$found"
    fi
    [ -n "$found" ] && usb_mount "$found"
    # In place (a bind mount would keep pointing at a replaced file), and only on a change: flash
    list="$(usb_list "$found")"
    if [ "$list" != "$(cat "$ASSETS_DIR/usb.json" 2>/dev/null)" ]; then
        { echo "$list" > "$ASSETS_DIR/usb.json"; } 2>/dev/null
    fi
    return 0
}
