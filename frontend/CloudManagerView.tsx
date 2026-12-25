import { Spinner } from 'millennium';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { settingsStore } from './backendClient';
import { showCloudToast } from './cloudToast';
import { PluginLogo } from './PluginLogo';
import {
	bulkSetCloudEnabled,
	globalCloudStore,
	loadInstalledCloudGames,
	setAppCloudEnabled,
} from './steamCloudApi';
import type {
	BulkToggleSummary,
	CloudGameInfo,
	PluginSettings,
	SortMode,
	StatusFilter,
} from './types';

const SCOPED_CSS = `
.scm-shell, .scm-shell * {
	box-sizing: border-box;
}
.scm-shell {
	--scm-px: 20px;
	position: relative;
	z-index: 1;
	display: flex;
	flex-direction: column;
	width: 100%;
	height: 100%;
	min-height: 0;
	color: #dcdedf;
	font-family: "Motiva Sans", "Segoe UI", Arial, sans-serif;
	font-size: 12px;
	line-height: 1.35;
	font-variant-numeric: tabular-nums;
	-webkit-font-smoothing: antialiased;
	background: #1b2028;
	user-select: none;
	-webkit-user-select: none;
}

/* Header (ultra-sleek 34px strip, title left, center clean) */
.scm-header {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	height: 34px;
	padding: 0 42px 0 var(--scm-px);
	background: #1d232c;
	border-bottom: 1px solid rgba(255, 255, 255, 0.06);
	flex-shrink: 0;
	-webkit-app-region: drag;
}
.scm-header button,
.scm-toolbar,
.scm-toolbar button,
.scm-toolbar input,
.scm-list-scroll,
.scm-footer,
.scm-footer button {
	-webkit-app-region: no-drag;
	position: relative;
	z-index: 2;
}
.scm-header-left {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
}
.scm-header-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
}
.scm-title-block {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
}
.scm-title {
	margin: 0;
	font-size: 13px;
	font-weight: 600;
	color: #eef0f2;
	letter-spacing: 0.01em;
	line-height: 1;
	white-space: nowrap;
}
.scm-subtitle {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 11px;
	font-weight: 500;
	color: #7c8590;
	line-height: 1;
	white-space: nowrap;
}

/* Search & Filter Toolbar — all controls strictly 30px tall */
.scm-toolbar {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 10px var(--scm-px);
	background: #181d25;
	border-bottom: 1px solid rgba(255, 255, 255, 0.06);
	flex-shrink: 0;
}
.scm-search-wrap {
	position: relative;
	flex: 1 1 auto;
	min-width: 180px;
}
.scm-search-icon {
	position: absolute;
	left: 10px;
	top: 50%;
	transform: translateY(-50%);
	color: #8b929a;
	pointer-events: none;
	display: inline-flex;
	z-index: 3;
	transition: color 0.12s ease;
}
.scm-search-wrap:focus-within .scm-search-icon {
	color: #66c0f4;
}
.scm-search-input {
	width: 100%;
	height: 30px;
	padding: 0 28px 0 32px;
	border-radius: 2px;
	border: 1px solid rgba(255, 255, 255, 0.09);
	background: #0e141b;
	color: #eef0f2;
	font-family: inherit;
	font-size: 12px;
	font-weight: 400;
	outline: none;
	user-select: text;
	-webkit-user-select: text;
	transition: border-color 0.12s ease, background 0.12s ease;
}
.scm-search-input::placeholder {
	color: #67707b;
}
.scm-search-input:focus {
	border-color: #1a9fff;
	background: #0a0f14;
}
.scm-search-clear {
	position: absolute;
	right: 4px;
	top: 50%;
	transform: translateY(-50%);
	width: 22px;
	height: 22px;
	border: none;
	background: transparent;
	color: #8b929a;
	font-size: 14px;
	line-height: 1;
	cursor: pointer;
	border-radius: 2px;
	z-index: 3;
}
.scm-search-clear:hover {
	color: #ffffff;
	background: rgba(255, 255, 255, 0.08);
}
.scm-tabs {
	display: inline-flex;
	align-items: center;
	height: 30px;
	background: #0e141b;
	border: 1px solid rgba(255, 255, 255, 0.08);
	border-radius: 2px;
	padding: 2px;
	gap: 2px;
	flex-shrink: 0;
}
.scm-tab {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	height: 24px;
	padding: 0 11px;
	border: none;
	border-radius: 2px;
	background: transparent;
	color: #8b929a;
	font-family: inherit;
	font-size: 12px;
	font-weight: 500;
	line-height: 1;
	cursor: pointer;
	user-select: none;
	-webkit-user-select: none;
	white-space: nowrap;
	transition: background 0.12s ease, color 0.12s ease;
}
.scm-tab *,
.scm-btn *,
.scm-select-all * {
	pointer-events: none;
}
.scm-tab:hover {
	color: #dcdedf;
	background: rgba(255, 255, 255, 0.05);
}
.scm-tab.is-active {
	background: #333c4a;
	color: #ffffff;
}
.scm-tab-count {
	margin-left: 5px;
	font-size: 11px;
	font-weight: 500;
	opacity: 0.72;
}

/* Inline List Column Header (Select All + selection count, A–Z & Status sort) */
.scm-list-head-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 2px 12px 6px 10px;
	user-select: none;
	-webkit-user-select: none;
}
.scm-list-head-left {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
}
.scm-sel-count {
	font-size: 11px;
	font-weight: 500;
	color: #7c8590;
	line-height: 1;
	white-space: nowrap;
}
.scm-sel-count strong {
	color: #66c0f4;
	font-weight: 600;
}
.scm-head-sep {
	width: 1px;
	height: 12px;
	background: rgba(255, 255, 255, 0.1);
	flex-shrink: 0;
}
.scm-col-sort-btn {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	height: 24px;
	padding: 0 6px;
	border: none;
	border-radius: 2px;
	background: transparent;
	color: #7c8590;
	font-family: inherit;
	font-size: 11px;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.05em;
	line-height: 1;
	cursor: pointer;
	user-select: none;
	-webkit-user-select: none;
	transition: background 0.12s ease, color 0.12s ease;
}
.scm-col-sort-btn * {
	pointer-events: none;
}
.scm-col-sort-btn:hover:not(:disabled) {
	background: rgba(255, 255, 255, 0.06);
	color: #eef0f2;
}
.scm-col-sort-btn.is-active {
	color: #66c0f4;
}
.scm-col-sort-btn:disabled {
	opacity: 0.4;
	cursor: not-allowed;
}
.scm-select-all {
	display: inline-flex;
	align-items: center;
	justify-content: flex-start;
	gap: 10px;
	height: 24px;
	padding: 0 6px 0 0;
	border: none;
	border-radius: 2px;
	background: transparent;
	color: #9aa3ad;
	font-family: inherit;
	font-size: 12px;
	font-weight: 500;
	line-height: 1;
	cursor: pointer;
	user-select: none;
	-webkit-user-select: none;
	flex-shrink: 0;
	transition: color 0.12s ease;
	white-space: nowrap;
}
.scm-select-all:hover:not(:disabled) {
	color: #ffffff;
}
.scm-select-all.is-active {
	color: #66c0f4;
}
.scm-select-all.is-active:hover:not(:disabled) {
	color: #a6d8ff;
}
.scm-select-all:disabled {
	opacity: 0.4;
	cursor: not-allowed;
}

/* Banners */
.scm-banners {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px var(--scm-px) 0;
	flex-shrink: 0;
}
.scm-banner {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 10px;
	padding: 8px 12px;
	border-radius: 2px;
	font-size: 12px;
	font-weight: 400;
	line-height: 1.4;
}
.scm-banner-info {
	background: rgba(26, 159, 255, 0.12);
	border: 1px solid rgba(26, 159, 255, 0.25);
	color: #d0e8fc;
}
.scm-banner-warn {
	background: rgba(217, 155, 46, 0.12);
	border: 1px solid rgba(217, 155, 46, 0.28);
	color: #f3d59b;
}
.scm-banner-error {
	background: rgba(205, 75, 75, 0.15);
	border: 1px solid rgba(205, 75, 75, 0.32);
	color: #f7c2c2;
}
.scm-banner-dismiss {
	background: transparent;
	border: none;
	color: inherit;
	opacity: 0.7;
	cursor: pointer;
	font-size: 14px;
	padding: 0 4px;
	line-height: 1;
}
.scm-banner-dismiss:hover {
	opacity: 1;
}

/* Game List — uniform rows, aligned gutters */
.scm-list-scroll {
	flex: 1 1 auto;
	min-height: 220px;
	overflow-y: auto;
	scrollbar-gutter: stable;
	padding: 8px calc(var(--scm-px) - 8px) 8px var(--scm-px);
}
.scm-list-scroll::-webkit-scrollbar {
	width: 8px;
}
.scm-list-scroll::-webkit-scrollbar-track {
	background: transparent;
}
.scm-list-scroll::-webkit-scrollbar-thumb {
	background: rgba(255, 255, 255, 0.14);
	border-radius: 4px;
}
.scm-list-scroll::-webkit-scrollbar-thumb:hover {
	background: rgba(255, 255, 255, 0.24);
}
.scm-list-inner {
	display: flex;
	flex-direction: column;
	gap: 4px;
}
.scm-game-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	height: 54px;
	padding: 0 12px 0 8px;
	border-radius: 2px;
	background: rgba(255, 255, 255, 0.028);
	border: 1px solid rgba(255, 255, 255, 0.04);
	border-left: 2px solid transparent;
	cursor: pointer;
	transition: background 0.12s ease, border-color 0.12s ease;
}
.scm-game-row:hover {
	background: rgba(255, 255, 255, 0.058);
	border-color: rgba(255, 255, 255, 0.08);
}
.scm-game-row.is-selected {
	background: rgba(26, 159, 255, 0.1);
	border-color: rgba(26, 159, 255, 0.22);
	border-left-color: #1a9fff;
}
.scm-game-left {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
	flex: 1;
}
.scm-check {
	width: 16px;
	height: 16px;
	border-radius: 2px;
	border: 1px solid rgba(255, 255, 255, 0.26);
	background: rgba(14, 20, 27, 0.85);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	color: #ffffff;
	transition: background 0.12s ease, border-color 0.12s ease;
}
.scm-check.is-checked {
	background: #1a9fff;
	border-color: #1a9fff;
}
.scm-thumb-wrap {
	width: 88px;
	height: 41px;
	border-radius: 2px;
	overflow: hidden;
	background: #0e141b;
	border: 1px solid rgba(255, 255, 255, 0.08);
	flex-shrink: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	color: #4f5966;
}
.scm-thumb {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}
.scm-game-meta {
	display: flex;
	flex-direction: column;
	justify-content: center;
	min-width: 0;
	gap: 3px;
}
.scm-game-name-row {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}
.scm-game-name {
	font-size: 13px;
	font-weight: 500;
	color: #eef0f2;
	line-height: 1.2;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.scm-game-sub {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 11px;
	font-weight: 400;
	color: #8b929a;
	line-height: 1.2;
}
.scm-tag {
	display: inline-flex;
	align-items: center;
	height: 18px;
	padding: 0 6px;
	border-radius: 2px;
	font-size: 11px;
	font-weight: 600;
	line-height: 1;
	flex-shrink: 0;
}
.scm-tag-running {
	background: rgba(26, 159, 255, 0.16);
	color: #66c0f4;
	border: 1px solid rgba(26, 159, 255, 0.28);
}
.scm-game-right {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	flex-shrink: 0;
}

/* Native Steam Switch */
.scm-switch {
	position: relative;
	width: 38px;
	height: 20px;
	border-radius: 10px;
	border: none;
	background: #3d4450;
	cursor: pointer;
	padding: 0;
	flex-shrink: 0;
	transition: background 0.15s ease, opacity 0.15s ease;
}
.scm-switch.is-on {
	background: #1a9fff;
}
.scm-switch:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}
.scm-switch-knob {
	position: absolute;
	top: 2px;
	left: 2px;
	width: 16px;
	height: 16px;
	border-radius: 50%;
	background: #ffffff;
	box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
	transition: transform 0.15s ease;
}
.scm-switch.is-on .scm-switch-knob {
	transform: translateX(18px);
}

/* Footer Action Bar — fixed 48px height, compact uniform 28px controls */
.scm-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	height: 48px;
	padding: 0 var(--scm-px);
	background: #151920;
	border-top: 1px solid rgba(255, 255, 255, 0.07);
	flex-shrink: 0;
}
.scm-footer-group {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}
.scm-footer-stats {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	font-size: 11px;
	font-weight: 500;
	color: #8b929a;
	line-height: 1;
	white-space: nowrap;
	flex-shrink: 0;
}
.scm-footer-stats strong {
	color: #dfe3e6;
	font-weight: 600;
}
.scm-footer-stats .scm-dot-sep {
	opacity: 0.35;
}
.scm-footer-stats .scm-accent {
	color: #66c0f4;
}

/* Steam Buttons — compact, uniform 28px (30px for toolbar icon button) */
.scm-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	height: 28px;
	padding: 0 12px;
	border: none;
	border-radius: 2px;
	background: #323a45;
	color: #dfe3e6;
	font-family: inherit;
	font-size: 12px;
	font-weight: 500;
	line-height: 1;
	cursor: pointer;
	white-space: nowrap;
	transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;
}
.scm-btn:hover:not(:disabled) {
	background: #414b59;
	color: #ffffff;
}
.scm-btn:disabled {
	opacity: 0.38;
	cursor: not-allowed;
}
.scm-btn-icon {
	width: 30px;
	height: 30px;
	padding: 0;
	background: rgba(255, 255, 255, 0.07);
	border: 1px solid rgba(255, 255, 255, 0.08);
	color: #b8bcbf;
}
.scm-btn-icon:hover:not(:disabled) {
	background: rgba(255, 255, 255, 0.14);
	border-color: rgba(255, 255, 255, 0.14);
	color: #ffffff;
}
.scm-btn-primary {
	background: #1a9fff;
	color: #ffffff;
}
.scm-btn-primary:hover:not(:disabled) {
	background: #33abff;
	color: #ffffff;
}
.scm-btn-disable {
	background: #323a45;
	color: #dfe3e6;
}
.scm-btn-disable:hover:not(:disabled) {
	background: #464f5e;
	color: #ffffff;
}

.scm-empty {
	padding: 48px 20px;
	text-align: center;
	color: #8b929a;
	font-size: 12px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
}
`;

const GameThumbnail = ({ game }: { game: CloudGameInfo }) => {
	const [srcIndex, setSrcIndex] = useState<number>(0);

	useEffect(() => {
		setSrcIndex(0);
	}, [game.appId]);

	const activeSrc = game.imageUrls[srcIndex];

	return (
		<div className="scm-thumb-wrap">
			{activeSrc ? (
				<img
					className="scm-thumb"
					src={activeSrc}
					alt=""
					loading="lazy"
					referrerPolicy="no-referrer"
					onError={() => setSrcIndex((idx) => idx + 1)}
				/>
			) : (
				<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
					<path d="M18.5 18.5H6.5a4.5 4.5 0 0 1-.42-8.98A6 6 0 0 1 17.5 7.6 4.5 4.5 0 0 1 18.5 18.5Z" />
				</svg>
			)}
		</div>
	);
};

export const CloudManagerView = () => {
	const [settings, setSettings] = useState<PluginSettings>(() => settingsStore.get());
	const [games, setGames] = useState<CloudGameInfo[]>([]);
	const [accountCloudEnabled, setAccountCloudEnabled] = useState<boolean>(() =>
		globalCloudStore.get()
	);
	const [loading, setLoading] = useState<boolean>(true);
	const [busy, setBusy] = useState<boolean>(false);
	const [togglingAppId, setTogglingAppId] = useState<number | null>(null);
	const [progressText, setProgressText] = useState<string>('');
	const [searchQuery, setSearchQuery] = useState<string>('');
	const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
	const [sortMode, setSortMode] = useState<SortMode>('name-asc');
	const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
	const [statusMessage, setStatusMessage] = useState<{
		kind: 'info' | 'error';
		text: string;
	} | null>(null);
	const [lastSummary, setLastSummary] = useState<BulkToggleSummary | null>(null);

	useEffect(() => {
		return settingsStore.subscribe(setSettings);
	}, []);

	const refreshGames = useCallback(async (forceRefresh = false) => {
		setLoading(true);
		setStatusMessage(null);
		try {
			const snapshot = await loadInstalledCloudGames(forceRefresh);
			setGames(snapshot.games);
			setAccountCloudEnabled(snapshot.accountCloudEnabled);

			const installedSet = new Set(snapshot.games.map((g) => g.appId));
			setSelectedIds((prev) => {
				const next = new Set<number>();
				prev.forEach((id) => {
					if (installedSet.has(id)) {
						next.add(id);
					}
				});
				return next;
			});
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			console.error('[Steam Cloud Switch] Failed refreshing game list:', err);
			setStatusMessage({
				kind: 'error',
				text: `Failed to load installed games: ${message}`,
			});
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void refreshGames(false);
	}, [refreshGames]);

	useEffect(() => {
		return globalCloudStore.subscribe((enabled) => {
			setAccountCloudEnabled(enabled);
			if (enabled) {
				void refreshGames(true);
			}
		});
	}, [refreshGames]);

	const counts = useMemo(() => {
		let enabled = 0;
		let disabled = 0;
		for (const game of games) {
			if (game.cloudEnabled) {
				enabled += 1;
			} else {
				disabled += 1;
			}
		}
		return { total: games.length, enabled, disabled };
	}, [games]);

	const filteredGames = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		const filtered = games.filter((game) => {
			if (statusFilter === 'enabled' && !game.cloudEnabled) {
				return false;
			}
			if (statusFilter === 'disabled' && game.cloudEnabled) {
				return false;
			}
			if (!q) {
				return true;
			}
			return (
				game.name.toLowerCase().includes(q) || String(game.appId).includes(q)
			);
		});

		const compareName = (a: CloudGameInfo, b: CloudGameInfo) =>
			a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

		return filtered.sort((a, b) => {
			if (sortMode === 'name-desc') {
				return compareName(b, a);
			}
			if (sortMode === 'enabled-first') {
				if (a.cloudEnabled !== b.cloudEnabled) {
					return a.cloudEnabled ? -1 : 1;
				}
				return compareName(a, b);
			}
			if (sortMode === 'disabled-first') {
				if (a.cloudEnabled !== b.cloudEnabled) {
					return a.cloudEnabled ? 1 : -1;
				}
				return compareName(a, b);
			}
			return compareName(a, b);
		});
	}, [games, searchQuery, statusFilter, sortMode]);

	const handleSortByGames = useCallback(() => {
		setSortMode((prev) => (prev === 'name-asc' ? 'name-desc' : 'name-asc'));
	}, []);

	const handleSortByStatus = useCallback(() => {
		setSortMode((prev) =>
			prev === 'enabled-first' ? 'disabled-first' : 'enabled-first'
		);
	}, []);

	const visibleSelectedCount = useMemo(() => {
		let count = 0;
		for (const g of filteredGames) {
			if (selectedIds.has(g.appId)) {
				count += 1;
			}
		}
		return count;
	}, [filteredGames, selectedIds]);

	const allVisibleSelected =
		filteredGames.length > 0 && visibleSelectedCount === filteredGames.length;
	const someVisibleSelected =
		visibleSelectedCount > 0 && visibleSelectedCount < filteredGames.length;

	const selectedGames = useMemo(() => {
		return games.filter((g) => selectedIds.has(g.appId));
	}, [games, selectedIds]);

	const selectedEnabledCount = useMemo(
		() => selectedGames.filter((g) => g.cloudEnabled).length,
		[selectedGames]
	);
	const selectedDisabledCount = selectedGames.length - selectedEnabledCount;

	const toggleSelectOne = useCallback((appId: number) => {
		setSelectedIds((prev) => {
			const next = new Set(prev);
			if (next.has(appId)) {
				next.delete(appId);
			} else {
				next.add(appId);
			}
			return next;
		});
	}, []);

	const handleToggleSelectAllVisible = useCallback(() => {
		if (filteredGames.length === 0) {
			return;
		}
		setSelectedIds((prev) => {
			const next = new Set(prev);
			if (allVisibleSelected) {
				for (const g of filteredGames) {
					next.delete(g.appId);
				}
			} else {
				for (const g of filteredGames) {
					next.add(g.appId);
				}
			}
			return next;
		});
	}, [filteredGames, allVisibleSelected]);

	const handleSingleGameToggle = useCallback(
		async (game: CloudGameInfo) => {
			if (busy || togglingAppId !== null || game.isRunning) {
				return;
			}
			setTogglingAppId(game.appId);
			setStatusMessage(null);
			setLastSummary(null);
			try {
				const targetEnabled = !game.cloudEnabled;
				const result = await setAppCloudEnabled(
					game.appId,
					game.name,
					targetEnabled,
					game.cloudEnabled
				);
				if (result.status === 'failed') {
					const text = `${game.name}: ${result.error || 'Toggle failed.'}`;
					setStatusMessage({ kind: 'error', text });
					showCloudToast({
						enabled: settings.enableToasts,
						variant: 'error',
						title: game.name,
						statusText: 'Failed',
						detailText: result.error || 'Unable to update',
						appId: game.appId,
						imageUrls: game.imageUrls,
					});
					return;
				}
				setGames((prev) =>
					prev.map((item) =>
						item.appId === game.appId
							? { ...item, cloudEnabled: result.cloudEnabled }
							: item
					)
				);
				showCloudToast({
					enabled: settings.enableToasts,
					variant: result.cloudEnabled ? 'on' : 'off',
					title: game.name,
					statusText: result.cloudEnabled ? 'Cloud Sync ON' : 'Cloud Sync OFF',
					appId: game.appId,
					imageUrls: game.imageUrls,
				});
			} finally {
				setTogglingAppId(null);
			}
		},
		[busy, togglingAppId, settings.enableToasts]
	);

	const runBulkAction = useCallback(
		async (targetGames: CloudGameInfo[], targetEnabled: boolean, actionLabel: string) => {
			if (targetGames.length === 0 || busy) {
				return;
			}
			setBusy(true);
			setLastSummary(null);
			setStatusMessage(null);
			setProgressText(`Preparing ${targetGames.length} game(s)...`);

			try {
				const summary = await bulkSetCloudEnabled(
					targetGames,
					targetEnabled,
					(done, total, currentName) => {
						setProgressText(`${actionLabel}: ${done}/${total} — ${currentName}`);
					}
				);

				setLastSummary(summary);
				const snapshot = await loadInstalledCloudGames(true);
				setGames(snapshot.games);
				setAccountCloudEnabled(snapshot.accountCloudEnabled);

				const verb = targetEnabled ? 'Enabled' : 'Disabled';
				const text = `${verb} Steam Cloud for ${summary.updated} game(s)${
					summary.skipped > 0 ? `, ${summary.skipped} already set` : ''
				}${summary.failed.length > 0 ? `, ${summary.failed.length} failed` : ''}.`;
				setStatusMessage({
					kind: summary.failed.length > 0 ? 'error' : 'info',
					text,
				});
				const bulkLabel = `${summary.updated} ${summary.updated === 1 ? 'game' : 'games'}`;
				showCloudToast({
					enabled: settings.enableToasts,
					variant: summary.failed.length > 0 ? 'error' : targetEnabled ? 'on' : 'off',
					title: 'Steam Cloud Switch',
					statusText: targetEnabled ? 'Cloud Sync ON' : 'Cloud Sync OFF',
					detailText:
						summary.failed.length > 0
							? `${bulkLabel} · ${summary.failed.length} failed`
							: bulkLabel,
				});
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				console.error('[Steam Cloud Switch] Bulk action error:', err);
				setStatusMessage({
					kind: 'error',
					text: `Operation failed: ${message}`,
				});
			} finally {
				setBusy(false);
				setProgressText('');
			}
		},
		[busy, settings.enableToasts]
	);

	if (!accountCloudEnabled) {
		return (
			<div className="scm-shell">
				<style>{SCOPED_CSS}</style>
				<div className="scm-header">
					<div className="scm-header-left">
						<span className="scm-header-icon" aria-hidden="true">
							<PluginLogo size={22} style={{ opacity: 0.6 }} />
						</span>
						<div className="scm-title-block">
							<h2 className="scm-title">Steam Cloud Switch</h2>
							<div className="scm-subtitle">
								<span>Disabled — Steam Cloud is off</span>
							</div>
						</div>
					</div>
				</div>
				<div className="scm-empty" style={{ flex: 1, justifyContent: 'center' }}>
					<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#6e7782" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
						<path d="M6.5 19a4.5 4.5 0 0 1-.42-8.98A6 6 0 0 1 17.5 8.1 4.5 4.5 0 0 1 18.5 19h-12Z" />
						<line x1="3" y1="3" x2="21" y2="21" />
					</svg>
					<div style={{ fontSize: '14px', fontWeight: 600, color: '#dfe3e6' }}>
						Steam Cloud is disabled globally
					</div>
					<div style={{ maxWidth: '400px', lineHeight: 1.5 }}>
						Turn on <strong>Enable Steam Cloud</strong> under <strong>Steam → Settings → Cloud</strong> to use Steam Cloud Switch and the Library quick toggle.
					</div>
					<button
						type="button"
						className="scm-btn"
						onClick={() => void refreshGames(true)}
					>
						Re-check Steam Settings
					</button>
				</div>
			</div>
		);
	}

	return (
		<div className="scm-shell">
			<style>{SCOPED_CSS}</style>

			{/* Sleek Single-Line Header */}
			<div className="scm-header">
				<div className="scm-header-left">
					<span className="scm-header-icon" aria-hidden="true">
						<PluginLogo size={22} />
					</span>
					<h2 className="scm-title">Steam Cloud Switch</h2>
				</div>
			</div>

			{/* Search & Filter Toolbar */}
			<div className="scm-toolbar">
				<div className="scm-search-wrap">
					<span className="scm-search-icon" aria-hidden="true">
						<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
							<circle cx="11" cy="11" r="7" />
							<line x1="20" y1="20" x2="16.65" y2="16.65" />
						</svg>
					</span>
					<input
						type="text"
						className="scm-search-input"
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						placeholder="Search installed games or AppID..."
						disabled={loading}
					/>
					{searchQuery.length > 0 && (
						<button
							type="button"
							className="scm-search-clear"
							aria-label="Clear search"
							onClick={() => setSearchQuery('')}
						>
							×
						</button>
					)}
				</div>

				<div className="scm-tabs" role="tablist" aria-label="Filter games">
					<button
						type="button"
						className={`scm-tab${statusFilter === 'all' ? ' is-active' : ''}`}
						onMouseDown={(e) => e.preventDefault()}
						onClick={() => setStatusFilter('all')}
					>
						All<span className="scm-tab-count">{counts.total}</span>
					</button>
					<button
						type="button"
						className={`scm-tab${statusFilter === 'enabled' ? ' is-active' : ''}`}
						onMouseDown={(e) => e.preventDefault()}
						onClick={() => setStatusFilter('enabled')}
					>
						On<span className="scm-tab-count">{counts.enabled}</span>
					</button>
					<button
						type="button"
						className={`scm-tab${statusFilter === 'disabled' ? ' is-active' : ''}`}
						onMouseDown={(e) => e.preventDefault()}
						onClick={() => setStatusFilter('disabled')}
					>
						Off<span className="scm-tab-count">{counts.disabled}</span>
					</button>
				</div>

				<button
					type="button"
					className="scm-btn scm-btn-icon"
					title="Refresh installed games"
					aria-label="Refresh installed games"
					disabled={loading || busy}
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => void refreshGames(true)}
				>
					<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
						<path d="M21 12a9 9 0 1 1-2.64-6.36" />
						<polyline points="21 3 21 9 15 9" />
					</svg>
				</button>
			</div>

			{/* Contextual Banners */}
			{((busy && progressText) || statusMessage) && (
				<div className="scm-banners">
					{busy && progressText && (
						<div className="scm-banner scm-banner-info">
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
								<Spinner width="14px" height="14px" />
								<span>{progressText}</span>
							</div>
						</div>
					)}

					{statusMessage && (
						<div
							className={`scm-banner ${
								statusMessage.kind === 'error'
									? 'scm-banner-error'
									: 'scm-banner-info'
							}`}
						>
							<div>
								<div>{statusMessage.text}</div>
								{lastSummary && lastSummary.failed.length > 0 && (
									<ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
										{lastSummary.failed.map((item) => (
											<li key={item.appId}>
												<strong>{item.name}</strong> ({item.appId}):{' '}
												{item.error || 'Unknown error'}
											</li>
										))}
									</ul>
								)}
							</div>
							<button
								type="button"
								className="scm-banner-dismiss"
								aria-label="Dismiss"
								onClick={() => {
									setStatusMessage(null);
									setLastSummary(null);
								}}
							>
								×
							</button>
						</div>
					)}
				</div>
			)}

			{/* Scrollable Game List with Artwork */}
			<div className="scm-list-scroll">
				{loading ? (
					<div className="scm-empty">
						<Spinner width="24px" height="24px" />
						<span>Loading installed Steam Cloud games...</span>
					</div>
				) : filteredGames.length === 0 ? (
					<div className="scm-empty">
						{games.length === 0
							? 'No installed Steam games with Steam Cloud support were found.'
							: 'No games match your current search or filter.'}
					</div>
				) : (
					<div className="scm-list-inner">
						<div className="scm-list-head-row">
							<div className="scm-list-head-left">
								<button
									type="button"
									className={`scm-select-all${
										allVisibleSelected || someVisibleSelected ? ' is-active' : ''
									}`}
									disabled={busy}
									onMouseDown={(e) => e.preventDefault()}
									onClick={handleToggleSelectAllVisible}
									title={
										allVisibleSelected
											? 'Deselect all visible games'
											: 'Select all visible games'
									}
								>
									<span
										className={`scm-check${
											allVisibleSelected || someVisibleSelected ? ' is-checked' : ''
										}`}
										aria-hidden="true"
									>
										{allVisibleSelected ? (
											<svg viewBox="0 0 12 12" width="10" height="10" fill="none">
												<path
													d="M2.2 6.2 4.8 8.8 9.8 3.2"
													stroke="currentColor"
													strokeWidth="1.9"
													strokeLinecap="round"
													strokeLinejoin="round"
												/>
											</svg>
										) : someVisibleSelected ? (
											<svg viewBox="0 0 12 12" width="10" height="10" fill="none">
												<line
													x1="2.5"
													y1="6"
													x2="9.5"
													y2="6"
													stroke="currentColor"
													strokeWidth="2"
													strokeLinecap="round"
												/>
											</svg>
										) : null}
									</span>
									<span>{allVisibleSelected ? 'Deselect All' : 'Select All'}</span>
								</button>

								{selectedGames.length > 0 && (
									<span className="scm-sel-count">
										<strong>{selectedGames.length}</strong> / {counts.total} selected
									</span>
								)}

								<span className="scm-head-sep" aria-hidden="true" />

								<button
									type="button"
									className={`scm-col-sort-btn${
										sortMode === 'name-asc' || sortMode === 'name-desc'
											? ' is-active'
											: ''
									}`}
									onMouseDown={(e) => e.preventDefault()}
									onClick={handleSortByGames}
									title={
										sortMode === 'name-asc'
											? 'Sorted alphabetically A–Z (click for Z–A)'
											: sortMode === 'name-desc'
												? 'Sorted alphabetically Z–A (click for A–Z)'
												: 'Sort alphabetically A–Z'
									}
								>
									<span>{sortMode === 'name-desc' ? 'Z–A' : 'A–Z'}</span>
									<svg viewBox="0 0 12 12" width="11" height="11" fill="none" aria-hidden="true">
										<path
											d="M6 2.2 9 5.2H3L6 2.2Z"
											fill="currentColor"
											opacity={sortMode === 'name-asc' ? 1 : 0.3}
										/>
										<path
											d="M6 9.8 3 6.8H9L6 9.8Z"
											fill="currentColor"
											opacity={sortMode === 'name-desc' ? 1 : 0.3}
										/>
									</svg>
								</button>
							</div>

							<button
								type="button"
								className={`scm-col-sort-btn${
									sortMode === 'enabled-first' || sortMode === 'disabled-first'
										? ' is-active'
										: ''
								}`}
								onMouseDown={(e) => e.preventDefault()}
								onClick={handleSortByStatus}
								title={
									sortMode === 'enabled-first'
										? 'Sorted Cloud On first (click for Off first)'
										: 'Sorted Cloud Off first (click for On first)'
								}
							>
								<span>Status</span>
								<svg viewBox="0 0 12 12" width="11" height="11" fill="none" aria-hidden="true">
									<path
										d="M6 2.2 9 5.2H3L6 2.2Z"
										fill="currentColor"
										opacity={sortMode === 'enabled-first' ? 1 : 0.3}
									/>
									<path
										d="M6 9.8 3 6.8H9L6 9.8Z"
										fill="currentColor"
										opacity={sortMode === 'disabled-first' ? 1 : 0.3}
									/>
								</svg>
							</button>
						</div>
						{filteredGames.map((game) => {
							const isSelected = selectedIds.has(game.appId);
							const isRowBusy = busy || togglingAppId === game.appId;
							const hasCloudBytes =
								game.cloudBytesUsed &&
								!/^0(\s*bytes)?$/i.test(game.cloudBytesUsed.trim());

							return (
								<div
									key={game.appId}
									className={`scm-game-row${isSelected ? ' is-selected' : ''}`}
									onClick={() => toggleSelectOne(game.appId)}
									role="checkbox"
									aria-checked={isSelected}
								>
									<div className="scm-game-left">
										<span
											className={`scm-check${isSelected ? ' is-checked' : ''}`}
											aria-hidden="true"
										>
											{isSelected && (
												<svg viewBox="0 0 12 12" width="10" height="10" fill="none">
													<path
														d="M2.2 6.2 4.8 8.8 9.8 3.2"
														stroke="currentColor"
														strokeWidth="1.9"
														strokeLinecap="round"
														strokeLinejoin="round"
													/>
												</svg>
											)}
										</span>

										<GameThumbnail game={game} />

										<div className="scm-game-meta">
											<div className="scm-game-name-row">
												<span className="scm-game-name">{game.name}</span>
												{game.isRunning && (
													<span className="scm-tag scm-tag-running">
														Running
													</span>
												)}
											</div>
											<div className="scm-game-sub">
												<span>AppID {game.appId}</span>
												{hasCloudBytes && (
													<>
														<span>•</span>
														<span>{game.cloudBytesUsed} in cloud</span>
													</>
												)}
											</div>
										</div>
									</div>

									<div
										className="scm-game-right"
										onClick={(e) => e.stopPropagation()}
									>
										<button
											type="button"
											role="switch"
											aria-checked={game.cloudEnabled}
											aria-label={`Toggle Steam Cloud for ${game.name}`}
											title={
												game.isRunning
													? 'Close the game before changing Steam Cloud sync'
													: game.cloudEnabled
														? 'Steam Cloud Enabled — click to disable'
														: 'Steam Cloud Disabled — click to enable'
											}
											className={`scm-switch${game.cloudEnabled ? ' is-on' : ''}`}
											disabled={isRowBusy || game.isRunning}
											onClick={() => void handleSingleGameToggle(game)}
										>
											<span className="scm-switch-knob" />
										</button>
									</div>
								</div>
							);
						})}
					</div>
				)}
			</div>

			{/* Sticky Bottom Action Bar */}
			<div className="scm-footer">
				<div className="scm-footer-group">
					<button
						type="button"
						className="scm-btn scm-btn-disable"
						disabled={busy || selectedEnabledCount === 0}
						title={
							selectedGames.length > 0 && selectedEnabledCount === 0
								? 'All selected games already have Steam Cloud disabled'
								: undefined
						}
						onMouseDown={(e) => e.preventDefault()}
						onClick={() =>
							void runBulkAction(selectedGames, false, 'Disabling Steam Cloud')
						}
					>
						Disable Cloud
					</button>
					<button
						type="button"
						className="scm-btn scm-btn-primary"
						disabled={busy || selectedDisabledCount === 0}
						title={
							selectedGames.length > 0 && selectedDisabledCount === 0
								? 'All selected games already have Steam Cloud enabled'
								: undefined
						}
						onMouseDown={(e) => e.preventDefault()}
						onClick={() =>
							void runBulkAction(selectedGames, true, 'Enabling Steam Cloud')
						}
					>
						Enable Cloud
					</button>
				</div>

				<div className="scm-footer-stats">
					<span>
						<strong>{counts.total}</strong> games
					</span>
					<span className="scm-dot-sep">•</span>
					<span>
						<strong className="scm-accent">{counts.enabled}</strong> On
					</span>
					<span className="scm-dot-sep">•</span>
					<span>
						<strong>{counts.disabled}</strong> Off
					</span>
				</div>
			</div>
		</div>
	);
};
