import api from "../../api.js"
import util from "../../util.js"
import actions from "../global/actions.js"

const { Front } = api

const MSG_GET_M3U8 = "SK_HAITEN_GET_M3U8"
const MSG_M3U8_RESULT = "SK_HAITEN_M3U8_RESULT"

const hexToBytes = (hex) =>
  new Uint8Array(hex.match(/.{1,2}/g).map((b) => parseInt(b, 16)))

const decryptStreamData = async (encryptedText, videoId) => {
  const keyHash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(videoId),
  )
  const [ivHex, cipherHex] = encryptedText.split(":")
  const key = await crypto.subtle.importKey(
    "raw",
    keyHash,
    { name: "AES-CTR" },
    false,
    ["decrypt"],
  )
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-CTR", counter: hexToBytes(ivHex), length: 128 },
    key,
    hexToBytes(cipherHex),
  )
  return JSON.parse(new TextDecoder().decode(decrypted))
}

const buildMasterM3u8Url = (streamData, videoId) => {
  const domain = streamData.segmentDomains?.[0]
  if (!domain) {
    throw new Error("Missing segmentDomains in streamData")
  }
  const file = streamData.streamType === "tiktok"
    ? "master_tiktok.m3u8"
    : "master.m3u8"
  return new URL(`/${streamData.id || videoId}/${file}`, domain).href
}

if (
  typeof window !== "undefined"
  && window.location.hostname.endsWith("haiten.org")
) {
  window.addEventListener("message", async (event) => {
    if (event.data?.type !== MSG_GET_M3U8 || !event.source) return
    try {
      const videoId = new URLSearchParams(window.location.search).get("v")
      if (!videoId) {
        throw new Error("Missing videoId in iframe URL")
      }
      const res = await fetch(`https://x.mimix.cc/watch/${videoId}`)
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from x.mimix.cc`)
      }
      const encryptedText = await res.text()
      const streamData = await decryptStreamData(encryptedText, videoId)
      const url = buildMasterM3u8Url(streamData, videoId)
      event.source.postMessage({ type: MSG_M3U8_RESULT, url }, "*")
    } catch (err) {
      event.source.postMessage(
        { type: MSG_M3U8_RESULT, error: err.message },
        "*",
      )
    }
  })
}

const requestM3u8FromIframe = (iframe, timeoutMs = 10000) =>
  new Promise((resolve, reject) => {
    let timer
    const onMessage = (event) => {
      if (event.data?.type !== MSG_M3U8_RESULT) return
      clearTimeout(timer)
      window.removeEventListener("message", onMessage)
      if (event.data.error) {
        reject(new Error(event.data.error))
      } else {
        resolve(event.data.url)
      }
    }

    timer = setTimeout(() => {
      window.removeEventListener("message", onMessage)
      reject(new Error("Timeout waiting for haiten.org iframe"))
    }, timeoutMs)

    window.addEventListener("message", onMessage)
    iframe.contentWindow.postMessage({ type: MSG_GET_M3U8 }, "*")
  })

actions.hz = {}
actions.hz.openCurrentVideoWithMPV = async () => {
  const iframe = document.querySelector('iframe[src*="haiten.org"]')
  if (!iframe || !iframe.contentWindow) {
    util.createHints("a[href]", (el) => {
      util.playWithMpv(el.href)
    })
    return
  }

  try {
    Front.showBanner("Resolving video stream...")
    const m3u8Url = await requestM3u8FromIframe(iframe)
    util.playWithMpv(m3u8Url, window.location.href)
  } catch (err) {
    Front.showBanner(`MPV error: ${err.message}`)
  }
}

export default actions
