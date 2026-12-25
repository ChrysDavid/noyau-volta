// Icônes PNG depuis icon.svg : node src/art/icon/export.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
const svg = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8')
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const b = await chromium.launch({ executablePath: exe, args: ['--mute-audio'] })
const p = await b.newPage()
for (const [name, size, k] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['maskable-512', 512, 0.8], ['apple-touch-icon', 180, 0.94]]) {
  await p.setViewportSize({ width: size, height: size })
  await p.setContent(`<style>*{margin:0}body{background:#0b2423;display:grid;place-items:center;height:100vh}svg{width:${size * k}px;height:${size * k}px;display:block}</style>${svg}`)
  await p.screenshot({ path: `public/icons/${name}.png` })
}
// favicon.ico : un PNG 48 px dans l'enveloppe ICO, demandé d'office par les navigateurs
await p.setViewportSize({ width: 48, height: 48 })
await p.setContent(`<style>*{margin:0}body{background:#0b2423}svg{width:48px;height:48px;display:block}</style>${svg}`)
const png = await p.screenshot()
const head = Buffer.alloc(22)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(1, 4)
head.writeUInt8(48, 6)
head.writeUInt8(48, 7)
head.writeUInt16LE(1, 10)
head.writeUInt16LE(32, 12)
head.writeUInt32LE(png.length, 14)
head.writeUInt32LE(22, 18)
writeFileSync('public/favicon.ico', Buffer.concat([head, png]))
await b.close()
