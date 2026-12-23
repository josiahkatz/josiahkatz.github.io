# josiahkatz.com

Personal website with live activity data for music, videos, books, and workouts.

## Tech Stack

- **Static HTML/CSS site** with a small asset-hashing build script
- **Cloudflare Pages** for hosting and serverless functions
- **Vanilla JS** for dynamic content (no frameworks)

## Local Development

```bash
npm install
npm run build    # Build the site into dist/
npm run serve    # Dev server at http://127.0.0.1:8788
```

Re-run the build after changing source files.

## Testing

```bash
npm test              # Build + API tests (runs on every push)
npm run test:visual   # Visual regression tests
```

## Contributing

See [CLAUDE.md](./CLAUDE.md) for detailed architecture docs and development patterns.

## Live data

Create a dedicated Cloudflare KV namespace and bind it to the **production**
Pages project as `SPOTIFY`. Keep preview deployments separate. Deploy the code.
In the namespace, add a `setup` entry with a random one-time password of at least
32 characters. Open https://josiahkatz.com/api/spotify/connect, enter that password
and authorize the site with the owner's Spotify account. The callback deletes
`setup` and stores the OAuth tokens in KV. Delete `setup` if you abandon setup.

The Spotify app uses PKCE with https://josiahkatz.com/api/spotify/callback.
No client secret is needed. Repeat the setup when authorization expires (180
days). To disconnect, revoke the grant in Spotify and remove the `tokens` entry.
The public feed caches current and recent music for one minute.

The public site shows summaries of all activities the Strava grant can read,
including private workouts. It omits GPS and map fields. Activity names, dates,
stats, IDs and links are public, so avoid putting locations in workout names.
This does not change visibility on Strava.

Leave the optional Strava
exchange disabled during normal operation. For setup only, set
`STRAVA_EXCHANGE_ENABLED=true` and a separate random `STRAVA_EXCHANGE_SECRET`.
POST JSON `{"code":"…"}` to `/api/strava/exchange` with
`Authorization: Bearer <STRAVA_EXCHANGE_SECRET>` over HTTPS. Disable it after use.
