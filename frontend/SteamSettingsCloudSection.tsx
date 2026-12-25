import { Millennium } from 'millennium';
import { settingsStore } from './backendClient';
import { PLUGIN_LOGO_DATA_URI } from './PluginLogo';
import { globalCloudStore } from './steamCloudApi';
import type { PluginSettings } from './types';

const SECTION_ID = 'steamcloudswitch-steam-settings-cloud-section';
const STYLE_ID = 'steamcloudswitch-steam-settings-cloud-styles';

interface PopupEntryLike {
	m_strName?: string;
	window?: Window;
	m_popup?: Window;
}

interface PopupManagerLike {
	m_mapPopups?: Map<string, PopupEntryLike>;
}

function getLocalizedToken(token: string, fallback: string): string {
	try {
		const map = window.LocalizationManager?.m_mapTokens;
		const val = map?.get(token) ?? map?.get(`#${token}`);
		if (typeof val === 'string' && val.trim().length > 0) {
			return val.trim();
		}
	} catch {
		// Fallback
	}
	return fallback;
}

function isSettingsWindow(name: string, win: Window): boolean {
	if (/settings/i.test(name)) {
		return true;
	}
	const title = win.document?.title || '';
	const localizedTitle = getLocalizedToken('Settings_Title', 'Steam Settings');
	return (
		/steam settings/i.test(title) ||
		title.toLowerCase() === localizedTitle.toLowerCase()
	);
}

function findCloudSettingsContainer(doc: Document): HTMLElement | null {
	const cloudTitle = getLocalizedToken('Settings_Page_Cloud', 'Cloud').toLowerCase();
	const enableCloudLabel = getLocalizedToken(
		'Settings_Cloud_Enable',
		'Enable Steam Cloud'
	).toLowerCase();

	const headings = doc.querySelectorAll<HTMLElement>(
		'[class*="DialogHeader"], [class*="PageTitle"], h1, h2, div'
	);

	let cloudHeader: HTMLElement | null = null;
	for (let i = 0; i < headings.length; i++) {
		const el = headings[i];
		if (el.children.length > 0) {
			continue;
		}
		const text = el.textContent?.trim().toLowerCase();
		if (text !== cloudTitle && text !== 'cloud') {
			continue;
		}
		const rect = el.getBoundingClientRect();
		if (rect.left > 160 && rect.width > 0 && rect.height >= 22) {
			cloudHeader = el;
			break;
		}
	}

	if (!cloudHeader) {
		return null;
	}

	let container: HTMLElement | null = cloudHeader.parentElement;
	for (let depth = 0; depth < 6 && container && container !== doc.body; depth++) {
		const txt = container.textContent?.toLowerCase() || '';
		if (txt.includes(enableCloudLabel) || txt.includes('enable steam cloud')) {
			const body = container.querySelector<HTMLElement>(
				'[class*="DialogBody"], [class*="ControlsList"]'
			);
			return body ?? container;
		}
		container = container.parentElement;
	}

	return null;
}

function ensureSettingsStyles(doc: Document): void {
	if (doc.getElementById(STYLE_ID)) {
		return;
	}
	const style = doc.createElement('style');
	style.id = STYLE_ID;
	style.textContent = `
		#${SECTION_ID} {
			margin-top: 12px;
			padding: 14px 16px;
			border-radius: 3px;
			background: rgba(255, 255, 255, 0.04);
			border: 1px solid rgba(255, 255, 255, 0.06);
			font-family: "Motiva Sans", Arial, sans-serif;
			color: #dcdedf;
			box-sizing: border-box;
		}
		#${SECTION_ID} .scm-set-row {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: 12px;
		}
		#${SECTION_ID} .scm-set-text {
			display: flex;
			flex-direction: column;
			gap: 3px;
			min-width: 200px;
			flex: 1;
		}
		#${SECTION_ID} .scm-set-title {
			display: flex;
			align-items: center;
			gap: 8px;
			font-size: 14px;
			font-weight: 500;
			color: #eef0f2;
		}
		#${SECTION_ID} .scm-set-logo {
			width: 22px;
			height: 22px;
			object-fit: contain;
			display: block;
			flex-shrink: 0;
		}
		#${SECTION_ID} .scm-set-desc {
			font-size: 12px;
			color: #8b929a;
			line-height: 1.4;
		}
		#${SECTION_ID} .scm-set-actions {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 8px;
			flex-shrink: 0;
		}
		#${SECTION_ID} .scm-set-btn {
			height: 32px;
			padding: 0 14px;
			border: none;
			border-radius: 2px;
			background: #1a9fff;
			color: #ffffff;
			font-family: inherit;
			font-size: 13px;
			font-weight: 500;
			cursor: pointer;
			transition: background-color 0.12s ease;
		}
		#${SECTION_ID} .scm-set-btn:hover {
			background: #32abff;
		}
	`;
	doc.head?.appendChild(style);
}

export function installSteamSettingsCloudSection(
	openManagerModal: (preferredWindow?: Window | null) => void
): () => void {
	let disposed = false;
	let currentSettings: PluginSettings = settingsStore.get();
	let globalCloudEnabled = globalCloudStore.get();
	const trackedWindows = new Map<Window, () => void>();

	const detachWindow = (win: Window) => {
		const cleanup = trackedWindows.get(win);
		if (cleanup) {
			trackedWindows.delete(win);
			cleanup();
		}
	};

	const attachToSettingsWindow = (win: Window) => {
		if (disposed || trackedWindows.has(win) || !win.document) {
			return;
		}
		const doc = win.document;
		let debounceTimer: ReturnType<typeof setTimeout> | null = null;

		const removeSection = () => {
			try {
				doc.getElementById(SECTION_ID)?.remove();
			} catch {
				// Ignore
			}
		};

		const syncCloudSection = () => {
			if (disposed || win.closed) {
				detachWindow(win);
				return;
			}
			if (!globalCloudEnabled || !currentSettings.enableSteamSettingsSection) {
				removeSection();
				return;
			}

			const container = findCloudSettingsContainer(doc);
			if (!container) {
				removeSection();
				return;
			}

			if (doc.getElementById(SECTION_ID)?.parentElement === container) {
				return;
			}

			removeSection();
			ensureSettingsStyles(doc);

			const section = doc.createElement('div');
			section.id = SECTION_ID;

			const row = doc.createElement('div');
			row.className = 'scm-set-row';

			const textCol = doc.createElement('div');
			textCol.className = 'scm-set-text';

			const title = doc.createElement('div');
			title.className = 'scm-set-title';

			const logoImg = doc.createElement('img');
			logoImg.className = 'scm-set-logo';
			logoImg.src = PLUGIN_LOGO_DATA_URI;
			logoImg.alt = '';
			logoImg.draggable = false;

			const titleText = doc.createElement('span');
			titleText.textContent = 'Steam Cloud Switch';

			title.appendChild(logoImg);
			title.appendChild(titleText);

			const desc = doc.createElement('div');
			desc.className = 'scm-set-desc';
			desc.textContent =
				'Bulk-enable or disable Steam Cloud sync for installed games.';

			textCol.appendChild(title);
			textCol.appendChild(desc);

			const actions = doc.createElement('div');
			actions.className = 'scm-set-actions';

			const manageBtn = doc.createElement('button');
			manageBtn.type = 'button';
			manageBtn.className = 'scm-set-btn';
			manageBtn.textContent = 'Manage Installed Games';
			manageBtn.addEventListener('click', (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				openManagerModal(win);
			});

			actions.appendChild(manageBtn);
			row.appendChild(textCol);
			row.appendChild(actions);
			section.appendChild(row);
			container.appendChild(section);
		};

		const scheduleSync = () => {
			if (debounceTimer) {
				clearTimeout(debounceTimer);
			}
			debounceTimer = setTimeout(() => {
				debounceTimer = null;
				syncCloudSection();
			}, 80);
		};

		const observer = new MutationObserver(scheduleSync);
		try {
			if (doc.body) {
				observer.observe(doc.body, { childList: true, subtree: true });
			}
		} catch {
			// Ignore
		}

		const onUnload = () => detachWindow(win);
		win.addEventListener('unload', onUnload);

		trackedWindows.set(win, () => {
			if (debounceTimer) {
				clearTimeout(debounceTimer);
			}
			observer.disconnect();
			win.removeEventListener('unload', onUnload);
			removeSection();
			try {
				doc.getElementById(STYLE_ID)?.remove();
			} catch {
				// Ignore
			}
		});

		scheduleSync();
	};

	const scanExistingPopups = () => {
		try {
			const popupMgr = (window as unknown as { g_PopupManager?: PopupManagerLike })
				.g_PopupManager;
			if (!popupMgr?.m_mapPopups) {
				return;
			}
			for (const [name, entry] of popupMgr.m_mapPopups.entries()) {
				const win = entry?.window ?? entry?.m_popup;
				if (win && !win.closed && isSettingsWindow(name, win)) {
					attachToSettingsWindow(win);
				}
			}
		} catch {
			// Ignore
		}
	};

	try {
		Millennium.AddWindowCreateHook?.((context: any) => {
			if (disposed) {
				return;
			}
			const win: Window | undefined = context?.m_popup ?? context?.window;
			const name: string = context?.m_strName ?? '';
			if (win && !win.closed && isSettingsWindow(name, win)) {
				attachToSettingsWindow(win);
			}
		});
	} catch {
		// Optional hook
	}

	const unsubSettings = settingsStore.subscribe((next) => {
		currentSettings = next;
		if (!next.enableSteamSettingsSection || !globalCloudEnabled) {
			for (const win of Array.from(trackedWindows.keys())) {
				detachWindow(win);
			}
		} else {
			scanExistingPopups();
		}
	});

	const unsubGlobalCloud = globalCloudStore.subscribe((enabled) => {
		globalCloudEnabled = enabled;
		for (const win of Array.from(trackedWindows.keys())) {
			detachWindow(win);
		}
		if (enabled && currentSettings.enableSteamSettingsSection) {
			scanExistingPopups();
		}
	});

	scanExistingPopups();

	return () => {
		disposed = true;
		unsubSettings();
		unsubGlobalCloud();
		for (const win of Array.from(trackedWindows.keys())) {
			detachWindow(win);
		}
	};
}
