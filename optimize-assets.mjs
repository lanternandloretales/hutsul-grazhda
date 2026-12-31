import { copyFile, readFile, mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import sharp from 'sharp'
import { spriteLimit } from './src/render/limits.ts'

const root = 'node_modules/.grazhda'
const files = await readdir('public', {recursive:true, withFileTypes:true})
let bytes = 0, count = 0
for (const entry of files) {
  if (!entry.isFile()) continue
  const source = join(entry.parentPath, entry.name)
  const rel = source.slice('public/'.length).replaceAll('\\','/')
  const sprite = rel.startsWith('assets/') && rel.endsWith('.png') && !rel.startsWith('assets/terrain/')
  const out = join(root, sprite ? rel.replace(/\.png$/,'.webp') : rel)
  await mkdir(dirname(out), {recursive:true})
  if (!sprite) {
    await copyFile(source,out)
    if (rel.startsWith('assets/terrain/') && rel.endsWith('.png')) {
      const webp = out.replace(/\.png$/,'.webp')
      if (((await stat(webp).catch(()=>null))?.mtimeMs ?? 0) < (await stat(source)).mtimeMs)
        await sharp(source).webp({quality:94,effort:5}).toFile(webp)
      bytes += (await stat(webp)).size
    }
  }
  else {
    const limit = spriteLimit(rel.slice(7))
    const stamp = join('node_modules/.grazhda-stamps',rel+'.stamp')
    await mkdir(dirname(stamp),{recursive:true})
    const key = [limit,(await stat(source)).mtimeMs,(await stat('optimize-assets.mjs')).mtimeMs].join('-')
    if ((await readFile(stamp,'utf8').catch(()=>''))!==key || !await stat(out).catch(()=>false) || !await stat(join(root,rel)).catch(()=>false)) {
      const resized = await sharp(source).resize(limit,limit,{fit:'inside',withoutEnlargement:true}).png().toBuffer()
      await writeFile(join(root,rel),resized)
      await sharp(resized).webp({quality:92,alphaQuality:100,effort:4}).toFile(out)
      await writeFile(stamp,key)
    }
    bytes+=(await stat(join(root,rel))).size
    count++
  }
  bytes+=(await stat(out)).size
}
console.log(count,'WebP sprites,',bytes,'bytes with slopes and shell')
