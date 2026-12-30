// Long edge before alpha trimming, shared by Node's packer and the PNG fallback.
export function spriteLimit(path: string) {
  if (path.includes('interior_shell')) return 1440
  if (path.startsWith('items/')) return 192
  if (path.startsWith('ui/')) return 320
  if (path.includes('portrait')) return 384
  if (path.startsWith('characters/')) return 384
  if (path.startsWith('animals/')) return 288
  if (/^buildings\/(hut_stage_[34]|grazhda_fortress)/.test(path)) return 768
  if (path.startsWith('buildings/') && !/garden|haystack|fence|gate|drovitnia|campfire/.test(path)) return 512
  return 320
}
