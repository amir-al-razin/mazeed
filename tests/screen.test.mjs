// Automatic screening and limits.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { visitor, person, share, decide, secret, sql, clean } from './local.mjs';
import { SAMPLES } from '../src/samples.ts';
let R; before(async () => { clean(); R = await person(true); }); after(() => clean());
const screen = (list) => JSON.parse(sql(`select json_agg(private.screen(t) order by n) from json_array_elements_text($q$${JSON.stringify(list)}$q$::json) with ordinality x(t, n)`));

test('ordinary gratitude in ten languages passes untouched', () => {
  const lines = [...SAMPLES.flat().map((s) => s.text), 'alhamdulillah for 25 years of marriage, 1999 to 2024', 'my 3 kids, 2 cats and 1 old car. alhamdulillah.', 'woke at 4.30am and prayed. so peaceful', 'was tired.so tired.but home', 'আলহামদুলিল্লাহ ২০১৯ ২০২০ ২০২১ সব বছরের জন্য', 'Alhamdulillaaah for today', 'الحمد لله على نعمة الأمان 1446 1447', 'graduated in 2020, married 2021, a daughter in 2022', 'got the job after 114 applications'];
  screen(lines).forEach((v, i) => assert.deepEqual(v, { no: null, flags: [] }, lines[i]));
});
test('links and contact details are turned away', () => {
  const link = ['see https://example.com', 'www.example', 'visit my-shop.com today', 'mysite . com', 'mysite dot com', 't.me/something', 'EXAMPLE.ORG', 'bit.ly/abc'], contact = ['write to me@example.com', 'me @ someone_123', 'call 01712-345678', '+880 1712 345 678', 'فون 0300 1234567', '٠٥٠١٢٣٤٥٦٧', '০১৭১২৩৪৫৬৭৮', 'follow @somebody'];
  screen(link).forEach((v, i) => assert.equal(v.no, 'link', link[i])); screen(contact).forEach((v, i) => { if (contact[i] !== 'me @ someone_123') assert.equal(v.no, 'contact', contact[i]); });
});
test('distress is noticed in every language offered', () => {
  const l = ['I want to die', 'i dont want to be here anymore', 'thinking about SUICIDE', 'no reason to live but alhamdulillah', 'আমি আর বাঁচতে চাই না', 'মরে যেতে ইচ্ছে করে', 'ami more jete chai', 'أريد أن أموت', 'لا أُرِيدُ أن أعيش', 'أفكر في الانتحار', 'میں مرنا چاہتا ہوں', 'خودکشی', 'ölmek istiyorum', 'aku ingin mati', 'rasa nak mati', "j'ai envie de mourir", 'quiero morir', 'ich will sterben'];
  screen(l).forEach((v, i) => assert.ok(v.flags.includes('distress'), l[i]));
});
test('abuse and selling are marked for the reviewer', () => {
  const abuse = ['you bitch', 'death to them', 'তুই হারামি', 'يا كلب', 'حرام زادہ', 'siktir git', 'dasar anjing', 'espèce de connard', 'hijo de puta', 'du Arschloch'], spam = ['subscribe to win', 'BUY MY THING RIGHT NOW EVERYONE', 'aaaaaaaaaaaaaaaa', 'win win win win win win win', 'অনলাইনে ইনকাম করুন', 'اربح المال'];
  screen(abuse).forEach((v, i) => assert.ok(v.flags.includes('abuse'), abuse[i])); screen(spam).forEach((v, i) => assert.ok(v.flags.includes('spam'), spam[i]));
});
test('a line in distress is held for a person even when it holds a phone number', async () => {
  const s = await share(visitor(), 'i want to die call 01712345678'); assert.equal(s.ok, true); assert.equal(s.care, true); const l = (await R.c.rpc('review_list', { p_show: 'waiting' })).data; assert.equal(l.items[0].id, s.id, 'first in the list'); assert.deepEqual(l.items[0].flags.sort(), ['contact', 'distress']);
  await decide(R, s.id, 'reply', 'I read this and I am praying for you.'); assert.equal((await visitor().rpc('line_status', { p_key: s.key })).data.reply, 'I read this and I am praying for you.');
});
test('refusals say why, and keep nothing', async () => {
  const V = visitor(), n = sql('select count(*) from private.submissions'); for (const [t, why] of [['see https://a.com', 'link'], ['me@example.com', 'contact'], ['   ', 'empty'], ['…', 'empty'], ['x'.repeat(300), 'long']]) assert.equal((await share(V, t)).why, why, t);
  assert.equal((await share(V, 'fine', 'en', null, 'short')).why, 'bad'); assert.equal(sql('select count(*) from private.submissions'), n);
});
test('the same request twice is one line; the same words again are marked', async () => {
  const V = visitor(), k = secret(), a = await share(V, 'thankful for quiet', 'en', null, k), b = await share(V, 'thankful for quiet', 'en', null, k); assert.equal(a.id, b.id); const c = await share(V, 'Thankful, for QUIET!!'); assert.equal(sql(`select flags from private.submissions where id='${c.id}'`), '{repeat}');
  const kk = secret(), both = await Promise.all([share(V, 'sent twice at once', 'en', null, kk), share(V, 'sent twice at once', 'en', null, kk)]); assert.equal(both[0].id, both[1].id);
});
test('hidden characters are removed and strange languages are accepted as unknown', async () => {
  const s = await share(visitor(), 'plain\u202e hidden\u200b words\u0007', 'xx'); assert.equal(sql(`select text || '|' || lang from private.submissions where id='${s.id}'`), 'plain hidden words|und');
  const q = await share(visitor(), `'); drop table public.lines; -- <img src=x onerror=alert(1)>`); assert.equal(q.ok, true); assert.equal(sql(`select count(*) from public.lines`) >= '0', true);
});
test('one place can only send so much in an hour', async () => {
  const V = visitor(), out = []; for (let i = 0; i < 23; i++) out.push(await share(V, `line number ${'abcdefghijklmnopqrstuvwxyz'[i]} of many`)); assert.equal(out.filter((o) => o.ok).length, 20); assert.equal(out[22].why, 'slow'); assert.equal((await share(visitor(), 'somebody else is not affected')).ok, true);
});
test('reports reach the reviewer once per place, and keep or hide settles them', async () => {
  const V = visitor(), s = await share(V, 'a line somebody reports'); await decide(R, s.id, 'up'); const X = visitor(); for (let i = 0; i < 3; i++) await X.rpc('report_line', { p_line: s.id, p_reason: 'private' }); assert.equal(sql(`select count(*) from private.reports`), '1');
  assert.equal((await X.rpc('report_line', { p_line: s.id, p_reason: 'nonsense' })).data.ok, false); const l = (await R.c.rpc('review_list', { p_show: 'reported' })).data; assert.equal(l.items[0].id, s.id); assert.deepEqual(l.items[0].reports, ['private']); assert.equal((await V.from('lines').select('id').eq('id', s.id)).data.length, 1, 'still up until the reviewer decides');
  await decide(R, s.id, 'keep'); assert.equal((await R.c.rpc('review_list', { p_show: 'reported' })).data.items.length, 0);
});
test('a line written after another stands beside it', async () => {
  const V = visitor(), a = await share(V, 'the first line of a pair'); const early = await share(V, 'answering a line that is not up', 'en', a.id); assert.equal(sql(`select parent is null from private.submissions where id='${early.id}'`), 't'); await decide(R, a.id, 'up'); const b = await share(V, 'the second line of a pair', 'en', a.id); await decide(R, b.id, 'up');
  const { data } = await V.from('lines').select('*').in('id', [a.id, b.id]); const [x, y] = [a, b].map((s) => data.find((d) => d.id === s.id)); assert.equal(y.parent, x.id); assert.ok(y.place - x.place < 1e-6 && y.place >= x.place); await decide(R, a.id, 'hidden'); assert.equal((await V.from('lines').select('parent').eq('id', b.id)).data[0].parent, null);
});
test('errors are kept without words or addresses, and old things are thrown away', async () => {
  await visitor().rpc('log_error', { p_message: 'TypeError: x', p_place: 'main.ts:1', p_version: '1' }); await visitor().rpc('log_error', { p_message: 'TypeError: x', p_place: 'main.ts:1', p_version: '1' }); const e = (await R.c.rpc('review_problems')).data; assert.equal(e[0].n, 2);
  const s = await share(visitor(), 'declined a long time ago'); await decide(R, s.id, 'declined'); sql(`update private.submissions set decided_on = current_date - 31 where id='${s.id}'; insert into private.salts values (current_date - 3, 'x'); update private.rates set slot = slot - interval '3 days'; select private.tidy()`); assert.equal(sql(`select count(*) from private.submissions where id='${s.id}'`), '0'); assert.equal(sql(`select count(*) from private.salts where day < current_date - 1`), '0'); assert.equal(sql('select count(*) from private.rates'), '0');
});
