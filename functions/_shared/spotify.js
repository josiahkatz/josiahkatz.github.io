// Public app identifier. PKCE keeps the client secret out of this flow.
export const clientId = "dba1521cff7e4da29682f69cae80e674";
export const origin = "https://josiahkatz.com";
export const redirect = origin + "/api/spotify/callback";
export const scopes = "user-read-recently-played user-read-currently-playing";

export async function getTokens(store, grant) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ client_id: clientId, ...grant }),
  });
  if (!response.ok) throw new Error("Spotify authorization failed");
  const data = await response.json();
  const tokens = {
    access: data.access_token,
    refresh: data.refresh_token || grant.refresh_token,
    expires: Date.now() + Number(data.expires_in) * 1000,
  };
  if (!tokens.refresh || !tokens.access || !Number.isFinite(tokens.expires)) {
    throw new Error("Invalid Spotify response");
  }
  await store.put("tokens", JSON.stringify(tokens), { expirationTtl: 180 * 86400 });
  return tokens;
}
