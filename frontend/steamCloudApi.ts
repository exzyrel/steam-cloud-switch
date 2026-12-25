import { Router } from 'millennium';
import type {
	AppToggleResult,
	BulkToggleSummary,
	CloudGameInfo,
	CloudLibrarySnapshot,
} from './types';

// Numeric constants matching Steam's EAppType, EDisplayStatus, and EUIMode
// (kept as plain literals because Millennium ships ambient `declare enum` types).
export const APP_TYPE_GAME = 1;
export const APP_TYPE_DEMO = 8;
export const APP_TYPE_SHORTCUT = 1073741824;

export const DISPLAY_STATUS_LAUNCHING = 1;
export const DISPLAY_STATUS_RUNNING = 4;
export const DISPLAY_STATUS_TERMINATING = 36;

export type SteamAppDetails = NonNullable<ReturnType<typeof window.appDetailsStore.GetAppDetails>>;

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isAppRunning(appId: number, displayStatus?: number): boolean {
	if (
		displayStatus === DISPLAY_STATUS_LAUNCHING ||
		displayStatus === DISPLAY_STATUS_RUNNING ||
		displayStatus === DISPLAY_STATUS_TERMINATING
	) {
		return true;
	}

	try {
		const running = Router?.RunningApps;
		if (Array.isArray(running)) {
			return running.some((app) => Number(app.appid) === appId);
		}
	} catch (err) {
		console.warn('[Steam Cloud Switch] Unable to inspect Router.RunningApps:', err);
	}
	return false;
}

export async function fetchAppDetails(
	appId: number,
	forceFresh = false,
	timeoutMs = 1500
): Promise<SteamAppDetails | null> {
	if (!forceFresh) {
		try {
			const cached = window.appDetailsStore?.GetAppDetails?.(appId);
			if (cached) {
				return cached;
			}
		} catch (err) {
			console.warn(`[Steam Cloud Switch] appDetailsStore lookup failed for ${appId}:`, err);
		}
	}

	return new Promise<SteamAppDetails | null>((resolve) => {
		let settled = false;
		let handle: { unregister(): void } | undefined;

		const finish = (value: SteamAppDetails | null) => {
			if (settled) {
				return;
			}
			settled = true;
			clearTimeout(timer);
			try {
				handle?.unregister();
			} catch {
				// Ignore unregister failures during teardown
			}
			resolve(value);
		};

		const timer = setTimeout(() => finish(null), timeoutMs);

		try {
			handle = SteamClient.Apps.RegisterForAppDetails(appId, (details) => {
				if (details) {
					finish(details);
				}
			});
		} catch (err) {
			console.error(`[Steam Cloud Switch] RegisterForAppDetails failed for ${appId}:`, err);
			finish(null);
		}
	});
}

function shouldIncludeAppId(appId: number): boolean {
	try {
		const overview = window.appStore?.GetAppOverviewByAppID?.(appId) as
			| (NonNullable<ReturnType<typeof window.appStore.GetAppOverviewByAppID>> & {
					BIsShortcut?: () => boolean;
			  })
			| null;
		if (!overview) {
			return true;
		}
		if (overview.app_type === APP_TYPE_SHORTCUT || overview.BIsShortcut?.()) {
			return false;
		}
		return overview.app_type === APP_TYPE_GAME || overview.app_type === APP_TYPE_DEMO;
	} catch {
		return true;
	}
}

async function getInstalledAppCandidates(): Promise<Map<number, string>> {
	const candidates = new Map<number, string>();

	// Source 1: appStore.allApps (if present in this Steam build)
	try {
		const allApps = (window.appStore as unknown as { allApps?: Array<Record<string, unknown>> })
			?.allApps;
		if (Array.isArray(allApps)) {
			for (const app of allApps) {
				const appId = Number(app.appid);
				const localData = app.local_per_client_data as { installed?: boolean } | undefined;
				if (Number.isInteger(appId) && appId > 0 && localData?.installed === true) {
					if (shouldIncludeAppId(appId)) {
						const name =
							typeof app.display_name === 'string' && app.display_name.trim().length > 0
								? app.display_name
								: `App ${appId}`;
						candidates.set(appId, name);
					}
				}
			}
		}
	} catch (err) {
		console.warn('[Steam Cloud Switch] Could not enumerate appStore.allApps:', err);
	}

	// Source 2: SteamClient.InstallFolder.GetInstallFolders()
	try {
		const folders = await SteamClient.InstallFolder.GetInstallFolders();
		if (Array.isArray(folders)) {
			for (const folder of folders) {
				if (!Array.isArray(folder.vecApps)) {
					continue;
				}
				for (const app of folder.vecApps) {
					const appId = Number(app.nAppID);
					if (Number.isInteger(appId) && appId > 0 && shouldIncludeAppId(appId)) {
						if (!candidates.has(appId)) {
							const name =
								typeof app.strAppName === 'string' && app.strAppName.trim().length > 0
									? app.strAppName
									: `App ${appId}`;
							candidates.set(appId, name);
						}
					}
				}
			}
		}
	} catch (err) {
		console.warn('[Steam Cloud Switch] Could not enumerate InstallFolder.GetInstallFolders:', err);
	}

	return candidates;
}

let inFlightLoadPromise: Promise<CloudLibrarySnapshot> | null = null;
let lastSnapshot: CloudLibrarySnapshot | null = null;
let lastSnapshotAt = 0;
const SNAPSHOT_TTL_MS = 3000;

type GlobalCloudListener = (enabled: boolean) => void;
let globalCloudEnabledState = true;
const globalCloudListeners = new Set<GlobalCloudListener>();

function readGlobalCloudFromSettingsStore(): boolean | null {
	try {
		const store = window.settingsStore as
			| {
					m_ClientSettings?: { cloud_enabled?: boolean };
					clientSettings?: { cloud_enabled?: boolean };
					m_Settings?: { cloud_enabled?: boolean };
			  }
			| undefined;
		if (typeof store?.m_ClientSettings?.cloud_enabled === 'boolean') {
			return store.m_ClientSettings.cloud_enabled;
		}
		if (typeof store?.clientSettings?.cloud_enabled === 'boolean') {
			return store.clientSettings.cloud_enabled;
		}
		if (typeof store?.m_Settings?.cloud_enabled === 'boolean') {
			return store.m_Settings.cloud_enabled;
		}
	} catch {
		// Ignore
	}
	return null;
}

function setGlobalCloudState(next: boolean): void {
	if (globalCloudEnabledState === next) {
		return;
	}
	globalCloudEnabledState = next;
	console.log(
		`[Steam Cloud Switch] Global Steam Cloud setting changed: ${next ? 'Enabled' : 'Disabled'}`
	);
	globalCloudListeners.forEach((listener) => {
		try {
			listener(next);
		} catch (err) {
			console.error('[Steam Cloud Switch] Global cloud listener error:', err);
		}
	});
}

export async function refreshGlobalCloudSetting(): Promise<boolean> {
	const fromStore = readGlobalCloudFromSettingsStore();
	if (fromStore !== null) {
		setGlobalCloudState(fromStore);
		return fromStore;
	}

	// Fallback: inspect one installed app's AppDetails.bCloudEnabledForAccount
	try {
		const candidates = await getInstalledAppCandidates();
		const firstAppId = candidates.keys().next().value as number | undefined;
		if (firstAppId) {
			const details = await fetchAppDetails(firstAppId, true, 1200);
			if (details && typeof details.bCloudEnabledForAccount === 'boolean') {
				setGlobalCloudState(details.bCloudEnabledForAccount);
				return details.bCloudEnabledForAccount;
			}
		}
	} catch {
		// Keep current state
	}
	return globalCloudEnabledState;
}

export const globalCloudStore = {
	get(): boolean {
		const fromStore = readGlobalCloudFromSettingsStore();
		if (fromStore !== null && fromStore !== globalCloudEnabledState) {
			globalCloudEnabledState = fromStore;
		}
		return globalCloudEnabledState;
	},
	reportFromAppDetails(enabled?: boolean): void {
		if (typeof enabled === 'boolean') {
			setGlobalCloudState(enabled);
		}
	},
	subscribe(listener: GlobalCloudListener): () => void {
		globalCloudListeners.add(listener);
		return () => {
			globalCloudListeners.delete(listener);
		};
	},
};

export function startGlobalCloudMonitor(): () => void {
	let disposed = false;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let handle: { unregister(): void } | null = null;

	void refreshGlobalCloudSetting();

	try {
		handle = SteamClient.Settings.RegisterForSettingsArrayChanges(() => {
			if (disposed) {
				return;
			}
			// Wait a tick for window.settingsStore / Steam internals to apply the updated setting
			if (timer) {
				clearTimeout(timer);
			}
			timer = setTimeout(() => {
				timer = null;
				if (!disposed) {
					invalidateCloudSnapshotCache();
					void refreshGlobalCloudSetting();
				}
			}, 120);
		});
	} catch (err) {
		console.warn('[Steam Cloud Switch] Could not subscribe to Steam settings changes:', err);
	}

	return () => {
		disposed = true;
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
		try {
			handle?.unregister();
		} catch {
			// Ignore
		}
	};
}

function logAvailableCloudMethods(): void {
	try {
		const appsObj = SteamClient?.Apps as unknown as Record<string, unknown> | undefined;
		const cloudObj = SteamClient?.Cloud as unknown as Record<string, unknown> | undefined;
		const appsCloudKeys = appsObj
			? Object.keys(appsObj).filter((k) => /cloud/i.test(k))
			: [];
		const cloudKeys = cloudObj ? Object.keys(cloudObj) : [];
		console.log('[Steam Cloud Switch] SteamClient.Apps cloud methods:', appsCloudKeys);
		console.log('[Steam Cloud Switch] SteamClient.Cloud methods:', cloudKeys);
	} catch (err) {
		console.warn('[Steam Cloud Switch] Unable to inspect SteamClient methods:', err);
	}
}

function normalizeSteamImageUrl(url: unknown): string | null {
	if (typeof url !== 'string') {
		return null;
	}
	const trimmed = url.trim();
	if (!trimmed) {
		return null;
	}
	if (trimmed.startsWith('/')) {
		return `https://steamloopback.host${trimmed}`;
	}
	return trimmed;
}

export function getGameImageUrls(appId: number, details?: SteamAppDetails | null): string[] {
	const urls: string[] = [];
	const pushUrl = (candidate: unknown) => {
		const normalized = normalizeSteamImageUrl(candidate);
		if (normalized && !urls.includes(normalized)) {
			urls.push(normalized);
		}
	};

	try {
		const overview = window.appStore?.GetAppOverviewByAppID?.(appId) as
			| (Parameters<typeof window.appStore.GetLandscapeImageURLForApp>[0] & {
					header_filename?: string;
					library_capsule_filename?: string;
					icon_hash?: string;
			  })
			| null;

		if (overview) {
			// 1. Official hashed/store header_filename from Steam's app overview (works for 2024-2026 games)
			if (overview.header_filename) {
				if (/^https?:\/\//i.test(overview.header_filename)) {
					pushUrl(overview.header_filename);
				} else {
					pushUrl(
						`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/${overview.header_filename}`
					);
				}
			}

			// 2. Steam client appStore landscape/custom/cached URLs
			const customLandscapes = window.appStore?.GetCustomLandcapeImageURLs?.(overview);
			if (Array.isArray(customLandscapes)) {
				for (const u of customLandscapes) {
					pushUrl(u);
				}
			}
			pushUrl(window.appStore?.GetLandscapeImageURLForApp?.(overview));
			pushUrl(window.appStore?.GetCachedLandscapeImageURLForApp?.(overview));

			// 3. Library capsule fallback (if landscape missing)
			if (overview.library_capsule_filename) {
				pushUrl(
					`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/${overview.library_capsule_filename}`
				);
			}
			pushUrl(window.appStore?.GetVerticalCapsuleURLForApp?.(overview));

			// 4. Legacy unhashed Steam CDN paths
			pushUrl(
				`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`
			);
			pushUrl(
				`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_231x87.jpg`
			);

			// 5. Game icon as last-resort real artwork before cloud placeholder
			pushUrl(window.appStore?.GetIconURLForApp?.(overview));
			if (overview.icon_hash) {
				pushUrl(
					`https://shared.fastly.steamstatic.com/steamcommunity/public/images/apps/${appId}/${overview.icon_hash}.jpg`
				);
			}
		}
	} catch (err) {
		console.warn(`[Steam Cloud Switch] Artwork lookup failed for ${appId}:`, err);
	}

	// Also check AppDetails.libraryAssets if populated
	if (details?.libraryAssets) {
		pushUrl(details.libraryAssets.strHeroImage);
		pushUrl(details.libraryAssets.strCapsuleImage);
	}

	// Ensure CDN fallbacks are always present even if appStore overview was unavailable
	pushUrl(`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`);
	pushUrl(
		`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_231x87.jpg`
	);

	return urls;
}

async function performLoadInstalledCloudGames(): Promise<CloudLibrarySnapshot> {
	const candidates = await getInstalledAppCandidates();
	const entries = Array.from(candidates.entries());
	const games: CloudGameInfo[] = [];
	let accountCloudEnabled = true;
	let sawAccountFlag = false;

	const BATCH_SIZE = 15;
	for (let i = 0; i < entries.length; i += BATCH_SIZE) {
		const batch = entries.slice(i, i + BATCH_SIZE);
		const results = await Promise.all(
			batch.map(async ([appId, fallbackName]) => {
				const details = await fetchAppDetails(appId, false, 1500);
				if (!details) {
					return null;
				}
				if (!sawAccountFlag && typeof details.bCloudEnabledForAccount === 'boolean') {
					sawAccountFlag = true;
					accountCloudEnabled = details.bCloudEnabledForAccount;
					globalCloudStore.reportFromAppDetails(details.bCloudEnabledForAccount);
				}
				if (details.iInstallFolder === -1 || !details.bCloudAvailable) {
					return null;
				}
				const name =
					typeof details.strDisplayName === 'string' && details.strDisplayName.trim().length > 0
						? details.strDisplayName
						: fallbackName;

				const imageUrls = getGameImageUrls(appId, details);
				const game: CloudGameInfo = {
					appId,
					name,
					imageUrls,
					cloudEnabled: Boolean(details.bCloudEnabledForApp),
					cloudStatus: typeof details.eCloudStatus === 'number' ? details.eCloudStatus : 0,
					cloudBytesUsed: details.strCloudBytesUsed || '',
					cloudBytesAvailable: details.strCloudBytesAvailable || '',
					isRunning: isAppRunning(appId, details.eDisplayStatus),
				};
				return game;
			})
		);

		for (const item of results) {
			if (item) {
				games.push(item);
			}
		}
	}

	games.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

	return { games, accountCloudEnabled };
}

export function invalidateCloudSnapshotCache(): void {
	lastSnapshot = null;
	lastSnapshotAt = 0;
}

export async function loadInstalledCloudGames(forceRefresh = false): Promise<CloudLibrarySnapshot> {
	if (!forceRefresh && lastSnapshot && Date.now() - lastSnapshotAt < SNAPSHOT_TTL_MS) {
		return lastSnapshot;
	}
	if (inFlightLoadPromise) {
		return inFlightLoadPromise;
	}
	inFlightLoadPromise = performLoadInstalledCloudGames()
		.then((snapshot) => {
			lastSnapshot = snapshot;
			lastSnapshotAt = Date.now();
			return snapshot;
		})
		.finally(() => {
			inFlightLoadPromise = null;
		});
	return inFlightLoadPromise;
}

async function invokeSteamCloudToggle(appId: number, targetEnabled: boolean): Promise<void> {
	const appsAny = SteamClient.Apps as unknown as Record<string, ((...args: unknown[]) => unknown) | undefined>;

	// Prefer explicit 2-arg setter if exposed by this Steam build
	if (typeof appsAny.SetAppSteamCloudEnabled === 'function') {
		console.log(
			`[Steam Cloud Switch] Calling SteamClient.Apps.SetAppSteamCloudEnabled(${appId}, ${targetEnabled})`
		);
		await appsAny.SetAppSteamCloudEnabled(appId, targetEnabled);
		return;
	}

	// Standard Millennium / SteamClient.Apps signature is 1-arg ToggleAppSteamCloudEnabled(appId).
	// Calling it with 2 args throws `Error: Unknown method` on Steam's CEF IPC dispatcher when
	// the native binding expects 1 parameter; we already verified currentEnabled !== targetEnabled.
	try {
		console.log(
			`[Steam Cloud Switch] Calling SteamClient.Apps.ToggleAppSteamCloudEnabled(${appId}) [target=${targetEnabled}]`
		);
		await (SteamClient.Apps.ToggleAppSteamCloudEnabled as unknown as (id: number) => unknown)(appId);
		return;
	} catch (firstErr) {
		console.warn(
			`[Steam Cloud Switch] 1-arg ToggleAppSteamCloudEnabled(${appId}) failed, retrying 2-arg form:`,
			firstErr
		);
		try {
			await (
				SteamClient.Apps.ToggleAppSteamCloudEnabled as unknown as (
					id: number,
					enabled: boolean
				) => unknown
			)(appId, targetEnabled);
			return;
		} catch (secondErr) {
			logAvailableCloudMethods();
			throw secondErr;
		}
	}
}

export async function setAppCloudEnabled(
	appId: number,
	name: string,
	targetEnabled: boolean,
	knownCurrentEnabled?: boolean
): Promise<AppToggleResult> {
	const details = await fetchAppDetails(appId, true, 1200);
	const currentEnabled =
		details != null ? Boolean(details.bCloudEnabledForApp) : Boolean(knownCurrentEnabled);

	if (isAppRunning(appId, details?.eDisplayStatus)) {
		const message = 'Game is currently running. Close it before changing Steam Cloud sync.';
		console.warn(`[Steam Cloud Switch] Skipping ${name} (${appId}): ${message}`);
		return {
			appId,
			name,
			status: 'failed',
			cloudEnabled: currentEnabled,
			error: message,
		};
	}

	// Guard against 1-arg toggle semantics accidentally flipping an app already in the desired state.
	if (details != null && currentEnabled === targetEnabled) {
		console.log(
			`[Steam Cloud Switch] ${name} (${appId}) already has Steam Cloud ${targetEnabled ? 'enabled' : 'disabled'}; skipping.`
		);
		return {
			appId,
			name,
			status: 'skipped',
			cloudEnabled: targetEnabled,
		};
	}

	if (details == null && knownCurrentEnabled === targetEnabled) {
		return {
			appId,
			name,
			status: 'skipped',
			cloudEnabled: targetEnabled,
		};
	}

	try {
		await invokeSteamCloudToggle(appId, targetEnabled);
	} catch (err) {
		const errorMsg = err instanceof Error ? err.message : String(err);
		console.error(
			`[Steam Cloud Switch] Failed toggling Steam Cloud for "${name}" (${appId}):`,
			err
		);
		return {
			appId,
			name,
			status: 'failed',
			cloudEnabled: currentEnabled,
			error: errorMsg,
		};
	}

	await delay(200);
	invalidateCloudSnapshotCache();
	const afterDetails = await fetchAppDetails(appId, true, 1200);
	const confirmedEnabled =
		afterDetails != null ? Boolean(afterDetails.bCloudEnabledForApp) : targetEnabled;

	console.log(
		`[Steam Cloud Switch] Updated "${name}" (${appId}) -> Steam Cloud ${confirmedEnabled ? 'Enabled' : 'Disabled'}.`
	);

	return {
		appId,
		name,
		status: 'updated',
		cloudEnabled: confirmedEnabled,
	};
}

export async function bulkSetCloudEnabled(
	games: CloudGameInfo[],
	targetEnabled: boolean,
	onProgress?: (done: number, total: number, currentName: string) => void
): Promise<BulkToggleSummary> {
	let updated = 0;
	let skipped = 0;
	const failed: AppToggleResult[] = [];
	const total = games.length;

	for (let i = 0; i < total; i++) {
		const game = games[i];
		onProgress?.(i, total, game.name);

		const result = await setAppCloudEnabled(
			game.appId,
			game.name,
			targetEnabled,
			game.cloudEnabled
		);

		if (result.status === 'updated') {
			updated += 1;
		} else if (result.status === 'skipped') {
			skipped += 1;
		} else {
			failed.push(result);
		}

		onProgress?.(i + 1, total, game.name);

		if (i < total - 1) {
			await delay(50);
		}
	}

	return {
		targetEnabled,
		updated,
		skipped,
		failed,
	};
}
