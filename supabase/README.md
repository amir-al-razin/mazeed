# The server

`migrations/` is the whole database, `functions/translate` the one function, `config.jsonc` the settings. How it fits together is in the main README. Never change an applied migration: add a new one with `npx supabase migration new <name>`, try it locally, then push it to the hosted project with a dry run first.
