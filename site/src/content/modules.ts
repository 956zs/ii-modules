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
  /** One short line: what the picture does not say. */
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
    about: {
      zh_TW: '點一下切換今天、本月、開機以來；右鍵看各應用用量。',
      en_US: 'Click for today, this month or since boot. Right-click for usage per app.',
    },
    where: { zh_TW: 'Bar', en_US: 'Bar' },
    shots: ['network_traffic-popup'],
    pill: 'network_traffic-pill',
  },
  battery_trend: {
    category: 'monitor',
    about: {
      zh_TW: '24 小時曲線、30 天區間、健康度和充放電紀錄。',
      en_US: 'A 24-hour curve, 30 days of ranges, health and charge history.',
    },
    where: { zh_TW: '電池圖示、側欄', en_US: 'Battery icon, sidebar' },
    shots: ['battery_trend-panel', 'battery_trend-popup'],
    pill: 'battery_trend-pill',
  },
  screentime: {
    category: 'monitor',
    about: {
      zh_TW: '每日排行、各時段用量、週報，保留 30 天。',
      en_US: 'Daily ranking, hourly use and a weekly report, kept for 30 days.',
    },
    where: { zh_TW: 'Bar、側欄', en_US: 'Bar, sidebar' },
    shots: ['screentime-panel', 'screentime-popup'],
    pill: 'screentime-pill',
  },
  memory_center: {
    category: 'monitor',
    about: {
      zh_TW: '方塊越大用得越多，點兩下結束程序。',
      en_US: 'Bigger block, more memory. Click twice to end a process.',
    },
    where: { zh_TW: 'Bar、側欄', en_US: 'Bar, sidebar' },
    shots: ['memory_center-panel', 'memory_center-popup'],
    pill: 'memory_center-pill',
  },
  discord_notifs: {
    category: 'notify',
    about: {
      zh_TW: '只讀桌面通知，不碰你的 Discord 帳號。',
      en_US: 'Reads desktop notifications only, never your Discord account.',
    },
    where: { zh_TW: '快捷鍵叫出的面板', en_US: 'A panel opened by a hotkey' },
    shots: ['discord_notifs-panel'],
  },
  inline_reply: {
    category: 'notify',
    about: {
      zh_TW: 'KDE Connect 之類能回覆的通知，不用開 App 就能回。',
      en_US: 'Answer notifications that take a reply, such as KDE Connect, without opening the app.',
    },
    where: { zh_TW: '通知彈窗、側欄', en_US: 'Notification popup, sidebar' },
    shots: ['inline_reply-popup'],
  },
  animation_tuner: {
    category: 'system',
    about: {
      zh_TW: '改桌面八組動畫的時長和曲線，先預覽再套用。',
      en_US: 'Retime the desktop’s eight animations. Preview, then apply.',
    },
    where: { zh_TW: '設定頁', en_US: 'Settings page' },
    shots: ['animation_tuner-page'],
  },
  aula_keys: {
    category: 'game',
    about: {
      zh_TW: '給 AULA 磁軸鍵盤用，預設只在打 osu! 時出現。',
      en_US: 'For AULA magnetic keyboards. Shows up only while you play osu! by default.',
    },
    where: { zh_TW: '螢幕角落、Bar', en_US: 'Screen corner, bar' },
    shots: ['aula_keys-overlay'],
    pill: 'aula_keys-pill',
  },
  osu_indicator: {
    category: 'game',
    about: {
      zh_TW: '打擊圈跟著遊玩狀態縮放並計時。',
      en_US: 'A hit circle that shrinks and times along with your play.',
    },
    where: { zh_TW: 'Bar', en_US: 'Bar' },
    shots: ['osu_indicator-popup'],
    pill: 'osu_indicator-pill',
  },
  clock_popup_slim: {
    category: 'bar',
    about: {
      zh_TW: '改時間格式、日期、間距和字級。',
      en_US: 'Change the time format, date, spacing and size.',
    },
    where: { zh_TW: 'Bar 時鐘', en_US: 'Bar clock' },
    shots: ['clock-pill'],
    pill: 'clock-pill',
  },
  indicator_tools: {
    category: 'bar',
    about: {
      zh_TW: '右鍵 Wi-Fi 或藍牙圖示，直接開完整選單。',
      en_US: 'Right-click Wi-Fi or Bluetooth for the full menu.',
    },
    where: { zh_TW: 'Bar 狀態圖示', en_US: 'Bar status icons' },
    shots: [],
  },
  adaptive_bar: {
    category: 'bar',
    about: {
      zh_TW: '螢幕太窄時自動收起圖示，不再重疊。',
      en_US: 'Folds icons on narrow screens so nothing overlaps.',
    },
    where: { zh_TW: 'Bar', en_US: 'Bar' },
    shots: [],
  },
  idle_modes: {
    category: 'system',
    about: {
      zh_TW: '鎖屏、關螢幕、休眠分成三段控制。',
      en_US: 'Lock, screen-off and sleep in three steps.',
    },
    where: { zh_TW: '側欄', en_US: 'Sidebar' },
    shots: [],
  },
  activewindow_fix: {
    category: 'system',
    about: {
      zh_TW: '換到外接螢幕後，視窗標題照常顯示。',
      en_US: 'Window titles stay right after a monitor swap.',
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
