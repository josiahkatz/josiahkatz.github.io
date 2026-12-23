import { clientId, origin, redirect, scopes } from "../../_shared/spotify.js";

export const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};
export const cookie = "__Host-spotify";
const encode = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const bytes = (str) => new TextEncoder().encode(str);

export async function sign(secret, verifier, expires) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return encode(await crypto.subtle.sign("HMAC", key, bytes(verifier + "." + expires)));
}

export async function onRequest({ request, env }) {
  const store = env.SPOTIFY;
  if (!store || new URL(request.url).origin !== origin)
    return new Response("Unavailable", { status: 404, headers });
  if (request.method === "GET") {
    return new Response(
      `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Connect Spotify</title>
      <h1>Connect Spotify to josiahkatz.com</h1>
      <p>Your current song and eight recently played tracks will be public.</p>
      <form method="post"><label>One-time setup key <input name="key" type="password" required autocomplete="off"></label>
      <button>Connect Spotify</button></form></html>`,
      {
        headers: {
          ...headers,
          // no-referrer would send Origin: null on the same-origin form POST.
          "Referrer-Policy": "same-origin",
          "Content-Type": "text/html; charset=utf-8",
        },
      }
    );
  }
  if (request.method !== "POST" || request.headers.get("Origin") !== origin)
    return new Response("Forbidden", { status: 403, headers });
  const secret = await store.get("setup");
  const form = await request.formData().catch(() => null);
  if (!secret || secret.length < 32 || form?.get("key") !== secret)
    return new Response("Invalid setup key", { status: 403, headers });
  const verifier = encode(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = encode(await crypto.subtle.digest("SHA-256", bytes(verifier)));
  const expires = Date.now() + 600000;
  const state = expires + "." + (await sign(secret, verifier, expires));
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirect,
    scope: scopes,
    state,
    code_challenge_method: "S256",
    code_challenge: challenge,
    show_dialog: "true",
  });
  return new Response(null, {
    status: 303,
    headers: {
      ...headers,
      Location: url.href,
      "Set-Cookie":
        cookie + "=" + verifier + "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600",
    },
  });
}
