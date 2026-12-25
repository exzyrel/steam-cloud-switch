import {
	appDetailsClasses,
	appDetailsHeaderClasses,
	findClassModule,
	findSP,
	Millennium,
	playSectionClasses,
	Router,
} from 'millennium';
import { settingsStore } from './backendClient';
import { showCloudToast } from './cloudToast';
import { globalCloudStore, isAppRunning, setAppCloudEnabled } from './steamCloudApi';
import type { PluginSettings } from './types';

const WIDGET_ID = 'steamcloudswitch-library-quick-widget';
const STYLE_ID = 'steamcloudswitch-library-quick-styles';

const CLOUD_ON_SVG =
	'<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M18.5 18.5H6.5a4.5 4.5 0 0 1-.42-8.98A6 6 0 0 1 17.5 7.6 4.5 4.5 0 0 1 18.5 18.5Z"/></svg>';

const CLOUD_OFF_SVG =
	'<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><defs><mask id="scloud-off-mask"><rect x="0" y="0" width="24" height="24" fill="white"/><line x1="2.5" y1="2.5" x2="21.5" y2="21.5" stroke="black" stroke-width="4.4" stroke-linecap="round"/></mask></defs><path d="M18.5 18.5H6.5a4.5 4.5 0 0 1-.42-8.98A6 6 0 0 1 17.5 7.6 4.5 4.5 0 0 1 18.5 18.5Z" mask="url(#scloud-off-mask)"/><line x1="3.5" y1="3.5" x2="20.5" y2="20.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>';

interface HistoryLocation {
	pathname?: string;
}

interface HistoryLike {
	location?: HistoryLocation;
	listen?: (cb: (loc: HistoryLocation) => void) => (() => void) | void;
}

interface MainWindowBrowserManagerLike {
	m_history?: HistoryLike;
	m_lastLocation?: HistoryLocation;
}

interface PopupEntryLike {
	m_strName?: string;
	window?: Window;
	m_popup?: Window;
}

interface PopupManagerLike {
	GetExistingPopup?: (name: string) => PopupEntryLike | undefined;
	m_mapPopups?: Map<string, PopupEntryLike>;
}

interface UiStoreLike {
	currentGameListSelection?: {
		nAppId?: number;
	};
}

let cachedPlaySectionModule: Record<string, string> | null | undefined;
let cachedHeaderModule: Record<string, string> | null | undefined;

function getPlaySectionClasses(): Record<string, string> | null {
	if (playSectionClasses && typeof playSectionClasses.AppButtonsContainer === 'string') {
		return playSectionClasses;
	}
	if (cachedPlaySectionModule !== undefined) {
		return cachedPlaySectionModule;
	}
	try {
		const mod = findClassModule(
			(m) =>
				m &&
				typeof m === 'object' &&
				(typeof m.AppButtonsContainer === 'string' ||
					typeof m.CloudStatusRow === 'string' ||
					typeof m.PlayBar === 'string')
		);
		cachedPlaySectionModule = mod ?? null;
	} catch {
		cachedPlaySectionModule = null;
	}
	return cachedPlaySectionModule;
}

function getHeaderClasses(): Record<string, string> | null {
	if (appDetailsHeaderClasses && typeof appDetailsHeaderClasses.TopCapsule === 'string') {
		return appDetailsHeaderClasses;
	}
	if (cachedHeaderModule !== undefined) {
		return cachedHeaderModule;
	}
	try {
		const mod = findClassModule(
			(m) =>
				m &&
				typeof m === 'object' &&
				typeof m.TopCapsule === 'string' &&
				typeof m.HeaderBackgroundImage === 'string'
		);
		cachedHeaderModule = mod ?? null;
	} catch {
		cachedHeaderModule = null;
	}
	return cachedHeaderModule;
}

function getDesktopWindow(): { win: Window; source: string } | null {
	try {
		const popupMgr = (window as unknown as { g_PopupManager?: PopupManagerLike })
			.g_PopupManager;
		if (popupMgr) {
			const sp = popupMgr.GetExistingPopup?.('SP Desktop_uid0');
			const spWin = sp?.window ?? sp?.m_popup;
			if (spWin && spWin.document?.body) {
				return { win: spWin, source: 'g_PopupManager(SP Desktop_uid0)' };
			}
			if (popupMgr.m_mapPopups) {
				for (const [name, entry] of popupMgr.m_mapPopups.entries()) {
					if (/^SP Desktop/i.test(name) || name === 'Steam') {
						const win = entry?.window ?? entry?.m_popup;
						if (win && win.document?.body) {
							return { win, source: `g_PopupManager(${name})` };
						}
					}
				}
			}
		}
	} catch {
		// Continue
	}

	try {
		const windows = Router?.WindowStore?.SteamUIWindows;
		if (Array.isArray(windows)) {
			for (const entry of windows) {
				const win = entry?.BrowserWindow;
				if (win && win.document?.body) {
					return { win, source: 'Router.WindowStore.SteamUIWindows' };
				}
			}
		}
	} catch {
		// Continue
	}

	try {
		const sp = findSP();
		if (sp && sp.document?.body) {
			return { win: sp, source: 'findSP' };
		}
	} catch {
		// Continue
	}

	return null;
}

function parseAppIdFromPath(pathname?: string): number {
	if (!pathname) {
		return 0;
	}
	const match = pathname.match(/\/library\/app\/(\d+)/i);
	if (!match) {
		return 0;
	}
	const id = Number(match[1]);
	return Number.isInteger(id) && id > 0 ? id : 0;
}

function getAllHistories(desktopWin: Window | null): HistoryLike[] {
	const histories: HistoryLike[] = [];
	const pushIf = (h?: HistoryLike) => {
		if (h && !histories.includes(h)) {
			histories.push(h);
		}
	};

	try {
		const mgr = (
			window as unknown as { MainWindowBrowserManager?: MainWindowBrowserManagerLike }
		).MainWindowBrowserManager;
		pushIf(mgr?.m_history);
	} catch {
		// Ignore
	}

	try {
		const winMgr = (
			desktopWin as unknown as { MainWindowBrowserManager?: MainWindowBrowserManagerLike } | null
		)?.MainWindowBrowserManager;
		pushIf(winMgr?.m_history);
	} catch {
		// Ignore
	}

	try {
		const windows = Router?.WindowStore?.SteamUIWindows as unknown as Array<{
			m_history?: HistoryLike;
			Navigator?: { m_history?: HistoryLike };
		}>;
		if (Array.isArray(windows)) {
			for (const w of windows) {
				pushIf(w?.m_history);
				pushIf(w?.Navigator?.m_history);
			}
		}
	} catch {
		// Ignore
	}

	return histories;
}

function getCurrentLibraryAppId(desktopWin: Window | null): { appId: number; source: string } {
	let sawAnyHistoryPath = false;

	for (const h of getAllHistories(desktopWin)) {
		const pathname = h?.location?.pathname;
		if (typeof pathname === 'string' && pathname.length > 0) {
			sawAnyHistoryPath = true;
		}
		const id = parseAppIdFromPath(pathname);
		if (id) {
			return { appId: id, source: 'history' };
		}
	}

	try {
		const mgr = (
			window as unknown as { MainWindowBrowserManager?: MainWindowBrowserManagerLike }
		).MainWindowBrowserManager;
		const pathname = mgr?.m_lastLocation?.pathname;
		if (typeof pathname === 'string' && pathname.length > 0) {
			sawAnyHistoryPath = true;
		}
		const id = parseAppIdFromPath(pathname);
		if (id) {
			return { appId: id, source: 'm_lastLocation' };
		}
	} catch {
		// Ignore
	}

	if (sawAnyHistoryPath) {
		return { appId: 0, source: 'non-app-route' };
	}

	try {
		const uiStore = (window as unknown as { uiStore?: UiStoreLike }).uiStore;
		const id = Number(uiStore?.currentGameListSelection?.nAppId);
		if (Number.isInteger(id) && id > 0) {
			return { appId: id, source: 'uiStore.currentGameListSelection' };
		}
	} catch {
		// Ignore
	}

	return { appId: 0, source: 'none' };
}

function classSelector(className?: string): string | undefined {
	if (!className || typeof className !== 'string') {
		return undefined;
	}
	const first = className.trim().split(/\s+/)[0];
	return first ? `.${CSS.escape(first)}` : undefined;
}

function isElementVisible(doc: Document, el: HTMLElement, stickySel?: string): boolean {
	if (!el.isConnected) {
		return false;
	}
	if (stickySel && el.closest(stickySel)) {
		return false;
	}
	const rect = el.getBoundingClientRect();
	if (rect.width <= 0 || rect.height <= 0) {
		return false;
	}
	const view = doc.defaultView;
	if (!view) {
		return true;
	}
	let node: HTMLElement | null = el;
	while (node && node !== doc.body) {
		const cs = view.getComputedStyle(node);
		if (
			cs.display === 'none' ||
			cs.visibility === 'hidden' ||
			parseFloat(cs.opacity || '1') <= 0.05
		) {
			return false;
		}
		node = node.parentElement;
	}
	return true;
}

function queryVisible(
	doc: Document,
	selectors: Array<string | undefined>,
	stickySel?: string
): HTMLElement | null {
	for (const sel of selectors) {
		if (!sel) {
			continue;
		}
		try {
			const nodes = doc.querySelectorAll<HTMLElement>(sel);
			for (let i = 0; i < nodes.length; i++) {
				const el = nodes[i];
				if (isElementVisible(doc, el, stickySel)) {
					return el;
				}
			}
		} catch {
			// Ignore
		}
	}
	return null;
}

interface MountTarget {
	container: HTMLElement;
	mode: 'playbar' | 'overlay';
	overlayLeft?: boolean;
	matchedBy: string;
}

function findLibraryMountTarget(doc: Document): MountTarget | null {
	const ps = getPlaySectionClasses();
	const hdr = getHeaderClasses();
	const stickySel = classSelector(ps?.StickyHeader);

	// Priority 1: Directly inside Steam's visible AppButtonsContainer right beside the Gear / Info / Favorite icons.
	// Single compact icon button matches Steam's native button footprint so it won't conflict with other Play Bar plugins.
	const appButtons = queryVisible(
		doc,
		[
			classSelector(ps?.AppButtonsContainer),
			'[class*="appdetailsplaysection_AppButtonsContainer_"]',
			classSelector(ps?.RightControls),
			'[class*="appdetailsplaysection_RightControls_"]',
		],
		stickySel
	);
	if (appButtons) {
		return {
			container: appButtons,
			mode: 'playbar',
			matchedBy: 'AppButtonsContainer',
		};
	}

	// Priority 2: Fallback overlay on the visible game Hero Header only if AppButtonsContainer is absent.
	const header = queryVisible(doc, [
		classSelector(hdr?.TopCapsule),
		'[class*="appdetailsheader_TopCapsule_"]',
		classSelector(appDetailsClasses?.Header),
		'[class*="appdetails_Header_"]',
	]);
	if (header) {
		const headerRect = header.getBoundingClientRect();
		let rightCornerBusy = false;
		const children = header.children;
		for (let i = 0; i < children.length; i++) {
			const child = children[i] as HTMLElement;
			if (child.id === WIDGET_ID) {
				continue;
			}
			const r = child.getBoundingClientRect();
			const isSmallOverlay = r.width > 0 && r.width < headerRect.width * 0.65 && r.height < 140;
			const nearRight = headerRect.right - r.right < 80;
			const nearBottom = headerRect.bottom - r.bottom < 80;
			if (isSmallOverlay && nearRight && nearBottom) {
				rightCornerBusy = true;
				break;
			}
		}
		return {
			container: header,
			mode: 'overlay',
			overlayLeft: rightCornerBusy,
			matchedBy: 'Header',
		};
	}

	return null;
}

function ensureStyles(doc: Document): void {
	if (doc.getElementById(STYLE_ID)) {
		return;
	}
	const style = doc.createElement('style');
	style.id = STYLE_ID;
	style.textContent = `
		#${WIDGET_ID} {
			position: relative;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			margin-right: 8px;
			flex-shrink: 0;
			box-sizing: border-box;
		}
		#${WIDGET_ID} .scloud-tooltip {
			position: absolute;
			top: calc(100% + 8px);
			left: 50%;
			transform: translateX(-50%) translateY(-2px);
			padding: 6px 9px;
			border-radius: 2px;
			background: linear-gradient(180deg, #b3b8bc 0%, #c4c7ca 100%);
			color: #222428;
			border: none;
			box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
			font-family: "Motiva Sans", Arial, sans-serif;
			font-size: 13px;
			font-weight: 400;
			line-height: 17px;
			letter-spacing: 0.01em;
			white-space: nowrap;
			pointer-events: none;
			opacity: 0;
			z-index: 9999;
			transition: opacity 0.12s ease, transform 0.12s ease;
		}
		#${WIDGET_ID}:hover .scloud-tooltip {
			opacity: 1;
			transform: translateX(-50%) translateY(0);
		}
		#${WIDGET_ID}.scloud-overlay .scloud-tooltip {
			top: auto;
			bottom: calc(100% + 8px);
			transform: translateX(-50%) translateY(2px);
		}
		#${WIDGET_ID}.scloud-overlay:hover .scloud-tooltip {
			transform: translateX(-50%) translateY(0);
		}
		#${WIDGET_ID}.scloud-overlay {
			position: absolute;
			bottom: 12px;
			right: 16px;
			margin-right: 0;
			z-index: 20;
		}
		#${WIDGET_ID}.scloud-overlay.scloud-overlay-left {
			right: auto;
			left: 16px;
		}
		#${WIDGET_ID} .scloud-toggle-btn {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 32px;
			height: 32px;
			min-width: 32px;
			max-width: 32px;
			padding: 0;
			border: none;
			border-radius: 3px;
			background: rgba(255, 255, 255, 0.1);
			color: #8b929a;
			cursor: pointer;
			transition: background-color 0.12s ease, color 0.12s ease, opacity 0.12s ease;
		}
		#${WIDGET_ID}[data-enabled="true"] .scloud-toggle-btn {
			color: #dcdedf;
		}
		#${WIDGET_ID} .scloud-toggle-btn:hover:not(:disabled) {
			background: rgba(255, 255, 255, 0.2);
			color: #ffffff;
		}
		#${WIDGET_ID}[data-enabled="true"] .scloud-toggle-btn:hover:not(:disabled) {
			color: #66c0f4;
		}
		#${WIDGET_ID} .scloud-toggle-btn:disabled {
			opacity: 0.4;
			cursor: not-allowed;
		}
		#${WIDGET_ID} .scloud-svg {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			pointer-events: none;
		}
	`;
	doc.head?.appendChild(style);
}

export function installLibraryQuickButton(
	openManagerModal: (preferredWindow?: Window | null) => void
): () => void {
	let disposed = false;
	let currentAppId = 0;
	let currentSettings: PluginSettings = settingsStore.get();
	let globalCloudEnabled = globalCloudStore.get();
	let activeWin: Window | null = null;
	let activeDoc: Document | null = null;
	let scopedObserver: MutationObserver | null = null;
	let observedNode: Node | null = null;
	let detailsHandle: { unregister(): void } | null = null;
	const unlistenFns: Array<() => void> = [];
	const listenedHistories = new WeakSet<HistoryLike>();
	let bootstrapTimer: ReturnType<typeof setInterval> | null = null;
	let mountRetryTimer: ReturnType<typeof setTimeout> | null = null;
	let rafPending = false;
	let busy = false;
	let lastRenderKey = '';

	let appState = {
		appId: 0,
		installed: false,
		supported: false,
		cloudEnabled: false,
		running: false,
		displayName: '',
	};

	const disconnectScopedObserver = () => {
		if (scopedObserver) {
			scopedObserver.disconnect();
			scopedObserver = null;
			observedNode = null;
		}
	};

	const removeWidget = (doc?: Document | null) => {
		const targetDoc = doc ?? activeDoc;
		if (!targetDoc) {
			return;
		}
		try {
			targetDoc.getElementById(WIDGET_ID)?.remove();
		} catch {
			// Ignore
		}
	};

	const observeContainerParent = (parent: Node | null) => {
		if (!parent || observedNode === parent || disposed) {
			return;
		}
		disconnectScopedObserver();
		observedNode = parent;
		scopedObserver = new MutationObserver(() => {
			if (disposed || rafPending || !currentSettings.enableLibraryQuickButton || currentAppId <= 0) {
				return;
			}
			rafPending = true;
			const schedule = activeWin?.requestAnimationFrame ?? ((cb: FrameRequestCallback) => setTimeout(cb, 50));
			schedule(() => {
				rafPending = false;
				if (
					!disposed &&
					currentAppId > 0 &&
					appState.installed &&
					appState.supported &&
					!activeDoc?.getElementById(WIDGET_ID)
				) {
					renderWidget();
				}
			});
		});
		try {
			scopedObserver.observe(parent, { childList: true });
		} catch {
			disconnectScopedObserver();
		}
	};

	const renderWidget = () => {
		if (disposed || !activeDoc) {
			return;
		}

		if (
			!globalCloudEnabled ||
			!currentSettings.enableLibraryQuickButton ||
			currentAppId <= 0 ||
			appState.appId !== currentAppId ||
			!appState.installed ||
			!appState.supported
		) {
			disconnectScopedObserver();
			removeWidget(activeDoc);
			return;
		}

		const target = findLibraryMountTarget(activeDoc);
		if (!target) {
			return;
		}

		ensureStyles(activeDoc);

		let widget = activeDoc.getElementById(WIDGET_ID) as HTMLDivElement | null;
		let toggleBtn: HTMLButtonElement;
		let iconSpan: HTMLSpanElement;
		let tooltipSpan: HTMLSpanElement;
		const nextRenderKey = `${appState.cloudEnabled ? 1 : 0}:${busy ? 1 : 0}:${appState.running ? 1 : 0}`;
		let newlyMounted = false;

		if (!widget || widget.parentElement !== target.container) {
			newlyMounted = true;
			widget?.remove();
			widget = activeDoc.createElement('div');
			widget.id = WIDGET_ID;

			toggleBtn = activeDoc.createElement('button');
			toggleBtn.type = 'button';
			toggleBtn.className = 'scloud-toggle-btn';

			iconSpan = activeDoc.createElement('span');
			iconSpan.className = 'scloud-svg';
			toggleBtn.appendChild(iconSpan);

			tooltipSpan = activeDoc.createElement('span');
			tooltipSpan.className = 'scloud-tooltip';
			tooltipSpan.setAttribute('role', 'tooltip');

			toggleBtn.addEventListener('click', (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				void handleToggleClick();
			});

			toggleBtn.addEventListener('contextmenu', (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				openManagerModal(activeWin);
			});

			widget.appendChild(toggleBtn);
			widget.appendChild(tooltipSpan);

			if (target.mode === 'overlay') {
				widget.classList.add('scloud-overlay');
				if (target.overlayLeft) {
					widget.classList.add('scloud-overlay-left');
				}
				if (activeDoc.defaultView?.getComputedStyle(target.container).position === 'static') {
					target.container.style.position = 'relative';
				}
				target.container.appendChild(widget);
			} else {
				// Match neighboring native Steam icon button square size & corner radius
				const ps = getPlaySectionClasses();
				const siblingBtn =
					queryVisible(activeDoc, [
						classSelector(ps?.GameInfoButton),
						classSelector(ps?.FavoriteButton),
						classSelector(ps?.MenuButton),
					]) ?? target.container.querySelector<HTMLElement>('button, [role="button"]');
				if (siblingBtn) {
					const r = siblingBtn.getBoundingClientRect();
					const side = Math.round(Math.min(r.width, r.height));
					if (side >= 28 && side <= 40) {
						toggleBtn.style.width = `${side}px`;
						toggleBtn.style.minWidth = `${side}px`;
						toggleBtn.style.maxWidth = `${side}px`;
						toggleBtn.style.height = `${side}px`;
					}
					const cs = activeDoc.defaultView?.getComputedStyle(siblingBtn);
					if (cs?.borderRadius) {
						toggleBtn.style.borderRadius = cs.borderRadius;
					}
				}
				target.container.insertBefore(widget, target.container.firstChild);
			}

			// Observe only the Play Bar's immediate parent (near-zero idle CPU compared to document.body)
			observeContainerParent(target.container.parentNode ?? target.container);
		} else {
			toggleBtn = widget.querySelector('.scloud-toggle-btn') as HTMLButtonElement;
			iconSpan = widget.querySelector('.scloud-svg') as HTMLSpanElement;
			tooltipSpan = widget.querySelector('.scloud-tooltip') as HTMLSpanElement;
		}

		if (!newlyMounted && lastRenderKey === nextRenderKey) {
			return;
		}
		lastRenderKey = nextRenderKey;

		widget.dataset.enabled = appState.cloudEnabled ? 'true' : 'false';
		toggleBtn.disabled = busy || appState.running;
		iconSpan.innerHTML = appState.cloudEnabled ? CLOUD_ON_SVG : CLOUD_OFF_SVG;

		if (busy) {
			tooltipSpan.textContent = 'Updating...';
			toggleBtn.setAttribute('aria-label', 'Updating Steam Cloud sync');
		} else if (appState.running) {
			tooltipSpan.textContent = 'Close game to toggle';
			toggleBtn.setAttribute('aria-label', 'Steam Cloud toggle unavailable while running');
		} else if (appState.cloudEnabled) {
			tooltipSpan.textContent = 'Cloud Sync: On';
			toggleBtn.setAttribute('aria-label', 'Disable Steam Cloud');
		} else {
			tooltipSpan.textContent = 'Cloud Sync: Off';
			toggleBtn.setAttribute('aria-label', 'Enable Steam Cloud');
		}
	};

	const handleToggleClick = async () => {
		if (busy || appState.running || appState.appId <= 0) {
			return;
		}
		busy = true;
		renderWidget();

		const targetEnabled = !appState.cloudEnabled;
		const appId = appState.appId;
		const displayName = appState.displayName || `App ${appId}`;

		try {
			const res = await setAppCloudEnabled(
				appId,
				displayName,
				targetEnabled,
				appState.cloudEnabled
			);
			if (res.status === 'failed') {
				showCloudToast({
					enabled: currentSettings.enableToasts,
					variant: 'error',
					title: displayName,
					statusText: 'Failed',
					detailText: res.error || 'Unable to update',
					appId,
				});
				return;
			}
			appState.cloudEnabled = res.cloudEnabled;
			showCloudToast({
				enabled: currentSettings.enableToasts,
				variant: res.cloudEnabled ? 'on' : 'off',
				title: displayName,
				statusText: res.cloudEnabled ? 'Cloud Sync ON' : 'Cloud Sync OFF',
				appId,
			});
		} finally {
			busy = false;
			renderWidget();
		}
	};

	const scheduleMountRetries = () => {
		if (mountRetryTimer) {
			clearTimeout(mountRetryTimer);
		}
		let attempts = 0;
		const tick = () => {
			if (disposed || currentAppId <= 0 || !currentSettings.enableLibraryQuickButton) {
				return;
			}
			renderWidget();
			const mounted = activeDoc?.getElementById(WIDGET_ID);
			if (!mounted && attempts < 10) {
				attempts += 1;
				mountRetryTimer = setTimeout(tick, 200);
			}
		};
		mountRetryTimer = setTimeout(tick, 80);
	};

	const subscribeToApp = (appId: number) => {
		try {
			detailsHandle?.unregister();
		} catch {
			// Ignore
		}
		detailsHandle = null;
		disconnectScopedObserver();
		busy = false;
		lastRenderKey = '';
		currentAppId = appId;
		appState = {
			appId,
			installed: false,
			supported: false,
			cloudEnabled: false,
			running: false,
			displayName: appId > 0 ? `App ${appId}` : '',
		};

		if (appId <= 0 || !globalCloudEnabled || !currentSettings.enableLibraryQuickButton) {
			removeWidget();
			return;
		}

		try {
			detailsHandle = SteamClient.Apps.RegisterForAppDetails(appId, (details) => {
				if (disposed || currentAppId !== appId || !details) {
					return;
				}
				if (typeof details.bCloudEnabledForAccount === 'boolean') {
					globalCloudStore.reportFromAppDetails(details.bCloudEnabledForAccount);
					globalCloudEnabled = details.bCloudEnabledForAccount;
				}
				appState = {
					appId,
					installed: details.iInstallFolder !== -1,
					supported: Boolean(details.bCloudAvailable),
					cloudEnabled: Boolean(details.bCloudEnabledForApp),
					running: isAppRunning(appId, details.eDisplayStatus),
					displayName: details.strDisplayName || `App ${appId}`,
				};
				renderWidget();
				if (
					globalCloudEnabled &&
					appState.installed &&
					appState.supported &&
					!activeDoc?.getElementById(WIDGET_ID)
				) {
					scheduleMountRetries();
				}
			});
		} catch (err) {
			console.warn(`[Steam Cloud Switch] RegisterForAppDetails failed for ${appId}:`, err);
		}
	};

	const attachToWindow = (win: Window, source: string) => {
		if (disposed || !win.document || activeDoc === win.document) {
			return;
		}
		disconnectScopedObserver();
		removeWidget(activeDoc);
		activeWin = win;
		activeDoc = win.document;
		console.log(`[Steam Cloud Switch] Attached Library quick button to Desktop Steam (${source}).`);
		renderWidget();
	};

	const tryBootstrap = () => {
		if (disposed) {
			return;
		}
		const desktop = getDesktopWindow();
		if (desktop?.win?.document && desktop.win.document !== activeDoc) {
			attachToWindow(desktop.win, desktop.source);
		}

		let hasHistoryListener = unlistenFns.length > 0;
		for (const history of getAllHistories(desktop?.win ?? activeWin)) {
			if (!listenedHistories.has(history) && typeof history.listen === 'function') {
				listenedHistories.add(history);
				try {
					const unlisten = history.listen((loc) => {
						const nextAppId = parseAppIdFromPath(loc?.pathname);
						if (nextAppId !== currentAppId) {
							subscribeToApp(nextAppId);
						}
					});
					if (typeof unlisten === 'function') {
						unlistenFns.push(unlisten);
						hasHistoryListener = true;
					}
				} catch {
					// Ignore
				}
			}
		}

		const detected = getCurrentLibraryAppId(desktop?.win ?? activeWin);
		if (detected.appId !== currentAppId) {
			subscribeToApp(detected.appId);
		}

		// Stop background polling once Desktop window + router history are attached (0% idle CPU)
		if (activeDoc && hasHistoryListener && bootstrapTimer) {
			clearInterval(bootstrapTimer);
			bootstrapTimer = null;
		}
	};

	const unsubSettings = settingsStore.subscribe((next) => {
		currentSettings = next;
		if (!next.enableLibraryQuickButton || !globalCloudEnabled) {
			try {
				detailsHandle?.unregister();
			} catch {
				// Ignore
			}
			detailsHandle = null;
			disconnectScopedObserver();
			removeWidget();
		} else if (currentAppId > 0) {
			subscribeToApp(currentAppId);
		}
	});

	const unsubGlobalCloud = globalCloudStore.subscribe((enabled) => {
		globalCloudEnabled = enabled;
		if (!enabled) {
			try {
				detailsHandle?.unregister();
			} catch {
				// Ignore
			}
			detailsHandle = null;
			disconnectScopedObserver();
			removeWidget();
		} else if (currentSettings.enableLibraryQuickButton && currentAppId > 0) {
			subscribeToApp(currentAppId);
		}
	});

	try {
		Millennium.AddWindowCreateHook?.((context: any) => {
			const win: Window | undefined = context?.m_popup ?? context?.window;
			const name: string = context?.m_strName ?? '';
			if (win?.document && (/^SP Desktop/i.test(name) || name === 'Steam')) {
				attachToWindow(win, `AddWindowCreateHook(${name})`);
				tryBootstrap();
			}
		});
	} catch {
		// Optional hook
	}

	tryBootstrap();
	if (!activeDoc || unlistenFns.length === 0) {
		bootstrapTimer = setInterval(tryBootstrap, 1000);
	}

	return () => {
		disposed = true;
		if (bootstrapTimer) {
			clearInterval(bootstrapTimer);
			bootstrapTimer = null;
		}
		if (mountRetryTimer) {
			clearTimeout(mountRetryTimer);
			mountRetryTimer = null;
		}
		disconnectScopedObserver();
		try {
			detailsHandle?.unregister();
		} catch {
			// Ignore
		}
		for (const fn of unlistenFns) {
			try {
				fn();
			} catch {
				// Ignore
			}
		}
		unsubSettings();
		unsubGlobalCloud();
		removeWidget();
		try {
			activeDoc?.getElementById(STYLE_ID)?.remove();
		} catch {
			// Ignore
		}
	};
}
