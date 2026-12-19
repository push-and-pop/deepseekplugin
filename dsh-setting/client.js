window.__ModuleLoader__.load({
  id: '@local/dsh-setting',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } = React

    const PLUGIN_NS = 'dsh-setting'
    const LOCALE_NS = 'dshSetting'
    const DIRECT_PROVIDERS = new Set(['deepseek-official', 'deepseek-account'])
    const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
    const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/
    const RESERVED = new Set([
      'connection', 'content-length', 'host', 'keep-alive', 'proxy-connection',
      'te', 'trailer', 'transfer-encoding', 'upgrade', 'user-agent',
    ])
    const SENSITIVE_NAME = /(?:authorization|cookie|api[-_]?key|token|secret|password)/i

    const en = {
      title: 'Headers & User-Agent',
      headerCount: '{count} configured',
      add: 'Add header',
      edit: 'Edit',
      override: 'Override',
      set: 'Set',
      remove: 'Delete',
      reset: 'Reset',
      save: 'Save',
      saving: 'Saving…',
      cancel: 'Cancel',
      show: 'Show',
      hide: 'Hide',
      name: 'Header name',
      value: 'Header value',
      loading: 'Loading request settings…',
      retry: 'Retry',
      loadFailed: 'Could not load request settings.',
      empty: 'No custom headers for this provider.',
      readOnly: 'The settings document is read-only. Request settings cannot be changed.',
      hintProfile: 'These headers are sent with this provider’s model requests and saved in its provider configuration.',
      hintPlugin: 'These headers are sent with this provider’s model requests and stored in the dsh-setting plugin configuration.',
      saved: 'Header saved.',
      removed: 'Header deleted.',
      resetDone: 'Header reset to the inherited value.',
      inherited: 'Inherited',
      overridden: 'Overridden',
      nameRequired: 'Enter a header name.',
      nameInvalid: 'Enter a valid HTTP header name (letters, digits, and token punctuation).',
      nameReserved: 'This name is reserved by the app. Set User-Agent in its own field; other transport headers cannot be customized.',
      valueInvalid: 'Enter a single-line value without control characters; only Latin-1 characters are supported.',
      nameDuplicate: 'A header with this name already exists. Edit the existing row instead.',
      namePlaceholder: 'X-Custom-Header',
      valuePlaceholder: 'Header value',
      emptyValue: '(empty)',
      saveFailed: 'Could not save the header: {message}',
      deleteFailed: 'Could not delete the header: {message}',
      userAgentDefault: 'App default',
      userAgentPlaceholder: 'App default User-Agent',
      userAgentHint: 'Stored in the dsh-setting plugin configuration and sent with this provider’s model requests. Leave empty to use the app default.',
      userAgentSaved: 'User-Agent saved.',
      userAgentCleared: 'User-Agent reset to the app default.',
      userAgentResetDone: 'User-Agent reset to the inherited value.',
      userAgentInvalid: 'Enter a single-line User-Agent without control characters; only Latin-1 characters are supported.',
      userAgentSaveFailed: 'Could not save User-Agent: {message}',
      userAgentDeleteFailed: 'Could not reset User-Agent: {message}',
      conflict: 'Settings changed elsewhere. Current values were reloaded; try again.',
      providerUnavailable: 'The settings for this provider are unavailable.',
      pluginUnavailable: 'The dsh-setting settings namespace is unavailable. Reload the page or reinstall the plugin.',
    }

    const zh = {
      title: '请求头与 User-Agent',
      headerCount: '已配置 {count} 项',
      add: '添加请求头',
      edit: '编辑',
      override: '覆盖',
      set: '设置',
      remove: '删除',
      reset: '重置',
      save: '保存',
      saving: '正在保存…',
      cancel: '取消',
      show: '显示',
      hide: '隐藏',
      name: '请求头名称',
      value: '请求头值',
      loading: '正在加载请求设置…',
      retry: '重试',
      loadFailed: '无法加载请求设置。',
      empty: '此提供商还没有自定义请求头。',
      readOnly: '设置文档为只读，无法修改请求设置。',
      hintProfile: '这些请求头会随该提供商的模型请求发送，并保存在此提供商的配置中。',
      hintPlugin: '这些请求头会随该提供商的模型请求发送，并保存在 dsh-setting 插件配置中。',
      saved: '请求头已保存。',
      removed: '请求头已删除。',
      resetDone: '请求头已重置为继承值。',
      inherited: '继承',
      overridden: '已覆盖',
      nameRequired: '请输入请求头名称。',
      nameInvalid: '请输入有效的 HTTP 请求头名称（仅限字母、数字和令牌符号）。',
      nameReserved: '该名称由应用保留。请在单独的输入项中设置 User-Agent；其他传输请求头不能自定义。',
      valueInvalid: '请输入单行值，不能包含控制字符；仅支持 Latin-1 字符。',
      nameDuplicate: '已存在同名请求头，请编辑现有行。',
      namePlaceholder: 'X-Custom-Header',
      valuePlaceholder: '请求头值',
      emptyValue: '（空）',
      saveFailed: '无法保存请求头：{message}',
      deleteFailed: '无法删除请求头：{message}',
      userAgentDefault: '应用默认值',
      userAgentPlaceholder: '应用默认 User-Agent',
      userAgentHint: '保存在 dsh-setting 插件配置中，并随该提供商的模型请求发送。留空使用应用默认值。',
      userAgentSaved: 'User-Agent 已保存。',
      userAgentCleared: 'User-Agent 已重置为应用默认值。',
      userAgentResetDone: 'User-Agent 已重置为继承值。',
      userAgentInvalid: '请输入单行 User-Agent，不能包含控制字符；仅支持 Latin-1 字符。',
      userAgentSaveFailed: '无法保存 User-Agent：{message}',
      userAgentDeleteFailed: '无法重置 User-Agent：{message}',
      conflict: '设置已在其他地方更改，已重新加载当前值，请重试。',
      providerUnavailable: '无法读取此提供商的设置。',
      pluginUnavailable: 'dsh-setting 设置命名空间不可用，请刷新页面或重新安装插件。',
    }

    const sessionEn = {
      menu: 'Delete session',
      title: 'Delete this session permanently?',
      desc: '“{title}” and its subagent sessions will be permanently deleted. This cannot be undone.',
      descUntitled: 'This session and its subagent sessions will be permanently deleted. This cannot be undone.',
      untitled: 'Untitled session',
      cancel: 'Cancel',
      confirm: 'Delete permanently',
      deleting: 'Deleting…',
      busy: 'This session is open or running. Switch to another session and restart DSH before deleting it.',
      notFound: 'This session no longer exists.',
      forbidden: 'Only an owner can delete sessions.',
      failed: 'Could not delete the session: {message}',
      network: 'Could not reach the Host to delete the session.',
    }

    const sessionZh = {
      menu: '删除会话',
      title: '永久删除此会话？',
      desc: '“{title}”及其子代理会话将被永久删除，且无法恢复。',
      descUntitled: '此会话及其子代理会话将被永久删除，且无法恢复。',
      untitled: '未命名会话',
      cancel: '取消',
      confirm: '永久删除',
      deleting: '正在删除…',
      busy: '此会话正在打开或运行。请先切换到其他会话并重启 DSH，再删除它。',
      notFound: '此会话已不存在。',
      forbidden: '只有所有者可以删除会话。',
      failed: '无法删除会话：{message}',
      network: '无法连接 Host 来删除会话。',
    }

    const remoteEn = {
      nav: 'Remote access',
      title: 'Remote access',
      intro: 'Reach this DSH from a phone on your Tailscale network through a private HTTPS link and one-use QR sign-in.',
      loading: 'Checking Tailscale status…',
      ready: 'Tailscale is ready. Enable remote access to start a private HTTPS link for this DSH.',
      notInstalled: 'Tailscale was not found on this computer. Install and sign in to Tailscale, then retry.',
      needsLogin: 'Tailscale is not signed in. Sign in on this computer, then retry.',
      offline: 'Tailscale is offline. Connect this computer to your tailnet, then retry.',
      running: 'Remote access is on. Scan the QR code from a phone on the same tailnet.',
      autoRetry: 'Remote access is saved as enabled. DSH keeps retrying while Tailscale is not ready.',
      localOnly: 'Remote access is on.',
      enable: 'Enable remote access',
      disable: 'Disable remote access',
      starting: 'Starting…',
      stopping: 'Stopping…',
      creatingQr: 'Creating a sign-in QR code…',
      qrAlt: 'Remote sign-in QR code',
      refreshQr: 'Refresh QR code',
      expires: 'QR code expires in {seconds}s',
      expired: 'The QR code expired. Refresh it to sign in again.',
      qrNotice: 'The invitation is single-use. Do not share or screenshot the QR code.',
      qrFailed: 'Could not create a sign-in QR code: {message}',
      devicesTitle: 'Connected devices',
      devicesIntro: 'Browsers signed in through Remote access. Signing out revokes their login and requires a new QR code to reconnect.',
      devicesLoading: 'Loading connected devices…',
      devicesEmpty: 'No connected devices.',
      devicesFailed: 'Could not read connected devices: {message}',
      devicesNoAccess: 'This browser does not have permission to manage connected devices.',
      devicesRefresh: 'Refresh',
      devicesCurrent: 'Current browser',
      devicesHost: 'This computer',
      devicesPairing: 'Awaiting approval',
      devicesWaiting: 'Waiting for connection',
      devicesLive: 'Online',
      devicesOffline: 'Offline',
      devicesUnknown: 'Connected',
      devicesBrowserOnPlatform: '{browser} · {platform}',
      devicesKindOnPlatform: '{kind} · {platform}',
      devicesLastLogin: 'Last sign-in: {date}',
      kindPhone: 'Phone',
      kindDesktop: 'Desktop',
      kindBrowser: 'Browser',
      kindUnknown: 'Device',
      logout: 'Sign out',
      logoutTitle: 'Sign out {name}?',
      logoutBody: 'That browser will be signed out and must scan a new QR code to connect again.',
      logoutAction: 'Sign out',
      logoutDone: 'Signed out {name}.',
      logoutFailed: 'Could not sign out {name}.',
      clearOthers: 'Clear other connections',
      clearing: 'Clearing…',
      clearTitle: 'Clear other connections?',
      clearBody: 'All other signed-in devices will be signed out. They will need a new QR code to connect again. This browser and this computer stay signed in.',
      clearConfirm: 'Clear other connections',
      clearDone: 'Signed out {count} other connection(s).',
      clearNone: 'There are no other connections to clear.',
      clearPartial: 'Signed out {count} connection(s); {failed} could not be cleared.',
      clearFailed: 'Could not clear other connections.',
      cancel: 'Cancel',
      errorBusyPort: 'Tailscale Serve port 8443 is already used by another listener.',
      errorFunnel: 'Tailscale Funnel is enabled on the selected port. Disable it before enabling remote access.',
      errorInvalidDns: 'Tailscale returned an invalid MagicDNS name.',
      errorServeExited: 'The Tailscale Serve listener exited unexpectedly. Try again.',
      errorStartTimeout: 'Tailscale did not start the Serve listener in time. Try again.',
      errorCommandFailed: 'Tailscale did not complete the request. Make sure the computer is connected and try again.',
      errorUnsupportedListener: 'This DSH listener is not a loopback HTTP server, so Tailscale Serve cannot share it.',
      errorUpgradeRequired: 'This DSH version does not support the managed remote-origin hooks.',
      errorStateSave: 'Could not save the remote-access setting. Check the DSH home directory and try again.',
      errorForbidden: 'Remote-access controls are available only from the local authenticated browser.',
      errorUnauthorized: 'The browser is not authorized to manage remote access. Reload DSH and try again.',
      errorRequest: 'The remote-access request was not accepted.',
      errorDisposed: 'The remote-access manager is shutting down.',
      errorGeneric: 'Remote access failed ({code}).',
      errorQuery: 'Could not read Tailscale status from DSH.',
      errorOperation: 'The remote-access operation failed.',
    }

    const remoteZh = {
      nav: '远程访问',
      title: '远程访问',
      intro: '通过私有 HTTPS 链路和一次性二维码登录，从同一 Tailscale 网络中的手机访问此 DSH。',
      loading: '正在检查 Tailscale 状态…',
      ready: 'Tailscale 已就绪。开启远程访问后，DSH 会创建私有 HTTPS 访问入口。',
      notInstalled: '此电脑未找到 Tailscale。请先安装并登录 Tailscale，然后重试。',
      needsLogin: 'Tailscale 尚未登录。请先在此电脑登录 Tailscale，然后重试。',
      offline: 'Tailscale 当前离线。请先让此电脑连接到你的 tailnet，然后重试。',
      running: '远程访问已开启。请用同一 tailnet 中的手机扫描二维码登录。',
      autoRetry: '远程访问已保存为开启状态，DSH 会在 Tailscale 就绪前持续重试。',
      localOnly: '远程访问已开启。',
      enable: '开启远程访问',
      disable: '关闭远程访问',
      starting: '正在开启…',
      stopping: '正在关闭…',
      creatingQr: '正在生成登录二维码…',
      qrAlt: '远程登录二维码',
      refreshQr: '刷新二维码',
      expires: '二维码将在 {seconds} 秒后过期',
      expired: '二维码已过期，请刷新后重新登录。',
      qrNotice: '登录邀请仅可使用一次，请勿分享或截图二维码。',
      qrFailed: '无法生成登录二维码：{message}',
      devicesTitle: '已连接设备',
      devicesIntro: '通过远程访问登录的浏览器。退出登录会撤销该设备的登录凭证，再次连接需要新的二维码。',
      devicesLoading: '正在读取已连接设备…',
      devicesEmpty: '暂无已连接设备。',
      devicesFailed: '无法读取已连接设备：{message}',
      devicesNoAccess: '当前浏览器没有管理已连接设备的权限。',
      devicesRefresh: '刷新',
      devicesCurrent: '当前浏览器',
      devicesHost: '此电脑',
      devicesPairing: '等待批准',
      devicesWaiting: '等待连接',
      devicesLive: '在线',
      devicesOffline: '离线',
      devicesUnknown: '已连接',
      devicesBrowserOnPlatform: '{browser} · {platform}',
      devicesKindOnPlatform: '{kind} · {platform}',
      devicesLastLogin: '上次登录：{date}',
      kindPhone: '手机',
      kindDesktop: '桌面设备',
      kindBrowser: '浏览器',
      kindUnknown: '设备',
      logout: '退出登录',
      logoutTitle: '退出 {name} 的登录？',
      logoutBody: '该浏览器将被退出登录，再次连接需要重新扫描二维码。',
      logoutAction: '退出登录',
      logoutDone: '已退出 {name} 的登录。',
      logoutFailed: '无法退出 {name} 的登录。',
      clearOthers: '清除其他连接',
      clearing: '正在清除…',
      clearTitle: '清除其他连接？',
      clearBody: '其他已登录设备都将被退出登录，并需要重新扫描二维码才能连接。当前浏览器和此电脑不受影响。',
      clearConfirm: '清除其他连接',
      clearDone: '已退出 {count} 个其他连接。',
      clearNone: '没有其他可清除的连接。',
      clearPartial: '已退出 {count} 个连接，另有 {failed} 个未能清除。',
      clearFailed: '无法清除其他连接。',
      cancel: '取消',
      errorBusyPort: 'Tailscale Serve 端口 8443 已被其他监听占用。',
      errorFunnel: '当前端口启用了 Tailscale Funnel。请先关闭 Funnel，再开启远程访问。',
      errorInvalidDns: 'Tailscale 返回了无效的 MagicDNS 名称。',
      errorServeExited: 'Tailscale Serve 监听意外退出，请重试。',
      errorStartTimeout: 'Tailscale 未在限定时间内启动监听，请重试。',
      errorCommandFailed: 'Tailscale 未能完成请求。请确认网络连接后重试。',
      errorUnsupportedListener: '当前 DSH 监听入口不是回环 HTTP 服务，Tailscale Serve 无法共享它。',
      errorUpgradeRequired: '此 DSH 版本不支持远程来源所需的接入钩子。',
      errorStateSave: '无法保存远程访问设置，请检查 DSH 主目录后重试。',
      errorForbidden: '只能在本地已认证的浏览器中控制远程访问。',
      errorUnauthorized: '当前浏览器没有管理远程访问的权限，请刷新 DSH 后重试。',
      errorRequest: '远程访问请求未被接受。',
      errorDisposed: '远程访问管理器正在关闭。',
      errorGeneric: '远程访问失败（{code}）。',
      errorQuery: '无法从 DSH 读取 Tailscale 状态。',
      errorOperation: '远程访问操作失败。',
    }

    const CSS = [
      '.dsh-setting-headers { display: flex; flex-direction: column; gap: 8px; color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 18px; }',
      '.dsh-setting-trigger { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; padding: 2px 0; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer; }',
      '.dsh-setting-trigger:hover { color: var(--dsw-alias-label-primary); }',
      '.dsh-setting-chevron { width: 12px; height: 12px; flex: none; transition: transform 120ms ease; }',
      '.dsh-setting-chevron[data-open="true"] { transform: rotate(90deg); }',
      '.dsh-setting-count { min-width: 16px; padding: 0 5px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); text-align: center; font-size: 11px; line-height: 16px; }',
      '.dsh-setting-body { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }',
      '.dsh-setting-body[hidden] { display: none; }',
      '.dsh-setting-col { display: flex; flex-direction: column; gap: 6px; }',
      '.dsh-setting-hint { margin: 0; color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-divider { height: 1px; margin: 2px 0; background: var(--dsw-alias-border-l1); }',
      '.dsh-setting-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }',
      '.dsh-setting-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-height: 26px; }',
      '.dsh-setting-name { color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; }',
      '.dsh-setting-value { flex: 1 1 140px; min-width: 0; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.dsh-setting-badges { display: inline-flex; gap: 4px; }',
      '.dsh-setting-badge { padding: 0 4px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 4px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }',
      '.dsh-setting-actions { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }',
      '.dsh-setting-button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; height: 26px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer; white-space: nowrap; }',
      '.dsh-setting-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }',
      '.dsh-setting-button:disabled { opacity: 0.5; cursor: default; }',
      '.dsh-setting-button-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }',
      '.dsh-setting-button-danger { color: var(--dsw-alias-state-error-primary); }',
      '.dsh-setting-trigger:focus-visible, .dsh-setting-button:focus-visible, .dsh-setting-input:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary); }',
      '.dsh-setting-editor { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); }',
      '.dsh-setting-fields { display: flex; flex-wrap: wrap; gap: 8px; }',
      '.dsh-setting-field { display: flex; flex: 1 1 180px; flex-direction: column; gap: 4px; min-width: 0; }',
      '.dsh-setting-label { color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-input { box-sizing: border-box; width: 100%; min-width: 0; height: 30px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; }',
      '.dsh-setting-input:focus-visible { border-color: var(--dsw-alias-brand-primary); }',
      '.dsh-setting-input:disabled, .dsh-setting-input[readonly] { color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-inline { display: flex; align-items: center; gap: 6px; min-width: 0; }',
      '.dsh-setting-footer { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.dsh-setting-error { margin: 0; color: var(--dsw-alias-state-error-primary); }',
      '.dsh-setting-success { margin: 0; color: var(--dsw-alias-state-success-primary); }',
      '.dsh-setting-notice { margin: 0; padding: 6px 8px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
    ].join('\n')

    const MENU_CSS = [
      '.dsh-setting-menu-item { box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; text-align: left; white-space: nowrap; cursor: pointer; }',
      '.dsh-setting-menu-item:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.dsh-setting-menu-item:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary); }',
      '.dsh-setting-menu-danger { color: var(--dsw-alias-state-error-primary); }',
    ].join('\n')

    const SESSION_MODAL_CSS = [
      '.dsh-setting-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 70%, transparent); }',
      '.dsh-setting-modal { box-sizing: border-box; width: min(440px, 100%); display: flex; flex-direction: column; gap: 12px; padding: 20px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); }',
      '.dsh-setting-modal-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }',
      '.dsh-setting-modal-desc { margin: 0; font-size: 13px; line-height: 21px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }',
      '.dsh-setting-modal-button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; height: 34px; padding: 0 14px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }',
      '.dsh-setting-modal-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }',
      '.dsh-setting-modal-button:disabled { opacity: 0.5; cursor: default; }',
      '.dsh-setting-modal-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.dsh-setting-modal-button:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary); }',
      '.dsh-setting-modal-error { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); }',
    ].join('\n')

    const REMOTE_CSS = [
      '.dsh-setting-remote-section { max-width: 720px; display: flex; flex-direction: column; gap: 18px; color: var(--dsw-alias-label-primary); }',
      '.dsh-setting-remote-head { display: flex; flex-direction: column; gap: 6px; }',
      '.dsh-setting-remote-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }',
      '.dsh-setting-remote-intro { margin: 0; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-remote-card { display: flex; flex-direction: column; gap: 14px; padding: 16px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }',
      '.dsh-setting-remote-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; justify-content: space-between; }',
      '.dsh-setting-remote-status { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); }',
      '.dsh-setting-remote-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-remote-error { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); }',
      '.dsh-setting-remote-button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; height: 32px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 7px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; white-space: nowrap; }',
      '.dsh-setting-remote-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }',
      '.dsh-setting-remote-button:disabled { opacity: 0.5; cursor: default; }',
      '.dsh-setting-remote-button-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }',
      '.dsh-setting-remote-button:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary); }',
      '.dsh-setting-remote-qr-wrap { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 12px 0 4px; }',
      '.dsh-setting-remote-qr { box-sizing: content-box; padding: 12px; border-radius: 8px; background: #fff; line-height: 0; }',
      '.dsh-setting-remote-qr svg { display: block; width: 220px; height: 220px; }',
      '.dsh-setting-remote-count { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); text-align: center; }',
      '.dsh-setting-remote-button-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.dsh-setting-remote-devices-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }',
      '.dsh-setting-remote-device-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }',
      '.dsh-setting-remote-device-list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; border-top: 0.5px solid var(--dsw-alias-border-l1); }',
      '.dsh-setting-remote-device { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l1); }',
      '.dsh-setting-remote-device-info { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1 1 200px; }',
      '.dsh-setting-remote-device-name { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }',
      '.dsh-setting-remote-device-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 7px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-remote-device-badge { padding: 0 6px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-setting-remote-device-badge[data-live="true"] { color: var(--dsw-alias-brand-primary); }',
      '.dsh-setting-remote-device-actions { display: flex; align-items: center; flex: none; }',
    ].join('\n')

    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key)
    }

    function asObject(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
    }

    function asHeaderMap(value) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
      const result = {}
      for (const [name, entry] of Object.entries(value)) {
        if (typeof entry === 'string') result[name] = entry
      }
      return result
    }

    function getPath(value, path) {
      let cursor = value
      for (const key of path) {
        if (cursor === null || typeof cursor !== 'object' || !hasOwn(cursor, key)) return undefined
        cursor = cursor[key]
      }
      return cursor
    }

    function errorMessage(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function formatMessage(template, message) {
      return template.split('{message}').join(message)
    }

    function formatNamed(template, values) {
      let result = template
      for (const [name, value] of Object.entries(values)) result = result.split(`{${name}}`).join(String(value))
      return result
    }

    function validateDraftHeader(rawName, rawValue, allowReserved) {
      const name = typeof rawName === 'string' ? rawName.trim() : ''
      if (name.length === 0) return 'nameRequired'
      if (!HEADER_NAME.test(name)) return 'nameInvalid'
      // Existing profile headers may legitimately use transport names that the
      // provider's own adapter accepts (for example a deployment-set Host).
      // Editing one must stay possible; adding a new reserved name cannot.
      if (!allowReserved && RESERVED.has(name.toLowerCase())) return 'nameReserved'
      const value = typeof rawValue === 'string' ? rawValue.trim() : ''
      if (!HEADER_VALUE.test(value)) return 'valueInvalid'
      return undefined
    }

    function validateUserAgent(rawValue) {
      const value = typeof rawValue === 'string' ? rawValue.trim() : ''
      return HEADER_VALUE.test(value) ? undefined : 'userAgentInvalid'
    }

    function isSensitiveName(name) {
      return SENSITIVE_NAME.test(name)
    }

    /** One shared settings snapshot for every provider card on the Models page. */
    function createHeaderStore(remote) {
      let state = { status: 'idle', writable: false, namespaces: {}, error: null }
      const listeners = new Set()
      let inFlight = null
      let pending = false

      const setState = (next) => {
        state = next
        for (const listener of [...listeners]) listener()
      }

      const fetchState = async () => {
        try {
          const response = await remote.settings.describe()
          if (!response.ok) throw new Error(response.error && response.error.message ? response.error.message : 'Request rejected.')
          const namespaces = {}
          for (const namespace of response.value.namespaces || []) namespaces[namespace.ns] = namespace
          setState({
            status: 'ready',
            writable: response.value.writable === true,
            namespaces,
            error: null,
          })
        } catch (error) {
          setState({
            ...state,
            status: state.status === 'ready' ? 'ready' : 'error',
            error: errorMessage(error),
          })
        }
      }

      const load = () => {
        if (inFlight) {
          pending = true
          return inFlight
        }
        if (state.status === 'idle' || state.status === 'error') {
          setState({ ...state, status: 'loading', error: null })
        }
        inFlight = fetchState().finally(() => {
          inFlight = null
          if (pending) {
            pending = false
            void load()
          }
        })
        return inFlight
      }

      return {
        getSnapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        ensure: () => {
          if (state.status === 'idle' || state.status === 'error') void load()
        },
        load,
        invalidate: () => {
          if (state.status === 'idle' && listeners.size === 0) return
          void load()
        },
        mutate: async (ns, ops, expectedRevision) => {
          try {
            const response = await remote.settings.mutate(ns, ops, expectedRevision)
            if (!response.ok) {
              return {
                ok: false,
                code: response.error && response.error.code,
                message: response.error && response.error.message ? response.error.message : 'Request rejected.',
              }
            }
            const view = response.value
            setState({
              ...state,
              status: 'ready',
              namespaces: { ...state.namespaces, [view.ns]: view },
              error: null,
            })
            return { ok: true, value: view }
          } catch (error) {
            return { ok: false, message: errorMessage(error) }
          }
        },
      }
    }

    function sourceFor(mode, provider) {
      if (mode === 'plugin') {
        if (!DIRECT_PROVIDERS.has(provider.provider)) return null
        return { ns: PLUGIN_NS, path: ['headers', provider.provider], mode }
      }
      if (typeof provider.settingsNs !== 'string' || provider.settingsNs.length === 0) return null
      return {
        ns: provider.settingsNs,
        path: [...(Array.isArray(provider.settingsPath) ? provider.settingsPath : []), 'headers'],
        mode,
      }
    }

    function HeaderEditor(props) {
      const { store, t, provider, configured, mode } = props
      const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      const bodyId = useId()
      const [open, setOpen] = useState(false)
      const [editing, setEditing] = useState(null)
      const [editingUserAgent, setEditingUserAgent] = useState(null)
      const [showValue, setShowValue] = useState(false)
      const [busy, setBusy] = useState(false)
      const busyRef = useRef(false)
      const [notice, setNotice] = useState(null)
      const [failure, setFailure] = useState(null)

      useEffect(() => { store.ensure() }, [store])

      const source = sourceFor(mode, provider)
      const namespace = source ? snapshot.namespaces[source.ns] : undefined
      const pluginNamespace = snapshot.namespaces[PLUGIN_NS]
      const effective = namespace && source ? asHeaderMap(getPath(namespace.value, source.path)) : {}
      const userHeaders = namespace && source ? asHeaderMap(getPath(namespace.user, source.path)) : {}
      const baseHeaders = namespace && source ? asHeaderMap(getPath(namespace.base, source.path)) : {}
      const names = Object.keys(effective).sort((left, right) => left.localeCompare(right))
      const userAgentPath = ['userAgents', provider.provider]
      const rawUserAgent = pluginNamespace ? getPath(pluginNamespace.value, userAgentPath) : undefined
      const userAgent = typeof rawUserAgent === 'string' ? rawUserAgent : ''
      const userAgentInBase = pluginNamespace
        ? typeof getPath(pluginNamespace.base, userAgentPath) === 'string'
        : false
      const userAgentInUser = pluginNamespace
        ? typeof getPath(pluginNamespace.user, userAgentPath) === 'string'
        : false
      const configuredCount = names.length + (userAgent.length > 0 ? 1 : 0)
      const readOnly = !snapshot.writable
      const loading = snapshot.status === 'idle' || snapshot.status === 'loading'
      const loadError = snapshot.error

      const beginAdd = () => {
        if (busyRef.current || readOnly) return
        setEditingUserAgent(null)
        setEditing({ kind: 'add', name: '', value: '' })
        setShowValue(true)
        setFailure(null)
        setNotice(null)
      }

      const beginEdit = (name, value) => {
        if (busyRef.current || readOnly) return
        setEditingUserAgent(null)
        setEditing({ kind: 'edit', originalName: name, name, value })
        setShowValue(!isSensitiveName(name))
        setFailure(null)
        setNotice(null)
      }

      const cancelEditing = () => {
        if (busyRef.current) return
        setEditing(null)
        setFailure(null)
      }

      const saveEditing = async () => {
        if (busyRef.current || readOnly || !namespace || !source || editing === null) return
        const name = editing.name.trim()
        const value = editing.value.trim()
        const existingProfileHeader = mode === 'profile' && editing.kind === 'edit'
        const problem = validateDraftHeader(name, value, existingProfileHeader)
        if (problem !== undefined) {
          setFailure(t(problem))
          return
        }
        if (editing.kind === 'add') {
          const lower = name.toLowerCase()
          if (Object.keys(effective).some(existing => existing.toLowerCase() === lower)) {
            setFailure(t('nameDuplicate'))
            return
          }
        }
        busyRef.current = true
        setBusy(true)
        setFailure(null)
        setNotice(null)
        const result = await store.mutate(
          namespace.ns,
          [{ op: 'set', path: [...source.path, name], value }],
          namespace.revision,
        )
        busyRef.current = false
        setBusy(false)
        if (!result.ok) {
          if (result.code === 'settings/conflict') {
            setFailure(t('conflict'))
            void store.load()
          } else {
            setFailure(formatMessage(t('saveFailed'), result.message))
          }
          return
        }
        setEditing(null)
        setNotice(t('saved'))
      }

      const removeHeader = async (name) => {
        if (busyRef.current || readOnly || !namespace || !source) return
        const resetToInherited = hasOwn(baseHeaders, name)
        // When the last user-defined header goes away, unset its now-empty
        // parent too. Leaving `headers: {}` (or `provider: {}`) behind would
        // be a visible profile drift that the user cannot remove from this UI.
        const lastUserHeader = Object.keys(userHeaders).length === 1
          && hasOwn(userHeaders, name)
          && Object.keys(baseHeaders).length === 0
        let removePath = [...source.path, name]
        if (lastUserHeader) {
          if (source.mode === 'plugin') {
            const allUser = asObject(getPath(namespace.user, ['headers']))
            const allBase = asObject(getPath(namespace.base, ['headers']))
            const onlyProvider = Object.keys(allUser).length === 1 && hasOwn(allUser, provider.provider)
            removePath = onlyProvider && Object.keys(allBase).length === 0 ? ['headers'] : source.path
          } else {
            removePath = source.path
          }
        }
        busyRef.current = true
        setBusy(true)
        setFailure(null)
        setNotice(null)
        const result = await store.mutate(
          namespace.ns,
          [{ op: 'unset', path: removePath }],
          namespace.revision,
        )
        busyRef.current = false
        setBusy(false)
        if (!result.ok) {
          if (result.code === 'settings/conflict') {
            setFailure(t('conflict'))
            void store.load()
          } else {
            setFailure(formatMessage(t(resetToInherited ? 'saveFailed' : 'deleteFailed'), result.message))
          }
          return
        }
        setNotice(t(resetToInherited ? 'resetDone' : 'removed'))
      }

      const beginUserAgentEdit = () => {
        if (busyRef.current || readOnly || pluginNamespace === undefined) return
        setEditing(null)
        setEditingUserAgent(userAgent)
        setFailure(null)
        setNotice(null)
      }

      const cancelUserAgentEdit = () => {
        if (busyRef.current) return
        setEditingUserAgent(null)
        setFailure(null)
      }

      const saveUserAgent = async () => {
        if (busyRef.current || readOnly || pluginNamespace === undefined || editingUserAgent === null) return
        const value = editingUserAgent.trim()
        const problem = validateUserAgent(value)
        if (problem !== undefined) {
          setFailure(t(problem))
          return
        }
        busyRef.current = true
        setBusy(true)
        setFailure(null)
        setNotice(null)
        const path = ['userAgents', provider.provider]
        let ops
        if (value.length > 0) {
          ops = [{ op: 'set', path, value }]
        } else if (userAgentInBase) {
          // An empty string shadows an inherited deployment value and makes the
          // provider use the app default; unsetting would restore the inherited value.
          ops = [{ op: 'set', path, value: '' }]
        } else {
          const allUser = asObject(getPath(pluginNamespace.user, ['userAgents']))
          const allBase = asObject(getPath(pluginNamespace.base, ['userAgents']))
          const clearPath = userAgentInUser
            && Object.keys(allUser).length === 1
            && hasOwn(allUser, provider.provider)
            && Object.keys(allBase).length === 0
            ? ['userAgents']
            : path
          ops = [{ op: 'unset', path: clearPath }]
        }
        const result = await store.mutate(PLUGIN_NS, ops, pluginNamespace.revision)
        busyRef.current = false
        setBusy(false)
        if (!result.ok) {
          if (result.code === 'settings/conflict') {
            setFailure(t('conflict'))
            void store.load()
          } else {
            setFailure(formatMessage(t('userAgentSaveFailed'), result.message))
          }
          return
        }
        setEditingUserAgent(null)
        setNotice(t(value.length === 0 ? 'userAgentCleared' : 'userAgentSaved'))
      }

      const removeUserAgent = async () => {
        if (busyRef.current || readOnly || pluginNamespace === undefined) return
        const resetToInherited = userAgentInBase
        const allUser = asObject(getPath(pluginNamespace.user, ['userAgents']))
        const allBase = asObject(getPath(pluginNamespace.base, ['userAgents']))
        const removePath = Object.keys(allUser).length === 1
          && hasOwn(allUser, provider.provider)
          && Object.keys(allBase).length === 0
          ? ['userAgents']
          : ['userAgents', provider.provider]
        busyRef.current = true
        setBusy(true)
        setFailure(null)
        setNotice(null)
        const result = await store.mutate(
          PLUGIN_NS,
          [{ op: 'unset', path: removePath }],
          pluginNamespace.revision,
        )
        busyRef.current = false
        setBusy(false)
        if (!result.ok) {
          if (result.code === 'settings/conflict') {
            setFailure(t('conflict'))
            void store.load()
          } else {
            setFailure(formatMessage(
              t(resetToInherited ? 'userAgentSaveFailed' : 'userAgentDeleteFailed'),
              result.message,
            ))
          }
          return
        }
        setNotice(t(resetToInherited ? 'userAgentResetDone' : 'userAgentCleared'))
      }

      const retryButton = h('button', {
        type: 'button',
        className: 'dsh-setting-button',
        onClick: () => { void store.load() },
      }, t('retry'))

      if (configured !== true) {
        return null
      }

      const rowNodes = names.map((name) => {
        const value = effective[name]
        const inUser = hasOwn(userHeaders, name)
        const inBase = hasOwn(baseHeaders, name)
        const rowEditing = editing !== null && editing.kind === 'edit' && editing.originalName === name
        const sensitive = isSensitiveName(name)
        const shown = value.length === 0
          ? t('emptyValue')
          : sensitive ? '••••••••' : value
        const badges = []
        if (inBase && inUser) badges.push(h('span', { key: 'overridden', className: 'dsh-setting-badge' }, t('overridden')))
        else if (inBase) badges.push(h('span', { key: 'inherited', className: 'dsh-setting-badge' }, t('inherited')))

        const actions = []
        if (!readOnly && !rowEditing) {
          actions.push(h('button', {
            key: 'edit',
            type: 'button',
            className: 'dsh-setting-button',
            disabled: busy,
            'aria-label': `${inUser ? t('edit') : t('override')} ${name}`,
            onClick: () => { beginEdit(name, value) },
          }, inUser ? t('edit') : t('override')))
          if (inUser) {
            actions.push(h('button', {
              key: 'remove',
              type: 'button',
              className: 'dsh-setting-button dsh-setting-button-danger',
              disabled: busy,
              'aria-label': `${inBase ? t('reset') : t('remove')} ${name}`,
              onClick: () => { void removeHeader(name) },
            }, inBase ? t('reset') : t('remove')))
          }
        }
        return h('li', { key: name, className: 'dsh-setting-row' }, [
          h('span', { key: 'name', className: 'dsh-setting-name' }, name),
          h('span', {
            key: 'value',
            className: 'dsh-setting-value',
            title: sensitive || value.length === 0 ? undefined : value,
          }, shown),
          badges.length > 0 ? h('span', { key: 'badges', className: 'dsh-setting-badges' }, badges) : null,
          actions.length > 0 ? h('span', { key: 'actions', className: 'dsh-setting-actions' }, actions) : null,
        ].filter(Boolean))
      })

      let editorNode = null
      if (editing !== null) {
        const isAdd = editing.kind === 'add'
        const sensitive = !isAdd && isSensitiveName(editing.name)
        editorNode = h('form', {
          key: 'editor',
          className: 'dsh-setting-editor',
          onSubmit: (event) => {
            event.preventDefault()
            void saveEditing()
          },
          onKeyDown: (event) => {
            if (event.key === 'Escape' && !busyRef.current) {
              event.preventDefault()
              cancelEditing()
            }
          },
        }, [
          h('div', { key: 'fields', className: 'dsh-setting-fields' }, [
            h('div', { key: 'name', className: 'dsh-setting-field' }, [
              h('span', { key: 'label', className: 'dsh-setting-label' }, t('name')),
              h('input', {
                key: 'input',
                className: 'dsh-setting-input',
                value: editing.name,
                readOnly: !isAdd,
                autoFocus: isAdd,
                autoComplete: 'off',
                spellCheck: false,
                placeholder: t('namePlaceholder'),
                'aria-label': t('name'),
                onChange: (event) => {
                  if (!isAdd) return
                  const nextName = event.target.value
                  setEditing(current => current === null ? current : { ...current, name: nextName })
                },
              }),
            ]),
            h('div', { key: 'value', className: 'dsh-setting-field' }, [
              h('span', { key: 'label', className: 'dsh-setting-label' }, t('value')),
              h('div', { key: 'inline', className: 'dsh-setting-inline' }, [
                h('input', {
                  key: 'input',
                  className: 'dsh-setting-input',
                  type: sensitive && !showValue ? 'password' : 'text',
                  value: editing.value,
                  autoFocus: !isAdd,
                  autoComplete: 'off',
                  spellCheck: false,
                  placeholder: t('valuePlaceholder'),
                  'aria-label': t('value'),
                  onChange: (event) => {
                    const nextValue = event.target.value
                    setEditing(current => current === null ? current : { ...current, value: nextValue })
                  },
                }),
                sensitive
                  ? h('button', {
                    key: 'reveal',
                    type: 'button',
                    className: 'dsh-setting-button',
                    disabled: busy,
                    onClick: () => { setShowValue(current => !current) },
                  }, showValue ? t('hide') : t('show'))
                  : null,
              ].filter(Boolean)),
            ]),
          ]),
          failure !== null ? h('p', { key: 'error', role: 'alert', className: 'dsh-setting-error' }, failure) : null,
          h('div', { key: 'actions', className: 'dsh-setting-footer' }, [
            h('button', {
              key: 'save',
              type: 'submit',
              className: 'dsh-setting-button dsh-setting-button-primary',
              disabled: busy,
            }, busy ? t('saving') : t('save')),
            h('button', {
              key: 'cancel',
              type: 'button',
              className: 'dsh-setting-button',
              disabled: busy,
              onClick: cancelEditing,
            }, t('cancel')),
          ]),
        ].filter(Boolean))
      }

      let userAgentRow = null
      if (pluginNamespace !== undefined) {
        const userAgentBadges = []
        if (userAgentInBase && userAgentInUser) {
          userAgentBadges.push(h('span', { key: 'overridden', className: 'dsh-setting-badge' }, t('overridden')))
        } else if (userAgentInBase) {
          userAgentBadges.push(h('span', { key: 'inherited', className: 'dsh-setting-badge' }, t('inherited')))
        }
        const userAgentActions = []
        if (!readOnly && editingUserAgent === null) {
          const editLabel = userAgentInUser
            ? t('edit')
            : userAgentInBase ? t('override') : userAgent.length > 0 ? t('edit') : t('set')
          userAgentActions.push(h('button', {
            key: 'edit',
            type: 'button',
            className: 'dsh-setting-button',
            disabled: busy,
            'aria-label': `${editLabel} User-Agent`,
            onClick: beginUserAgentEdit,
          }, editLabel))
          if (userAgentInUser) {
            const removeLabel = userAgentInBase ? t('reset') : t('remove')
            userAgentActions.push(h('button', {
              key: 'remove',
              type: 'button',
              className: 'dsh-setting-button dsh-setting-button-danger',
              disabled: busy,
              'aria-label': `${removeLabel} User-Agent`,
              onClick: () => { void removeUserAgent() },
            }, removeLabel))
          }
        }
        userAgentRow = h('div', { key: 'user-agent', className: 'dsh-setting-row' }, [
          h('span', { key: 'name', className: 'dsh-setting-name' }, 'User-Agent'),
          h('span', {
            key: 'value',
            className: 'dsh-setting-value',
            title: userAgent.length === 0 ? undefined : userAgent,
          }, userAgent.length === 0 ? t('userAgentDefault') : userAgent),
          userAgentBadges.length > 0
            ? h('span', { key: 'badges', className: 'dsh-setting-badges' }, userAgentBadges)
            : null,
          userAgentActions.length > 0
            ? h('span', { key: 'actions', className: 'dsh-setting-actions' }, userAgentActions)
            : null,
        ].filter(Boolean))
      }

      let userAgentEditorNode = null
      if (editingUserAgent !== null) {
        userAgentEditorNode = h('form', {
          key: 'user-agent-editor',
          className: 'dsh-setting-editor',
          onSubmit: (event) => {
            event.preventDefault()
            void saveUserAgent()
          },
          onKeyDown: (event) => {
            if (event.key === 'Escape' && !busyRef.current) {
              event.preventDefault()
              cancelUserAgentEdit()
            }
          },
        }, [
          h('div', { key: 'fields', className: 'dsh-setting-fields' }, [
            h('div', { key: 'user-agent', className: 'dsh-setting-field' }, [
              h('span', { key: 'label', className: 'dsh-setting-label' }, 'User-Agent'),
              h('input', {
                key: 'input',
                className: 'dsh-setting-input',
                value: editingUserAgent,
                autoFocus: true,
                autoComplete: 'off',
                spellCheck: false,
                placeholder: t('userAgentPlaceholder'),
                'aria-label': 'User-Agent',
                onChange: (event) => { setEditingUserAgent(event.target.value) },
              }),
            ]),
          ]),
          failure !== null ? h('p', { key: 'error', role: 'alert', className: 'dsh-setting-error' }, failure) : null,
          h('div', { key: 'actions', className: 'dsh-setting-footer' }, [
            h('button', {
              key: 'save',
              type: 'submit',
              className: 'dsh-setting-button dsh-setting-button-primary',
              disabled: busy,
            }, busy ? t('saving') : t('save')),
            h('button', {
              key: 'cancel',
              type: 'button',
              className: 'dsh-setting-button',
              disabled: busy,
              onClick: cancelUserAgentEdit,
            }, t('cancel')),
          ]),
        ].filter(Boolean))
      }

      const anyEditorOpen = editorNode !== null || userAgentEditorNode !== null
      const content = []
      if (loading && namespace === undefined) {
        content.push(h('p', { key: 'loading', className: 'dsh-setting-hint', role: 'status' }, t('loading')))
      } else if (namespace === undefined) {
        const message = loadError !== null
          ? `${t('loadFailed')} ${loadError}`
          : mode === 'plugin' ? t('pluginUnavailable') : t('providerUnavailable')
        content.push(h('p', { key: 'unavailable', className: 'dsh-setting-error', role: 'alert' }, message))
        content.push(h('div', { key: 'retry', className: 'dsh-setting-footer' }, [retryButton]))
      } else {
        if (readOnly) content.push(h('p', { key: 'readonly', className: 'dsh-setting-notice' }, t('readOnly')))
        if (loadError !== null) {
          content.push(h('p', { key: 'refresh-error', className: 'dsh-setting-error', role: 'alert' },
            `${t('loadFailed')} ${loadError}`))
        }
        if (pluginNamespace === undefined) {
          content.push(h('p', { key: 'plugin-unavailable', className: 'dsh-setting-error', role: 'alert' }, t('pluginUnavailable')))
        } else {
          content.push(h('div', { key: 'user-agent-block', className: 'dsh-setting-col' }, [
            userAgentRow,
            userAgentEditorNode === null
              ? h('p', { key: 'user-agent-hint', className: 'dsh-setting-hint' }, t('userAgentHint'))
              : userAgentEditorNode,
          ].filter(Boolean)))
        }
        content.push(h('div', { key: 'divider', className: 'dsh-setting-divider' }))
        content.push(h('p', { key: 'hint', className: 'dsh-setting-hint' }, mode === 'profile' ? t('hintProfile') : t('hintPlugin')))
        if (names.length === 0) {
          content.push(h('p', { key: 'empty', className: 'dsh-setting-hint' }, t('empty')))
        } else {
          content.push(h('ul', { key: 'list', className: 'dsh-setting-list' }, rowNodes))
        }
        if (editorNode !== null) content.push(editorNode)
        if (!anyEditorOpen) {
          const footer = []
          if (notice !== null) {
            footer.push(h('span', { key: 'notice', role: 'status', 'aria-live': 'polite', className: 'dsh-setting-success' }, notice))
          }
          if (failure !== null) {
            footer.push(h('p', { key: 'error', role: 'alert', className: 'dsh-setting-error' }, failure))
          }
          if (!readOnly) {
            footer.push(h('button', {
              key: 'add',
              type: 'button',
              className: 'dsh-setting-button dsh-setting-button-primary',
              disabled: busy,
              onClick: beginAdd,
            }, t('add')))
          }
          if (footer.length > 0) content.push(h('div', { key: 'footer', className: 'dsh-setting-footer' }, footer))
        }
      }

      const trigger = h('button', {
        key: 'trigger',
        type: 'button',
        className: 'dsh-setting-trigger',
        'aria-expanded': open,
        'aria-controls': bodyId,
        onClick: () => { setOpen(current => !current) },
      }, [
        h('svg', {
          key: 'chevron',
          className: 'dsh-setting-chevron',
          'data-open': String(open),
          viewBox: '0 0 12 12',
          'aria-hidden': 'true',
        }, h('path', {
          d: 'M4.25 2.5 7.75 6l-3.5 3.5',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        })),
        h('span', { key: 'label' }, t('title')),
        configuredCount > 0
          ? h('span', {
            key: 'count',
            className: 'dsh-setting-count',
            'aria-label': t('headerCount').replace('{count}', String(configuredCount)),
          }, String(configuredCount))
          : null,
      ].filter(Boolean))

      return h('div', { className: 'dsh-setting-headers', 'data-dsh-setting': 'headers' }, [
        h('style', { key: 'style' }, CSS),
        trigger,
        h('div', { key: 'body', id: bodyId, className: 'dsh-setting-body', hidden: !open }, content),
      ])
    }

    function createSessionDeleteStore() {
      let state = { target: null, busy: false, failure: null }
      const listeners = new Set()
      const update = (next) => {
        state = { ...state, ...next }
        for (const listener of [...listeners]) listener()
      }
      return {
        getSnapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        request: (sessionId, displayTitle) => {
          update({ target: { sessionId, displayTitle: typeof displayTitle === 'string' ? displayTitle : '' }, busy: false, failure: null })
        },
        settle: () => {
          if (state.busy) return
          update({ target: null, busy: false, failure: null })
        },
        confirm: async () => {
          if (state.busy || state.target === null) return
          update({ busy: true, failure: null })
          try {
            const response = await fetch('dsh-setting/sessions/delete', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ sessionId: state.target.sessionId }),
            })
            let body
            try { body = await response.json() } catch (_error) { body = undefined }
            if (!response.ok || body === null || typeof body !== 'object' || body.ok !== true) {
              update({
                busy: false,
                failure: {
                  code: typeof body?.code === 'string' ? body.code : 'failed',
                  message: typeof body?.message === 'string' ? body.message : `HTTP ${response.status}`,
                },
              })
              return
            }
            update({ target: null, busy: false, failure: null })
          } catch (error) {
            update({ busy: false, failure: { code: 'network', message: errorMessage(error) } })
          }
        },
      }
    }

    function sessionDeleteFailure(failure, t) {
      if (failure === null) return null
      if (failure.code === 'busy') return t('busy')
      if (failure.code === 'not-found') return t('notFound')
      if (failure.code === 'forbidden') return t('forbidden')
      if (failure.code === 'network') return t('network')
      return formatMessage(t('failed'), failure.message || failure.code || 'error')
    }

    function SessionDeleteMenuItem(props) {
      const { sessionId, displayTitle, useMenuOpenState, requestDelete, t } = props
      const [, setMenuOpen] = useMenuOpenState()
      return h('button', {
        type: 'button',
        role: 'menuitem',
        className: 'dsh-setting-menu-item dsh-setting-menu-danger',
        onClick: () => {
          setMenuOpen(false)
          requestDelete(sessionId, displayTitle)
        },
      }, [
        h('style', { key: 'style' }, MENU_CSS),
        h('svg', {
          key: 'icon', viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true',
        }, h('path', {
          d: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8h5.8l.6-8M6.7 7v3.2M9.3 7v3.2',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        })),
        h('span', { key: 'label' }, t('menu')),
      ])
    }

    function SessionDeleteDialog(props) {
      const { store, t } = props
      const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      const titleId = useId()
      const descriptionId = useId()
      const target = state.target
      useEffect(() => {
        if (target === null) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            store.settle()
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [target, store])
      if (target === null) return null
      const hasTitle = target.displayTitle.trim().length > 0
      const displayTitle = hasTitle ? target.displayTitle.trim() : t('untitled')
      const description = hasTitle ? formatNamed(t('desc'), { title: displayTitle }) : t('descUntitled')
      const error = sessionDeleteFailure(state.failure, t)
      return h('div', {
        className: 'dsh-setting-modal-backdrop',
        onMouseDown: (event) => { if (event.target === event.currentTarget) store.settle() },
      }, [
        h('style', { key: 'style' }, SESSION_MODAL_CSS),
        h('div', {
          key: 'dialog',
          className: 'dsh-setting-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          'aria-describedby': descriptionId,
        }, [
          h('h2', { key: 'title', id: titleId, className: 'dsh-setting-modal-title' }, t('title')),
          h('p', { key: 'description', id: descriptionId, className: 'dsh-setting-modal-desc' }, description),
          error !== null ? h('p', { key: 'error', role: 'alert', className: 'dsh-setting-modal-error' }, error) : null,
          h('div', { key: 'actions', className: 'dsh-setting-modal-actions' }, [
            h('button', {
              key: 'cancel',
              type: 'button',
              className: 'dsh-setting-modal-button',
              disabled: state.busy,
              autoFocus: true,
              onClick: () => { store.settle() },
            }, t('cancel')),
            h('button', {
              key: 'confirm',
              type: 'button',
              className: 'dsh-setting-modal-button dsh-setting-modal-danger',
              disabled: state.busy,
              onClick: () => { void store.confirm() },
            }, state.busy ? t('deleting') : t('confirm')),
          ]),
        ].filter(Boolean)),
      ])
    }

    const REMOTE_ERROR_KEYS = {
      'busy-port': 'errorBusyPort',
      'funnel-enabled': 'errorFunnel',
      'invalid-dns': 'errorInvalidDns',
      'serve-exited': 'errorServeExited',
      'start-timeout': 'errorStartTimeout',
      'command-failed': 'errorCommandFailed',
      'unsupported-listener': 'errorUnsupportedListener',
      'upgrade-required': 'errorUpgradeRequired',
      'state-save-failed': 'errorStateSave',
      'forbidden': 'errorForbidden',
      'unauthorized': 'errorUnauthorized',
      'request-invalid': 'errorRequest',
      'disposed': 'errorDisposed',
      'query': 'errorQuery',
      'operation': 'errorOperation',
      'network': 'errorOperation',
    }

    function remoteErrorText(code, t) {
      const key = REMOTE_ERROR_KEYS[code]
      return key === undefined ? formatNamed(t('errorGeneric'), { code: typeof code === 'string' ? code : 'unknown' }) : t(key)
    }

    function qrSvgPath(rows, size) {
      let path = ''
      for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
          if (rows[row][column] === '1') path += `M${column} ${row}h1v1h-1z`
        }
      }
      return path
    }

    function remoteKindLabel(kind, t) {
      if (kind === 'phone') return t('kindPhone')
      if (kind === 'desktop') return t('kindDesktop')
      if (kind === 'browser') return t('kindBrowser')
      return t('kindUnknown')
    }

    function remoteDeviceName(device, t) {
      const platforms = new Map([
        ['macos', 'macOS'], ['ios', 'iOS'], ['android', 'Android'],
        ['windows', 'Windows'], ['linux', 'Linux'], ['chromeos', 'Chrome OS'],
      ])
      const platform = typeof device.platform === 'string'
        ? platforms.get(device.platform) ?? device.platform
        : undefined
      const browser = typeof device.browser?.name === 'string' && device.browser.name.length > 0
        ? device.browser.name
        : undefined
      if (typeof device.model === 'string' && device.model.length > 0) return device.model
      if (browser !== undefined && platform !== undefined) {
        return formatNamed(t('devicesBrowserOnPlatform'), { browser, platform })
      }
      if (browser !== undefined) return browser
      if (platform !== undefined) {
        return formatNamed(t('devicesKindOnPlatform'), { kind: remoteKindLabel(device.kind, t), platform })
      }
      return remoteKindLabel(device.kind, t)
    }

    function remoteDevicePresence(states) {
      const list = Array.isArray(states) ? states : []
      if (list.some(state => state?.source === 'dsh/gateway' && state?.status === 'live')) return 'devicesLive'
      if (list.length === 1 && list[0]?.source === 'dsh/admission') {
        if (list[0].status === 'pending') return 'devicesPairing'
        if (list[0].status === 'preparing') return 'devicesWaiting'
      }
      if (list.length > 0 && list.every(state => state?.source === 'dsh/gateway' && state?.status === 'disconnected')) {
        return 'devicesOffline'
      }
      return 'devicesUnknown'
    }

    function remoteLogoutCompleted(result) {
      return result?.ok === true && result.value?.status === 'completed'
    }

    /**
     * Slide the built-in Remote cookie on Tailscale browser sessions.
     * `cookieMaxAgeDays` is set very high in the desktop profile; browsers may
     * clamp a single Set-Cookie to 400 days, so a normal page load renews the
     * same login through one owner-created, immediately-consumed QR ticket.
     */
    async function refreshRemoteCookie(remote) {
      try {
        if (typeof window === 'undefined' || window.location.protocol !== 'https:'
          || !window.location.hostname.endsWith('.ts.net')) return
        const key = 'dsh-setting.remote.cookie-renewed-at'
        try {
          const previous = Number(window.localStorage.getItem(key))
          if (Number.isFinite(previous) && Date.now() - previous < 24 * 60 * 60 * 1000) return
        } catch (_storageError) { /* private mode: renew on every visit */ }
        const result = await remote.create()
        if (result === null || typeof result !== 'object' || result.ok !== true) return
        const ticket = result.value
        try {
          const url = new URL(ticket.url)
          const token = url.hash.startsWith('#') ? url.hash.slice(1) : ''
          if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('invalid renewal ticket')
          url.hash = ''
          url.search = '?login=qr'
          const response = await fetch(url.href, {
            method: 'POST',
            headers: { 'content-type': 'text/plain' },
            body: token,
            credentials: 'same-origin',
            cache: 'no-store',
            redirect: 'error',
          })
          if (response.status === 204) {
            try { window.localStorage.setItem(key, String(Date.now())) } catch (_storageError) { /* renewal itself succeeded */ }
          } else {
            try { await remote.cancel(ticket.id) } catch (_cancelError) { /* one-use ticket expires by itself */ }
          }
        } catch (_error) {
          try { await remote.cancel(ticket.id) } catch (_cancelError) { /* one-use ticket expires by itself */ }
        }
      } catch (_error) { /* renewal is best effort; the existing cookie remains usable */ }
    }

    function RemoteAccessSection(props) {
      const { t, createTicket, cancelTicket, listDevices, logoutDevice } = props
      const [host, setHost] = useState(null)
      const [loading, setLoading] = useState(true)
      const [busyAction, setBusyAction] = useState(null)
      const [failure, setFailure] = useState(null)
      const [ticket, setTicket] = useState(null)
      const [qr, setQr] = useState(null)
      const [ticketBusy, setTicketBusy] = useState(false)
      const [clock, setClock] = useState(Date.now())
      const ticketIssuedAt = useRef(0)
      const ticketBusyRef = useRef(false)
      const [devices, setDevices] = useState(null)
      const [devicesLoading, setDevicesLoading] = useState(false)
      const [devicesFailure, setDevicesFailure] = useState(null)
      const [devicesBusy, setDevicesBusy] = useState(null)
      const [deviceNotice, setDeviceNotice] = useState(null)
      const [confirm, setConfirm] = useState(null)
      const confirmTitleId = useId()
      const confirmDescriptionId = useId()

      const refreshHost = useCallback(async () => {
        try {
          const response = await fetch('dsh-setting/remote/status', { cache: 'no-store' })
          let body
          try { body = await response.json() } catch (_error) { body = undefined }
          if (!response.ok || body === null || typeof body !== 'object' || typeof body.state !== 'string') {
            const code = typeof body?.code === 'string' ? body.code : response.status === 403 ? 'forbidden' : 'query'
            setFailure({ code })
            return
          }
          setHost(body)
          setFailure(null)
          if (body.state !== 'running') {
            setTicket(null)
            setQr(null)
          }
        } catch (error) {
          setFailure({ code: 'query', message: errorMessage(error) })
        } finally {
          setLoading(false)
        }
      }, [])

      useEffect(() => {
        void refreshHost()
        const timer = setInterval(() => { void refreshHost() }, 3000)
        return () => clearInterval(timer)
      }, [refreshHost])

      useEffect(() => {
        if (ticket === null) return undefined
        setClock(Date.now())
        const timer = setInterval(() => setClock(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [ticket])

      const issueTicket = useCallback(async () => {
        if (ticketBusyRef.current) return
        ticketBusyRef.current = true
        setTicketBusy(true)
        setFailure(null)
        setQr(null)
        try {
          const response = await createTicket()
          if (response === null || typeof response !== 'object' || response.ok !== true) {
            throw new Error(response?.error?.message || 'Could not create a sign-in invitation.')
          }
          const created = response.value
          ticketIssuedAt.current = Date.now()
          setTicket(created)
          setClock(Date.now())
          const qrResponse = await fetch('dsh-setting/remote/qr', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: created.url }),
          })
          let matrix
          try { matrix = await qrResponse.json() } catch (_error) { matrix = undefined }
          if (!qrResponse.ok || matrix === null || typeof matrix !== 'object'
            || typeof matrix.size !== 'number' || !Array.isArray(matrix.rows)) {
            throw new Error(matrix?.code || `HTTP ${qrResponse.status}`)
          }
          setQr(matrix)
        } catch (error) {
          setTicket(null)
          setQr(null)
          setFailure({ code: 'ticket', message: errorMessage(error) })
        } finally {
          ticketBusyRef.current = false
          setTicketBusy(false)
        }
      }, [createTicket])

      useEffect(() => {
        if (host?.state === 'running' && ticket === null && !ticketBusyRef.current) void issueTicket()
      }, [host?.state, ticket, issueTicket])

      const refreshDevices = useCallback(async (quiet = false) => {
        if (typeof listDevices !== 'function') return
        if (!quiet) setDevicesLoading(true)
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 8000)
        try {
          const result = await listDevices(controller.signal)
          if (result === null || typeof result !== 'object') throw new Error('Invalid device directory response.')
          if (result.ok !== true) {
            setDevicesFailure({
              code: typeof result.error?.code === 'string' ? result.error.code : 'device-directory-failed',
              message: typeof result.error?.message === 'string' ? result.error.message : '',
            })
            return
          }
          if (result.value === null || typeof result.value !== 'object' || !Array.isArray(result.value.devices)) {
            throw new Error('Invalid device directory response.')
          }
          setDevices(result.value)
          setDevicesFailure(null)
        } catch (error) {
          setDevicesFailure({
            code: error?.name === 'AbortError' ? 'timeout' : 'device-directory-failed',
            message: errorMessage(error),
          })
        } finally {
          clearTimeout(timeout)
          setDevicesLoading(false)
        }
      }, [listDevices])

      useEffect(() => {
        if (host?.state !== 'running') {
          setDevices(null)
          setDevicesLoading(false)
          setDevicesFailure(null)
          setDeviceNotice(null)
          setConfirm(null)
          return undefined
        }
        void refreshDevices()
        const timer = setInterval(() => { void refreshDevices(true) }, 5000)
        return () => clearInterval(timer)
      }, [host?.state, refreshDevices])

      useEffect(() => {
        if (confirm === null) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape' && devicesBusy === null) {
            event.preventDefault()
            setConfirm(null)
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [confirm, devicesBusy])

      const control = async (action) => {
        if (busyAction !== null) return
        setBusyAction(action)
        setFailure(null)
        if (action === 'stop' && ticket !== null && typeof cancelTicket === 'function') {
          try { await cancelTicket(ticket.id) } catch (_error) { /* the Host stops the listener regardless */ }
        }
        try {
          const response = await fetch(`dsh-setting/remote/${action}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          let body
          try { body = await response.json() } catch (_error) { body = undefined }
          if (body === null || typeof body !== 'object' || typeof body.state !== 'string') {
            setFailure({ code: typeof body?.code === 'string' ? body.code : 'operation' })
            return
          }
          setHost(body)
          if (action === 'stop') {
            setTicket(null)
            setQr(null)
          }
          if (body.state === 'running' || body.state === 'ready' || body.state === 'offline'
            || body.state === 'needs-login' || body.state === 'not-installed') {
            setFailure(null)
          }
        } catch (error) {
          setFailure({ code: 'operation', message: errorMessage(error) })
        } finally {
          setBusyAction(null)
        }
      }

      const requestLogout = async (id) => {
        if (typeof logoutDevice !== 'function') return { ok: false, error: { message: 'Device logout is unavailable.' } }
        try { return await logoutDevice(id) }
        catch (error) { return { ok: false, error: { message: errorMessage(error) } } }
      }

      const currentDeviceId = typeof devices?.currentDeviceId === 'string' ? devices.currentDeviceId : null
      const deviceHostId = typeof devices?.hostId === 'string' ? devices.hostId : null
      const deviceItems = Array.isArray(devices?.devices)
        ? [...devices.devices].sort((left, right) =>
          Number(right.id === currentDeviceId) - Number(left.id === currentDeviceId)
          || (right.lastLoginAt ?? -Infinity) - (left.lastLoginAt ?? -Infinity))
        : []
      const canLogoutDevice = (device) => device.id !== currentDeviceId && device.id !== deviceHostId
        && remoteDevicePresence(device.states) !== 'devicesPairing'
      const logoutTargets = deviceItems.filter(canLogoutDevice)

      const logoutOne = async (selection) => {
        setConfirm(null)
        if (selection?.kind !== 'device') return
        setDevicesBusy(selection.device.id)
        setDeviceNotice(null)
        try {
          const result = await requestLogout(selection.device.id)
          setDeviceNotice(remoteLogoutCompleted(result)
            ? { error: false, text: formatNamed(t('logoutDone'), { name: selection.name }) }
            : { error: true, text: formatNamed(t('logoutFailed'), { name: selection.name }) })
          await refreshDevices(true)
        } finally {
          setDevicesBusy(null)
        }
      }

      const clearOthers = async (targets) => {
        setConfirm(null)
        if (targets.length === 0) {
          setDeviceNotice({ error: false, text: t('clearNone') })
          return
        }
        setDevicesBusy('clear')
        setDeviceNotice(null)
        let cleared = 0
        let failed = 0
        try {
          for (const device of targets) {
            const result = await requestLogout(device.id)
            if (remoteLogoutCompleted(result)) cleared += 1
            else failed += 1
          }
          await refreshDevices(true)
        } finally {
          setDevicesBusy(null)
        }
        if (cleared === 0 && failed > 0) setDeviceNotice({ error: true, text: t('clearFailed') })
        else if (failed > 0) setDeviceNotice({ error: true, text: formatNamed(t('clearPartial'), { count: cleared, failed }) })
        else setDeviceNotice({ error: false, text: formatNamed(t('clearDone'), { count: cleared }) })
      }

      const enabled = host?.autoStart === true || host?.state === 'running'
      let statusText
      if (loading || host === null) statusText = t('loading')
      else if (host.state === 'running') statusText = t('running')
      else if (host.state === 'ready') statusText = t('ready')
      else if (host.state === 'not-installed') statusText = t('notInstalled')
      else if (host.state === 'needs-login') statusText = t('needsLogin')
      else if (host.state === 'offline') statusText = t('offline')
      else if (host.state === 'error') statusText = remoteErrorText(host.code, t)
      else statusText = remoteErrorText(host.state, t)

      let failureText = null
      if (failure !== null) {
        if (failure.code === 'ticket') failureText = formatNamed(t('qrFailed'), failure.message || 'error')
        else if (failure.code === 'query' && failure.message) failureText = `${t('errorQuery')} ${failure.message}`
        else failureText = remoteErrorText(failure.code, t)
      }

      const remainingSeconds = ticket === null
        ? 0
        : Math.max(0, Math.ceil((ticketIssuedAt.current + ticket.lifetimeMs - clock) / 1000))

      let qrNode = null
      if (host?.state === 'running') {
        if (ticketBusy) {
          qrNode = h('p', { key: 'qr-loading', className: 'dsh-setting-remote-hint', role: 'status' }, t('creatingQr'))
        } else if (ticket !== null && qr !== null && remainingSeconds > 0) {
          qrNode = h('div', { key: 'qr', className: 'dsh-setting-remote-qr-wrap' }, [
            h('div', { key: 'image', className: 'dsh-setting-remote-qr' }, h('svg', {
              viewBox: `-4 -4 ${qr.size + 8} ${qr.size + 8}`,
              role: 'img',
              'aria-label': t('qrAlt'),
            }, [
              h('rect', { key: 'background', x: -4, y: -4, width: qr.size + 8, height: qr.size + 8, fill: '#fff' }),
              h('path', { key: 'modules', d: qrSvgPath(qr.rows, qr.size), fill: '#000' }),
            ])),
            h('p', { key: 'countdown', className: 'dsh-setting-remote-count' }, formatNamed(t('expires'), { seconds: remainingSeconds })),
            h('p', { key: 'notice', className: 'dsh-setting-remote-hint' }, t('qrNotice')),
            h('button', {
              key: 'refresh',
              type: 'button',
              className: 'dsh-setting-remote-button',
              disabled: ticketBusy,
              onClick: () => { void issueTicket() },
            }, t('refreshQr')),
          ])
        } else {
          qrNode = h('div', { key: 'qr', className: 'dsh-setting-remote-qr-wrap' }, [
            ticket !== null && remainingSeconds <= 0
              ? h('p', { key: 'expired', className: 'dsh-setting-remote-hint' }, t('expired'))
              : null,
            h('button', {
              key: 'refresh',
              type: 'button',
              className: 'dsh-setting-remote-button',
              disabled: ticketBusy,
              onClick: () => { void issueTicket() },
            }, t('refreshQr')),
          ].filter(Boolean))
        }
      }

      const buttonAction = enabled ? 'stop' : 'start'
      const buttonBusy = busyAction !== null
      const buttonDisabled = buttonBusy || (!enabled && (host === null || host.state !== 'ready'))
      const buttonLabel = busyAction === 'stop'
        ? t('stopping')
        : busyAction === 'start' ? t('starting') : enabled ? t('disable') : t('enable')

      let devicesFailureText = null
      if (devicesFailure !== null) {
        devicesFailureText = devicesFailure.code === 'remote-access/denied'
          ? t('devicesNoAccess')
          : formatNamed(t('devicesFailed'), { message: devicesFailure.message || devicesFailure.code || 'error' })
      }

      let devicesNode = null
      if (host?.state === 'running') {
        const rows = deviceItems.map((device) => {
          const name = remoteDeviceName(device, t)
          const presence = remoteDevicePresence(device.states)
          const isCurrent = device.id === currentDeviceId
          const isHost = device.id === deviceHostId
          const badges = [
            h('span', {
              key: 'presence',
              className: 'dsh-setting-remote-device-badge',
              'data-live': presence === 'devicesLive' ? 'true' : undefined,
            }, t(presence)),
            isCurrent ? h('span', { key: 'current', className: 'dsh-setting-remote-device-badge' }, t('devicesCurrent')) : null,
            isHost ? h('span', { key: 'host', className: 'dsh-setting-remote-device-badge' }, t('devicesHost')) : null,
          ].filter(Boolean)
          const loginText = typeof device.lastLoginAt === 'number' && Number.isFinite(device.lastLoginAt)
            ? formatNamed(t('devicesLastLogin'), { date: new Date(device.lastLoginAt).toLocaleString() })
            : null
          const meta = badges.concat(loginText === null ? [] : [h('span', { key: 'login' }, loginText)])
          return h('li', { key: device.id, className: 'dsh-setting-remote-device' }, [
            h('div', { key: 'info', className: 'dsh-setting-remote-device-info' }, [
              h('span', { key: 'name', className: 'dsh-setting-remote-device-name' }, name),
              h('span', { key: 'meta', className: 'dsh-setting-remote-device-meta' }, meta),
            ]),
            canLogoutDevice(device)
              ? h('div', { key: 'actions', className: 'dsh-setting-remote-device-actions' }, h('button', {
                type: 'button',
                className: 'dsh-setting-remote-button',
                disabled: devicesBusy !== null,
                onClick: () => setConfirm({ kind: 'device', device, name }),
              }, t('logout')))
              : null,
          ].filter(Boolean))
        })

        devicesNode = h('div', { key: 'devices', className: 'dsh-setting-remote-card' }, [
          h('div', { key: 'head', className: 'dsh-setting-remote-devices-head' }, [
            h('h3', { key: 'title', className: 'dsh-setting-remote-device-title' }, t('devicesTitle')),
            h('div', { key: 'actions', className: 'dsh-setting-remote-row' }, [
              h('button', {
                key: 'refresh',
                type: 'button',
                className: 'dsh-setting-remote-button',
                disabled: devicesLoading || devicesBusy !== null,
                onClick: () => { void refreshDevices() },
              }, devicesLoading ? t('devicesLoading') : t('devicesRefresh')),
              h('button', {
                key: 'clear',
                type: 'button',
                className: 'dsh-setting-remote-button dsh-setting-remote-button-danger',
                disabled: devicesBusy !== null || logoutTargets.length === 0,
                onClick: () => setConfirm({ kind: 'clear' }),
              }, devicesBusy === 'clear' ? t('clearing') : t('clearOthers')),
            ]),
          ]),
          h('p', { key: 'intro', className: 'dsh-setting-remote-hint' }, t('devicesIntro')),
          devicesFailureText !== null
            ? h('p', { key: 'failure', className: 'dsh-setting-remote-error', role: 'alert' }, devicesFailureText)
            : null,
          devicesLoading && devices === null
            ? h('p', { key: 'loading', className: 'dsh-setting-remote-hint', role: 'status' }, t('devicesLoading'))
            : null,
          devices !== null && deviceItems.length === 0
            ? h('p', { key: 'empty', className: 'dsh-setting-remote-hint' }, t('devicesEmpty'))
            : null,
          rows.length > 0
            ? h('ul', { key: 'list', className: 'dsh-setting-remote-device-list', 'aria-label': t('devicesTitle') }, rows)
            : null,
          deviceNotice !== null
            ? h('p', {
              key: 'notice',
              className: deviceNotice.error ? 'dsh-setting-remote-error' : 'dsh-setting-remote-hint',
              role: 'status',
            }, deviceNotice.text)
            : null,
        ].filter(Boolean))
      }

      let confirmNode = null
      if (confirm !== null) {
        const isClear = confirm.kind === 'clear'
        const busy = devicesBusy !== null
        const confirmTitle = isClear ? t('clearTitle') : formatNamed(t('logoutTitle'), { name: confirm.name })
        const confirmBody = isClear ? t('clearBody') : t('logoutBody')
        const confirmAction = isClear
          ? (devicesBusy === 'clear' ? t('clearing') : t('clearConfirm'))
          : t('logoutAction')
        confirmNode = h('div', {
          key: 'confirm-backdrop',
          className: 'dsh-setting-modal-backdrop',
          onMouseDown: (event) => { if (event.target === event.currentTarget && !busy) setConfirm(null) },
        }, [
          h('style', { key: 'style' }, SESSION_MODAL_CSS),
          h('div', {
            key: 'dialog',
            className: 'dsh-setting-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': confirmTitleId,
            'aria-describedby': confirmDescriptionId,
          }, [
            h('h2', { key: 'title', id: confirmTitleId, className: 'dsh-setting-modal-title' }, confirmTitle),
            h('p', { key: 'description', id: confirmDescriptionId, className: 'dsh-setting-modal-desc' }, confirmBody),
            h('div', { key: 'actions', className: 'dsh-setting-modal-actions' }, [
              h('button', {
                key: 'cancel',
                type: 'button',
                className: 'dsh-setting-modal-button',
                disabled: busy,
                autoFocus: true,
                onClick: () => setConfirm(null),
              }, t('cancel')),
              h('button', {
                key: 'confirm',
                type: 'button',
                className: 'dsh-setting-modal-button dsh-setting-modal-danger',
                disabled: busy,
                onClick: () => {
                  if (isClear) void clearOthers(logoutTargets)
                  else void logoutOne(confirm)
                },
              }, confirmAction),
            ]),
          ]),
        ])
      }

      return h('section', { className: 'dsh-setting-remote-section' }, [
        h('style', { key: 'style' }, REMOTE_CSS),
        h('div', { key: 'head', className: 'dsh-setting-remote-head' }, [
          h('h2', { key: 'title', className: 'dsh-setting-remote-title' }, t('title')),
          h('p', { key: 'intro', className: 'dsh-setting-remote-intro' }, t('intro')),
        ]),
        h('div', { key: 'card', className: 'dsh-setting-remote-card' }, [
          h('p', { key: 'status', className: 'dsh-setting-remote-status', role: 'status', 'aria-live': 'polite' }, statusText),
          host?.url && host.state === 'running'
            ? h('p', { key: 'url', className: 'dsh-setting-remote-hint' }, host.url)
            : null,
          host?.autoStart === true && host.state !== 'running'
            ? h('p', { key: 'retry', className: 'dsh-setting-remote-hint' }, t('autoRetry'))
            : null,
          failureText !== null ? h('p', { key: 'failure', className: 'dsh-setting-remote-error', role: 'alert' }, failureText) : null,
          h('div', { key: 'controls', className: 'dsh-setting-remote-row' }, [
            h('button', {
              key: 'toggle',
              type: 'button',
              className: `dsh-setting-remote-button${enabled ? '' : ' dsh-setting-remote-button-primary'}`,
              disabled: buttonDisabled,
              onClick: () => { void control(buttonAction) },
            }, buttonLabel),
          ]),
          qrNode,
        ].filter(Boolean)),
        devicesNode,
        confirmNode,
      ])
    }

    function PiAiCard(props) {
      return h(HeaderEditor, { ...props, mode: 'profile' })
    }

    function DeepSeekCard(props) {
      return h(HeaderEditor, { ...props, mode: 'plugin' })
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(LOCALE_NS, { en, zh }), 'dsh-setting: custom header copy')
      ctx.effect(() => ctx.locale.register('dshSettingSession', { en: sessionEn, zh: sessionZh }), 'dsh-setting: session delete copy')
      ctx.effect(() => ctx.locale.register('dshSettingRemote', { en: remoteEn, zh: remoteZh }), 'dsh-setting: remote access copy')
      const store = createHeaderStore(ctx.remote)

      ctx.effect(() => {
        const disposers = []
        if (ctx.remote && typeof ctx.remote.$on === 'function') {
          disposers.push(ctx.remote.$on('settings/document-updated', () => { store.invalidate() }))
        }
        if (typeof ctx.on === 'function') {
          disposers.push(ctx.on('connection/reset', () => { store.invalidate() }))
        }
        return () => {
          for (const dispose of disposers) {
            try { dispose() } catch (_error) { /* already disposed */ }
          }
        }
      }, 'dsh-setting: custom header store invalidation')

      const inject = () => ({ store })
      const registrations = [
        ['llm-pi-ai', PiAiCard],
        ['llm-deepseek', DeepSeekCard],
        ['llm-deepseek-account', DeepSeekCard],
      ]
      for (const [key, Component] of registrations) {
        ctx.slots.inject('settings.models.provider-card', () => ctx.slots.register({
          name: 'settings.models.provider-card',
          key,
          locale: LOCALE_NS,
          inject,
        }, Component))
      }

      const sessionStore = createSessionDeleteStore()
      ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
        name: 'sidebar.workspaces.session.menu.item',
        id: 'dsh-setting.delete-session',
        order: 500,
        locale: 'dshSettingSession',
        inject: () => ({ requestDelete: sessionStore.request }),
      }, SessionDeleteMenuItem))
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'dsh-setting.session-delete-dialog',
        locale: 'dshSettingSession',
        inject: () => ({ store: sessionStore }),
      }, SessionDeleteDialog))

      if (typeof ctx.inject === 'function') {
        const remoteNav = ctx.locale.bind('dshSettingRemote')
        ctx.inject(['remote.remoteConnection', 'remote.deviceHub'], (scope) => {
          const remote = scope.remote.remoteConnection
          const deviceHub = scope.remote.deviceHub
          const createTicket = async () => {
            try { return await remote.create() }
            catch (error) { return { ok: false, error: { message: errorMessage(error) } } }
          }
          const cancelTicket = async (id) => {
            try { return await remote.cancel(id) }
            catch (error) { return { ok: false, error: { message: errorMessage(error) } } }
          }
          const listDevices = async (signal) => {
            try { return await deviceHub.list(signal) }
            catch (error) { return { ok: false, error: { message: errorMessage(error) } } }
          }
          const logoutDevice = async (id) => {
            try {
              const response = await fetch('dsh-setting/remote/devices/revoke', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ deviceId: id }),
                cache: 'no-store',
              })
              let body
              try { body = await response.json() } catch (_error) { body = undefined }
              if (body === null || typeof body !== 'object' || typeof body.ok !== 'boolean') {
                return { ok: false, error: { message: `HTTP ${response.status}` } }
              }
              return body
            } catch (error) {
              return { ok: false, error: { message: errorMessage(error) } }
            }
          }
          scope.slots.inject('settings.section', () => scope.slots.register({
            name: 'settings.section',
            id: 'dsh-setting-remote',
            order: 80,
            locale: 'dshSettingRemote',
            label: () => remoteNav('nav'),
            inject: () => ({ createTicket, cancelTicket, listDevices, logoutDevice }),
          }, RemoteAccessSection))
          void refreshRemoteCookie(remote)
        })
      }
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.settings'],
      apply,
    }
  },
})
