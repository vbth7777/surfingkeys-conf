import ghReservedNames from "github-reserved-names"

import api from "../../api.js"
import priv from "../../conf.priv.js"
import util from "../../util.js"
import actions from "../global/actions.js"
import {
  applyCardVisualState,
  initInfiniteScroll,
  injectIwaraStyles,
  isVideoSeen,
  loadFollowingCreators,
  markSeenId,
  toggleQueueHudVisibility,
  updateQueueHud,
} from "./enhancements.js"

const { tabOpenLink, Front, Hints, Normal, RUNTIME } = api

const playingIds = new Set()
let syncScheduled = false

const syncPlayingHighlights = () => {
  syncScheduled = false
  const links = document.querySelectorAll('.videoTeaser a[href*="/video/"]')
  links.forEach((el) => {
    const id = actions.iw.getIdIwara(el.href)
    const card = el.closest(".videoTeaser") || el.parentElement
    if (!card) return

    if (playingIds.has(id)) {
      card.classList.add("playing")
    } else {
      card.classList.remove("playing")
    }
    applyCardVisualState(card, id)
  })
  updateQueueHud(playingIds)
}

const scheduleSyncHighlights = () => {
  if (syncScheduled) return
  syncScheduled = true
  requestAnimationFrame(syncPlayingHighlights)
}

const markVideoAsPlaying = (id) => {
  if (!id) return
  playingIds.add(id)
  markSeenId(id)
  scheduleSyncHighlights()
}

const refreshPlayingUrls = async () => {
  try {
    const urls = await util.getJSON("http://localhost:9789/api/running-urls")
    playingIds.clear()
    if (Array.isArray(urls)) {
      urls.forEach((url) => {
        const id = actions.iw.getIdIwara(url)
        if (id) {
          playingIds.add(id)
          markSeenId(id)
        }
      })
    }
    if (
      playingIds.size > 0
      && (!actions.iw.getSocket()
        || actions.iw.getSocket().readyState > WebSocket.OPEN)
    ) {
      actions.iw.setSocket()
    }
    scheduleSyncHighlights()
  } catch {
    // mpvServer may be offline; retry on next poll
  }
}

const startIwaraHighlightWatcher = () => {
  if (!window.location.hostname.includes("iwara.tv")) return

  injectIwaraStyles()
  loadFollowingCreators(scheduleSyncHighlights)
  initInfiniteScroll()

  let polling = false
  const poll = async () => {
    if (polling || document.hidden) return
    polling = true
    await refreshPlayingUrls()
    polling = false
  }

  poll()
  setInterval(poll, 1500)

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) poll()
  })

  window.addEventListener("popstate", () => {
    scheduleSyncHighlights()
    poll()
  })

  const origPushState = window.history.pushState
  window.history.pushState = function pushState(...args) {
    origPushState.apply(this, args)
    scheduleSyncHighlights()
    poll()
  }

  const origReplaceState = window.history.replaceState
  window.history.replaceState = function replaceState(...args) {
    origReplaceState.apply(this, args)
    scheduleSyncHighlights()
  }

  const observer = new MutationObserver((mutations) => {
    const hasAddedNodes = mutations.some((m) => m.addedNodes.length > 0)
    if (hasAddedNodes) {
      scheduleSyncHighlights()
    }
  })

  const startObserver = () => {
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true })
    }
  }
  if (document.body) {
    startObserver()
  } else {
    document.addEventListener("DOMContentLoaded", startObserver, { once: true })
  }
}

actions.iw = {
  socket: null,
  vidResolution: ["Source", "540p", "360p"],
}
actions.iw.getSocket = () => actions.iw.socket
actions.iw.setSocket = () => {
  if (
    actions.iw.socket
    && actions.iw.socket.readyState <= WebSocket.OPEN
  ) {
    return
  }
  const socket = new WebSocket("ws://localhost:9790")
  actions.iw.socket = socket
  socket.addEventListener("open", () => {
    scheduleSyncHighlights()
  })
  socket.addEventListener("message", (res) => {
    try {
      const data = JSON.parse(res.data)
      if (data.isContinue && data.url) {
        playingIds.delete(actions.iw.getIdIwara(data.url))
        scheduleSyncHighlights()
      }
    } catch {
      // ignore malformed ws message
    }
  })
  socket.addEventListener("close", () => {
    if (actions.iw.socket === socket) {
      actions.iw.socket = null
    }
  })
  socket.addEventListener("error", () => {
    if (actions.iw.socket === socket) {
      actions.iw.socket = null
    }
  })
}

startIwaraHighlightWatcher()

actions.iw.getIdIwara = (url) => {
  const match = url.match(/iwara\.tv\/videos?\/([^/?#]+)/i)
  return match ? match[1] : url
}
actions.iw.getJSON = (url, callback, xVersionHeader = "", headers = {}) => {
  if (xVersionHeader) {
    headers = {
      ...headers,
      "x-version": xVersionHeader,
    }
  }
  fetch(url, {
    headers: {
      Authorization: `Bearer ${localStorage.token}`,
      ...headers,
    },
  })
    .then((response) => response.json())
    .then((data) => callback(null, data))
}
actions.iw.createCheckBoxes = (checkboxes, isIwara) => {
  // Create container element
  const container = document.createElement("div")
  container.style.display = "flex"
  container.style.justifyContent = "center"
  container.style.alignItems = "center"
  container.style.height = "100vh"
  container.style.background = "rgba(0, 0, 0, 0.5)"
  container.style.backdropFilter = "blur(5px)"
  container.style.position = "fixed"
  container.style.left = "0"
  container.style.top = "0"
  container.style.width = "100%"
  container.style.zIndex = "9999"
  const handleEsc = (e) => {
    if (e.key == "Escape") {
      container.remove()
      document.removeEventListener("keyup", handleEsc)
    }
  }
  document.addEventListener("keyup", handleEsc)

  // Create black box
  const blackBox = document.createElement("div")
  blackBox.style.backgroundColor = "black"
  blackBox.style.color = "white"
  blackBox.style.padding = "20px"
  blackBox.style.borderRadius = "10px" // Adjust the border radius here
  blackBox.style.width = "300px"
  blackBox.style.position = "relative"

  // Create close button
  const closeButton = document.createElement("button")
  closeButton.innerHTML = "&times;"
  closeButton.style.position = "absolute"
  closeButton.style.top = "10px"
  closeButton.style.right = "10px"
  closeButton.style.border = "none"
  closeButton.style.backgroundColor = "transparent"
  closeButton.style.color = "white"
  closeButton.style.fontSize = "24px"
  closeButton.style.fontWeight = "bold"
  closeButton.style.cursor = "pointer"
  closeButton.style.width = "30px"
  closeButton.style.height = "30px"
  closeButton.style.borderRadius = "50%"
  closeButton.style.display = "flex"
  closeButton.style.justifyContent = "center"
  closeButton.style.alignItems = "center"
  closeButton.style.outline = "none"
  closeButton.style.boxShadow = "0 0 3px rgba(0, 0, 0, 0.3)"
  closeButton.style.transition = "background-color 0.3s"

  // Event listener for close button
  closeButton.addEventListener("click", () => {
    container.remove()
  })

  // Mouse hover effect for close button
  closeButton.addEventListener("mouseenter", () => {
    closeButton.style.backgroundColor = "rgba(255, 255, 255, 0.3)"
  })

  closeButton.addEventListener("mouseleave", () => {
    closeButton.style.backgroundColor = "transparent"
  })

  // Append close button to the black box
  blackBox.appendChild(closeButton)

  // Create checkboxes

  checkboxes.forEach(async (obj) => {
    let checkboxText = ""
    const checkboxContainer = document.createElement("div")
    checkboxContainer.style.display = "flex"
    checkboxContainer.style.alignItems = "center"
    if (isIwara) {
      checkboxText = obj.title
    }

    const checkbox = document.createElement("input")
    checkbox.type = "checkbox"
    checkbox.id = checkboxText
    checkbox.checked = false
    if (isIwara && obj.isAdded) {
      checkbox.checked = true
    }
    if (isIwara) {
      checkboxContainer.addEventListener("mousedown", async () => {
        const method = checkbox.checked ? "delete" : "post"
        const authorization = `Bearer ${localStorage.token}`
        console.log("TESTING: ", method, " ", authorization)
        fetch(`https://api.iwara.tv/video/${obj.idVideo}/like`, {
          method,
          headers: {
            Authorization: authorization,
          },
        }).then(() => {
          fetch(
            `https://api.iwara.tv/playlist/${obj.idPlaylist}/${obj.idVideo}`,
            {
              method,
              headers: {
                Authorization: authorization,
              },
            },
          )
        })
      })
    }
    const label = document.createElement("label")
    label.setAttribute("for", checkboxText)
    label.textContent = checkboxText

    checkboxContainer.appendChild(checkbox)
    checkboxContainer.appendChild(label)

    blackBox.appendChild(checkboxContainer)
  })

  // Append black box to the container
  container.appendChild(blackBox)

  // Add the container to the body
  document.body.appendChild(container)
}
actions.iw.getAccessTokenFromIwara = async () =>
  await fetch("https://api.iwara.tv/user/token", {
    method: "post",
    headers: {
      Authorization: `Bearer ${localStorage.token}`,
    },
  })
    .then((res) => res.json())
    .then((data) => data.accessToken)

actions.iw.copyAndPlayVideo = async (id, index = 0, isPlayWithMpv = true) => {
  const getFileId = (url) =>
    url.match(/file\/.+\?/g)[0].replace(/file\/|\?/g, "")
  const getExpire = (url) =>
    url.match("expires=.+&")[0].replace(/expires=|&/g, "")
  actions.iw.setSocket()
  markVideoAsPlaying(id)

  const urlVideo = `https://www.iwara.tv/video/${id}`
  // api.Clipboard.write(urlVideo);
  await util.playWithMpv(urlVideo, null, localStorage.token)
  return
  actions.iw.getJSON(
    `https://api.iwara.tv/video/${id}`,
    async (status, res) => {
      if (status) {
        api.Front.showBanner("Error: ", status)
        return
      }
      if (
        res.message &&
        (res?.message?.trim()?.toLowerCase()?.includes("notfound") ||
          res?.message?.trim()?.toLowerCase()?.includes("private"))
      ) {
        api.Front.showPopup(`${res.message} for ${id}`)
        api.Clipboard.write(`https://www.iwara.tv/${id}`)
        return
      }
      if (res.message) {
        actions.iw.copyAndPlayVideo(id, index, isPlayWithMpv)
        return
      }
      if (res.embedUrl && !res.fileUrl) {
        api.Clipboard.write(res.embedUrl)
        return
      }
      const { fileUrl } = res
      const fileId = getFileId(fileUrl)
      if (!fileId || !fileUrl) {
        api.Front.showPopup("Not found requrement")
        return
      }
      // console.log((fileId + '_' + getExpire(fileUrl) + '_mSvL05GfEmeEmsEYfGCnVpEjYgTJraJN'))
      actions.iw.getJSON(
        fileUrl,
        (status2, res2) => {
          const json = res2
          // console.log(json)
          let i = json.length - 1
          for (let j = 0; j < json.length; j++) {
            if (
              actions.iw.vidResolution[index]
                .toLowerCase()
                .indexOf(json[j].name.toLowerCase()) != -1
            ) {
              i = j
              break
            }
          }
          const uri = `https:${json[i].src.download}`
          api.Clipboard.write(uri)
          if (isPlayWithMpv) {
            api.Front.showBanner("Opening mpv...")
            util.playWithMpv(uri, `https://www.iwara.tv/video/${id}`)
          }
        },
        await util.convertToSHA1(
          `${fileId}_${getExpire(fileUrl)}_mSvL05GfEmeEmsEYfGCnVpEjYgTJraJN`,
        ),
      )
    },
  )
}
actions.iw.likeCurrentVideo = (id) => {
  fetch(`https://api.iwara.tv/video/${id}/like`, {
    method: "post",
    headers: {
      Authorization: `Bearer ${localStorage.token}`,
    },
  })
}
actions.iw.showPlaylistMenu = () => {
  util.createHints("*[href*='video/']", async (element) => {
    let checkBoxes = []
    localStorage.token = await actions.iw.getAccessTokenFromIwara()
    const idVideo = actions.iw.getIdIwara(element.href)
    await fetch(`https://api.iwara.tv/light/playlists?id=${idVideo}`, {
      method: "get",
      headers: {
        Authorization: `Bearer ${localStorage.token}`,
      },
    })
      .then((res) => res.json())
      .then((data) => {
        for (const obj of data) {
          checkBoxes = [
            ...checkBoxes,
            {
              idPlaylist: obj.id,
              idVideo,
              isAdded: obj.added,
              title: obj.title,
            },
          ]
        }
      })
    actions.iw.createCheckBoxes(checkBoxes, true)
  })
}
actions.iw.playUrlsInClipboardWithMpv = () => {
  api.Clipboard.read((res) => {
    const urls = res.data.split("\n")
    for (const url of urls) {
      if (url.includes("iwara")) {
        actions.iw.copyAndPlayVideo(
          url.match(/video\/.+(\/)?/)[0].replace(/video\/|\/.+/g, ""),
        )
      } else {
        util.playWithMpv(url)
      }
    }
  })
}
actions.iw.playUrlsOnPageWithMpv = () => {
  let index = 0
  const urls = Array.from(document.querySelectorAll('a[href*="/video/"]'))
    .map((a) => actions.iw.getIdIwara(a.href))
    .filter((item, pos, self) => self.indexOf(item) == pos)
  actions.iw.copyAndPlayVideo(urls[0])
  actions.iw.getSocket().onmessage = (res) => {
    const data = JSON.parse(res.data)
    if (data.isContinue) {
      actions.iw.copyAndPlayVideo(urls[++index])
    } else if (index == urls.length - 1) {
      actions.iw.getSocket().close()
    }
  }
}
actions.iw.GoToMmdFansVid = (title, config) => {
  const authorName = config ? config.authorName : ""
  const page = config ? config.page : 0
  api.Front.showBanner("Searching...")
  let query = ""
  if (authorName) {
    query = encodeURI(
      `https://mmdfans.net/?query=author:${authorName}&order_by=time`,
    )
  } else {
    query = encodeURI(`https://mmdfans.net/?query=${title}`)
  }
  if (page) {
    query += `&page=${page}`
  }
  actions.getDOM(query, (s, res) => {
    if (s) {
      api.Front.showPopup(`Error:${s}`)
      return
    }
    const doc = res
    const videos = doc.querySelectorAll(".mdui-col > a")
    console.log(doc)
    console.log(videos)
    if (!videos || videos.length < 1) {
      const titleBackup = title
      title = title.replace(/ [^ ]*$/, "")
      if (!title || titleBackup == title) {
        api.Front.showPopup("Not found video")
        actions.iw.GoToMmdFansVid(titleBackup, { page: page + 1, authorName })
        return
      }
      api.Front.showBanner(`Not found, searching ${title}`)
      actions.iw.GoToMmdFansVid(title, false)
      return
    }
    let index = 0
    if (videos.length > 1) {
      api.Front.showBanner("Result have above 1 video")
      const vids = Array.from(doc.querySelectorAll(".mdui-grid-tile"))
      for (const i in vids) {
        if (vids[i].innerText.indexOf(title) != -1) {
          index = i
        }
      }
    }

    const openUrl = `https://mmdfans.net/${videos[index].href.match(/mmd\/.+/gi)[0]}`
    console.log(openUrl)
    window.open(openUrl)
  })
}
actions.iw.playUnseenVideosOnPage = () => {
  const unseenIds = Array.from(
    document.querySelectorAll('.videoTeaser a[href*="/video/"]'),
  )
    .map((a) => actions.iw.getIdIwara(a.href))
    .filter((id, idx, arr) => id && arr.indexOf(id) === idx && !isVideoSeen(id))

  unseenIds.forEach((id) => actions.iw.copyAndPlayVideo(id))
  api.Front.showBanner(`Queued ${unseenIds.length} unseen videos`)
}

actions.iw.toggleQueueHud = () => {
  toggleQueueHudVisibility()
}

actions.iw.getVideoTitle = async (id) =>
  await fetch(`https://api.iwara.tv/video/${id}`)
    .then((response) => response.json())
    .then((data) => data.title)
export default actions.iw
