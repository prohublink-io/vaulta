# Deploying to Railway

This app is a Vite SPA served by an Express server (`server.js`) that also
provides the `/api/state` cross-device sync (MySQL) and injects the brand name
at page-serve time. Railway runs all of this as-is — no code changes needed.

Build/run is already configured in `railway.json` + `nixpacks.toml`:
`npm run build` → `node server.js`.

## One-time setup (~5 min, all in the Railway dashboard)

1. **New Project → Deploy from GitHub repo** → pick this repository.
2. **Add a MySQL database** to the project (the "+ New" → Database → MySQL).
3. On the **app service → Variables**, set:

   | Variable          | Value                                             | Purpose |
   | ----------------- | ------------------------------------------------- | ------- |
   | `API_SECRET`      | a long random string                              | Gates the `/api/state` API. |
   | `VITE_API_SECRET` | **the same** string as `API_SECRET`               | Baked into the frontend at build time so it can call the API. |
   | `DATABASE_URL`    | `${{ MySQL.MYSQL_PUBLIC_URL }}`                    | Points the server at the MySQL plugin. |
   | `BRAND_NAME`      | *(optional)* e.g. `Vaultly`                       | Renames the whole site. Change it anytime — takes effect on next reload, **no rebuild**. Leave unset to use "Brex". |

   Generate a secret with:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. **Deploy.** The `user_states` table is created automatically on first use.

## Notes

- **Cross-device sync** works because the Express server + MySQL run as a normal
  long-lived service. State saves ~1.5s after a change; other devices pick it up
  on the next login / page reload.
- **Rename the site** anytime by editing `BRAND_NAME` in Railway — logo, splash,
  tab title and copy all follow it, with no rebuild.
- `MAINTENANCE_MODE=true` shows a maintenance page to all visitors; remove it to
  restore normal access.
- The default accounts are **Marcus Rashford** (`marcus.r@brexledger.com` /
  `Marcus2026.`) and **Veronica Anderson** (`veronica.a@nbai.com` /
  `Anderson2026.`).
