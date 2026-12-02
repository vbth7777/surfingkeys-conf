const HENTAIZ_WATCH_RE = /^https?:\/\/hentaiz\.[^/]+\/watch\/([^/?#]+)/i

const MSG_GET_M3U8 = "SK_HAITEN_GET_M3U8"
const MSG_M3U8_RESULT = "SK_HAITEN_M3U8_RESULT"
const MSG_HAITEN_READY = "SK_HAITEN_READY"

export const isHentaizWatchUrl = (url) =>
  typeof url === "string" && HENTAIZ_WATCH_RE.test(url)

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
  const handledRequests = new Set()

  window.addEventListener("message", async (event) => {
    if (event.data?.type !== MSG_GET_M3U8 || !event.source) return
    const { requestId } = event.data
    if (requestId && handledRequests.has(requestId)) return
    if (requestId) handledRequests.add(requestId)
    try {
      const videoId =
        event.data.videoId
        || new URLSearchParams(window.location.search).get("v")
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
      event.source.postMessage(
        { type: MSG_M3U8_RESULT, requestId, url },
        "*",
      )
    } catch (err) {
      event.source.postMessage(
        {
          type: MSG_M3U8_RESULT,
          requestId,
          error: err.message,
        },
        "*",
      )
    }
  })

  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: MSG_HAITEN_READY }, "*")
  }
}

const requestM3u8FromIframe = (
  iframe,
  waitForReady = false,
  videoId = null,
  timeoutMs = 15000,
) =>
  new Promise((resolve, reject) => {
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`

    const sendRequest = () => {
      if (!iframe.contentWindow) return
      iframe.contentWindow.postMessage(
        { type: MSG_GET_M3U8, requestId, videoId },
        "*",
      )
    }

    let timer
    let retryTimer
    let onMessage
    const cleanup = () => {
      clearTimeout(timer)
      clearInterval(retryTimer)
      window.removeEventListener("message", onMessage)
    }

    onMessage = (event) => {
      if (event.data?.type === MSG_HAITEN_READY) {
        if (event.source === iframe.contentWindow) {
          sendRequest()
        }
        return
      }
      if (
        event.data?.type !== MSG_M3U8_RESULT
        || event.data?.requestId !== requestId
      ) {
        return
      }
      cleanup()
      if (event.data.error) {
        reject(new Error(event.data.error))
      } else {
        resolve(event.data.url)
      }
    }

    timer = setTimeout(() => {
      cleanup()
      reject(new Error("Timeout waiting for haiten.org iframe"))
    }, timeoutMs)

    window.addEventListener("message", onMessage)
    if (!waitForReady) {
      sendRequest()
    } else {
      retryTimer = setInterval(sendRequest, 300)
      iframe.addEventListener("load", sendRequest, { once: true })
    }
  })

const fetchEmbedUrlFromWatchPage = async (watchUrl) => {
  const parsed = new URL(watchUrl)
  const dataUrl = `${parsed.origin}${parsed.pathname.replace(/\/$/, "")}/__data.json`
  const dataRes = await fetch(dataUrl)
  if (!dataRes.ok) {
    throw new Error(`HTTP ${dataRes.status} fetching ${dataUrl}`)
  }
  const json = await dataRes.json()
  const node = json.nodes?.find((n) => n?.data?.[0]?.episode !== undefined)
  if (!node) {
    throw new Error("Episode data not found in __data.json")
  }
  const epIdx = node.data[0].episode
  const idIdx = node.data[epIdx]?.id
  const episodeId = node.data[idIdx]
  if (!episodeId) {
    throw new Error("Episode ID not found in __data.json")
  }

  const payload = btoa(
    JSON.stringify([["__skrao", 1], { episodeId: 2 }, episodeId]),
  )
  const remoteUrl = `${parsed.origin}/_app/remote/1edhnia/getEpisodeEmbedUrl?payload=${encodeURIComponent(payload)}`
  const embedRes = await fetch(remoteUrl)
  if (!embedRes.ok) {
    throw new Error(`HTTP ${embedRes.status} fetching getEpisodeEmbedUrl`)
  }
  const embedJson = await embedRes.json()
  const rawItems = JSON.parse(embedJson.data)
  const embedUrl = rawItems.find(
    (item) => typeof item === "string" && item.includes("haiten.org"),
  )
  if (!embedUrl) {
    throw new Error("Embed URL not found in getEpisodeEmbedUrl response")
  }
  return embedUrl
}

const resolveViaHiddenIframe = async (embedUrl, videoId = null) => {
  const iframe = document.createElement("iframe")
  iframe.style.cssText = "position:fixed;width:320px;height:240px;opacity:0.01;pointer-events:none;bottom:0;right:0;z-index:-1;"
  iframe.src = embedUrl
  document.body.appendChild(iframe)
  try {
    return await requestM3u8FromIframe(iframe, true, videoId)
  } finally {
    iframe.remove()
  }
}

export const resolveHentaizM3u8 = async (watchUrl) => {
  const cleanTarget = watchUrl.split("#")[0]
  const cleanCurrent = window.location.href.split("#")[0]
  const existingIframe = document.querySelector('iframe[src*="haiten.org"]')

  if (cleanTarget === cleanCurrent && existingIframe?.contentWindow) {
    return requestM3u8FromIframe(existingIframe, false)
  }

  const embedUrl = await fetchEmbedUrlFromWatchPage(watchUrl)
  const targetVideoId = new URL(embedUrl).searchParams.get("v")
  if (existingIframe?.contentWindow && targetVideoId) {
    return requestM3u8FromIframe(existingIframe, false, targetVideoId)
  }
  return resolveViaHiddenIframe(embedUrl, targetVideoId)
}
