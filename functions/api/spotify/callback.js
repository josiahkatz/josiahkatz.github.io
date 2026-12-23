import { getTokens, origin, redirect } from "../../_shared/spotify.js";
import { cookie, headers, sign } from "./connect.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const finish = (message, status) =>
    new Response(message, {
      status,
      headers: {
        ...headers,
        "Content-Type": "text/plain; charset=utf-8",
        "Set-Cookie": cookie + "=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
      },
    });
  const verifier = request.headers
    .get("Cookie")
    ?.split(/; */)
    .find((v) => v.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  const expires = Number(state.split(".")[0]);
  const invalid = () =>
    finish("Authorization cancelled or expired. Start again at /api/spotify/connect.", 400);
  if (url.origin !== origin || !env.SPOTIFY || !code || !verifier || !(expires > Date.now()))
    return invalid();
  const secret = await env.SPOTIFY.get("setup");
  if (
    !secret ||
    secret.length < 32 ||
    state !== expires + "." + (await sign(secret, verifier, expires))
  )
    return invalid();
  try {
    await getTokens(env.SPOTIFY, {
      grant_type: "authorization_code",
      code,
      redirect_uri: redirect,
      code_verifier: verifier,
    });
    await env.SPOTIFY.delete("setup");
    return finish("Spotify connected. You can return to josiahkatz.com.", 200);
  } catch {
    return finish("Spotify could not connect. Check the setup and try again.", 502);
  }
}
