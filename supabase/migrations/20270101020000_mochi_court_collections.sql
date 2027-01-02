-- Private catalogue only. No wallet, role, pricing flag or award is enabled here.
alter table private.mochi_cakes_bundle_items drop constraint mochi_cakes_bundle_items_position_check;
alter table private.mochi_cakes_bundle_items add constraint mochi_cakes_bundle_items_position_check
  check (position between 1 and case when bundle_id like 'set-court-%' then 8 else 7 end);

insert into private.mochi_cakes_offers (reward_id, name, slot, cost, version)
values
  ('court-teahouse-vista', 'Lakeside Tea House', 'banner', 20, '1.0'),
  ('court-teahouse-screen', 'Lotus Screen', 'row', 15, '1.0'),
  ('court-teahouse-rim', 'Jade Lotus Rim', 'frame', 15, '1.0'),
  ('court-teahouse-inlay', 'Tea Leaf Inlay', 'nameplate', 10, '1.0'),
  ('court-teahouse-pin', 'Enamel Tea Bowl', 'badge', 10, '1.0'),
  ('court-teahouse-host', 'Matcha Host', 'sticker', 5, '1.0'),
  ('court-teahouse-toss', 'Tea Toss', 'sticker', 5, '1.0'),
  ('court-teahouse-flourish', 'Tea Steam', 'effect', 10, '1.0'),
  ('court-seal-vista', 'Cloud Gate', 'banner', 20, '1.0'),
  ('court-seal-screen', 'Dragon Scroll', 'row', 15, '1.0'),
  ('court-seal-rim', 'Serpent Ring', 'frame', 15, '1.0'),
  ('court-seal-inlay', 'Lacquer Crest', 'nameplate', 10, '1.0'),
  ('court-seal-pin', 'Jade Guardian', 'badge', 10, '1.0'),
  ('court-seal-host', 'Dragon Keeper', 'sticker', 5, '1.0'),
  ('court-seal-toss', 'Crest Catch', 'sticker', 5, '1.0'),
  ('court-seal-flourish', 'Seal Gleam', 'effect', 10, '1.0'),
  ('court-lane-vista', 'Lantern Bridge', 'banner', 20, '1.0'),
  ('court-lane-screen', 'Market Windows', 'row', 15, '1.0'),
  ('court-lane-rim', 'Blossom Loop', 'frame', 15, '1.0'),
  ('court-lane-inlay', 'Festival Tassels', 'nameplate', 10, '1.0'),
  ('court-lane-pin', 'First Lantern', 'badge', 10, '1.0'),
  ('court-lane-host', 'Lantern Bearer', 'sticker', 5, '1.0'),
  ('court-lane-toss', 'Parade Hop', 'sticker', 5, '1.0'),
  ('court-lane-flourish', 'Lantern Spark', 'effect', 10, '1.0'),
  ('court-grove-vista', 'Steps to the Grove', 'banner', 20, '1.0'),
  ('court-grove-screen', 'Ink Grove', 'row', 15, '1.0'),
  ('court-grove-rim', 'Bamboo Weave', 'frame', 15, '1.0'),
  ('court-grove-inlay', 'Bamboo Knots', 'nameplate', 10, '1.0'),
  ('court-grove-pin', 'Twin Stalks', 'badge', 10, '1.0'),
  ('court-grove-host', 'Terrace Rest', 'sticker', 5, '1.0'),
  ('court-grove-toss', 'Leaf Leap', 'sticker', 5, '1.0'),
  ('court-grove-flourish', 'Leaf Sway', 'effect', 10, '1.0'),
  ('court-court-vista', 'Moon Observatory', 'banner', 20, '1.0'),
  ('court-court-screen', 'Star Chart', 'row', 15, '1.0'),
  ('court-court-rim', 'Lunar Orbit', 'frame', 15, '1.0'),
  ('court-court-inlay', 'Star Thread', 'nameplate', 10, '1.0'),
  ('court-court-pin', 'Moon Dial', 'badge', 10, '1.0'),
  ('court-court-host', 'Moon Bun', 'sticker', 5, '1.0'),
  ('court-court-toss', 'Rabbit Rise', 'sticker', 5, '1.0'),
  ('court-court-flourish', 'Orbit Trail', 'effect', 10, '1.0'),
  ('court-river-vista', 'Koi Crossing', 'banner', 20, '1.0'),
  ('court-river-screen', 'Water Garden', 'row', 15, '1.0'),
  ('court-river-rim', 'Koi Circuit', 'frame', 15, '1.0'),
  ('court-river-inlay', 'Petal Wake', 'nameplate', 10, '1.0'),
  ('court-river-pin', 'Red Carp', 'badge', 10, '1.0'),
  ('court-river-host', 'Dumpling Diver', 'sticker', 5, '1.0'),
  ('court-river-toss', 'Koi Dance', 'sticker', 5, '1.0'),
  ('court-river-flourish', 'Ripple Rings', 'effect', 10, '1.0'),
  ('font-noto-sans-thai', 'Noto Sans Thai', 'font', 10, '1.0'),
  ('font-noto-sans-khmer', 'Noto Sans Khmer', 'font', 10, '1.0'),
  ('font-noto-sans-lao', 'Noto Sans Lao', 'font', 10, '1.0'),
  ('font-noto-sans-myanmar', 'Noto Sans Myanmar', 'font', 10, '1.0'),
  ('font-noto-sans-tamil', 'Noto Sans Tamil', 'font', 10, '1.0');

with catalogue(bundle_id, name, items) as (
  values
    ('set-court-teahouse', 'Mochi Teahouse', array['court-teahouse-vista', 'court-teahouse-screen', 'court-teahouse-rim', 'court-teahouse-inlay', 'court-teahouse-pin', 'court-teahouse-host', 'court-teahouse-toss', 'court-teahouse-flourish']),
    ('set-court-seal', 'Jade Dragon Seal', array['court-seal-vista', 'court-seal-screen', 'court-seal-rim', 'court-seal-inlay', 'court-seal-pin', 'court-seal-host', 'court-seal-toss', 'court-seal-flourish']),
    ('set-court-lane', 'Lantern Festival Lane', array['court-lane-vista', 'court-lane-screen', 'court-lane-rim', 'court-lane-inlay', 'court-lane-pin', 'court-lane-host', 'court-lane-toss', 'court-lane-flourish']),
    ('set-court-grove', 'Bamboo Terrace', array['court-grove-vista', 'court-grove-screen', 'court-grove-rim', 'court-grove-inlay', 'court-grove-pin', 'court-grove-host', 'court-grove-toss', 'court-grove-flourish']),
    ('set-court-court', 'Mooncake Sky Court', array['court-court-vista', 'court-court-screen', 'court-court-rim', 'court-court-inlay', 'court-court-pin', 'court-court-host', 'court-court-toss', 'court-court-flourish']),
    ('set-court-river', 'Lotus River Crossing', array['court-river-vista', 'court-river-screen', 'court-river-rim', 'court-river-inlay', 'court-river-pin', 'court-river-host', 'court-river-toss', 'court-river-flourish'])
), bundles as (
  insert into private.mochi_cakes_bundles (bundle_id, name)
  select bundle_id, name from catalogue returning bundle_id
)
insert into private.mochi_cakes_bundle_items (bundle_id, reward_id, position)
select b.bundle_id, item.reward_id, item.position
from bundles b join catalogue c using (bundle_id)
cross join lateral unnest(c.items) with ordinality as item(reward_id, position);
