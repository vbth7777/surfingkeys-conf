import webActions from "./actions.js"
import { PLAY_VIDEO_MPV_ALIAS } from "../global/constants.js"

export default [
  {
    leader: "",
    alias: PLAY_VIDEO_MPV_ALIAS,
    description: "Open With MPV",
    callback: () => {
      webActions.hz.openCurrentVideoWithMPV()
    },
  },
]
