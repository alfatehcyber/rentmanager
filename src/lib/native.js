import { Capacitor, registerPlugin } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

// True inside the Android and iPhone apps, false on the website.
export const isNative = Capacitor.isNativePlatform()

// Links in emails must open the website: inside the apps the origin is a local address.
export const siteUrl = () => (isNative ? import.meta.env.VITE_SITE_URL : window.location.origin)

// PrintPlugin.java in android/, MainViewController.swift in ios/
const Print = registerPlugin('Print')

// A web view ignores window.print().
export function printPage() {
  if (isNative) Print.print({ name: document.title }).catch(err => console.error('Printing failed', err))
  else window.print()
}

const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

// A web view also ignores download links, so the app offers the file to other apps
// (WhatsApp, Drive, Files ...).
export async function shareFile(blob, filename) {
  const { uri } = await Filesystem.writeFile({
    path: `exports/${filename}`, data: await toBase64(blob), directory: Directory.Cache, recursive: true
  })
  try {
    await Share.share({ files: [uri] })
  } catch (err) {
    if (!/cancel/i.test(err.message)) throw err
  }
}

// Lets the page use the whole iPhone screen; index.css keeps content clear of the clock and the
// home indicator. Android keeps the page between its bars by itself.
export function fillScreen() {
  if (Capacitor.getPlatform() !== 'ios') return
  document.querySelector('meta[name=viewport]').content += ', viewport-fit=cover'
}

// The Android back button closes what is open, then goes back a page, then leaves the app.
export function handleBackButton() {
  if (!isNative) return
  App.addListener('backButton', ({ canGoBack }) => {
    const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    if (!document.dispatchEvent(escape)) return // a dialog, menu or panel closed itself
    if (canGoBack && !['/', '/login'].includes(window.location.pathname)) window.history.back()
    else App.minimizeApp()
  })
}
