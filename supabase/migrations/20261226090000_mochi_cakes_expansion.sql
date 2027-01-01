-- Frozen review catalogue from jade-expansion.ts. Its prices are candidates
-- pending release approval. No member credit, earning policy or public view.
alter table private.mochi_cakes_offers drop constraint mochi_cakes_offers_slot_check;
alter table private.mochi_cakes_offers add constraint mochi_cakes_offers_slot_check
  check (slot in ('badge', 'sticker', 'frame', 'banner', 'nameplate', 'row', 'plate', 'color', 'font', 'effect'));

insert into private.mochi_cakes_offers (reward_id, name, slot, cost, version)
values
  ('plum-courier', 'Plum Courier', 'sticker', 5, '1.0'),
  ('bamboo-beat', 'Bamboo Beat', 'sticker', 10, '1.0'),
  ('koi-kiss', 'Koi Kiss', 'sticker', 15, '1.0'),
  ('dumpling-stack', 'Dumpling Stack', 'sticker', 20, '1.0'),
  ('dew-drop', 'Dew Drop', 'sticker', 5, '1.0'),
  ('peach-parasol', 'Peach Parasol', 'sticker', 10, '1.0'),
  ('jade-compass', 'Jade Compass', 'sticker', 15, '1.0'),
  ('star-catcher', 'Star Catcher', 'sticker', 20, '1.0'),
  ('fortune-knot', 'Fortune Knot', 'sticker', 5, '1.0'),
  ('reed-flute', 'Reed Flute', 'sticker', 10, '1.0'),
  ('tiger-pounce', 'Tiger Pounce', 'sticker', 15, '1.0'),
  ('ribbon-dance', 'Ribbon Dance', 'sticker', 20, '1.0'),
  ('frost-bite', 'Frost Bite', 'sticker', 5, '1.0'),
  ('cloud-rider', 'Cloud Rider', 'sticker', 10, '1.0'),
  ('lantern-wish', 'Lantern Wish', 'sticker', 15, '1.0'),
  ('orchid-ink', 'Orchid Ink', 'sticker', 20, '1.0'),
  ('honey-pot', 'Honey Pot', 'sticker', 5, '1.0'),
  ('plum-crown', 'Plum Crown', 'sticker', 10, '1.0'),
  ('sword-salute', 'Sword Salute', 'sticker', 15, '1.0'),
  ('dragon-spark', 'Dragon Spark', 'sticker', 20, '1.0'),
  ('mooncake-share', 'Mooncake Share', 'sticker', 5, '1.0'),
  ('crane-post', 'Crane Post', 'sticker', 10, '1.0'),
  ('banner-tea-at-the-moon-gate', 'Tea at the Moon Gate', 'banner', 15, '1.0'),
  ('banner-crane-passage', 'Crane Passage', 'banner', 20, '1.0'),
  ('banner-plum-blossom-ferry', 'Plum Blossom Ferry', 'banner', 5, '1.0'),
  ('banner-temple-of-lanterns', 'Temple of Lanterns', 'banner', 10, '1.0'),
  ('banner-cloudfall-gorge', 'Cloudfall Gorge', 'banner', 15, '1.0'),
  ('banner-lotus-of-the-night', 'Lotus of the Night', 'banner', 20, '1.0'),
  ('banner-bamboo-moonrise', 'Bamboo Moonrise', 'banner', 5, '1.0'),
  ('banner-mochi-at-dawn', 'Mochi at Dawn', 'banner', 10, '1.0'),
  ('banner-sword-of-daybreak', 'Sword of Daybreak', 'banner', 15, '1.0'),
  ('banner-song-of-the-springs', 'Song of the Springs', 'banner', 20, '1.0'),
  ('banner-crimson-watchtower', 'Crimson Watchtower', 'banner', 5, '1.0'),
  ('banner-a-thousand-stars', 'A Thousand Stars', 'banner', 10, '1.0'),
  ('banner-river-of-gold', 'River of Gold', 'banner', 15, '1.0'),
  ('banner-bamboo-crossing', 'Bamboo Crossing', 'banner', 20, '1.0'),
  ('banner-ink-and-snow', 'Ink and Snow', 'banner', 5, '1.0'),
  ('banner-peach-blossom-trail', 'Peach Blossom Trail', 'banner', 10, '1.0'),
  ('banner-silk-road-skies', 'Silk Road Skies', 'banner', 15, '1.0'),
  ('banner-lanterns-at-sea', 'Lanterns at Sea', 'banner', 20, '1.0'),
  ('banner-jade-sentinel', 'Jade Sentinel', 'banner', 5, '1.0'),
  ('banner-tea-house-sunset', 'Tea House Sunset', 'banner', 10, '1.0'),
  ('banner-autumn-flight', 'Autumn Flight', 'banner', 15, '1.0'),
  ('banner-amethyst-harbor', 'Amethyst Harbor', 'banner', 20, '1.0'),
  ('banner-mochi-stargazer', 'Mochi Stargazer', 'banner', 5, '1.0'),
  ('banner-the-lotus-gate', 'The Lotus Gate', 'banner', 10, '1.0'),
  ('row-heron-flight', 'Heron Flight', 'row', 15, '1.0'),
  ('row-bamboo-sprout', 'Bamboo Sprout', 'row', 20, '1.0'),
  ('row-amber-boat', 'Amber Boat', 'row', 5, '1.0'),
  ('row-sakura-drift', 'Sakura Drift', 'row', 10, '1.0'),
  ('row-rising-lantern', 'Rising Lantern', 'row', 15, '1.0'),
  ('row-pine-ridge', 'Pine Ridge', 'row', 20, '1.0'),
  ('row-bell-tower', 'Bell Tower', 'row', 5, '1.0'),
  ('row-water-lily', 'Water Lily', 'row', 10, '1.0'),
  ('row-passing-comet', 'Passing Comet', 'row', 15, '1.0'),
  ('row-mochi-smile', 'Mochi Smile', 'row', 20, '1.0'),
  ('row-blade-of-autumn', 'Blade of Autumn', 'row', 5, '1.0'),
  ('row-cedar-crossing', 'Cedar Crossing', 'row', 10, '1.0'),
  ('row-twin-peaks', 'Twin Peaks', 'row', 15, '1.0'),
  ('row-indigo-sail', 'Indigo Sail', 'row', 20, '1.0'),
  ('row-morning-brew', 'Morning Brew', 'row', 5, '1.0'),
  ('row-lilac-dream', 'Lilac Dream', 'row', 10, '1.0'),
  ('row-gate-of-spring', 'Gate of Spring', 'row', 15, '1.0'),
  ('row-ruby-maple', 'Ruby Maple', 'row', 20, '1.0'),
  ('row-swift-kite', 'Swift Kite', 'row', 5, '1.0'),
  ('row-jade-watch', 'Jade Watch', 'row', 10, '1.0'),
  ('row-moon-river', 'Moon River', 'row', 15, '1.0'),
  ('row-lotus-shrine', 'Lotus Shrine', 'row', 20, '1.0'),
  ('row-clover-creek', 'Clover Creek', 'row', 5, '1.0'),
  ('row-cloud-sword', 'Cloud Sword', 'row', 10, '1.0'),
  ('row-peony-bank', 'Peony Bank', 'row', 15, '1.0'),
  ('row-copper-cloud', 'Copper Cloud', 'row', 20, '1.0'),
  ('row-bamboo-wind', 'Bamboo Wind', 'row', 5, '1.0'),
  ('row-evening-ferry', 'Evening Ferry', 'row', 10, '1.0'),
  ('row-petal-rain', 'Petal Rain', 'row', 15, '1.0'),
  ('row-lantern-lane', 'Lantern Lane', 'row', 20, '1.0'),
  ('plate-lotus-inlay', 'Lotus Inlay', 'plate', 5, '1.0'),
  ('plate-drifting-plum', 'Drifting Plum', 'plate', 10, '1.0'),
  ('plate-moon-pearl', 'Moon Pearl', 'plate', 15, '1.0'),
  ('plate-snow-crane', 'Snow Crane', 'plate', 20, '1.0'),
  ('plate-tea-leaf', 'Tea Leaf', 'plate', 5, '1.0'),
  ('plate-golden-pavilion', 'Golden Pavilion', 'plate', 10, '1.0'),
  ('plate-amethyst-bloom', 'Amethyst Bloom', 'plate', 15, '1.0'),
  ('plate-sunset-bell', 'Sunset Bell', 'plate', 20, '1.0'),
  ('plate-the-first-snow', 'The First Snow', 'plate', 5, '1.0'),
  ('plate-ripple-stone', 'Ripple Stone', 'plate', 10, '1.0'),
  ('plate-mochi-pair', 'Mochi Pair', 'plate', 15, '1.0'),
  ('plate-swordsmans-seal', 'Swordsman’s Seal', 'plate', 20, '1.0'),
  ('plate-wild-maple', 'Wild Maple', 'plate', 5, '1.0'),
  ('plate-bridge-of-mist', 'Bridge of Mist', 'plate', 10, '1.0'),
  ('plate-gilded-cloud', 'Gilded Cloud', 'plate', 15, '1.0'),
  ('plate-lotus-pearl', 'Lotus Pearl', 'plate', 20, '1.0'),
  ('plate-moonlit-harbor', 'Moonlit Harbor', 'plate', 5, '1.0'),
  ('plate-plum-tile', 'Plum Tile', 'plate', 10, '1.0'),
  ('plate-pine-lantern', 'Pine Lantern', 'plate', 15, '1.0'),
  ('plate-dark-jade-gate', 'Dark Jade Gate', 'plate', 20, '1.0'),
  ('plate-kite-festival', 'Kite Festival', 'plate', 5, '1.0'),
  ('plate-mochi-moon', 'Mochi Moon', 'plate', 10, '1.0'),
  ('plate-amber-sail', 'Amber Sail', 'plate', 15, '1.0'),
  ('plate-cloud-blossom', 'Cloud Blossom', 'plate', 20, '1.0'),
  ('plate-ginkgo-flight', 'Ginkgo Flight', 'plate', 5, '1.0'),
  ('plate-sea-glass', 'Sea Glass', 'plate', 10, '1.0'),
  ('plate-firefly-trail', 'Firefly Trail', 'plate', 15, '1.0'),
  ('plate-petal-lantern', 'Petal Lantern', 'plate', 20, '1.0'),
  ('plate-ninth-wave', 'Ninth Wave', 'plate', 5, '1.0'),
  ('plate-winter-rose', 'Winter Rose', 'plate', 10, '1.0'),
  ('plate-paper-fans', 'Paper Fans', 'plate', 15, '1.0'),
  ('plate-spring-water', 'Spring Water', 'plate', 20, '1.0'),
  ('color-jade', 'Jade Ink', 'color', 5, '1.0'),
  ('color-emerald', 'Emerald Ink', 'color', 10, '1.0'),
  ('color-bamboo', 'Bamboo Ink', 'color', 15, '1.0'),
  ('color-mint', 'Mint Ink', 'color', 20, '1.0'),
  ('color-pine', 'Pine Ink', 'color', 5, '1.0'),
  ('color-lotus-leaf', 'Lotus Leaf Ink', 'color', 10, '1.0'),
  ('color-lotus', 'Lotus Ink', 'color', 5, '1.0'),
  ('color-peony', 'Peony Ink', 'color', 10, '1.0'),
  ('color-rose', 'Rose Ink', 'color', 15, '1.0'),
  ('color-petal', 'Petal Ink', 'color', 20, '1.0'),
  ('color-peach', 'Peach Ink', 'color', 5, '1.0'),
  ('color-camellia', 'Camellia Ink', 'color', 10, '1.0'),
  ('color-amber', 'Amber Ink', 'color', 5, '1.0'),
  ('color-honey', 'Honey Ink', 'color', 10, '1.0'),
  ('color-lantern', 'Lantern Ink', 'color', 15, '1.0'),
  ('color-gold', 'Gold Ink', 'color', 20, '1.0'),
  ('color-tea', 'Tea Ink', 'color', 5, '1.0'),
  ('color-caramel', 'Caramel Ink', 'color', 10, '1.0'),
  ('color-plum', 'Plum Ink', 'color', 5, '1.0'),
  ('color-orchid', 'Orchid Ink', 'color', 10, '1.0'),
  ('color-lilac', 'Lilac Ink', 'color', 15, '1.0'),
  ('color-wisteria', 'Wisteria Ink', 'color', 20, '1.0'),
  ('color-iris', 'Iris Ink', 'color', 5, '1.0'),
  ('color-mulberry', 'Mulberry Ink', 'color', 10, '1.0'),
  ('color-sky', 'Sky Ink', 'color', 5, '1.0'),
  ('color-cobalt', 'Cobalt Ink', 'color', 10, '1.0'),
  ('color-cloud', 'Cloud Ink', 'color', 15, '1.0'),
  ('color-rain', 'Rain Ink', 'color', 20, '1.0'),
  ('color-glacier', 'Glacier Ink', 'color', 5, '1.0'),
  ('color-moonstone', 'Moonstone Ink', 'color', 10, '1.0'),
  ('color-coral', 'Coral Ink', 'color', 5, '1.0'),
  ('color-ginger', 'Ginger Ink', 'color', 10, '1.0'),
  ('color-apricot', 'Apricot Ink', 'color', 15, '1.0'),
  ('color-persimmon', 'Persimmon Ink', 'color', 20, '1.0'),
  ('color-sunrise', 'Sunrise Ink', 'color', 5, '1.0'),
  ('color-cinnamon', 'Cinnamon Ink', 'color', 10, '1.0'),
  ('color-aqua', 'Aqua Ink', 'color', 5, '1.0'),
  ('color-koi', 'Koi Ink', 'color', 10, '1.0'),
  ('color-lagoon', 'Lagoon Ink', 'color', 15, '1.0'),
  ('color-sea-glass', 'Sea Glass Ink', 'color', 20, '1.0'),
  ('color-willow', 'Willow Ink', 'color', 5, '1.0'),
  ('color-river', 'River Ink', 'color', 10, '1.0'),
  ('color-cherry', 'Cherry Ink', 'color', 5, '1.0'),
  ('color-garnet', 'Garnet Ink', 'color', 10, '1.0'),
  ('color-cinnabar', 'Cinnabar Ink', 'color', 15, '1.0'),
  ('color-pomegranate', 'Pomegranate Ink', 'color', 20, '1.0'),
  ('color-ruby', 'Ruby Ink', 'color', 5, '1.0'),
  ('color-maple', 'Maple Ink', 'color', 10, '1.0'),
  ('color-ink', 'Ink Ink', 'color', 5, '1.0'),
  ('color-silver', 'Silver Ink', 'color', 10, '1.0'),
  ('color-slate', 'Slate Ink', 'color', 15, '1.0'),
  ('color-pearl', 'Pearl Ink', 'color', 20, '1.0'),
  ('color-mist', 'Mist Ink', 'color', 5, '1.0'),
  ('font-alegreya', 'Alegreya', 'font', 5, '1.0'),
  ('font-baskervville', 'Baskervville', 'font', 10, '1.0'),
  ('font-bodonimoda', 'Bodoni Moda', 'font', 15, '1.0'),
  ('font-cinzel', 'Cinzel', 'font', 20, '1.0'),
  ('font-cormorantgaramond', 'Cormorant Garamond', 'font', 5, '1.0'),
  ('font-crimsonpro', 'Crimson Pro', 'font', 10, '1.0'),
  ('font-eczar', 'Eczar', 'font', 15, '1.0'),
  ('font-fraunces', 'Fraunces', 'font', 20, '1.0'),
  ('font-gelasio', 'Gelasio', 'font', 5, '1.0'),
  ('font-gloock', 'Gloock', 'font', 10, '1.0'),
  ('font-grenze', 'Grenze', 'font', 15, '1.0'),
  ('font-hedviglettersserif', 'Hedvig Letters Serif', 'font', 20, '1.0'),
  ('font-inknutantiqua', 'Inknut Antiqua', 'font', 5, '1.0'),
  ('font-instrumentserif', 'Instrument Serif', 'font', 10, '1.0'),
  ('font-librecaslondisplay', 'Libre Caslon Display', 'font', 15, '1.0'),
  ('font-literata', 'Literata', 'font', 20, '1.0'),
  ('font-newsreader', 'Newsreader', 'font', 5, '1.0'),
  ('font-petrona', 'Petrona', 'font', 10, '1.0'),
  ('font-radley', 'Radley', 'font', 15, '1.0'),
  ('font-rokkitt', 'Rokkitt', 'font', 20, '1.0'),
  ('font-sourceserif4', 'Source Serif 4', 'font', 5, '1.0'),
  ('font-spectral', 'Spectral', 'font', 10, '1.0'),
  ('font-unna', 'Unna', 'font', 15, '1.0'),
  ('font-vollkorn', 'Vollkorn', 'font', 20, '1.0'),
  ('font-zillaslab', 'Zilla Slab', 'font', 5, '1.0'),
  ('font-albertsans', 'Albert Sans', 'font', 10, '1.0'),
  ('font-barlow', 'Barlow', 'font', 15, '1.0'),
  ('font-cabin', 'Cabin', 'font', 20, '1.0'),
  ('font-dmsans', 'DM Sans', 'font', 5, '1.0'),
  ('font-dosis', 'Dosis', 'font', 10, '1.0'),
  ('font-fahkwang', 'Fahkwang', 'font', 15, '1.0'),
  ('font-figtree', 'Figtree', 'font', 20, '1.0'),
  ('font-finlandica', 'Finlandica', 'font', 5, '1.0'),
  ('font-geist', 'Geist', 'font', 10, '1.0'),
  ('font-hankengrotesk', 'Hanken Grotesk', 'font', 15, '1.0'),
  ('font-inclusivesans', 'Inclusive Sans', 'font', 20, '1.0'),
  ('font-instrumentsans', 'Instrument Sans', 'font', 5, '1.0'),
  ('font-jost', 'Jost', 'font', 10, '1.0'),
  ('font-karla', 'Karla', 'font', 15, '1.0'),
  ('font-manrope', 'Manrope', 'font', 20, '1.0'),
  ('font-mulish', 'Mulish', 'font', 5, '1.0'),
  ('font-nunito', 'Nunito', 'font', 10, '1.0'),
  ('font-outfit', 'Outfit', 'font', 15, '1.0'),
  ('font-poppins', 'Poppins', 'font', 20, '1.0'),
  ('font-plusjakartasans', 'Plus Jakarta Sans', 'font', 5, '1.0'),
  ('font-redhatdisplay', 'Red Hat Display', 'font', 10, '1.0'),
  ('font-rubik', 'Rubik', 'font', 15, '1.0'),
  ('font-spacegrotesk', 'Space Grotesk', 'font', 20, '1.0'),
  ('font-urbanist', 'Urbanist', 'font', 5, '1.0'),
  ('font-worksans', 'Work Sans', 'font', 10, '1.0'),
  ('font-adventpro', 'Advent Pro', 'font', 15, '1.0'),
  ('font-archivoblack', 'Archivo Black', 'font', 20, '1.0'),
  ('font-baloo2', 'Baloo 2', 'font', 5, '1.0'),
  ('font-barlowcondensed', 'Barlow Condensed', 'font', 10, '1.0'),
  ('font-bigshoulders', 'Big Shoulders', 'font', 15, '1.0'),
  ('font-bricolagegrotesque', 'Bricolage Grotesque', 'font', 20, '1.0'),
  ('font-chakrapetch', 'Chakra Petch', 'font', 5, '1.0'),
  ('font-charmonman', 'Charmonman', 'font', 10, '1.0'),
  ('font-chivomono', 'Chivo Mono', 'font', 15, '1.0'),
  ('font-chonburi', 'Chonburi', 'font', 20, '1.0'),
  ('font-delagothicone', 'Dela Gothic One', 'font', 5, '1.0'),
  ('font-dmmono', 'DM Mono', 'font', 10, '1.0'),
  ('font-dynapuff', 'DynaPuff', 'font', 15, '1.0'),
  ('font-exo2', 'Exo 2', 'font', 20, '1.0'),
  ('font-gloriahallelujah', 'Gloria Hallelujah', 'font', 5, '1.0'),
  ('font-grenzegotisch', 'Grenze Gotisch', 'font', 10, '1.0'),
  ('font-kalam', 'Kalam', 'font', 15, '1.0'),
  ('font-labelleaurore', 'La Belle Aurore', 'font', 20, '1.0'),
  ('font-mali', 'Mali', 'font', 5, '1.0'),
  ('font-patrickhand', 'Patrick Hand', 'font', 10, '1.0'),
  ('font-poiretone', 'Poiret One', 'font', 15, '1.0'),
  ('font-shrikhand', 'Shrikhand', 'font', 20, '1.0'),
  ('font-syne', 'Syne', 'font', 5, '1.0'),
  ('font-yomogi', 'Yomogi', 'font', 10, '1.0'),
  ('font-pacifico', 'Pacifico', 'font', 15, '1.0'),
  ('effect-lotus-outline', 'Lotus Outline', 'effect', 5, '1.0'),
  ('effect-lotus-glow', 'Lotus Glow', 'effect', 10, '1.0'),
  ('effect-lotus-drift', 'Lotus Drift', 'effect', 15, '1.0'),
  ('effect-jade-outline', 'Jade Outline', 'effect', 10, '1.0'),
  ('effect-jade-glow', 'Jade Glow', 'effect', 15, '1.0'),
  ('effect-jade-drift', 'Jade Drift', 'effect', 20, '1.0'),
  ('effect-crescent-outline', 'Crescent Outline', 'effect', 15, '1.0'),
  ('effect-crescent-glow', 'Crescent Glow', 'effect', 20, '1.0'),
  ('effect-crescent-drift', 'Crescent Drift', 'effect', 5, '1.0'),
  ('effect-cloud-outline', 'Cloud Outline', 'effect', 20, '1.0'),
  ('effect-cloud-glow', 'Cloud Glow', 'effect', 5, '1.0'),
  ('effect-cloud-drift', 'Cloud Drift', 'effect', 10, '1.0'),
  ('effect-rain-outline', 'Rain Outline', 'effect', 5, '1.0'),
  ('effect-rain-glow', 'Rain Glow', 'effect', 10, '1.0'),
  ('effect-rain-drift', 'Rain Drift', 'effect', 15, '1.0'),
  ('effect-sword-outline', 'Sword Outline', 'effect', 10, '1.0'),
  ('effect-sword-glow', 'Sword Glow', 'effect', 15, '1.0'),
  ('effect-sword-drift', 'Sword Drift', 'effect', 20, '1.0'),
  ('effect-crane-outline', 'Crane Outline', 'effect', 15, '1.0'),
  ('effect-crane-glow', 'Crane Glow', 'effect', 20, '1.0'),
  ('effect-crane-drift', 'Crane Drift', 'effect', 5, '1.0'),
  ('effect-temple-outline', 'Temple Outline', 'effect', 20, '1.0'),
  ('effect-temple-glow', 'Temple Glow', 'effect', 5, '1.0'),
  ('effect-temple-drift', 'Temple Drift', 'effect', 10, '1.0'),
  ('effect-lantern-outline', 'Lantern Outline', 'effect', 5, '1.0'),
  ('effect-lantern-glow', 'Lantern Glow', 'effect', 10, '1.0'),
  ('effect-lantern-drift', 'Lantern Drift', 'effect', 15, '1.0'),
  ('effect-plum-outline', 'Plum Outline', 'effect', 10, '1.0'),
  ('effect-plum-glow', 'Plum Glow', 'effect', 15, '1.0'),
  ('effect-plum-drift', 'Plum Drift', 'effect', 20, '1.0'),
  ('effect-ember-outline', 'Ember Outline', 'effect', 15, '1.0'),
  ('effect-ember-glow', 'Ember Glow', 'effect', 20, '1.0'),
  ('effect-ember-drift', 'Ember Drift', 'effect', 5, '1.0'),
  ('effect-phoenix-outline', 'Phoenix Outline', 'effect', 20, '1.0'),
  ('effect-phoenix-glow', 'Phoenix Glow', 'effect', 5, '1.0'),
  ('effect-phoenix-drift', 'Phoenix Drift', 'effect', 10, '1.0'),
  ('effect-koi-outline', 'Koi Outline', 'effect', 5, '1.0'),
  ('effect-koi-glow', 'Koi Glow', 'effect', 10, '1.0'),
  ('effect-koi-drift', 'Koi Drift', 'effect', 15, '1.0'),
  ('effect-bamboo-outline', 'Bamboo Outline', 'effect', 10, '1.0'),
  ('effect-bamboo-glow', 'Bamboo Glow', 'effect', 15, '1.0'),
  ('effect-bamboo-drift', 'Bamboo Drift', 'effect', 20, '1.0'),
  ('effect-tea-outline', 'Tea Outline', 'effect', 15, '1.0'),
  ('effect-tea-glow', 'Tea Glow', 'effect', 20, '1.0'),
  ('effect-tea-drift', 'Tea Drift', 'effect', 5, '1.0'),
  ('effect-frost-outline', 'Frost Outline', 'effect', 20, '1.0'),
  ('effect-frost-glow', 'Frost Glow', 'effect', 5, '1.0'),
  ('effect-frost-drift', 'Frost Drift', 'effect', 10, '1.0'),
  ('effect-rice-outline', 'Rice Outline', 'effect', 5, '1.0'),
  ('effect-rice-glow', 'Rice Glow', 'effect', 10, '1.0'),
  ('effect-rice-drift', 'Rice Drift', 'effect', 15, '1.0'),
  ('effect-silk-outline', 'Silk Outline', 'effect', 10, '1.0'),
  ('effect-silk-glow', 'Silk Glow', 'effect', 15, '1.0'),
  ('effect-silk-drift', 'Silk Drift', 'effect', 20, '1.0'),
  ('effect-seal-outline', 'Seal Outline', 'effect', 15, '1.0'),
  ('effect-seal-glow', 'Seal Glow', 'effect', 20, '1.0'),
  ('effect-seal-drift', 'Seal Drift', 'effect', 5, '1.0'),
  ('effect-comet-outline', 'Comet Outline', 'effect', 20, '1.0'),
  ('effect-comet-glow', 'Comet Glow', 'effect', 5, '1.0'),
  ('effect-comet-drift', 'Comet Drift', 'effect', 10, '1.0'),
  ('effect-fan-outline', 'Fan Outline', 'effect', 5, '1.0'),
  ('effect-fan-glow', 'Fan Glow', 'effect', 10, '1.0'),
  ('effect-fan-drift', 'Fan Drift', 'effect', 15, '1.0'),
  ('effect-pearl-outline', 'Pearl Outline', 'effect', 10, '1.0'),
  ('effect-pearl-glow', 'Pearl Glow', 'effect', 15, '1.0'),
  ('effect-pearl-drift', 'Pearl Drift', 'effect', 20, '1.0'),
  ('effect-star-outline', 'Star Outline', 'effect', 15, '1.0'),
  ('effect-star-glow', 'Star Glow', 'effect', 20, '1.0'),
  ('effect-star-drift', 'Star Drift', 'effect', 5, '1.0');

create table private.mochi_cakes_bundles (
  bundle_id text primary key check (bundle_id like 'set-%'),
  name text not null
);
create table private.mochi_cakes_bundle_items (
  bundle_id text not null references private.mochi_cakes_bundles(bundle_id),
  reward_id text not null references private.mochi_cakes_offers(reward_id),
  position integer not null check (position between 1 and 7),
  primary key (bundle_id, reward_id),
  unique (bundle_id, position)
);
alter table private.mochi_cakes_bundles enable row level security;
alter table private.mochi_cakes_bundle_items enable row level security;
revoke all on table private.mochi_cakes_bundles, private.mochi_cakes_bundle_items
  from public, anon, authenticated, service_role;

with catalogue(bundle_id, name, items) as (
  values
  ('set-spring-lotus', 'Spring Lotus', array['banner-lotus-of-the-night', 'row-lotus-shrine', 'plate-lotus-inlay', 'lotus-hello', 'color-lotus', 'font-alegreya', 'effect-lotus-outline']),
  ('set-spring-jade', 'Spring Jade', array['jade-crossing', 'row-jade-watch', 'plate-dark-jade-gate', 'jade-fan', 'color-jade', 'font-baskervville', 'effect-jade-outline']),
  ('set-spring-peach', 'Spring Peach', array['banner-peach-blossom-trail', 'row-petal-rain', 'plate-winter-rose', 'peach-blush', 'color-lotus', 'font-bodonimoda', 'effect-plum-outline']),
  ('set-spring-bamboo', 'Spring Bamboo', array['banner-bamboo-moonrise', 'row-bamboo-sprout', 'plate-pine-lantern', 'bamboo-bow', 'color-jade', 'font-cinzel', 'effect-bamboo-outline']),
  ('set-spring-lantern', 'Spring Lantern', array['lantern-quay', 'row-rising-lantern', 'plate-pine-lantern', 'lantern-guide', 'color-amber', 'font-cormorantgaramond', 'effect-lantern-outline']),
  ('set-spring-plum', 'Spring Plum', array['plum-ridge', 'row-sakura-drift', 'plate-drifting-plum', 'plum-wink', 'color-plum', 'font-crimsonpro', 'effect-plum-outline']),
  ('set-spring-cloud', 'Spring Cloud', array['banner-cloudfall-gorge', 'row-cloud-sword', 'plate-gilded-cloud', 'cloud-hop', 'color-sky', 'font-eczar', 'effect-cloud-outline']),
  ('set-spring-koi', 'Spring Koi', array['banner-river-of-gold', 'row-moon-river', 'plate-ninth-wave', 'koi-kiss', 'color-aqua', 'font-fraunces', 'effect-koi-outline']),
  ('set-spring-crane', 'Spring Crane', array['banner-crane-passage', 'row-heron-flight', 'plate-snow-crane', 'crane-post', 'color-ink', 'font-gelasio', 'effect-crane-outline']),
  ('set-spring-tea', 'Spring Tea', array['tea-terrace', 'row-morning-brew', 'plate-tea-leaf', 'tea-toast', 'color-amber', 'font-gloock', 'effect-tea-outline']),
  ('set-spring-moon', 'Spring Moon', array['lilac-moonfall', 'row-moon-river', 'plate-moon-pearl', 'moon-nap', 'color-plum', 'font-grenze', 'effect-crescent-outline']),
  ('set-spring-silk', 'Spring Silk', array['banner-silk-road-skies', 'row-indigo-sail', 'plate-kite-festival', 'ribbon-dance', 'color-coral', 'font-hedviglettersserif', 'effect-silk-outline']),
  ('set-spring-crescent', 'Spring Crescent', array['crescent-watch', 'row-passing-comet', 'plate-moon-pearl', 'star-catcher', 'color-sky', 'font-inknutantiqua', 'effect-star-outline']),
  ('set-summer-lotus', 'Summer Lotus', array['banner-the-lotus-gate', 'row-lotus-shrine', 'plate-lotus-pearl', 'lotus-splash', 'color-peony', 'font-instrumentserif', 'effect-lotus-glow']),
  ('set-summer-jade', 'Summer Jade', array['banner-jade-sentinel', 'row-jade-watch', 'plate-dark-jade-gate', 'jade-compass', 'color-emerald', 'font-librecaslondisplay', 'effect-jade-glow']),
  ('set-summer-peach', 'Summer Peach', array['banner-peach-blossom-trail', 'row-petal-rain', 'plate-winter-rose', 'peach-parasol', 'color-peony', 'font-literata', 'effect-plum-glow']),
  ('set-summer-bamboo', 'Summer Bamboo', array['banner-bamboo-crossing', 'row-bamboo-wind', 'plate-pine-lantern', 'bamboo-beat', 'color-emerald', 'font-newsreader', 'effect-bamboo-glow']),
  ('set-summer-lantern', 'Summer Lantern', array['banner-temple-of-lanterns', 'row-lantern-lane', 'plate-petal-lantern', 'lantern-wish', 'color-honey', 'font-petrona', 'effect-lantern-glow']),
  ('set-summer-plum', 'Summer Plum', array['banner-plum-blossom-ferry', 'row-sakura-drift', 'plate-plum-tile', 'plum-courier', 'color-orchid', 'font-radley', 'effect-plum-glow']),
  ('set-summer-cloud', 'Summer Cloud', array['banner-cloudfall-gorge', 'row-copper-cloud', 'plate-cloud-blossom', 'cloud-rider', 'color-cobalt', 'font-rokkitt', 'effect-cloud-glow']),
  ('set-summer-koi', 'Summer Koi', array['banner-river-of-gold', 'row-moon-river', 'plate-ninth-wave', 'koi-kiss', 'color-koi', 'font-sourceserif4', 'effect-koi-glow']),
  ('set-summer-crane', 'Summer Crane', array['banner-crane-passage', 'row-heron-flight', 'plate-snow-crane', 'crane-post', 'color-silver', 'font-spectral', 'effect-crane-glow']),
  ('set-summer-tea', 'Summer Tea', array['banner-tea-at-the-moon-gate', 'row-morning-brew', 'plate-tea-leaf', 'tea-toast', 'color-honey', 'font-unna', 'effect-tea-glow']),
  ('set-summer-moon', 'Summer Moon', array['banner-tea-at-the-moon-gate', 'row-moon-river', 'plate-moonlit-harbor', 'mooncake-share', 'color-orchid', 'font-vollkorn', 'effect-crescent-glow']),
  ('set-summer-silk', 'Summer Silk', array['banner-silk-road-skies', 'row-indigo-sail', 'plate-kite-festival', 'ribbon-dance', 'color-ginger', 'font-zillaslab', 'effect-silk-glow']),
  ('set-summer-crescent', 'Summer Crescent', array['crescent-watch', 'row-passing-comet', 'plate-lotus-pearl', 'star-catcher', 'color-cobalt', 'font-albertsans', 'effect-star-glow']),
  ('set-autumn-lotus', 'Autumn Lotus', array['banner-lotus-of-the-night', 'row-lotus-shrine', 'plate-lotus-inlay', 'lotus-hello', 'color-rose', 'font-barlow', 'effect-lotus-drift']),
  ('set-autumn-jade', 'Autumn Jade', array['jade-crossing', 'row-jade-watch', 'plate-dark-jade-gate', 'jade-fan', 'color-bamboo', 'font-cabin', 'effect-jade-drift']),
  ('set-autumn-peach', 'Autumn Peach', array['banner-peach-blossom-trail', 'row-petal-rain', 'plate-winter-rose', 'peach-blush', 'color-rose', 'font-dmsans', 'effect-plum-drift']),
  ('set-autumn-bamboo', 'Autumn Bamboo', array['banner-bamboo-moonrise', 'row-bamboo-sprout', 'plate-pine-lantern', 'bamboo-bow', 'color-bamboo', 'font-dosis', 'effect-bamboo-drift']),
  ('set-autumn-lantern', 'Autumn Lantern', array['banner-lanterns-at-sea', 'row-rising-lantern', 'plate-pine-lantern', 'lantern-guide', 'color-lantern', 'font-fahkwang', 'effect-lantern-drift']),
  ('set-autumn-plum', 'Autumn Plum', array['plum-ridge', 'row-sakura-drift', 'plate-drifting-plum', 'plum-crown', 'color-lilac', 'font-figtree', 'effect-plum-drift']),
  ('set-autumn-cloud', 'Autumn Cloud', array['banner-cloudfall-gorge', 'row-cloud-sword', 'plate-gilded-cloud', 'cloud-hop', 'color-cloud', 'font-finlandica', 'effect-cloud-drift']),
  ('set-autumn-koi', 'Autumn Koi', array['banner-river-of-gold', 'row-moon-river', 'plate-ninth-wave', 'koi-kiss', 'color-lagoon', 'font-geist', 'effect-koi-drift']),
  ('set-autumn-crane', 'Autumn Crane', array['banner-crane-passage', 'row-heron-flight', 'plate-snow-crane', 'crane-post', 'color-slate', 'font-hankengrotesk', 'effect-crane-drift']),
  ('set-autumn-tea', 'Autumn Tea', array['banner-tea-house-sunset', 'row-morning-brew', 'plate-tea-leaf', 'tea-toast', 'color-lantern', 'font-inclusivesans', 'effect-tea-drift']),
  ('set-autumn-moon', 'Autumn Moon', array['banner-bamboo-moonrise', 'row-moon-river', 'plate-mochi-moon', 'moon-nap', 'color-lilac', 'font-instrumentsans', 'effect-crescent-drift']),
  ('set-autumn-silk', 'Autumn Silk', array['banner-silk-road-skies', 'row-indigo-sail', 'plate-kite-festival', 'ribbon-dance', 'color-apricot', 'font-jost', 'effect-silk-drift']),
  ('set-autumn-crescent', 'Autumn Crescent', array['crescent-watch', 'row-passing-comet', 'plate-moon-pearl', 'star-catcher', 'color-cloud', 'font-karla', 'effect-star-drift']),
  ('set-winter-lotus', 'Winter Lotus', array['banner-the-lotus-gate', 'row-lotus-shrine', 'plate-lotus-pearl', 'lotus-splash', 'color-petal', 'font-manrope', 'effect-lotus-outline']),
  ('set-winter-jade', 'Winter Jade', array['banner-jade-sentinel', 'row-jade-watch', 'plate-dark-jade-gate', 'jade-compass', 'color-mint', 'font-mulish', 'effect-jade-outline']),
  ('set-winter-peach', 'Winter Peach', array['banner-peach-blossom-trail', 'row-petal-rain', 'plate-winter-rose', 'peach-parasol', 'color-petal', 'font-nunito', 'effect-plum-outline']),
  ('set-winter-bamboo', 'Winter Bamboo', array['banner-bamboo-crossing', 'row-bamboo-wind', 'plate-pine-lantern', 'bamboo-beat', 'color-mint', 'font-outfit', 'effect-bamboo-outline']),
  ('set-winter-lantern', 'Winter Lantern', array['lantern-quay', 'row-lantern-lane', 'plate-petal-lantern', 'lantern-wish', 'color-gold', 'font-poppins', 'effect-lantern-outline']),
  ('set-winter-plum', 'Winter Plum', array['banner-plum-blossom-ferry', 'row-sakura-drift', 'plate-plum-tile', 'plum-wink', 'color-wisteria', 'font-plusjakartasans', 'effect-plum-outline']),
  ('set-winter-cloud', 'Winter Cloud', array['banner-cloudfall-gorge', 'row-copper-cloud', 'plate-cloud-blossom', 'cloud-rider', 'color-rain', 'font-redhatdisplay', 'effect-cloud-outline']),
  ('set-winter-koi', 'Winter Koi', array['banner-river-of-gold', 'row-moon-river', 'plate-ninth-wave', 'koi-kiss', 'color-sea-glass', 'font-rubik', 'effect-koi-outline']),
  ('set-winter-crane', 'Winter Crane', array['banner-crane-passage', 'row-heron-flight', 'plate-snow-crane', 'crane-post', 'color-pearl', 'font-spacegrotesk', 'effect-crane-outline']),
  ('set-winter-tea', 'Winter Tea', array['tea-terrace', 'row-morning-brew', 'plate-tea-leaf', 'tea-toast', 'color-gold', 'font-urbanist', 'effect-tea-outline']),
  ('set-winter-moon', 'Winter Moon', array['lilac-moonfall', 'row-moon-river', 'plate-moon-pearl', 'mooncake-share', 'color-wisteria', 'font-worksans', 'effect-crescent-outline']),
  ('set-winter-silk', 'Winter Silk', array['banner-silk-road-skies', 'row-indigo-sail', 'plate-kite-festival', 'ribbon-dance', 'color-persimmon', 'font-adventpro', 'effect-silk-outline']),
  ('set-winter-crescent', 'Winter Crescent', array['crescent-watch', 'row-passing-comet', 'plate-lotus-pearl', 'star-catcher', 'color-rain', 'font-archivoblack', 'effect-star-outline'])
), bundles as (
  insert into private.mochi_cakes_bundles (bundle_id, name)
  select bundle_id, name from catalogue returning bundle_id
)
insert into private.mochi_cakes_bundle_items (bundle_id, reward_id, position)
select b.bundle_id, item.reward_id, item.position
from bundles b join catalogue c using (bundle_id)
cross join lateral unnest(c.items) with ordinality as item(reward_id, position);

-- One request can grant several different items. A repeated item or credit
-- cannot create a second entry, even if a caller changes the request ID.
alter table private.mochi_cakes_ledger drop constraint mochi_cakes_ledger_user_id_request_id_key;
alter table private.mochi_cakes_ledger add constraint mochi_cakes_request_item_key
  unique nulls not distinct (user_id, request_id, reward_id);

-- Keep the ownership and catalogue foreign keys for all three sticker positions.
alter table private.mochi_cakes_equipment
  drop constraint mochi_cakes_equipment_reward_id_slot_fkey,
  add column catalogue_slot text generated always as (
    case when slot in ('sticker-2', 'sticker-3') then 'sticker' else slot end
  ) stored,
  add constraint mochi_cakes_equipment_offer foreign key (reward_id, catalogue_slot)
    references private.mochi_cakes_offers(reward_id, slot),
  add constraint mochi_cakes_equipment_unique_item unique (user_id, reward_id),
  add constraint mochi_cakes_full_sticker_set check (reward_id <> 'lotus-hello' or slot = 'sticker');

create or replace function public.mochi_cakes_v1(
  p_user_id uuid,
  p_operation text,
  p_request_id uuid default null,
  p_reward_id text default null,
  p_slot text default null,
  p_enabled boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile public.member_profiles%rowtype;
  offer private.mochi_cakes_offers%rowtype;
  prior private.mochi_cakes_requests%rowtype;
  payload jsonb;
  outcome text := 'ok';
  balance bigint;
  missing_ids text[];
  charge bigint;
  checked_at timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role authorization is required.' using errcode = '42501';
  end if;

  if p_user_id is null or p_operation is null or p_operation not in ('read', 'redeem', 'equip', 'consent')
    or (p_operation = 'read') <> (p_request_id is null)
    or (p_request_id is not null and p_request_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
    or (p_operation = 'consent') <> (p_enabled is not null)
    or (p_operation = 'equip') <> (p_slot is not null)
    or (p_operation in ('read', 'consent') and p_reward_id is not null)
    or (p_operation = 'redeem' and p_reward_id is null)
    or (p_slot is not null and p_slot not in ('badge', 'sticker', 'frame', 'banner', 'nameplate',
      'row', 'plate', 'color', 'font', 'effect', 'sticker-2', 'sticker-3'))
  then
    return jsonb_build_object('status', 'invalid');
  end if;

  if p_reward_id is not null then
    select * into offer from private.mochi_cakes_offers where reward_id = p_reward_id;
    if not found then
      if p_operation <> 'redeem' or not exists (
        select 1 from private.mochi_cakes_bundles where bundle_id = p_reward_id
      ) then
        return jsonb_build_object('status', 'invalid');
      end if;
    elsif p_operation = 'equip' and (
      offer.slot <> case when p_slot in ('sticker-2', 'sticker-3') then 'sticker' else p_slot end
      or (p_reward_id = 'lotus-hello' and p_slot <> 'sticker')
    ) then
      return jsonb_build_object('status', 'invalid');
    end if;
  end if;

  -- Serialize decisions for this member, including rechecks after waiting.
  select * into profile from public.member_profiles where id = p_user_id for update;
  if not found or profile.member_status is distinct from 'active' then
    return jsonb_build_object('status', 'session-required');
  end if;
  checked_at := clock_timestamp();
  if not exists (
    select 1 from public.member_verifications
    where user_id = p_user_id and gallery_access_status = 'approved'
      and gallery_access_verified_at <= checked_at
      and (gallery_access_expires_at is null or gallery_access_expires_at >= checked_at)
  ) and (
    profile.has_required_discord_roles is true
    and profile.discord_verified_at between checked_at - interval '168 hours' and checked_at
    and exists (
      select 1 from public.member_auth_identities
      where user_id = p_user_id and provider = 'discord' and active
      group by user_id
      having count(*) = 1 and min(provider_subject) = profile.discord_user_id
    )
  ) is not true then
    return jsonb_build_object('status', 'session-required');
  end if;

  select coalesce(sum(delta), 0) into balance
  from private.mochi_cakes_ledger where user_id = p_user_id;
  if balance not between 0 and 9007199254740991 then
    raise exception 'Invalid wallet balance.' using errcode = '22003';
  end if;

  if p_operation <> 'read' then
    payload := jsonb_build_array(p_operation, p_reward_id, p_slot, p_enabled);
    select * into prior from private.mochi_cakes_requests
    where user_id = p_user_id and request_id = p_request_id;

    if found then
      if prior.payload <> payload then
        return jsonb_build_object('status', 'conflict');
      end if;
      outcome := prior.status;
    else
      if p_operation = 'redeem' then
        -- Resolve only server-owned catalogue rows, under the owner lock.
        -- The debit and entitlement are the same row, including free items.
        select array_agg(item.reward_id order by item.reward_id), coalesce(sum(item.cost), 0)
          into missing_ids, charge
        from private.mochi_cakes_offers item
        where (item.reward_id = p_reward_id or exists (
          select 1 from private.mochi_cakes_bundle_items part
          where part.bundle_id = p_reward_id and part.reward_id = item.reward_id
        )) and not exists (
          select 1 from private.mochi_cakes_ledger owned
          where owned.user_id = p_user_id and owned.reward_id = item.reward_id
        );
        if charge > balance then
          outcome := 'insufficient';
        elsif missing_ids is not null then
          insert into private.mochi_cakes_ledger (user_id, request_id, delta, reward_id, version)
          select p_user_id, p_request_id, -item.cost, item.reward_id, item.version
          from private.mochi_cakes_offers item
          where item.reward_id = any(missing_ids)
          order by item.reward_id;
          balance := balance - charge;
        end if;
      elsif p_operation = 'equip' then
        if p_reward_id is null then
          delete from private.mochi_cakes_equipment where user_id = p_user_id and slot = p_slot;
        elsif not exists (select 1 from private.mochi_cakes_ledger
          where user_id = p_user_id and reward_id = p_reward_id) then
          outcome := 'not-owned';
        else
          if p_reward_id = 'lotus-hello' then
            delete from private.mochi_cakes_equipment
            where user_id = p_user_id and catalogue_slot = 'sticker';
          elsif offer.slot = 'sticker' then
            delete from private.mochi_cakes_equipment
            where user_id = p_user_id and reward_id in ('lotus-hello', p_reward_id);
          end if;
          insert into private.mochi_cakes_equipment (user_id, slot, reward_id)
          values (p_user_id, p_slot, p_reward_id)
          on conflict (user_id, slot) do update set reward_id = excluded.reward_id;
        end if;
      else
        insert into private.mochi_cakes_consent (user_id, enabled) values (p_user_id, p_enabled)
        on conflict (user_id) do update set enabled = excluded.enabled, recorded_at = clock_timestamp();
      end if;
      insert into private.mochi_cakes_requests (user_id, request_id, payload, status)
      values (p_user_id, p_request_id, payload, outcome);
    end if;
  end if;

  if outcome <> 'ok' then
    return jsonb_build_object('status', outcome);
  end if;

  return jsonb_build_object('status', 'ok', 'account', jsonb_build_object(
    'balance', balance,
    'owned', coalesce((select jsonb_agg(reward_id order by id)
      from private.mochi_cakes_ledger where user_id = p_user_id and reward_id is not null), '[]'::jsonb),
    'equipped', coalesce((select jsonb_object_agg(slot, reward_id)
      from private.mochi_cakes_equipment where user_id = p_user_id), '{}'::jsonb),
    'publicDisplay', coalesce((select enabled from private.mochi_cakes_consent where user_id = p_user_id), false),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object(
      'id', entry.id, 'cakes', entry.delta, 'time', entry.recorded_at, 'rewardId', entry.reward_id,
      'label', coalesce('Redeemed ' || item.name, 'Earned Mochi Cakes')
    ) order by entry.id desc)
      from (select id, delta, recorded_at, reward_id from private.mochi_cakes_ledger
        where user_id = p_user_id order by id desc limit 50) as entry
      left join private.mochi_cakes_offers as item on item.reward_id = entry.reward_id), '[]'::jsonb)
  ));
end;
$$;

revoke all on function public.mochi_cakes_v1(uuid, text, uuid, text, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.mochi_cakes_v1(uuid, text, uuid, text, text, boolean) to service_role;
