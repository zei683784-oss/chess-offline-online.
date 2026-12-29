import { t, toggleLanguage } from '../i18n/translations.js';
import { navigate, goBack, setBeforeLeave, getCurrentRoute } from '../router.js';
import { createLanTransport, isLanSupported } from '../net/lanTransport.js';
import {
  LanSession,
  generateRoomPin,
  DEFAULT_TCP_PORT,
  DEFAULT_UDP_PORT,
} from '../net/protocol.js';

const ICONS = {
  back: `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
  wifi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09c-.658.003-1.25.396-1.51 1z"/></svg>`,
  chevron: `<svg class="menu-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`,
  crown: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 18h20l-2-10-4 4-4-7-4 7-4-4-2 10z"/></svg>`,
  join: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>`,
};

// Preserves sub-view cleanly across language switches while staying inside #/multiplayer
let activeSubView = 'hub';

function isValidIpv4(ip) {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

/**
 * Render the dedicated Multiplayer hub and Wireless/Hotspot Host & Join flows.
 * Host is ALWAYS White (moves first); Guest is ALWAYS Black.
 * @param {HTMLElement} container
 */
export function renderMultiplayer(container) {
  const supported = isLanSupported();
  let transport = createLanTransport();
  let pendingSession = null;
  let handoffToGame = false;
  let mounted = true;
  let view = activeSubView;

  // Host state
  let hosting = false;
  let hostPin = '';
  let hostIp = '';

  // Join state
  let scanning = false;
  let connecting = false;
  let manualIp = '192.168.43.1';
  let pinInput = '';
  let discovered = new Map();
  let errorText = '';

  async function cleanupTransport() {
    if (handoffToGame) return;
    if (pendingSession) {
      pendingSession.destroy();
      pendingSession = null;
    }
    hosting = false;
    scanning = false;
    connecting = false;
    await transport.stopAll();
  }

  function renderTopbar(titleText, onBackAction) {
    return `
      <header class="topbar">
        <button
          type="button"
          class="icon-btn"
          data-action="${onBackAction}"
          aria-label="${t('nav.back')}"
        >
          ${ICONS.back}
        </button>
        <h1 class="topbar__title">${titleText}</h1>
        <button
          type="button"
          class="icon-btn"
          data-action="toggle-lang"
          aria-label="${t('action.langSwitchAria')}"
        >
          ${t('action.langSwitch')}
        </button>
      </header>
    `;
  }

  function renderView() {
    if (!mounted) return;
    activeSubView = view;

    const screen = document.createElement('section');
    screen.className = 'screen screen--entering';
    screen.setAttribute('aria-label', t('mp.title'));

    if (view === 'hub') {
      setBeforeLeave(null);
      screen.innerHTML = `
        <div class="screen__inner">
          ${renderTopbar(t('mp.title'), 'back-menu')}
          <nav class="mp-stack" aria-label="${t('mp.title')}">
            <button type="button" class="menu-card menu-card--primary" data-action="open-wireless">
              <span class="menu-card__icon">${ICONS.wifi}</span>
              <span class="menu-card__body">
                <span class="menu-card__title">${t('mp.wireless')}</span>
                <span class="menu-card__desc">${t('mp.wirelessDesc')}</span>
              </span>
              ${ICONS.chevron}
            </button>

            <button type="button" class="menu-card" disabled aria-disabled="true">
              <span class="menu-card__icon">${ICONS.globe}</span>
              <span class="menu-card__body">
                <span class="menu-card__title-row">
                  <span class="menu-card__title">${t('mp.online')}</span>
                  <span class="badge">${t('menu.comingSoon')}</span>
                </span>
                <span class="menu-card__desc">${t('mp.onlineDesc')}</span>
              </span>
            </button>
          </nav>
        </div>
      `;
    } else if (view === 'wireless') {
      setBeforeLeave(async () => {
        await cleanupTransport();
        view = 'hub';
        renderView();
        return false;
      });
      screen.innerHTML = `
        <div class="screen__inner">
          ${renderTopbar(t('mp.wireless'), 'back-hub')}
          <div class="mp-stack">
            ${
              supported
                ? ''
                : `<div class="mp-notice" role="status">${t('mp.apkOnlyNotice')}</div>`
            }
            <button type="button" class="menu-card menu-card--primary" data-action="open-host">
              <span class="menu-card__icon">${ICONS.crown}</span>
              <span class="menu-card__body">
                <span class="menu-card__title">${t('mp.hostChoice')}</span>
                <span class="menu-card__desc">${t('mp.hostChoiceDesc')}</span>
              </span>
              ${ICONS.chevron}
            </button>

            <button type="button" class="menu-card" data-action="open-join">
              <span class="menu-card__icon">${ICONS.join}</span>
              <span class="menu-card__body">
                <span class="menu-card__title">${t('mp.joinChoice')}</span>
                <span class="menu-card__desc">${t('mp.joinChoiceDesc')}</span>
              </span>
              ${ICONS.chevron}
            </button>
          </div>
        </div>
      `;
    } else if (view === 'host') {
      setBeforeLeave(async () => {
        await cleanupTransport();
        errorText = '';
        view = 'wireless';
        renderView();
        return false;
      });
      screen.innerHTML = `
        <div class="screen__inner">
          ${renderTopbar(t('mp.hostLabel'), 'back-wireless')}
          <div class="mp-stack">
            ${supported ? '' : `<div class="mp-notice" role="status">${t('mp.apkOnlyNotice')}</div>`}
            <div class="mp-error" data-el="error" ${errorText ? '' : 'hidden'}>${errorText}</div>

            <div class="panel mp-panel">
              <div class="mp-side-pill">
                <span class="mp-side-dot mp-side-dot--w" aria-hidden="true"></span>
                <span class="badge badge--gold">${t('lan.badgeHost')}</span>
              </div>

              ${
                hosting
                  ? `
                    <div class="mp-cred-grid">
                      <div class="mp-cred-box">
                        <span class="mp-cred-box__label">${t('mp.roomPin')}</span>
                        <span class="mp-cred-box__value ltr">${hostPin}</span>
                      </div>
                      <div class="mp-cred-box">
                        <span class="mp-cred-box__label">${t('mp.localIp')}</span>
                        <span class="mp-cred-box__value mp-cred-box__value--ip ltr">${hostIp || '192.168.43.1'}</span>
                      </div>
                    </div>
                    <div class="mp-waiting">
                      <div class="mp-waiting__status">
                        <span>${t('mp.waitingOpponent')}</span>
                        <span class="thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>
                      </div>
                      <p class="mp-tip">${t('mp.waitingHint')}</p>
                    </div>
                    <button type="button" class="btn btn--secondary btn--full" data-action="cancel-host">
                      ${t('mp.cancel')}
                    </button>
                  `
                  : `
                    <p class="mp-tip">${t('mp.hostTip')}</p>
                    <button type="button" class="btn btn--secondary btn--full" data-action="open-hotspot-settings">
                      ${ICONS.settings}
                      <span>${t('mp.openHotspot')}</span>
                    </button>
                    <button type="button" class="btn btn--primary btn--full" data-action="create-room">
                      ${t('mp.createRoom')}
                    </button>
                  `
              }
            </div>
          </div>
        </div>
      `;
    } else if (view === 'join') {
      setBeforeLeave(async () => {
        await cleanupTransport();
        errorText = '';
        view = 'wireless';
        renderView();
        return false;
      });
      const rooms = Array.from(discovered.values());
      screen.innerHTML = `
        <div class="screen__inner">
          ${renderTopbar(t('mp.guestLabel'), 'back-wireless')}
          <div class="mp-stack">
            ${supported ? '' : `<div class="mp-notice" role="status">${t('mp.apkOnlyNotice')}</div>`}
            <div class="mp-error" data-el="error" ${errorText ? '' : 'hidden'}>${errorText}</div>

            <div class="panel mp-panel">
              <div class="mp-section-head">
                <span class="mp-side-pill">
                  <span class="mp-side-dot mp-side-dot--b" aria-hidden="true"></span>
                  <span class="badge badge--gold">${t('lan.badgeGuest')}</span>
                </span>
                <button type="button" class="btn btn--secondary" data-action="rescan" ${scanning || connecting ? 'disabled' : ''}>
                  ${scanning ? t('mp.scanning') : t('mp.rescan')}
                </button>
              </div>

              <div class="mp-field">
                <label class="mp-field__label" for="mp-pin-input">${t('mp.pinLabel')}</label>
                <input
                  id="mp-pin-input"
                  class="mp-input ltr"
                  type="text"
                  inputmode="numeric"
                  autocomplete="off"
                  maxlength="4"
                  placeholder="1234"
                  value="${pinInput}"
                />
              </div>

              <div class="mp-room-list" aria-live="polite">
                ${
                  rooms.length > 0
                    ? rooms
                        .map(
                          (room) => `
                            <div class="mp-room-card">
                              <div class="mp-room-card__meta">
                                <span class="mp-room-card__name">${room.hostName || t('mp.hostLabel')}</span>
                                <span class="mp-room-card__ip ltr">${room.ip}:${room.port}</span>
                              </div>
                              <button
                                type="button"
                                class="btn btn--primary"
                                data-join-ip="${room.ip}"
                                data-join-port="${room.port}"
                                ${connecting ? 'disabled' : ''}
                              >
                                ${connecting ? t('mp.connecting') : t('mp.join')}
                              </button>
                            </div>
                          `
                        )
                        .join('')
                    : `<p class="mp-tip">${scanning ? t('mp.scanning') : t('mp.noRoomsYet')}</p>`
                }
              </div>
            </div>

            <details class="mp-manual" ${rooms.length === 0 ? 'open' : ''}>
              <summary>
                <span>${t('mp.manualIpToggle')}</span>
                ${ICONS.chevron}
              </summary>
              <div class="mp-manual__body">
                <div class="mp-field">
                  <label class="mp-field__label" for="mp-ip-input">${t('mp.hostIpLabel')}</label>
                  <input
                    id="mp-ip-input"
                    class="mp-input ltr"
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    placeholder="192.168.43.1"
                    value="${manualIp}"
                  />
                </div>
                <button
                  type="button"
                  class="btn btn--primary btn--full"
                  data-action="connect-manual"
                  ${connecting ? 'disabled' : ''}
                >
                  ${connecting ? t('mp.connecting') : t('mp.connect')}
                </button>
              </div>
            </details>
          </div>
        </div>
      `;
    }

    container.replaceChildren(screen);

    const pinEl = screen.querySelector('#mp-pin-input');
    if (pinEl) {
      pinEl.addEventListener('input', () => {
        pinInput = pinEl.value.replace(/\D/g, '').slice(0, 4);
        if (pinEl.value !== pinInput) pinEl.value = pinInput;
      });
    }

    const ipEl = screen.querySelector('#mp-ip-input');
    if (ipEl) {
      ipEl.addEventListener('input', () => {
        manualIp = ipEl.value.trim();
      });
    }

    screen.addEventListener('click', (event) => {
      const joinBtn = event.target.closest('[data-join-ip]');
      if (joinBtn) {
        void startJoinConnect(
          joinBtn.dataset.joinIp,
          Number(joinBtn.dataset.joinPort) || DEFAULT_TCP_PORT
        );
        return;
      }

      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'toggle-lang') {
        toggleLanguage();
      } else if (action === 'back-menu') {
        activeSubView = 'hub';
        goBack();
      } else if (action === 'back-hub') {
        void cleanupTransport();
        errorText = '';
        view = 'hub';
        renderView();
      } else if (action === 'back-wireless') {
        void cleanupTransport();
        errorText = '';
        view = 'wireless';
        renderView();
      } else if (action === 'open-wireless') {
        errorText = '';
        view = 'wireless';
        renderView();
      } else if (action === 'open-host') {
        errorText = '';
        view = 'host';
        renderView();
      } else if (action === 'open-join') {
        errorText = '';
        view = 'join';
        renderView();
        if (supported) {
          void startScan();
        }
      } else if (action === 'open-hotspot-settings') {
        if (!supported) {
          errorText = t('mp.errorApkRequired');
          renderView();
          return;
        }
        void transport.openHotspotSettings();
      } else if (action === 'create-room') {
        void startHostRoom();
      } else if (action === 'cancel-host') {
        void cleanupTransport();
        errorText = '';
        renderView();
      } else if (action === 'rescan') {
        void startScan();
      } else if (action === 'connect-manual') {
        void startJoinConnect(manualIp, DEFAULT_TCP_PORT);
      }
    });
  }

  async function startHostRoom() {
    errorText = '';
    if (!supported) {
      errorText = t('mp.errorApkRequired');
      renderView();
      return;
    }

    await cleanupTransport();
    hostPin = generateRoomPin();
    try {
      pendingSession = new LanSession({
        role: 'host',
        roomCode: hostPin,
        transport,
        playerName: t('mp.hostLabel'),
        enableEncryption: true,
        onEvent(evt) {
          if (evt.type === 'ready') {
            handoffToGame = true;
            void navigate(
              'game',
              {
                mode: 'lan',
                role: 'host',
                side: 'w', // Host ALWAYS White
                session: pendingSession,
                transport,
              },
              { replace: true, skipGuard: true }
            );
          } else if (evt.type === 'wrongPin') {
            errorText = '';
          }
        },
      });

      await transport.onLanEvent((evt) => {
        if (!mounted || handoffToGame) return;
        if (evt.type === 'message' && evt.data && pendingSession) {
          void pendingSession.handleRawMessage(evt.data);
        } else if (evt.type === 'error' && evt.message) {
          errorText = evt.message;
          renderView();
        }
      });

      const res = await transport.startHost({
        port: DEFAULT_TCP_PORT,
        roomCode: hostPin,
        hostName: t('mp.hostLabel'),
      });
      hostIp = res.localIp || res.gatewayIp || '192.168.43.1';
      hosting = true;
      renderView();
    } catch (err) {
      await cleanupTransport();
      errorText = err?.message || t('mp.errorConnectFailed');
      renderView();
    }
  }

  async function startScan() {
    if (!supported || scanning) return;
    errorText = '';
    discovered.clear();
    scanning = true;
    renderView();

    try {
      const info = await transport.getNetworkInfo();
      if (info?.gatewayIp) {
        manualIp = info.gatewayIp;
      }
      await transport.clearListeners();
      await transport.onHostFound((host) => {
        if (!mounted || !host?.ip) return;
        const key = `${host.ip}:${host.port || DEFAULT_TCP_PORT}`;
        discovered.set(key, {
          ip: host.ip,
          port: host.port || DEFAULT_TCP_PORT,
          roomCode: host.roomCode || '',
          hostName: host.hostName || t('mp.hostLabel'),
          source: host.source || 'udp',
        });
        renderView();
      });

      await transport.scanForHosts({
        udpPort: DEFAULT_UDP_PORT,
        tcpPort: DEFAULT_TCP_PORT,
        timeoutMs: 6000,
      });
    } catch {
      // Errors stay non-fatal; manual IP fallback remains available
    } finally {
      scanning = false;
      if (mounted && view === 'join' && !connecting) {
        renderView();
      }
    }
  }

  async function startJoinConnect(host, port) {
    errorText = '';
    if (!supported) {
      errorText = t('mp.errorApkRequired');
      renderView();
      return;
    }
    if (!isValidIpv4(host)) {
      errorText = t('mp.errorInvalidIp');
      renderView();
      return;
    }
    if (!/^\d{4}$/.test(pinInput)) {
      errorText = t('mp.errorInvalidPin');
      renderView();
      return;
    }

    connecting = true;
    scanning = false;
    renderView();

    try {
      await transport.stopAll();

      pendingSession = new LanSession({
        role: 'guest',
        roomCode: pinInput,
        transport,
        playerName: t('mp.guestLabel'),
        enableEncryption: true,
        onEvent(evt) {
          if (evt.type === 'ready') {
            handoffToGame = true;
            void navigate(
              'game',
              {
                mode: 'lan',
                role: 'guest',
                side: 'b', // Guest ALWAYS Black
                session: pendingSession,
                transport,
              },
              { replace: true, skipGuard: true }
            );
          } else if (evt.type === 'rejected') {
            connecting = false;
            errorText =
              evt.reason === 'room_full' ? t('mp.errorRoomFull') : t('mp.errorWrongPin');
            void cleanupTransport();
            renderView();
          } else if (evt.type === 'disconnected' && !handoffToGame) {
            connecting = false;
            errorText = t('mp.errorConnectFailed');
            void cleanupTransport();
            renderView();
          }
        },
      });

      await transport.onLanEvent((evt) => {
        if (!mounted || handoffToGame) return;
        if (evt.type === 'message' && evt.data && pendingSession) {
          void pendingSession.handleRawMessage(evt.data);
        } else if (evt.type === 'disconnected' && pendingSession) {
          pendingSession.notifyTransportDisconnected(evt.reason);
        }
      });

      await transport.connectToHost({ host, port });
      await pendingSession.sendHello();
    } catch {
      connecting = false;
      errorText = t('mp.errorConnectFailed');
      await cleanupTransport();
      renderView();
    }
  }

  renderView();

  return () => {
    mounted = false;
    if (!handoffToGame) {
      void cleanupTransport();
    }
    if (getCurrentRoute() !== 'multiplayer') {
      setBeforeLeave(null);
      activeSubView = 'hub';
    }
  };
}
