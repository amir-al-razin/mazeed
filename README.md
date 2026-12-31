# Mazeed

A clickable prototype of a shared gratitude garden. People write one thing they are grateful to Allah for; it falls as a seed and grows. Others wander through, are reminded of a blessing of their own, and plant that too.

Live: https://amir-al-razin.github.io/mazeed/

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm run build && npm run preview   # production build, http://localhost:4173/mazeed/
```

Needs Node 20.19 or newer. Vite and TypeScript, no UI framework, no runtime services. Fonts are bundled.

Every push to `main` is built and published to GitHub Pages by `.github/workflows/pages.yml`.

## Reviewing

Add these to the live address or the local one.

| Address | Shows |
| --- | --- |
| The plain address | The real flow, kept in this browser |
| `?light=dawn` (`day`, `dusk`, `night`) | A fixed time of day. Otherwise it follows the clock, or the Light control |
| `?garden=empty` | My garden with nothing in it |
| `?garden=120` | My garden with 120 plants |

The two `garden` addresses use a temporary garden and never touch what you planted. To start over, clear this site's storage.

## Direction

- **Source.** The pages of Persian and Mughal albums: opaque pigment on dyed paper, a four-part garden seen from above with plants seen from the side, ruled margins that trees are allowed to break. The hour changes the dye of the paper.
- **The rule of the garden.** The gold arabesque on the ground is the record of who reminded whom. Each vine runs from one plant to the plant it led to, and the first plant gains a bloom. Plants with the same flower grew from the same line. There are no counts.
- **Words.** The original is the main text, in its own script and face, enclosed by an outline that follows its shape. A translation opens underneath on tap and is labelled as one.
- **Me too** keeps the original words. "Say it in my words" is offered afterwards.

## What is simulated

- Everybody else's lines are samples (`src/samples.ts`) with prewritten English translations. Arrivals are timed locally.
- Sharing does not send anything. The app says so, and says shared lines would be checked first.
- There is no translation service, so text you type is not translated, and the interface says that.
- Your entries are in `localStorage` under `mazeed.garden.v1`.

## The verse

Qur'an 14:7, quoted in part: لَئِن شَكَرْتُمْ لَأَزِيدَنَّكُمْ. Compared with the Uthmani text from alquran.cloud (`quran-uthmani`) and api.quran.com (`text_uthmani`) on 31 December 2026; both match. The English is the owner's wording, close to Saheeh International. Set in Amiri Quran.

## Code

| File | Does |
| --- | --- |
| `src/plants.ts` | Thirteen kinds of plant, drawn from a seed number. No two are the same |
| `src/ground.ts` | Meadow, water, arabesque vines |
| `src/scene.ts` | Camera, growth, wind, drawing. Finished plants are cached as bitmaps |
| `src/words.ts` | Lines in the garden, their outline, translation |
| `src/ritual.ts` | Words becoming a seed |
| `src/lang.ts` | Languages, suggested openings, script detection |
| `src/main.ts` | Flow and controls |

`shots/drive.mjs` takes screenshots with a page clock that only moves when told to, which is how mid-animation frames are captured: `node shots/drive.mjs shots/s-final1.mjs` while the dev server runs on port 5199. It uses Playwright's headless Chromium from the local cache. `shots/plate.html` shows every plant.
