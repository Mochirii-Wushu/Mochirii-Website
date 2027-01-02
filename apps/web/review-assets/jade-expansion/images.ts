import type { StaticImageData } from "next/image";

// These responsive variants never use blur placeholders. Import only their URLs.
export const images: Record<string, [StaticImageData, StaticImageData, StaticImageData]> = {
  "plum-courier": [
    { src: new URL("./webp/plum-courier-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/plum-courier-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/plum-courier-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "bamboo-beat": [
    { src: new URL("./webp/bamboo-beat-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/bamboo-beat-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/bamboo-beat-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "koi-kiss": [
    { src: new URL("./webp/koi-kiss-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/koi-kiss-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/koi-kiss-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "dumpling-stack": [
    { src: new URL("./webp/dumpling-stack-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/dumpling-stack-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/dumpling-stack-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "dew-drop": [
    { src: new URL("./webp/dew-drop-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/dew-drop-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/dew-drop-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "peach-parasol": [
    { src: new URL("./webp/peach-parasol-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/peach-parasol-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/peach-parasol-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "jade-compass": [
    { src: new URL("./webp/jade-compass-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/jade-compass-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/jade-compass-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "star-catcher": [
    { src: new URL("./webp/star-catcher-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/star-catcher-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/star-catcher-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "fortune-knot": [
    { src: new URL("./webp/fortune-knot-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/fortune-knot-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/fortune-knot-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "reed-flute": [
    { src: new URL("./webp/reed-flute-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/reed-flute-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/reed-flute-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "tiger-pounce": [
    { src: new URL("./webp/tiger-pounce-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/tiger-pounce-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/tiger-pounce-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "ribbon-dance": [
    { src: new URL("./webp/ribbon-dance-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/ribbon-dance-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/ribbon-dance-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "frost-bite": [
    { src: new URL("./webp/frost-bite-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/frost-bite-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/frost-bite-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "cloud-rider": [
    { src: new URL("./webp/cloud-rider-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/cloud-rider-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/cloud-rider-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "lantern-wish": [
    { src: new URL("./webp/lantern-wish-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/lantern-wish-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/lantern-wish-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "orchid-ink": [
    { src: new URL("./webp/orchid-ink-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/orchid-ink-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/orchid-ink-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "honey-pot": [
    { src: new URL("./webp/honey-pot-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/honey-pot-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/honey-pot-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "plum-crown": [
    { src: new URL("./webp/plum-crown-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/plum-crown-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/plum-crown-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "sword-salute": [
    { src: new URL("./webp/sword-salute-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/sword-salute-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/sword-salute-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "dragon-spark": [
    { src: new URL("./webp/dragon-spark-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/dragon-spark-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/dragon-spark-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "mooncake-share": [
    { src: new URL("./webp/mooncake-share-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/mooncake-share-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/mooncake-share-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "crane-post": [
    { src: new URL("./webp/crane-post-256.webp", import.meta.url).pathname, width: 256, height: 256 },
    { src: new URL("./webp/crane-post-512.webp", import.meta.url).pathname, width: 512, height: 512 },
    { src: new URL("./webp/crane-post-1024.webp", import.meta.url).pathname, width: 1024, height: 1024 },
  ],
  "banner-tea-at-the-moon-gate": [
    { src: new URL("./webp/banner-tea-at-the-moon-gate-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-tea-at-the-moon-gate-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-tea-at-the-moon-gate-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-crane-passage": [
    { src: new URL("./webp/banner-crane-passage-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-crane-passage-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-crane-passage-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-plum-blossom-ferry": [
    { src: new URL("./webp/banner-plum-blossom-ferry-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-plum-blossom-ferry-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-plum-blossom-ferry-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-temple-of-lanterns": [
    { src: new URL("./webp/banner-temple-of-lanterns-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-temple-of-lanterns-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-temple-of-lanterns-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-cloudfall-gorge": [
    { src: new URL("./webp/banner-cloudfall-gorge-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-cloudfall-gorge-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-cloudfall-gorge-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-lotus-of-the-night": [
    { src: new URL("./webp/banner-lotus-of-the-night-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-lotus-of-the-night-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-lotus-of-the-night-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-bamboo-moonrise": [
    { src: new URL("./webp/banner-bamboo-moonrise-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-bamboo-moonrise-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-bamboo-moonrise-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-mochi-at-dawn": [
    { src: new URL("./webp/banner-mochi-at-dawn-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-mochi-at-dawn-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-mochi-at-dawn-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-sword-of-daybreak": [
    { src: new URL("./webp/banner-sword-of-daybreak-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-sword-of-daybreak-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-sword-of-daybreak-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-song-of-the-springs": [
    { src: new URL("./webp/banner-song-of-the-springs-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-song-of-the-springs-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-song-of-the-springs-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-crimson-watchtower": [
    { src: new URL("./webp/banner-crimson-watchtower-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-crimson-watchtower-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-crimson-watchtower-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-a-thousand-stars": [
    { src: new URL("./webp/banner-a-thousand-stars-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-a-thousand-stars-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-a-thousand-stars-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-river-of-gold": [
    { src: new URL("./webp/banner-river-of-gold-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-river-of-gold-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-river-of-gold-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-bamboo-crossing": [
    { src: new URL("./webp/banner-bamboo-crossing-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-bamboo-crossing-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-bamboo-crossing-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-ink-and-snow": [
    { src: new URL("./webp/banner-ink-and-snow-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-ink-and-snow-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-ink-and-snow-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-peach-blossom-trail": [
    { src: new URL("./webp/banner-peach-blossom-trail-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-peach-blossom-trail-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-peach-blossom-trail-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-silk-road-skies": [
    { src: new URL("./webp/banner-silk-road-skies-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-silk-road-skies-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-silk-road-skies-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-lanterns-at-sea": [
    { src: new URL("./webp/banner-lanterns-at-sea-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-lanterns-at-sea-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-lanterns-at-sea-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-jade-sentinel": [
    { src: new URL("./webp/banner-jade-sentinel-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-jade-sentinel-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-jade-sentinel-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-tea-house-sunset": [
    { src: new URL("./webp/banner-tea-house-sunset-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-tea-house-sunset-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-tea-house-sunset-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-autumn-flight": [
    { src: new URL("./webp/banner-autumn-flight-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-autumn-flight-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-autumn-flight-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-amethyst-harbor": [
    { src: new URL("./webp/banner-amethyst-harbor-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-amethyst-harbor-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-amethyst-harbor-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-mochi-stargazer": [
    { src: new URL("./webp/banner-mochi-stargazer-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-mochi-stargazer-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-mochi-stargazer-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "banner-the-lotus-gate": [
    { src: new URL("./webp/banner-the-lotus-gate-384.webp", import.meta.url).pathname, width: 384, height: 96 },
    { src: new URL("./webp/banner-the-lotus-gate-960.webp", import.meta.url).pathname, width: 960, height: 240 },
    { src: new URL("./webp/banner-the-lotus-gate-2048.webp", import.meta.url).pathname, width: 2048, height: 512 },
  ],
  "row-heron-flight": [
    { src: new URL("./webp/row-heron-flight-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-heron-flight-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-heron-flight-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-bamboo-sprout": [
    { src: new URL("./webp/row-bamboo-sprout-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-bamboo-sprout-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-bamboo-sprout-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-amber-boat": [
    { src: new URL("./webp/row-amber-boat-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-amber-boat-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-amber-boat-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-sakura-drift": [
    { src: new URL("./webp/row-sakura-drift-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-sakura-drift-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-sakura-drift-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-rising-lantern": [
    { src: new URL("./webp/row-rising-lantern-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-rising-lantern-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-rising-lantern-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-pine-ridge": [
    { src: new URL("./webp/row-pine-ridge-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-pine-ridge-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-pine-ridge-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-bell-tower": [
    { src: new URL("./webp/row-bell-tower-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-bell-tower-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-bell-tower-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-water-lily": [
    { src: new URL("./webp/row-water-lily-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-water-lily-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-water-lily-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-passing-comet": [
    { src: new URL("./webp/row-passing-comet-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-passing-comet-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-passing-comet-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-mochi-smile": [
    { src: new URL("./webp/row-mochi-smile-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-mochi-smile-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-mochi-smile-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-blade-of-autumn": [
    { src: new URL("./webp/row-blade-of-autumn-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-blade-of-autumn-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-blade-of-autumn-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-cedar-crossing": [
    { src: new URL("./webp/row-cedar-crossing-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-cedar-crossing-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-cedar-crossing-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-twin-peaks": [
    { src: new URL("./webp/row-twin-peaks-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-twin-peaks-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-twin-peaks-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-indigo-sail": [
    { src: new URL("./webp/row-indigo-sail-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-indigo-sail-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-indigo-sail-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-morning-brew": [
    { src: new URL("./webp/row-morning-brew-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-morning-brew-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-morning-brew-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-lilac-dream": [
    { src: new URL("./webp/row-lilac-dream-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-lilac-dream-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-lilac-dream-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-gate-of-spring": [
    { src: new URL("./webp/row-gate-of-spring-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-gate-of-spring-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-gate-of-spring-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-ruby-maple": [
    { src: new URL("./webp/row-ruby-maple-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-ruby-maple-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-ruby-maple-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-swift-kite": [
    { src: new URL("./webp/row-swift-kite-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-swift-kite-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-swift-kite-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-jade-watch": [
    { src: new URL("./webp/row-jade-watch-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-jade-watch-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-jade-watch-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-moon-river": [
    { src: new URL("./webp/row-moon-river-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-moon-river-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-moon-river-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-lotus-shrine": [
    { src: new URL("./webp/row-lotus-shrine-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-lotus-shrine-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-lotus-shrine-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-clover-creek": [
    { src: new URL("./webp/row-clover-creek-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-clover-creek-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-clover-creek-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-cloud-sword": [
    { src: new URL("./webp/row-cloud-sword-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-cloud-sword-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-cloud-sword-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-peony-bank": [
    { src: new URL("./webp/row-peony-bank-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-peony-bank-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-peony-bank-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-copper-cloud": [
    { src: new URL("./webp/row-copper-cloud-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-copper-cloud-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-copper-cloud-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-bamboo-wind": [
    { src: new URL("./webp/row-bamboo-wind-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-bamboo-wind-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-bamboo-wind-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-evening-ferry": [
    { src: new URL("./webp/row-evening-ferry-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-evening-ferry-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-evening-ferry-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-petal-rain": [
    { src: new URL("./webp/row-petal-rain-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-petal-rain-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-petal-rain-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "row-lantern-lane": [
    { src: new URL("./webp/row-lantern-lane-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/row-lantern-lane-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/row-lantern-lane-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-lotus-inlay": [
    { src: new URL("./webp/plate-lotus-inlay-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-lotus-inlay-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-lotus-inlay-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-drifting-plum": [
    { src: new URL("./webp/plate-drifting-plum-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-drifting-plum-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-drifting-plum-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-moon-pearl": [
    { src: new URL("./webp/plate-moon-pearl-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-moon-pearl-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-moon-pearl-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-snow-crane": [
    { src: new URL("./webp/plate-snow-crane-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-snow-crane-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-snow-crane-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-tea-leaf": [
    { src: new URL("./webp/plate-tea-leaf-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-tea-leaf-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-tea-leaf-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-golden-pavilion": [
    { src: new URL("./webp/plate-golden-pavilion-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-golden-pavilion-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-golden-pavilion-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-amethyst-bloom": [
    { src: new URL("./webp/plate-amethyst-bloom-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-amethyst-bloom-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-amethyst-bloom-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-sunset-bell": [
    { src: new URL("./webp/plate-sunset-bell-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-sunset-bell-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-sunset-bell-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-the-first-snow": [
    { src: new URL("./webp/plate-the-first-snow-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-the-first-snow-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-the-first-snow-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-ripple-stone": [
    { src: new URL("./webp/plate-ripple-stone-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-ripple-stone-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-ripple-stone-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-mochi-pair": [
    { src: new URL("./webp/plate-mochi-pair-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-mochi-pair-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-mochi-pair-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-swordsmans-seal": [
    { src: new URL("./webp/plate-swordsmans-seal-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-swordsmans-seal-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-swordsmans-seal-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-wild-maple": [
    { src: new URL("./webp/plate-wild-maple-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-wild-maple-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-wild-maple-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-bridge-of-mist": [
    { src: new URL("./webp/plate-bridge-of-mist-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-bridge-of-mist-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-bridge-of-mist-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-gilded-cloud": [
    { src: new URL("./webp/plate-gilded-cloud-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-gilded-cloud-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-gilded-cloud-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-lotus-pearl": [
    { src: new URL("./webp/plate-lotus-pearl-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-lotus-pearl-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-lotus-pearl-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-moonlit-harbor": [
    { src: new URL("./webp/plate-moonlit-harbor-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-moonlit-harbor-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-moonlit-harbor-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-plum-tile": [
    { src: new URL("./webp/plate-plum-tile-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-plum-tile-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-plum-tile-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-pine-lantern": [
    { src: new URL("./webp/plate-pine-lantern-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-pine-lantern-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-pine-lantern-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-dark-jade-gate": [
    { src: new URL("./webp/plate-dark-jade-gate-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-dark-jade-gate-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-dark-jade-gate-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-kite-festival": [
    { src: new URL("./webp/plate-kite-festival-v2-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-kite-festival-v2-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-kite-festival-v2-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-mochi-moon": [
    { src: new URL("./webp/plate-mochi-moon-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-mochi-moon-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-mochi-moon-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-amber-sail": [
    { src: new URL("./webp/plate-amber-sail-v2-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-amber-sail-v2-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-amber-sail-v2-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-cloud-blossom": [
    { src: new URL("./webp/plate-cloud-blossom-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-cloud-blossom-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-cloud-blossom-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-ginkgo-flight": [
    { src: new URL("./webp/plate-ginkgo-flight-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-ginkgo-flight-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-ginkgo-flight-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-sea-glass": [
    { src: new URL("./webp/plate-sea-glass-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-sea-glass-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-sea-glass-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-firefly-trail": [
    { src: new URL("./webp/plate-firefly-trail-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-firefly-trail-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-firefly-trail-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-petal-lantern": [
    { src: new URL("./webp/plate-petal-lantern-v2-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-petal-lantern-v2-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-petal-lantern-v2-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-ninth-wave": [
    { src: new URL("./webp/plate-ninth-wave-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-ninth-wave-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-ninth-wave-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-winter-rose": [
    { src: new URL("./webp/plate-winter-rose-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-winter-rose-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-winter-rose-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-paper-fans": [
    { src: new URL("./webp/plate-paper-fans-v2-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-paper-fans-v2-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-paper-fans-v2-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
  "plate-spring-water": [
    { src: new URL("./webp/plate-spring-water-384.webp", import.meta.url).pathname, width: 384, height: 128 },
    { src: new URL("./webp/plate-spring-water-960.webp", import.meta.url).pathname, width: 960, height: 320 },
    { src: new URL("./webp/plate-spring-water-1536.webp", import.meta.url).pathname, width: 1536, height: 512 },
  ],
};
