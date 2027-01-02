import type { EquipmentSlot } from "@/lib/jade-pavilion/types";

export const equipmentSlots = [
  { slot: "sticker", label: "Sticker", category: "Stickers" },
  { slot: "badge", label: "Badge", category: "Badges" },
  { slot: "frame", label: "Avatar frame", category: "Avatar frames" },
  { slot: "banner", label: "Profile banner", category: "Profile banners" },
  { slot: "nameplate", label: "Nameplate", category: "Nameplates" },
  { slot: "row", label: "Profile row", category: "Profile rows" },
  { slot: "plate", label: "Name background", category: "Name backgrounds" },
  { slot: "color", label: "Name colour", category: "Name colours" },
  { slot: "font", label: "Name font", category: "Name fonts" },
  { slot: "effect", label: "Name effect", category: "Name effects" },
] as const satisfies readonly { slot: EquipmentSlot; label: string; category: string }[];
