# Looking after Mazeed

For the person who runs it. No coding is needed for anything here.

Nobody has to approve lines. An AI service checks each shared line and publishes the ones that are sincere gratitude. It needs a key, which only you can create.

## Turn on automatic checking

Until this is done, shared lines wait. They are never published unchecked.

**Create the key at OpenRouter**

1. Open https://openrouter.ai and sign up.
2. Open https://openrouter.ai/settings/credits and buy the smallest amount, $5. With the card fee it costs about $5.80. Leave automatic top-up off.
3. Open https://openrouter.ai/settings/privacy. Turn off anything that lets companies train on or publish your text, and turn on Zero Data Retention.
4. Open https://openrouter.ai/settings/keys and choose **Create**.
5. Name it `Mazeed`. Set the credit limit to `1` and its reset to **Daily**. Choose **Create**.
6. Copy the key, which begins with `sk-or-`. It is shown only once. Do not send it to anyone, in a chat or an email.

**Paste it into Supabase**

7. Open https://supabase.com/dashboard/project/jngbezstfnvtxoeslwcm/functions/secrets
8. In **Name** type exactly `OPENROUTER_API_KEY`. In **Value** paste the key. Choose **Save**.

That is all. Within about a minute checking starts by itself, with the lines already waiting first. To be sure, open the review page: the top says "Automatic checking is working" once a line has been checked.

**Test it once with your key** (someone comfortable with a terminal can do this). In the project folder, `OPENROUTER_API_KEY=… npm run check:lines` runs 178 labelled lines in 16 languages against the real model and lists every mistake. It costs a few cents. Put a different model after `--` to compare: `npm run check:lines -- google/gemma-4-31b-it`.

**To stop it**, delete the secret in Supabase, or disable the key at OpenRouter. New lines then wait.

## The review page, when you want it

https://amir-al-razin.github.io/mazeed/review.html with the review password, which is not in this repository.

- The top line says whether checking works, and what it has cost today. If the credit has run out or the key was refused, it says so there.
- **Waiting** has the lines still to be checked and those that were held: the AI was unsure, or the writer may be in distress. Held lines stay out of the garden unless you share them, and are declined after 30 days. You can leave someone in distress a private word, which appears in their own garden. You cannot contact them any other way.
- **Reported** has lines readers reported. Two reports in a day from different places send a line back to the AI; four hide it. **Keep it** puts it back, and reports can no longer hide it.
- **Shared**, **Hidden** and **Declined** let you find, hide or restore anything. Hide takes a line out of every open garden at once. Hidden and declined lines are deleted after 30 days.

An AI makes mistakes. A look once a week at Reported and at what was shared is worthwhile.

## The limits

| What | Now |
| --- | --- |
| One device | One line every 3 minutes, 5 a day |
| The same network and the same kind of browser | 5 in 10 minutes, 15 a day |
| One network, such as a mosque or a mobile carrier | 25 in 10 minutes, 150 a day |
| Everyone together | After 60 in 10 minutes new lines are held for half an hour; 2,000 a day |
| What the AI may cost | $0.50 or 1,500 checks a day, after which lines wait until the next day |

Days begin at midnight UTC. Writing only for oneself is never limited. The first four are in the database table `private.limits`; the last is set by the secrets `CHECK_DAILY_DOLLARS` and `CHECK_DAILY_CALLS`. `CHECK_MODEL` and `CHECK_FALLBACK_MODEL` choose the models.

## Good to know about the free plan

- Supabase pauses a free project after a week without use. The garden then says that it is not answering. Open https://supabase.com/dashboard, choose **mazeed**, and press the button to restore it.
- There are no automatic backups. Paid plans have daily ones.
- Up to 200 people can be connected live at the same moment, and see new lines within seconds. For anyone beyond that, new lines appear within about a minute. The same happens if the monthly 2 million live messages run out: one new line seen by 100 people counts as about 101. Counting who is here uses messages too: every arrival and every departure is told to everyone who is there. With about 10 people there at any time the month has room for roughly 100,000 visits, with 50 for roughly 20,000. Visits beyond that hide the number and make new lines a minute slower; nothing else changes.

## Optional: keep a garden across devices (Google sign-in)

It is off. The button appears by itself once this is done.

1. Open https://console.cloud.google.com, create a project called Mazeed, and find **Google Auth Platform**.
2. Fill in the app name, your support email and the audience **External**, then publish the app.
3. Under **Clients**, create one of type **Web application**.
4. Under **Authorised redirect URIs**, add exactly `https://jngbezstfnvtxoeslwcm.supabase.co/auth/v1/callback`
5. Copy the client ID and the client secret.
6. Open the Supabase dashboard, choose **mazeed**, then **Authentication**, **Sign In / Providers**, **Google**. Turn it on, paste both, save.
7. Open the garden, open **Mine**, then the list, and try signing in.

## Optional: translation

It is off, and readers are not offered it on real lines. To turn it on:

1. Choose a company. Google Cloud Translation is the recommendation: create a Google Cloud project with billing, enable **Cloud Translation API**, and create an API key limited to that API. Set a budget alert.
2. In the Supabase dashboard, choose **mazeed**, then **Edge Functions**, **Secrets**, and add `TRANSLATE_PROVIDER` with the value `google`, and `TRANSLATE_KEY` with the key.
3. Returning visitors see Translate within 12 hours.

The other values for the provider are `azure` (also add `TRANSLATE_REGION`) and `claude` (`TRANSLATE_MODEL` chooses the model). `TRANSLATE_MONTHLY_CHARACTERS` is the most it will send in a month, 350,000 unless you change it. After that it rests until the next month.

## Please check yourself

- `privacy.html` and `terms.html` are drafts. Read them, and have someone who knows the law where you live read them.
- The lists that notice distress, insults and spam need a native reader for Bangla, Urdu, Arabic, Turkish, Indonesian and Malay, French, Spanish and German. The insult list refuses a line outright, so a wrong word there matters. The AI looks at everything else.
- Never send anyone the review password, the database password, the OpenRouter key, or a key that begins with `sb_secret_`.
