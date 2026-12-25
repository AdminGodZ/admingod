import type { APIRoute } from "astro";

// Where to report a security problem, in the format of RFC 9116. The date is
// required and has to be renewed, so every build moves it on.
const validForMs = 360 * 24 * 60 * 60 * 1000;

export const GET: APIRoute = ({ site }) => {
  const baseUrl = site ?? new URL("https://admingod.ch");
  const body = [
    "Contact: https://github.com/AdminGodZ/admingod/security/advisories/new",
    `Expires: ${new Date(Date.now() + validForMs).toISOString()}`,
    "Preferred-Languages: en",
    `Canonical: ${new URL("/.well-known/security.txt", baseUrl).href}`,
    "",
  ].join("\n");

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
