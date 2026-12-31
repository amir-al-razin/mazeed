# The server

`migrations/` is the whole database, `functions/check` asks the AI about shared lines, `functions/translate` translates them, `config.jsonc` the settings. How it fits together is in the main README. Never change an applied migration: add a new one with `npx supabase migration new <name>`, try it locally, then push it to the hosted project with a dry run first.

The database wakes `check` at the address in `private.settings` under `check_url`; without that row lines wait. Its secrets are `OPENROUTER_API_KEY` and, if the defaults do not suit, `CHECK_MODEL`, `CHECK_FALLBACK_MODEL` (`none` for no fallback), `CHECK_EFFORT`, `CHECK_DAILY_CALLS` and `CHECK_DAILY_DOLLARS`.
