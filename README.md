# Mazeed

A clickable prototype of a shared gratitude garden. People write one thing they are grateful to Allah for; the words gather into a small light that becomes a flower in a meadow and a star in the sky above it. Others wander through, are reminded of a blessing of their own, and a thread of light carries it on.

Live: https://amir-al-razin.github.io/mazeed/

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm run build && npm run preview   # production build, http://localhost:4173/mazeed/
```

Needs Node 20.19 or newer. Vite, TypeScript and three.js, no UI framework, no runtime services. Fonts are bundled.

Every push to `main` is built and published to GitHub Pages by `.github/workflows/pages.yml`.

## Reviewing

Add these to the live address or the local one. They can be combined with `&`.

| Address | Shows |
| --- | --- |
| The plain address | The real flow, kept in this browser |
| `?look=sky` or `?look=garden` | Where to begin. Otherwise it remembers the last one |
| `?garden=empty` | Mine, with nothing in it |
| `?garden=120` | Mine, with 120 lines |
| `?quality=0` to `4` | A fixed drawing quality, full to lightest. Otherwise it adapts to the device |

The two `garden` addresses use temporary entries and never touch what you wrote. To start over, clear this site's storage. The first version, a painted album page, is the git tag `v1-album-garden`.

## Direction

- **One place, two worlds.** A meadow by a stream just after sunset, and the sky over it. Garden and Sky are not separate screens: you look up or down. Every line is one flower and one star, in the same position in both.
- **The world is the screen.** No frame. Three controls sit within thumb reach.
- **Text is a guest.** At rest a few lines show their first words. Only one line is ever open, low on the screen, and the world stays visible and movable behind it. New lines arrive in the world only and never open text.
- **You can do nothing.** Left alone, it carries you gently from one line to the next. Any touch takes over, and it resumes after twelve seconds. Pause stops it.
- **Me too** is a thread of light from one line to a new one. The first gains a bloom; in the sky the threads are constellations. There are no counts.
- **Words.** The original is the main text, in its own script and face. A translation opens underneath on tap and is labelled as one.

Three studies were compared on a 390px screen first (`shots/studies`): the meadow, the sky, and one great tree whose blossoms were the entries. The tree was dropped: its blossoms merge into a mass that cannot be tapped or told apart.

## What is simulated

- Everybody else's lines are samples (`src/samples.ts`) with prewritten English translations. Arrivals are timed locally.
- Sharing does not send anything. The app says so, and says shared lines would be checked first.
- There is no translation service, so text you type is not translated, and the interface says that.
- Your entries are in `localStorage` under `mazeed.garden.v1`.

## The verse

Qur'an 14:7, quoted in part: لَئِن شَكَرْتُمْ لَأَزِيدَنَّكُمْ. Compared with the Uthmani text from alquran.cloud (`quran-uthmani`) and api.quran.com (`text_uthmani`) on 31 December 2026; both match. The English is the owner's wording, close to Saheeh International. Set in Amiri Quran.

## Performance and access

- Pixels, then grass, are reduced in steps when frames run slow. When nothing but the wind moves, half the frames are drawn.
- three.js loads after the opening text is on screen.
- `prefers-reduced-motion`: no drifting, no wind, cuts instead of camera moves.
- "Read as a list" in the menu has every line as plain text. Without WebGL the list opens by itself.
- Keyboard: arrows move, `+` and `-` zoom, Enter opens the nearest line, `0` shows everything, Escape closes.

## Code

| File | Does |
| --- | --- |
| `src/world/world.ts` | Camera, gestures' effect, growth, quality, picking |
| `src/world/layout.ts` | The one plan that garden and sky share |
| `src/world/meadow.ts`, `flowers.ts`, `heavens.ts`, `stars.ts` | What is drawn |
| `src/main.ts` | Flow, the open line, being carried, arrivals, writing, list |
| `src/ritual.ts` | Words becoming a light |
| `src/said.ts`, `src/lang.ts` | A line with its translation; languages and script detection |

`shots/` has the capture and test scripts, run while the dev server is on port 5199: `shots/go.sh garden` for pictures, `node shots/drive.mjs shots/s-touch.mjs` for real touch gestures, `s-fps`, `s-cost` and `s-a11y` for measurements (`GPU=gl` uses the graphics chip). They use Playwright's headless Chromium from the local cache.
