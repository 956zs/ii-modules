import type { LocalizedString } from '@/lib/types'
import previews from './previews.json'

/**
 * Store copy for the first-party modules. `module.json` rejects unknown
 * fields, so the short wording, category and preview list live here. A module
 * without an entry still shows up, with its manifest name and description.
 */

export type Category = 'monitor' | 'bar' | 'notify' | 'system' | 'game'
export const CATEGORIES: readonly Category[] = ['monitor', 'bar', 'notify', 'system', 'game']

export type PreviewName = keyof typeof previews

type Text = Pick<LocalizedString, 'zh_TW' | 'en_US'>

export interface ModuleContent {
  category: Category
  /** One line under the name. */
  tag: Text
  /** Two or three sentences for the detail view. */
  about: Text
  /** Where it shows up on the desktop. */
  where: Text
  /** Previews, the card's picture first. */
  shots: readonly PreviewName[]
  /** Its widget in the bar, when it has one. */
  pill?: PreviewName
}

export const MODULE_CONTENT: Readonly<Record<string, ModuleContent>> = {
  network_traffic: {
    category: 'monitor',
    tag: { zh_TW: '即時網速、今日用量、應用排行', en_US: 'Live speed, usage today, top apps' },
    about: {
      zh_TW:
        '上傳、下載和延遲直接顯示在 bar 上。點一下切換今天、這個月或開機以來的用量，按右鍵展開各應用的排行。',
      en_US:
        'Upload, download and ping right in the bar. Click to switch between today, this month and since boot; right-click to list usage per app.',
    },
    where: { zh_TW: 'Bar', en_US: 'Bar' },
    shots: ['network_traffic-popup'],
    pill: 'network_traffic-pill',
  },
  battery_trend: {
    category: 'monitor',
    tag: { zh_TW: '電池曲線、健康度、耗電速率', en_US: 'Battery curve, health, drain rate' },
    about: {
      zh_TW:
        '取代原本的電池彈窗，加上 24 小時曲線、30 天每日區間、健康度和充放電紀錄。剩餘時間用最近 30 分鐘的實際耗電推算。',
      en_US:
        'Replaces the stock battery popup with a 24-hour curve, 30 days of daily ranges, health and charge sessions. Time left is worked out from the last 30 minutes of real drain.',
    },
    where: { zh_TW: '電池圖示、側欄', en_US: 'Battery icon, sidebar' },
    shots: ['battery_trend-panel', 'battery_trend-popup'],
    pill: 'battery_trend-pill',
  },
  screentime: {
    category: 'monitor',
    tag: { zh_TW: '每天用了哪些應用、各用多久', en_US: 'Which apps you used and for how long' },
    about: {
      zh_TW: '有每日排行、各時段長條圖和週報，保留 30 天。鎖屏與休眠的時間不算進去。',
      en_US:
        'A daily ranking, an hour-by-hour chart and a weekly report, kept for 30 days. Time spent locked or asleep is not counted.',
    },
    where: { zh_TW: 'Bar、側欄', en_US: 'Bar, sidebar' },
    shots: ['screentime-panel', 'screentime-popup'],
    pill: 'screentime-pill',
  },
  memory_center: {
    category: 'monitor',
    tag: { zh_TW: '哪個程序佔了多少記憶體', en_US: 'Which process holds how much memory' },
    about: {
      zh_TW: '每個方塊的面積就是一個程序的用量，點兩下可以結束自己的程序。整理 swap 和清除快取也在同一個面板。',
      en_US:
        'Each block is a process, sized by the memory it holds; click twice to end one of your own. Compacting swap and dropping caches sit in the same panel.',
    },
    where: { zh_TW: 'Bar、側欄', en_US: 'Bar, sidebar' },
    shots: ['memory_center-panel', 'memory_center-popup'],
    pill: 'memory_center-pill',
  },
  discord_notifs: {
    category: 'notify',
    tag: { zh_TW: 'Discord 通知分成私訊與伺服器', en_US: 'Discord notifications split by DM and server' },
    about: {
      zh_TW:
        '把錯過的 Discord 通知收在一個面板，分成全部、私訊、伺服器、其他。資料來自桌面通知，不會連到你的 Discord 帳號。',
      en_US:
        'Collects missed Discord notifications in one panel with All, DMs, Servers and Other tabs. It reads desktop notifications and never touches your Discord account.',
    },
    where: { zh_TW: '快捷鍵叫出的面板', en_US: 'A panel opened by a hotkey' },
    shots: ['discord_notifs-panel'],
  },
  animation_tuner: {
    category: 'system',
    tag: { zh_TW: '拖曳曲線調整桌面動畫', en_US: 'Drag a curve to retime the desktop' },
    about: {
      zh_TW: '調整整個桌面共用的八組動畫，時長和曲線都能改。可以先看預覽再套用，也能一次還原。',
      en_US:
        'Edits the eight animations the whole desktop shares, both length and curve. Preview before applying, and reset them all in one go.',
    },
    where: { zh_TW: '設定頁', en_US: 'Settings page' },
    shots: ['animation_tuner-page'],
  },
  aula_keys: {
    category: 'game',
    tag: { zh_TW: '在螢幕角落顯示按鍵深度與 KPS', en_US: 'Key travel and KPS in a screen corner' },
    about: {
      zh_TW:
        '給 AULA 磁軸鍵盤用的疊加層，顯示每個按鍵的鍵程、次數和 KPS。它不會擋住滑鼠點擊，預設只在打 osu! 時出現。',
      en_US:
        'An overlay for AULA magnetic keyboards showing travel, press counts and KPS per key. Clicks pass through it, and by default it only appears while you play osu!.',
    },
    where: { zh_TW: '螢幕角落、Bar', en_US: 'Screen corner, bar' },
    shots: ['aula_keys-overlay'],
    pill: 'aula_keys-pill',
  },
  osu_indicator: {
    category: 'game',
    tag: { zh_TW: '打圖中、選圖中、剛打完', en_US: 'Playing, picking a map, or just finished' },
    about: {
      zh_TW: 'Bar 上的打擊圈跟著遊玩狀態縮放並計時。滑過去會看到目前的圖和難度。',
      en_US:
        'A hit circle in the bar that shrinks and times along with your play. Hover it for the current map and difficulty.',
    },
    where: { zh_TW: 'Bar', en_US: 'Bar' },
    shots: ['osu_indicator-popup'],
    pill: 'osu_indicator-pill',
  },
  clock_popup_slim: {
    category: 'bar',
    tag: { zh_TW: '自訂 bar 時鐘的格式與大小', en_US: 'Your own format and size for the bar clock' },
    about: {
      zh_TW: '時間格式、日期、分隔符號、間距和字級都能改，也能精簡時鐘彈窗。目前是實驗性模塊。',
      en_US:
        'Change the time format, date, separator, spacing and text size, and slim down the clock popup. Still experimental.',
    },
    where: { zh_TW: 'Bar 時鐘', en_US: 'Bar clock' },
    shots: ['clock-pill'],
    pill: 'clock-pill',
  },
  indicator_tools: {
    category: 'bar',
    tag: { zh_TW: '右鍵 Wi-Fi 或藍牙圖示，直接開完整選單', en_US: 'Right-click Wi-Fi or Bluetooth for the full menu' },
    about: {
      zh_TW: '把 nm-applet 和 Blueman 的選單畫成和桌面同一套樣式，並收掉系統匣裡重複的圖示。',
      en_US:
        'Draws the nm-applet and Blueman menus in the desktop’s own style, and removes their duplicate tray icons.',
    },
    where: { zh_TW: 'Bar 狀態圖示', en_US: 'Bar status icons' },
    shots: [],
  },
  adaptive_bar: {
    category: 'bar',
    tag: { zh_TW: '螢幕太窄時自動收起圖示，不再重疊', en_US: 'Folds icons on narrow screens so nothing overlaps' },
    about: {
      zh_TW: '右側放不下時，先收起系統匣圖示，再對稱縮窄中間區塊。寬螢幕上看起來和原本一樣。',
      en_US:
        'When the right side runs out of room it folds tray icons first, then narrows the middle evenly. On wide screens nothing changes.',
    },
    where: { zh_TW: 'Bar', en_US: 'Bar' },
    shots: [],
  },
  idle_modes: {
    category: 'system',
    tag: { zh_TW: '鎖屏、關螢幕、休眠分成三段控制', en_US: 'Lock, screen-off and sleep in three steps' },
    about: {
      zh_TW: '把「保持喚醒」從開關變成三段，可以只擋休眠、照常鎖屏。重開機後會記住上次的選擇。',
      en_US:
        'Turns “keep awake” into three steps, so you can block sleep and still lock. It remembers your choice after a reboot.',
    },
    where: { zh_TW: '側欄', en_US: 'Sidebar' },
    shots: [],
  },
  activewindow_fix: {
    category: 'system',
    tag: { zh_TW: '換到外接螢幕後，視窗標題照常顯示', en_US: 'Window titles stay right after a monitor swap' },
    about: {
      zh_TW: '從內建螢幕換到外接螢幕後，bar 有時只會顯示「工作區 N」。裝上後會顯示正確的視窗標題。',
      en_US:
        'After moving from the built-in screen to an external one, the bar can show only “Workspace N”. This puts the window title back.',
    },
    where: { zh_TW: 'Bar 視窗標題', en_US: 'Bar window title' },
    shots: [],
  },
}

/** Order of the store grid. Unlisted modules follow in registry order. */
export const MODULE_ORDER: readonly string[] = Object.keys(MODULE_CONTENT)

export function moduleContent(id: string): ModuleContent | undefined {
  return Object.hasOwn(MODULE_CONTENT, id) ? MODULE_CONTENT[id] : undefined
}

export function sortModules<T extends { id: string }>(modules: readonly T[]): T[] {
  const rank = (id: string) => {
    const index = MODULE_ORDER.indexOf(id)
    return index === -1 ? MODULE_ORDER.length : index
  }
  return [...modules].sort((a, b) => rank(a.id) - rank(b.id))
}
