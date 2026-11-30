#!/bin/bash
# Builds frontend/public/souffleur-extension.zip with the backend URL baked in.
set -e
URL=$(grep REACT_APP_BACKEND_URL /app/frontend/.env | cut -d '=' -f2)
TMP=$(mktemp -d)
mkdir -p "$TMP/souffleur-extension"
cp /app/extension/* "$TMP/souffleur-extension/"
sed -i "s#__BACKEND_URL__#${URL}#g" "$TMP/souffleur-extension/background.js" "$TMP/souffleur-extension/popup.js"
rm -f "$TMP/souffleur-extension/build.sh"
(cd "$TMP/souffleur-extension" && rm -f /app/frontend/public/souffleur-extension.zip && zip -qr /app/frontend/public/souffleur-extension.zip .)
rm -rf "$TMP"
echo "built"
