# Looking after Mazeed

For the person who runs it. No coding is needed for anything here.

## Every day: read what is waiting

1. Open https://amir-al-razin.github.io/mazeed/review.html on your phone and bookmark it.
2. Enter the review password. It is not in this repository.
3. Choose **Share it** or **Decline** for each line. There is an undo for a few seconds.

Nothing appears in the garden until you choose Share it. Nobody is notified when a line arrives, so look once or twice a day. Lines from someone who may be in distress come first; you can leave them a private word, which appears in their own garden. You cannot contact them any other way.

- **Reported** shows lines that readers reported. Hide takes a line out of every open garden at once.
- **Shared** lets you find and hide anything later.
- Declined and hidden lines are deleted after 30 days.
- If you cannot read a language, leave the line waiting until someone you trust has read it.

## Good to know about the free plan

- Supabase pauses a free project after a week without use. The garden then shows only the starter lines and says it cannot be reached. Open https://supabase.com/dashboard, choose **mazeed**, and press the button to restore it.
- There are no automatic backups. Paid plans have daily ones.
- Up to 200 people can be connected live at the same moment. The rest still read and write, and see new lines within a few minutes.

## Optional: keep a garden across devices (Google sign-in)

It is off. The button appears by itself once this is done.

1. Open https://console.cloud.google.com, create a project called Mazeed, and find **Google Auth Platform**.
2. Fill in the app name, your support email and the audience **External**, then publish the app.
3. Under **Clients**, create one of type **Web application**.
4. Under **Authorised redirect URIs**, add exactly `https://jngbezstfnvtxoeslwcm.supabase.co/auth/v1/callback`
5. Copy the client ID and the client secret.
6. Open the Supabase dashboard, choose **mazeed**, then **Authentication**, **Sign In / Providers**, **Google**. Turn it on, paste both, save.
7. Open the garden, go to **Only mine**, then **Read as a list**, and try signing in.

## Optional: translation

It is off, and readers are not offered it on real lines. To turn it on:

1. Choose a company. Google Cloud Translation is the recommendation: create a Google Cloud project with billing, enable **Cloud Translation API**, and create an API key limited to that API. Set a budget alert.
2. In the Supabase dashboard, choose **mazeed**, then **Edge Functions**, **Secrets**, and add `TRANSLATE_PROVIDER` with the value `google`, and `TRANSLATE_KEY` with the key.
3. Returning visitors see Translate within 12 hours.

The other values for the provider are `azure` (also add `TRANSLATE_REGION`) and `claude` (`TRANSLATE_MODEL` chooses the model). `TRANSLATE_MONTHLY_CHARACTERS` is the most it will send in a month, 350,000 unless you change it. After that it rests until the next month.

## Please check yourself

- `privacy.html` and `terms.html` are drafts. Read them, and have someone who knows the law where you live read them.
- The lists that notice distress, insults and spam need a native reader for Bangla, Urdu, Arabic, Turkish, Indonesian and Malay, French, Spanish and German. They only sort lines for you; you decide.
- Never send anyone the review password, the database password, or a key that begins with `sb_secret_`.
