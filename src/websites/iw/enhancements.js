const SEEN_STORAGE_KEY = "sk_iw_seen_ids"
const FOLLOWING_CACHE_KEY = "sk_iw_following_cache"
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

const formatCount = (n) => {
  if (typeof n !== "number") return "0"
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`
  return String(n)
}

const formatDuration = (sec) => {
  if (typeof sec !== "number" || sec <= 0) return "0:00"
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, "0")}`
}

const formatRelativeTime = (iso) => {
  if (!iso) return ""
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))} min. ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} hr. ago`
  const days = Math.floor(diffSec / 86400)
  if (days < 30) return `${days} day${days > 1 ? "s" : ""} ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months} mo. ago`
  const years = Math.floor(months / 12)
  return `${years} yr. ago`
}

const EYE_SVG = '<svg aria-hidden="true" focusable="false" class="svg-inline--fa fa-eye" viewBox="0 0 576 512"><path fill="currentColor" d="M288 32c-80.8 0-145.5 36.8-192.6 80.6C48.6 156 17.3 208 2.5 243.7c-3.3 7.9-3.3 16.7 0 24.6C17.3 304 48.6 356 95.4 399.4C142.5 443.2 207.2 480 288 480s145.5-36.8 192.6-80.6c46.8-43.5 78.1-95.4 93-131.1c3.3-7.9 3.3-16.7 0-24.6c-14.9-35.7-46.2-87.7-93-131.1C433.5 68.8 368.8 32 288 32zM432 256c0 79.5-64.5 144-144 144s-144-64.5-144-144s64.5-144 144-144s144 64.5 144 144zM288 192c0 35.3-28.7 64-64 64c-11.5 0-22.3-3-31.6-8.4c-.2 2.8-.4 5.5-.4 8.4c0 53 43 96 96 96s96-43 96-96s-43-96-96-96c-2.8 0-5.6 .1-8.4 .4c5.3 9.3 8.4 20.1 8.4 31.6z"/></svg>'
const HEART_SVG = '<svg aria-hidden="true" focusable="false" class="svg-inline--fa fa-heart" viewBox="0 0 512 512"><path fill="currentColor" d="M47.6 300.4L228.3 469.1c7.5 7 17.4 10.9 27.7 10.9s20.2-3.9 27.7-10.9L464.4 300.4c30.4-28.3 47.6-68 47.6-109.5v-5.8c0-69.9-50.5-129.5-119.4-141C347 36.5 300.6 51.4 268 84L256 96 244 84c-32.6-32.6-79-47.5-124.6-39.9C50.5 55.6 0 115.2 0 185.1v5.8c0 41.5 17.2 81.2 47.6 109.5z"/></svg>'
const CLOCK_SVG = '<svg aria-hidden="true" focusable="false" class="svg-inline--fa fa-clock" viewBox="0 0 512 512"><path fill="currentColor" d="M256 512C114.6 512 0 397.4 0 256S114.6 0 256 0S512 114.6 512 256s-114.6 256-256 256zM232 120V256c0 8 4 15.5 10.7 20l96 64c11 7.4 25.9 4.4 33.3-6.7s4.4-25.9-6.7-33.3L280 243.2V120c0-13.3-10.7-24-24-24s-24 10.7-24 24z"/></svg>'

const attachThumbnailHoverPreview = (thumbLink, file, staticSrc) => {
  const targetImg = thumbLink.querySelector("img")
  if (!file?.id || !targetImg) return
  const numThumbs = file.numThumbnails || 12
  let timer = null
  let frameIdx = 0

  const startSlideshow = () => {
    if (timer) return
    timer = setInterval(() => {
      frameIdx = (frameIdx + 1) % numThumbs
      targetImg.src = `//i.iwara.tv/image/thumbnail/${file.id}/thumbnail-${String(frameIdx).padStart(2, "0")}.jpg`
    }, 450)
  }

  thumbLink.addEventListener("mouseenter", () => {
    if (file.animatedPreview) {
      targetImg.src = `//i.iwara.tv/image/original/${file.id}/preview.webp`
    } else {
      startSlideshow()
    }
  })

  thumbLink.addEventListener("mouseleave", () => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    targetImg.src = staticSrc
  })
}

const createVideoTeaserElement = (video) => {
  const videoUrl = `/video/${video.id}/${video.slug || ""}`
  const thumbFile = video.file?.id
    ? `//i.iwara.tv/image/thumbnail/${video.file.id}/thumbnail-${String(video.thumbnail || 0).padStart(2, "0")}.jpg`
    : ""
  const col = document.createElement("div")
  col.className = "col-6 col-sm-4 col-md-3 page-videoList__item sk-iw-appended"
  const teaser = document.createElement("div")
  teaser.className = "videoTeaser videoTeaser--author"

  const thumbLink = document.createElement("a")
  thumbLink.className = "videoTeaser__thumbnail"
  thumbLink.href = videoUrl
  if (thumbFile) {
    const img = document.createElement("img")
    img.src = thumbFile
    img.className = "image image--default"
    img.loading = "lazy"
    thumbLink.appendChild(img)
    attachThumbnailHoverPreview(thumbLink, video.file, thumbFile)
  }

  const viewsEl = document.createElement("div")
  viewsEl.className = "views"
  viewsEl.innerHTML = `<div class="text text--white text--tiny text--bold"><div class="icon">${EYE_SVG}</div> ${formatCount(video.numViews)}</div>`
  thumbLink.appendChild(viewsEl)

  const likesEl = document.createElement("div")
  likesEl.className = "likes"
  likesEl.innerHTML = `<div class="text text--white text--tiny text--bold"><div class="icon">${HEART_SVG}</div> ${formatCount(video.numLikes)}</div>`
  thumbLink.appendChild(likesEl)

  if (video.file?.duration) {
    const durEl = document.createElement("div")
    durEl.className = "duration"
    durEl.innerHTML = `<div class="text text--white text--tiny text--bold"><div class="icon">${CLOCK_SVG}</div> ${formatDuration(video.file.duration)}</div>`
    thumbLink.appendChild(durEl)
  }

  if (video.rating === "ecchi") {
    const ratingEl = document.createElement("div")
    ratingEl.className = "rating"
    ratingEl.innerHTML = '<div class="text text--white text--tiny text--black">R-18</div>'
    thumbLink.appendChild(ratingEl)
  }

  const content = document.createElement("div")
  content.className = "videoTeaser__content"

  const titleLink = document.createElement("a")
  titleLink.className = "videoTeaser__title"
  titleLink.title = video.title || video.id
  titleLink.href = videoUrl
  const titleText = document.createElement("div")
  titleText.className = "text text--text text--bold"
  titleText.textContent = video.title || video.id
  titleLink.appendChild(titleText)

  const bottom = document.createElement("div")
  bottom.className = "videoTeaser__bottom"
  if (video.user?.username) {
    const profileUrl = `/profile/${video.user.username}`
    const avatarSrc = video.user.avatar?.id
      ? `//i.iwara.tv/image/avatar/${video.user.avatar.id}/${video.user.avatar.name}`
      : "/images/default-avatar.jpg"

    const avatarLink = document.createElement("a")
    avatarLink.className = "avatar"
    avatarLink.href = profileUrl
    avatarLink.innerHTML = `<div class="avatar__outer"><div class="avatar__inner"><img src="${avatarSrc}" class="image image--default" loading="lazy"></div></div>`

    const byline = document.createElement("div")
    byline.className = "byline"

    const authorLink = document.createElement("a")
    authorLink.className = "username"
    authorLink.title = video.user.name || video.user.username
    authorLink.href = profileUrl
    const authorText = document.createElement("div")
    authorText.className = "text text--truncate text--small"
    authorText.textContent = video.user.name || video.user.username
    authorLink.appendChild(authorText)

    const timeDiv = document.createElement("div")
    timeDiv.className = "text text--small"
    timeDiv.textContent = formatRelativeTime(video.createdAt)

    byline.appendChild(authorLink)
    byline.appendChild(timeDiv)
    bottom.appendChild(avatarLink)
    bottom.appendChild(byline)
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
