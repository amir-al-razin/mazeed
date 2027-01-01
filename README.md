# Mazeed

A shared gratitude garden. People write one thing they are grateful to Allah for; the words gather into a small light that becomes a flower in a meadow and a star in the sky above it. They can keep it to themselves or share it without a name. An AI model checks every shared line before others can read it.

Live: https://amir-al-razin.github.io/mazeed/

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm run build && npm run preview   # production build, http://localhost:4173/mazeed/
```

Needs Node 20.19 or newer. Vite, TypeScript and three.js, no UI framework. Supabase holds the shared lines. Fonts are bundled.

Running it day to day is described in [OWNER.md](OWNER.md).

Every push to `main` is built and published to GitHub Pages by `.github/workflows/pages.yml`.

## Reviewing

Add these to the live address or the local one. They can be combined with `&`.

| Address | Shows |
| --- | --- |
| The plain address | The real garden |
| `?look=sky` or `?look=garden` | Where to begin. Otherwise it remembers the last one |
| `?garden=empty`, `5`, `50`, `500` | While developing only: Mine, with nothing or that many made-up lines from `tests/samples.ts` |
| `?quality=0` to `4` | A fixed drawing quality, full to lightest. Otherwise it adapts to the device |

The two `garden` addresses use temporary entries and never touch what you wrote. To start over, clear this site's storage. Earlier versions are git tags: `v1-album-garden`, `v2-on-device`, `v3-calm`, `v4-previews`.

## Direction

- **One place, two worlds.** A meadow by a stream just after sunset, and the sky over it. Garden and Sky are not separate screens: you look up or down. Every line is one flower and one star, in the same position in both.
- **Lines pop up.** With no touch, a few lines at a time show themselves above their own flower or star, stay long enough to read, then make way for others. They come round in turn, longest ago first. They never overlap each other, the controls or an open line. With few lines the pauses are longer, and nothing is called new unless it has just arrived.
- **One open at a time.** An opened line is the centre of the screen, in large words, with its flower opening or its star growing brighter beneath.
- **The way around is always visible.** Garden or Sky at the top; All lines, Write yours and Mine at the bottom; Previous, Next, Me too and Close with an open line. Less used things are in the menu.
- **Nothing drawn in the world.** Flowers, grass, stars with a soft glow, fireflies, seeds on the wind. No ornaments, lines or symbols.
- **Me too** sends a few seeds from one flower to a new one of your own. There are no counts.
- **Words.** The original is the main text, in its own script and face. A translation opens underneath on tap and is labelled as one.

Three studies were compared on a 390px screen first (`shots/studies`): the meadow, the sky, and one great tree whose blossoms were the entries. The tree was dropped: its blossoms merge into a mass that cannot be tapped or told apart.

## The server

`supabase/` has all of it: the migrations, two functions, the settings.

- `public` holds only what anyone may read: `lines` and `translations`, plus `garden`, where a signed-in person reaches their own rows alone. Everything else is in `private`, which the API does not expose: what is waiting, flags, reports, reviewers, limits.
- Visitors act through a few functions: share, ask what became of a line, take it back, me too, report. Review functions check the reviewers' table every time.
- Every shared line has its own random key, kept on the writer's device and hashed on the server. Nothing ties two lines to one person.
- **Checking.** `submit_line` applies the fixed rules (links, contact details, abuse, repeats, distress), the limits, a signed note of when writing began and a hidden field. What passes waits, and the database wakes `functions/check`, which asks a model through OpenRouter for a strict answer: approve, decline or hold, and why. Any doubt about the answer means the line waits. A job looks every minute for lines still due, so nothing depends on the first call, and lines waiting for a key are found by themselves.
- The words go to the model as data in a JSON field. Its answer can only be one of a few fixed values, so words that try to instruct it can at worst win themselves an approval. `functions/check/judge.ts` has the instructions, the models and the request, which asks for providers that keep nothing and train on nothing.
- `src/check.ts` repeats the fixed rules in the browser only to explain them kindly. The server does not rely on it.
- Limits count a hash of the address made with a salt that is thrown away within two days.
- **Real time.** A line that is published, taken back or hidden is announced at once on a Realtime channel that only the database can send to, and only with what is already public. The writer of a waiting line listens on a place of their own, worked out from the line's secret key, and hears only "look again". After a sleep or a lost connection the page asks `news_since` for exactly what it missed.
- **How many are here.** Presence on a channel of its own, where visitors can be counted and nothing else. The key is a random number per browser and day, the payload is empty, and nothing is stored. `src/here.ts` shows it under the title from two people up, and hides it when alone, among one's own lines, or when the number is not known.
- The free plan has room for 200 live connections and 2 million messages a month. A page out of sight gives its connection back after 45 seconds. Without a live connection the page asks every minute or so instead, says nothing about it, and tries again later.
- The garden loads about 44 lines and never holds more than 60. Only real, approved lines are shown. An empty garden says that it is waiting for its first.
- `functions/translate` is off until a provider and key are set. Google, Azure and Claude are in `providers.ts`; `terms.ts` keeps words of worship out of the machine's hands.
- A private line never leaves the device unless the person signs in.

`.env.production` has the server's address and its publishable key. Both are public by design. Without them the app runs alone and says so.

## Tests

```sh
npx supabase start                                   # needs Docker; ports 553xx
node --test --test-force-exit tests/access.test.mjs  # what a visitor, an author, another user and the reviewer can and cannot do
node --test --test-force-exit tests/screen.test.mjs  # the fixed rules
node --test --test-force-exit tests/limits.test.mjs  # limits, bots, reports
node --test --test-force-exit tests/here.test.mjs    # how many are here
node --test --test-force-exit tests/live.test.mjs    # what is announced, to whom, and catching up
npm run standin                                      # a stand-in for OpenRouter, then in another terminal
node --test --test-force-exit tests/check.test.mjs   # the check, its failures and retries; see the top of the file
OPENROUTER_API_KEY=… npm run check:lines             # the labelled lines against the real model; costs a few cents
npx deno test -A --config supabase/functions/translate/deno.json tests/translate.test.ts
```

`shots/s-real1.mjs` to `s-real4.mjs` walk through the app against the local server. `s-realtime.mjs` opens four browsers at once: arriving, leaving, waiting, offline, asleep, and no live connection. `live-two.mjs` does the main part on any address, and takes its line back. `s-check.mjs` walks through writing, waiting, being declined and trying again. `s-hosted.mjs` does it against the published one and takes back what it wrote, without publishing it. `MAZEED_HOSTED=<ref>` points the first two at a hosted project, and they refuse unless it is empty.

## The verse

Qur'an 14:7, quoted in part: لَئِن شَكَرْتُمْ لَأَزِيدَنَّكُمْ. Compared with the Uthmani text from alquran.cloud (`quran-uthmani`) and api.quran.com (`text_uthmani`) on 31 December 2026; both match. The English is the owner's wording, close to Saheeh International. Set in Amiri Quran.

## Performance and access

- Pixels, then grass, are reduced in steps when frames run slow. When nothing but the wind moves, half the frames are drawn.
- three.js loads after the opening text is on screen.
- `prefers-reduced-motion`: no drifting, no wind, cuts instead of camera moves.
- "All lines" has every line as plain text. Without WebGL the list opens by itself.
- Keyboard: arrows move, `+` and `-` zoom, Enter opens the nearest line, `0` shows everything, Escape closes.

## Code

| File | Does |
| --- | --- |
| `src/world/world.ts` | Camera, gestures' effect, growth, quality, picking |
| `src/world/layout.ts` | The one plan that garden and sky share |
| `src/world/meadow.ts`, `flowers.ts`, `heavens.ts`, `stars.ts` | What is drawn |
| `src/previews.ts` | Which lines show themselves, where and for how long |
| `src/main.ts` | Flow, the open line, arrivals, writing, list |
| `src/here.ts` | How many are here now |
| `src/check.ts` | The rules explained while writing |
| `src/server.ts`, `src/shares.ts`, `src/sync.ts` | The server, shared lines and their keys, the optional account |
| `src/pages/review.ts` | The review page |
| `src/ritual.ts` | Words becoming a light |
| `src/said.ts`, `src/lang.ts` | A line with its translation; languages and script detection |

`shots/` has the capture and test scripts, run while the dev server is on port 5199: `shots/go.sh garden` for pictures, `node shots/drive.mjs shots/s-touch.mjs` for real touch gestures, `s-fps`, `s-cost` and `s-a11y` for measurements (`GPU=gl` uses the graphics chip). They use Playwright's headless Chromium from the local cache.
