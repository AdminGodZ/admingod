#!/usr/bin/env bash
# Checks a running copy of the site: the container, or the live site.
# Usage: scripts/smoke-test.sh http://localhost:8080
set -euo pipefail

base_url="${1:?usage: smoke-test.sh <base-url>}"
vercel_config="$(dirname "$0")/../vercel.json"
failures=0

for _ in $(seq 1 30); do
  curl -fs -o /dev/null "$base_url/" && break
  sleep 1
done

# expect <path> <status> [text the body must contain]
expect() {
  local path="$1" status="$2" needle="${3:-}"
  local body actual
  body="$(mktemp)"
  actual="$(curl -s -o "$body" -w "%{http_code}" "$base_url$path")"

  if [[ "$actual" != "$status" ]]; then
    echo "FAIL $path: expected $status, got $actual"
    failures=$((failures + 1))
  elif [[ -n "$needle" ]] && ! grep -q "$needle" "$body"; then
    echo "FAIL $path: body is missing \"$needle\""
    failures=$((failures + 1))
  else
    echo "ok   $path -> $actual"
  fi
  rm -f "$body"
}

expect / 200 "AdminGod"
expect / 200 'http-equiv="Content-Security-Policy"'
expect /contact 200 "<form"
expect /contact/ 200 "<form"
expect /sitemap.xml 200 "<urlset"
expect /robots.txt 200 "Sitemap:"
expect /.well-known/security.txt 200 "Contact:"
expect /favicon.ico 200
expect /research 404
expect /does-not-exist 404 "<html"

asset="$(curl -s "$base_url/" | grep -o '/_astro/[^" ,]*\.avif' | sed -n 1p)"
if [[ -z "$asset" ]]; then
  echo "FAIL no /_astro image referenced from /"
  failures=$((failures + 1))
elif ! curl -sI "$base_url$asset" | grep -qi "cache-control: public, max-age=31536000, immutable"; then
  echo "FAIL $asset is not served with immutable caching"
  failures=$((failures + 1))
else
  echo "ok   $asset is cached immutably"
fi

# Every header in vercel.json has to arrive exactly as it is written there.
for path in / /contact /does-not-exist; do
  received="$(curl -sI "$base_url$path" | tr -d '\r')"
  while IFS= read -r header; do
    if grep -qixF "$header" <<<"$received"; then
      echo "ok   $path sends ${header%%:*}"
    else
      echo "FAIL $path does not send \"$header\""
      failures=$((failures + 1))
    fi
  done < <(jq -r '.headers[].headers[] | "\(.key): \(.value)"' "$vercel_config")
done

if ((failures > 0)); then
  echo "$failures smoke check(s) failed"
  exit 1
fi
echo "All smoke checks passed"
