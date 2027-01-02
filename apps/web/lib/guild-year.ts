// Guild dates roll over at midnight in Singapore, independent of the host zone.
export function guildYear(now = Date.now()) {
  return new Date(now + 8 * 60 * 60 * 1000).getUTCFullYear();
}
