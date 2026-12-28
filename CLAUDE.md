# Rules for every session

@AGENTS.md

## Which repository holds what

| Repository | Holds |
|---|---|
| `prasadamal/ariyoo-clone` (this one) | The Ariyoo website and the TwoTickets website (both `apps/corporate-web`), Wayfare (`apps/wayfare-mobile`, database and functions in `supabase`), and the Ariyoo social app (`apps/mobile`, `apps/web`, `services/api`) |
| `prasadamal/letterboxd-dating-app` | The TwoTickets phone app (`mobile`), its backend (`server`, `supabase`) and the source of its web version |

`apps/corporate-web/twotickets` and `apps/corporate-web/twotickets-admin` are build output copied from the other repository. Change the source there, never the copies here.

## Working rules

- One session, one track. The tracks and their state are in `docs/handoffs/`. Work on your own branch, in your own worktree or clone.
- Merging, store builds, over-the-air updates, store submission, live database changes and paid services each need the owner's clear yes.
- A merge into `main` is a release for the website and the Ariyoo server: Render deploys both by itself.
- Both repositories are public. No secrets, private emails, account ids or people's data in files, commits or logs. Never ask for a secret in chat.
- Test with made-up accounts only, and delete them afterwards. Never touch real accounts or the store reviewers' account.
- Never weaken security, delete tests or hide a failure to get a green result. Say what was tested and how; a build that succeeds is not a test.
- Merge first, build last: a store build holds only what was in its commit.
- Wayfare's over-the-air updates reach only builds with the same native fingerprint. Check it before any change to native code, plugins or packages (`apps/wayfare-mobile/fingerprint.config.js`).
- The owner is not a programmer. Write to them in plain, short sentences.
- What is left before launch: `WHATS_LEFT.md` in each repository.
