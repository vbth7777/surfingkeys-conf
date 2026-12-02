const SEEN_STORAGE_KEY = "sk_iw_seen_ids"
const FOLLOWING_CACHE_KEY = "sk_iw_following_cache"
const HUD_COLLAPSED_KEY = "sk_iw_hud_collapsed"
const FOLLOWING_TTL_MS = 30 * 60 * 1000
const MAX_SEEN_IDS = 5000

const loadSeenIds = () => {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY)
    const arr = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(arr) ? arr : [])
  } catch {
    return new Set()
  }
}

const seenIds = loadSeenIds()
const followingSet = new Set()

const saveSeenIds = () => {
  try {
    const arr = Array.from(seenIds).slice(-MAX_SEEN_IDS)
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(arr))
  } catch {
    // ignore storage quota errors
  }
}

export const markSeenId = (id) => {
  if (!id || seenIds.has(id)) return
  seenIds.add(id)
  saveSeenIds()
}

export const isVideoSeen = (id) => seenIds.has(id)

export const injectIwaraStyles = () => {
  if (document.getElementById("sk-iw-styles")) return
  const style = document.createElement("style")
  style.id = "sk-iw-styles"
  style.textContent = `
    /* Hide ad blocks cleanly */
    .contentBlock:has(
      iframe[src*="iwara.shop"],
      iframe[src*="tyamahori.com"],
      iframe[src*="mmmdn.net"],
      a[href*="dmm.co.jp"]
    ) {
      display: none !important;
    }

    /* Card state highlights */
    .videoTeaser {
      position: relative;
      transition: opacity 0.2s ease, outline-color 0.2s ease;
    }
    .videoTeaser.sk-iw-seen {
      opacity: 0.48;
    }
    .videoTeaser.sk-iw-seen:hover {
      opacity: 0.96;
    }
    .videoTeaser.sk-iw-followed {
      outline: 2px solid #f59e0b !important;
      outline-offset: -2px;
      border-radius: 6px;
      box-shadow: 0 0 14px rgba(245, 158, 11, 0.25);
    }
    .videoTeaser.playing,
    .videoTeaser.sk-iw-queued {
      opacity: 1 !important;
      outline: 3px solid #22c55e !important;
      outline-offset: -3px;
      background-color: rgba(34, 197, 94, 0.16) !important;
      border-radius: 6px;
    }

    /* Corner status badge */
    .sk-iw-badge {
      position: absolute;
      top: 6px;
      left: 6px;
      z-index: 5;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: #fff;
      pointer-events: none;
      text-transform: uppercase;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
    }
    .sk-iw-badge--queued {
      background: #16a34a;
    }
    .sk-iw-badge--followed {
      background: #d97706;
    }
    .sk-iw-badge--seen {
      background: rgba(15, 23, 42, 0.85);
      color: #cbd5e1;
    }

    /* Floating Mini-Queue HUD */
    #sk-iw-hud {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 9998;
      min-width: 220px;
      max-width: 320px;
      background: rgba(15, 23, 42, 0.92);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 10px;
      padding: 10px 12px;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      backdrop-filter: blur(8px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    }
    #sk-iw-hud.sk-iw-hud--hidden {
      display: none;
    }
    .sk-iw-hud__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-weight: 600;
    }
    .sk-iw-hud__title {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .sk-iw-hud__dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #64748b;
      flex-shrink: 0;
    }
    .sk-iw-hud__dot--active {
      background: #22c55e;
      box-shadow: 0 0 8px #22c55e;
    }
    .sk-iw-hud__toggle {
      background: transparent;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 14px;
      line-height: 1;
      padding: 0 4px;
    }
    .sk-iw-hud__body {
      margin-top: 8px;
      max-height: 160px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .sk-iw-hud__item {
      color: #cbd5e1;
      text-decoration: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      padding: 2px 4px;
      border-radius: 4px;
    }
    .sk-iw-hud__item:hover {
      background: rgba(255, 255, 255, 0.08);
      color: #fff;
    }
  `
  document.head?.appendChild(style)
}

export const loadFollowingCreators = async (onUpdate) => {
  try {
    const cachedRaw = localStorage.getItem(FOLLOWING_CACHE_KEY)
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw)
      if (
        cached?.ts
        && Date.now() - cached.ts < FOLLOWING_TTL_MS
        && Array.isArray(cached.usernames)
      ) {
        followingSet.clear()
        cached.usernames.forEach((u) => followingSet.add(u))
        onUpdate?.()
        return
      }
    }
  } catch {
    // ignore bad cache
  }

  const { token } = localStorage
  if (!token) return

  try {
    const headers = { Authorization: `Bearer ${token}` }
    const meRes = await fetch("https://api.iwara.tv/user", { headers })
    if (!meRes.ok) return
    const meData = await meRes.json()
    const userId = meData?.user?.id
    if (!userId) return

    const firstRes = await fetch(
      `https://api.iwara.tv/user/${userId}/following?page=0&limit=50`,
      { headers },
    )
    if (!firstRes.ok) return
    const firstData = await firstRes.json()
    const total = typeof firstData.count === "number" ? firstData.count : 0
    const totalPages = Math.ceil(total / 50)
    const pagesData = [firstData]

    if (totalPages > 1) {
      const restPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, i) => fetch(
          `https://api.iwara.tv/user/${userId}/following?page=${i + 1}&limit=50`,
          { headers },
        ).then((r) => (r.ok ? r.json() : null))),
      )
      restPages.forEach((d) => {
        if (d) pagesData.push(d)
      })
    }

    const usernames = []
    pagesData.forEach((data) => {
      const results = Array.isArray(data.results) ? data.results : []
      results.forEach((item) => {
        const uname = item?.user?.username?.toLowerCase()
        if (uname) usernames.push(uname)
      })
    })

    if (usernames.length > 0) {
      followingSet.clear()
      usernames.forEach((u) => followingSet.add(u))
      localStorage.setItem(
        FOLLOWING_CACHE_KEY,
        JSON.stringify({ ts: Date.now(), usernames }),
      )
      onUpdate?.()
    }
  } catch {
    // ignore network errors
  }
}

const setCardBadge = (card, text, variant) => {
  let badge = card.querySelector(".sk-iw-badge")
  if (!text) {
    badge?.remove()
    return
  }
  if (!badge) {
    badge = document.createElement("span")
    card.appendChild(badge)
  }
  badge.className = `sk-iw-badge sk-iw-badge--${variant}`
  if (badge.textContent !== text) {
    badge.textContent = text
  }
}

export const applyCardVisualState = (card, videoId) => {
  const authorHref = card.querySelector('a[href*="/profile/"]')?.getAttribute("href") || ""
  const authorMatch = authorHref.match(/\/profile\/([^/?#]+)/i)
  const authorUsername = authorMatch ? authorMatch[1].toLowerCase() : ""
  const isFollowed = Boolean(authorUsername && followingSet.has(authorUsername))
  const isQueued = card.classList.contains("playing")
  const isSeen = seenIds.has(videoId)

  card.classList.toggle("sk-iw-queued", isQueued)
  card.classList.toggle("sk-iw-followed", isFollowed && !isQueued)
  card.classList.toggle("sk-iw-seen", isSeen && !isQueued)

  if (isQueued) {
    setCardBadge(card, isFollowed ? "★ QUEUED" : "QUEUED", "queued")
  } else if (isFollowed) {
    setCardBadge(card, "★ FOLLOW", "followed")
  } else if (isSeen) {
    setCardBadge(card, "SEEN", "seen")
  } else {
    setCardBadge(card, null, "")
  }
}

let hudCollapsed = localStorage.getItem(HUD_COLLAPSED_KEY) === "true"

export const updateQueueHud = (playingIds) => {
  if (!document.body) return
  let hud = document.getElementById("sk-iw-hud")
  if (!hud) {
    hud = document.createElement("div")
    hud.id = "sk-iw-hud"
    hud.innerHTML = `
      <div class="sk-iw-hud__header">
        <div class="sk-iw-hud__title">
          <span class="sk-iw-hud__dot"></span>
          <span class="sk-iw-hud__label">MPV Queue: 0</span>
        </div>
        <button class="sk-iw-hud__toggle" type="button" title="Toggle HUD">−</button>
      </div>
      <div class="sk-iw-hud__body"></div>
    `
    hud.querySelector(".sk-iw-hud__toggle").addEventListener("click", () => {
      hudCollapsed = !hudCollapsed
      localStorage.setItem(HUD_COLLAPSED_KEY, String(hudCollapsed))
      updateQueueHud(playingIds)
    })
    document.body.appendChild(hud)
  }

  const count = playingIds.size
  const dot = hud.querySelector(".sk-iw-hud__dot")
  const label = hud.querySelector(".sk-iw-hud__label")
  const body = hud.querySelector(".sk-iw-hud__body")
  const toggleBtn = hud.querySelector(".sk-iw-hud__toggle")

  dot.classList.toggle("sk-iw-hud__dot--active", count > 0)
  label.textContent = `MPV Queue: ${count}`
  toggleBtn.textContent = hudCollapsed ? "+" : "−"
  body.style.display = hudCollapsed ? "none" : "flex"

  if (!hudCollapsed) {
    body.innerHTML = ""
    Array.from(playingIds).slice(0, 10).forEach((id, idx) => {
      const a = document.createElement("a")
      a.className = "sk-iw-hud__item"
      a.href = `https://www.iwara.tv/video/${id}`
      a.textContent = `${idx === 0 ? "▶" : "•"} ${id}`
      body.appendChild(a)
    })
  }
}

export const toggleQueueHudVisibility = () => {
  const hud = document.getElementById("sk-iw-hud")
  if (hud) {
    hud.classList.toggle("sk-iw-hud--hidden")
  }
}

const createVideoTeaserElement = (video) => {
  const thumbFile = video.file?.id
    ? `//i.iwara.tv/image/thumbnail/${video.file.id}/thumbnail-${String(video.thumbnail || 0).padStart(2, "0")}.jpg`
    : ""
  const col = document.createElement("div")
  col.className = "col-6 col-sm-4 col-md-3 mb-4 sk-iw-appended"
  const teaser = document.createElement("div")
  teaser.className = "videoTeaser videoTeaser--author"

  const thumbLink = document.createElement("a")
  thumbLink.className = "videoTeaser__thumbnail"
  thumbLink.href = `/video/${video.id}/${video.slug || ""}`
  if (thumbFile) {
    const img = document.createElement("img")
    img.src = thumbFile
    img.className = "image image--default"
    img.loading = "lazy"
    thumbLink.appendChild(img)
  }

  const content = document.createElement("div")
  content.className = "videoTeaser__content"
  const titleLink = document.createElement("a")
  titleLink.className = "videoTeaser__title"
  titleLink.href = `/video/${video.id}/${video.slug || ""}`
  titleLink.textContent = video.title || video.id

  const bottom = document.createElement("div")
  bottom.className = "videoTeaser__bottom"
  if (video.user?.username) {
    const authorLink = document.createElement("a")
    authorLink.className = "username"
    authorLink.href = `/profile/${video.user.username}`
    authorLink.textContent = video.user.name || video.user.username
    bottom.appendChild(authorLink)
  }

  content.appendChild(titleLink)
  content.appendChild(bottom)
  teaser.appendChild(thumbLink)
  teaser.appendChild(content)
  col.appendChild(teaser)
  return col
}

export const initInfiniteScroll = () => {
  let loadingNext = false
  let currentPath = ""
  let loadedPage = 0
  let noMore = false

  const resetIfRouteChanged = () => {
    const full = `${window.location.pathname}${window.location.search}`
    if (full !== currentPath) {
      currentPath = full
      const params = new URLSearchParams(window.location.search)
      loadedPage = parseInt(params.get("page") || "0", 10)
      noMore = false
      loadingNext = false
    }
  }

  const tryLoadMore = async () => {
    resetIfRouteChanged()
    if (loadingNext || noMore) return
    if (!window.location.pathname.startsWith("/videos")) return
    if (
      window.scrollY + window.innerHeight
      < document.documentElement.scrollHeight - 500
    ) {
      return
    }

    const existingTeaser = document.querySelector(".videoTeaser")
    const gridContainer = existingTeaser?.parentElement?.parentElement
    if (!gridContainer) return

    loadingNext = true
    try {
      const nextPage = loadedPage + 1
      const params = new URLSearchParams(window.location.search)
      params.set("page", String(nextPage))
      const headers = localStorage.token
        ? { Authorization: `Bearer ${localStorage.token}` }
        : {}
      const res = await fetch(
        `https://api.iwara.tv/videos?${params.toString()}`,
        { headers },
      )
      if (!res.ok) {
        noMore = true
        return
      }
      const data = await res.json()
      const results = Array.isArray(data.results) ? data.results : []
      if (results.length === 0) {
        noMore = true
        return
      }
      const frag = document.createDocumentFragment()
      results.forEach((vid) => frag.appendChild(createVideoTeaserElement(vid)))
      gridContainer.appendChild(frag)
      loadedPage = nextPage
    } catch {
      // ignore transient error
    } finally {
      loadingNext = false
    }
  }

  window.addEventListener("scroll", tryLoadMore, { passive: true })
}
