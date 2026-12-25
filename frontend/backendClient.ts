import type { PluginSettings } from './types';

export const DEFAULT_SETTINGS: PluginSettings = {
	enableLibraryQuickButton: true,
	enableSteamSettingsSection: true,
	enableToasts: true,
};

type SettingsListener = (settings: PluginSettings) => void;

let currentSettings: PluginSettings = { ...DEFAULT_SETTINGS };
const listeners = new Set<SettingsListener>();

function normalizeSettings(raw: unknown): PluginSettings {
	if (!raw || typeof raw !== 'object') {
		return { ...DEFAULT_SETTINGS };
	}
	const record = raw as Record<string, unknown>;
	return {
		enableLibraryQuickButton:
			typeof record.enableLibraryQuickButton === 'boolean'
				? record.enableLibraryQuickButton
				: DEFAULT_SETTINGS.enableLibraryQuickButton,
		enableSteamSettingsSection:
			typeof record.enableSteamSettingsSection === 'boolean'
				? record.enableSteamSettingsSection
				: DEFAULT_SETTINGS.enableSteamSettingsSection,
		enableToasts:
			typeof record.enableToasts === 'boolean'
				? record.enableToasts
				: DEFAULT_SETTINGS.enableToasts,
	};
}

function notifySettingsListeners(): void {
	const snapshot: PluginSettings = { ...currentSettings };
	listeners.forEach((listener) => {
		try {
			listener(snapshot);
		} catch (err) {
			console.error('[Steam Cloud Switch] Settings listener error:', err);
		}
	});
}

export const settingsStore = {
	get(): PluginSettings {
		return { ...currentSettings };
	},
	setLocal(next: PluginSettings): void {
		currentSettings = normalizeSettings(next);
		notifySettingsListeners();
	},
	subscribe(listener: SettingsListener): () => void {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	},
};

function parseBackendResponse<T>(raw: unknown): T | null {
	if (raw == null) {
		return null;
	}
	if (typeof raw === 'string') {
		return JSON.parse(raw) as T;
	}
	if (typeof raw === 'object') {
		return raw as T;
	}
	return null;
}

export async function loadPluginSettings(): Promise<PluginSettings> {
	try {
		const raw = await backend.loadPluginSettings();
		const parsed = parseBackendResponse<{ ok?: boolean; settings?: unknown }>(raw);
		if (parsed && parsed.ok && parsed.settings) {
			const normalized = normalizeSettings(parsed.settings);
			settingsStore.setLocal(normalized);
			return normalized;
		}
	} catch (err) {
		console.error('[Steam Cloud Switch] Failed to load plugin settings:', err);
	}
	return settingsStore.get();
}

export async function savePluginSettings(patch: Partial<PluginSettings>): Promise<PluginSettings> {
	const merged: PluginSettings = normalizeSettings({
		...currentSettings,
		...patch,
	});
	settingsStore.setLocal(merged);

	try {
		const raw = await backend.savePluginSettings(JSON.stringify(merged));
		const parsed = parseBackendResponse<{
			ok?: boolean;
			settings?: unknown;
			error?: string;
		}>(raw);
		if (!parsed?.ok) {
			console.error('[Steam Cloud Switch] Backend rejected settings save:', parsed?.error);
			return merged;
		}
		if (parsed.settings) {
			const normalized = normalizeSettings(parsed.settings);
			settingsStore.setLocal(normalized);
			return normalized;
		}
	} catch (err) {
		console.error('[Steam Cloud Switch] Failed to save plugin settings:', err);
	}
	return merged;
}
