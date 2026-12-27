# GMod Vault

A community archive for Garry's Mod addons, maps, dupes and saves, and a Windows app that puts them in the right folder.

| Folder | What it is |
| --- | --- |
| `site/` | The website. Plain HTML, CSS and JavaScript with no build step. |
| `supabase/schema.sql` | The database: tables, permissions and storage buckets. |
| `app/` | The Windows app. `main.py` is the window, `vault_core.py` does the work. |
| `packaging/` | Turns the app into `GMod-Vault-Setup.exe`. |

## Setting up the database

1. Open your Supabase project. If the old one is paused, press Restore first to keep every upload and account.
2. Go to SQL Editor, paste in all of `supabase/schema.sql` and press Run. It works on a new project and on the old V2 database, and can be run again safely.
3. Go to Authentication, then URL Configuration, and set the Site URL to your website's address. Password reset emails need this.
4. Put the project's URL and publishable key in `site/vault.json`. Never put a secret or `service_role` key there.
5. Make an account on the site, then make it an admin in the SQL Editor:

   ```sql
   update public.profiles set is_admin = true where username = 'your_username';
   ```

## Putting the site online

In Cloudflare Pages, connect this repository, leave the build command empty, set the root directory to `site` and the output directory to `/`. Deploying from the repository also turns on the pictures and titles that show when an upload's link is shared in Discord.

To look around without a database, set `"demo": true` in `site/vault.json`.

## The Windows app

Every push to `main` that changes the app builds `GMod-Vault-Setup.exe` on GitHub. Before releasing it, the build installs it on a clean Windows machine, runs through the whole app, uninstalls it, and checks nothing was left behind. The website's download button always points to the newest release.

The setup file isn't signed, so Windows may warn people the first time. Signing needs a paid certificate.

To run the app from source: `pip install PySide6-Essentials`, then `python app/main.py`. Run its tests with `python app/tests/test_core.py`.

It reads its settings from `https://gmodvault.pages.dev/vault.json`. If the site moves, change `SITE` in `app/vault_core.py`.

## Credits

[Phosphor Icons](https://phosphoricons.com) (MIT), Host Grotesk (OFL), [three.js](https://threejs.org) (MIT), [cannon-es](https://github.com/pmndrs/cannon-es) (MIT), [supabase-js](https://github.com/supabase/supabase-js) (MIT), [Qt for Python](https://doc.qt.io/qtforpython-6/) (LGPL v3), [Inno Setup](https://jrsoftware.org/isinfo.php). Not affiliated with Valve or Facepunch.
