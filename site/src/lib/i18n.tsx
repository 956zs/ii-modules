import { createContext, useContext, useEffect, useState } from 'react'

/** Locale keys deliberately match the registry's name/description keys. */
export type Locale = 'zh_TW' | 'en_US'

const STORAGE_KEY = 'iimp-locale'

const zh_TW = {
  htmlLang: 'zh-Hant',
  pageTitle: 'ii-modules：illogical-impulse 桌面的模塊商店',
  skipToContent: '跳到內容',
  // Header
  navModules: '模塊',
  navTry: '排 bar',
  navInstall: '安裝',
  navDocs: '文件',
  mainNav: '主選單',
  menu: '開啟選單',
  closeMenu: '關閉選單',
  sourceOnGitHub: 'GitHub 原始碼',
  switchLanguage: 'Switch to English',
  languageToggleLabel: 'EN',
  // Hero
  heroTitle: ['illogical-impulse', '桌面的模塊商店'],
  heroLead: (n: number) =>
    `${n} 個開源模塊，先看畫面再裝。一行指令裝好，移除後檔案照原樣還原。`,
  browseModules: '看全部模塊',
  installIimod: '安裝 iimod',
  wallpaperLegend: '換桌布',
  wallpaperNames: { dune: '沙丘', tea: '茶園', ice: '冰河湖', tulip: '鬱金香' },
  barWidgets: 'Bar 上的模塊',
  showPreview: (name: string) => `看「${name}」的畫面`,
  previewAlt: (name: string) => `「${name}」模塊的畫面`,
  // Store
  storeTitle: '每張圖，|都是模塊在桌面上的樣子',
  storeLead: '圖由模塊自己畫出，換一張桌布，顏色也跟著換。',
  filterLabel: '模塊分類',
  categoryAll: '全部',
  categories: { monitor: '監控', bar: 'Bar', notify: '通知', system: '系統', game: '遊戲' },
  plainTitle: '沒有獨立畫面的模塊',
  openDetails: (name: string) => `打開「${name}」`,
  loadingModules: '正在讀取模塊清單',
  registryErrorTitle: '讀不到模塊清單',
  registryErrorDescription: '可能是網路斷了，或伺服器暫時沒有回應。',
  reload: '重新載入',
  // Details
  factVersion: '版本',
  factWhere: '出現位置',
  factFiles: '會改的檔案',
  factFilesNone: '不改桌面原本的檔案',
  factNeeds: '需要先裝',
  factUses: '會用到',
  factLicense: '授權',
  capabilityInfo: {
    exec: '執行外部程式',
    network: '連網',
    'filesystem-write': '寫入自己設定以外的檔案',
    dbus: 'D-Bus 系統服務',
  } as Record<string, string>,
  newerSource: (source: string, released: string) =>
    `原始碼已經到 ${source}，還沒發佈。這行會裝 ${released}。`,
  notReleased: '還沒發佈，目前只能從原始碼安裝。',
  versionUnavailable: '暫時讀不到版本，請稍後再試。',
  readModuleDocs: '讀模塊說明',
  readModuleSource: '看原始碼',
  close: '關閉',
  // Copy
  copied: '已複製',
  copyFailed: '複製失敗，請手動選取',
  copyCommand: '複製指令',
  // Try bar
  tryTitle: '排一條自己的 bar',
  tryLead: '點模塊放上去，再點一次拿掉。下面會列出要跑的指令。',
  tryEmpty: 'Bar 是空的，點一個模塊放上來。',
  tryCopy: (n: number) => `複製 ${n} 行指令`,
  tryModules: '可以放上 bar 的模塊',
  tryCommands: '安裝指令',
  // Install
  installTitle: '裝一次 iimod，|之後每個模塊一行',
  installSteps: [
    { title: '安裝 iimod', body: '腳本會先核對 SHA256，再用 sudo 放進 /usr/local/bin。支援 Linux x86_64。' },
    { title: '貼上模塊的指令', body: '打開任何一個模塊都有它的安裝指令。裝到一半失敗會自動退回，桌面不會壞掉。' },
    { title: '桌面更新後跑一次 reapply', body: 'dots-hyprland 更新時會清掉模塊，`iimod reapply` 會全部裝回來。' },
  ],
  readInstaller: '讀安裝腳本',
  terminalLabel: 'iimod 的實際輸出',
  // Patches
  patchTitle: '改桌面檔案之前，|iimod 會先停下來',
  patchLead: (n: number, total: number) =>
    `${total} 個模塊裡有 ${n} 個要在桌面原本的檔案插幾行。沒加 \`--allow-patches\` 就不會裝。`,
  patchBody: '插入的每一段都有標記，移除模塊時只拿掉那幾段，檔案回到原本的內容。',
  patchFileLabel: '電量趨勢插進 BatteryIndicator.qml 的內容',
  readPatchDocs: '讀權限與修改說明',
  // Develop
  developTitle: '用一個 QML 檔|寫出自己的模塊',
  developLead:
    '`iimod init` 會產生能直接執行的範本，`validate` 檢查格式，`install` 裝到自己的桌面上看結果。',
  readDevelopGuide: '讀開發教學',
  readPublishGuide: '看怎麼發佈',
  developFileLabel: 'iimod init 產生的 bar.qml',
  developResult: '範本模塊在 bar 上的樣子',
  // Footer
  footerSite: '網站',
  footerDocs: '文件',
  docsInstall: '安裝與快速開始',
  docsDaily: '日常使用與更新',
  docsDevelop: '開發模塊',
  docsPublish: '發佈模塊',
  footerLegal: 'MIT 授權的社群專案，與 end-4 的 dots-hyprland 沒有隸屬關係。',
  footerRepo: '原始碼',
  footerSpec: '模塊規格',
  footerPhotos: '桌布照片的作者與授權',
}

export type Strings = typeof zh_TW

const en_US: Strings = {
  htmlLang: 'en',
  pageTitle: 'ii-modules: the module store for illogical-impulse desktops',
  skipToContent: 'Skip to content',
  navModules: 'Modules',
  navTry: 'Build a bar',
  navInstall: 'Install',
  navDocs: 'Docs',
  mainNav: 'Main',
  menu: 'Open menu',
  closeMenu: 'Close menu',
  sourceOnGitHub: 'Source on GitHub',
  switchLanguage: '切換為繁體中文',
  languageToggleLabel: '中文',
  heroTitle: ['The module store for', 'illogical-impulse desktops'],
  heroLead: (n: number) =>
    `${n} open-source modules you can see before you install. One command adds a module; uninstalling puts every file back.`,
  browseModules: 'Browse modules',
  installIimod: 'Install iimod',
  wallpaperLegend: 'Wallpaper',
  wallpaperNames: { dune: 'Dune', tea: 'Tea fields', ice: 'Glacier lagoon', tulip: 'Tulips' },
  barWidgets: 'Modules in the bar',
  showPreview: (name: string) => `Show ${name}`,
  previewAlt: (name: string) => `The ${name} module on screen`,
  storeTitle: 'Every picture is the module itself',
  storeLead: 'Each module drew its own picture. Change the wallpaper and they recolour with it.',
  filterLabel: 'Module category',
  categoryAll: 'All',
  categories: {
    monitor: 'Monitoring',
    bar: 'Bar',
    notify: 'Notifications',
    system: 'System',
    game: 'Gaming',
  },
  plainTitle: 'Modules without a window of their own',
  openDetails: (name: string) => `Open ${name}`,
  loadingModules: 'Loading the module list',
  registryErrorTitle: 'The module list did not load',
  registryErrorDescription: 'The network may be down, or the server is not answering right now.',
  reload: 'Reload the page',
  factVersion: 'Version',
  factWhere: 'Shows up in',
  factFiles: 'Files it changes',
  factFilesNone: 'Leaves the desktop’s own files alone',
  factNeeds: 'Needs',
  factUses: 'Uses',
  factLicense: 'License',
  capabilityInfo: {
    exec: 'External programs',
    network: 'The network',
    'filesystem-write': 'Files outside its own settings',
    dbus: 'D-Bus system services',
  },
  newerSource: (source: string, released: string) =>
    `The source is at ${source}, not released yet. This command installs ${released}.`,
  notReleased: 'Not released yet. For now it installs from source only.',
  versionUnavailable: 'The version could not be read. Please try again later.',
  readModuleDocs: 'Read the module docs',
  readModuleSource: 'View the source',
  close: 'Close',
  copied: 'Copied',
  copyFailed: 'Copy failed, please select it by hand',
  copyCommand: 'Copy command',
  tryTitle: 'Put together your own bar',
  tryLead: 'Click a module to add it, click again to take it off. The commands to run are listed below.',
  tryEmpty: 'The bar is empty. Click a module to add it.',
  tryCopy: (n: number) => (n === 1 ? 'Copy 1 command' : `Copy ${n} commands`),
  tryModules: 'Modules that fit in the bar',
  tryCommands: 'Install commands',
  installTitle: 'Install iimod once, then one line per module',
  installSteps: [
    {
      title: 'Install iimod',
      body: 'The script checks the SHA256 first, then uses sudo to put it in /usr/local/bin. Linux x86_64.',
    },
    {
      title: 'Paste a module’s command',
      body: 'Open any module to get its command. If an install fails halfway it rolls back, so the desktop keeps working.',
    },
    {
      title: 'Run reapply after a desktop update',
      body: 'A dots-hyprland update wipes modules. `iimod reapply` puts them all back.',
    },
  ],
  readInstaller: 'Read the script',
  terminalLabel: 'Real iimod output',
  patchTitle: 'iimod stops before it changes a desktop file',
  patchLead: (n: number, total: number) =>
    `${n} of the ${total} modules add a few lines to the desktop’s own files. Without \`--allow-patches\` they do not install.`,
  patchBody:
    'Every added block is marked. Uninstalling removes just those blocks, and the file is back to what it was.',
  patchFileLabel: 'What Battery Trend adds to BatteryIndicator.qml',
  readPatchDocs: 'Read about permissions',
  developTitle: 'Write your own module in one QML file',
  developLead:
    '`iimod init` makes a template that already runs, `validate` checks it, and `install` puts it on your own desktop.',
  readDevelopGuide: 'Read the developer guide',
  readPublishGuide: 'See how to publish',
  developFileLabel: 'The bar.qml that iimod init writes',
  developResult: 'The template module in the bar',
  footerSite: 'Site',
  footerDocs: 'Docs',
  docsInstall: 'Install and first steps',
  docsDaily: 'Everyday use and updates',
  docsDevelop: 'Write a module',
  docsPublish: 'Publish a module',
  footerLegal: 'A community project under the MIT license, not affiliated with end-4’s dots-hyprland.',
  footerRepo: 'Source code',
  footerSpec: 'Module spec',
  footerPhotos: 'Wallpaper photographers and licenses',
}

const dictionaries: Record<Locale, Strings> = { zh_TW, en_US }

/** Docs live at /docs/ (zh root) and /docs/en/ (English locale). */
export function docsUrl(locale: Locale): string {
  return locale === 'en_US' ? '/docs/en/' : '/docs/'
}

function detectLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'zh_TW' || stored === 'en_US') return stored
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh_TW' : 'en_US'
}

interface I18nContextValue {
  locale: Locale
  t: Strings
  toggleLocale: () => void
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale>(detectLocale)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, locale)
    document.documentElement.lang = dictionaries[locale].htmlLang
    document.title = dictionaries[locale].pageTitle
  }, [locale])

  return (
    <I18nContext.Provider
      value={{
        locale,
        t: dictionaries[locale],
        toggleLocale: () => setLocale((prev) => (prev === 'zh_TW' ? 'en_US' : 'zh_TW')),
      }}
    >
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within I18nProvider')
  return ctx
}
