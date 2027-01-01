-- How many people are here now. Presence lives only in the live connection: nothing about it is written down.
-- Visitors may say that they are here, and hear how many others are, in this one place. They still cannot send words, here or anywhere.
create policy "anyone hears how many are here" on realtime.messages for select to anon, authenticated
  using ((select realtime.topic()) = 'here' and extension = 'presence');
create policy "anyone may be counted" on realtime.messages for insert to anon, authenticated
  with check ((select realtime.topic()) = 'here' and extension = 'presence');
