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
  if (!sprite) await copyFile(source,out)
  else {
    const limit = spriteLimit(rel.slice(7))
    const stamp = join('node_modules/.grazhda-stamps',entry.name+'.stamp')
    await mkdir(dirname(stamp),{recursive:true})
    const key = [limit,(await stat(source)).mtimeMs,(await stat('optimize-assets.mjs')).mtimeMs].join('-')
    if ((await readFile(stamp,'utf8').catch(()=>''))!==key || !await stat(out).catch(()=>false)) {
      await sharp(source).resize(limit,limit,{fit:'inside',withoutEnlargement:true})
        .webp({quality:92,alphaQuality:100,effort:4}).toFile(out)
      await writeFile(stamp,key)
    }
    count++
  }
  bytes+=(await stat(out)).size
}
console.log(count,'WebP sprites,',bytes,'bytes with slopes and shell')
