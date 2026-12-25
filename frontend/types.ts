export interface CloudGameInfo {
	appId: number;
	name: string;
	imageUrls: string[];
	cloudEnabled: boolean;
	cloudStatus: number;
	cloudBytesUsed: string;
	cloudBytesAvailable: string;
	isRunning: boolean;
}

export interface CloudLibrarySnapshot {
	games: CloudGameInfo[];
	accountCloudEnabled: boolean;
}

export interface AppToggleResult {
	appId: number;
	name: string;
	status: 'updated' | 'skipped' | 'failed';
	cloudEnabled: boolean;
	error?: string;
}

export interface BulkToggleSummary {
	targetEnabled: boolean;
	updated: number;
	skipped: number;
	failed: AppToggleResult[];
}

export interface PluginSettings {
	enableLibraryQuickButton: boolean;
	enableSteamSettingsSection: boolean;
	enableToasts: boolean;
}

export type StatusFilter = 'all' | 'enabled' | 'disabled';

export type SortMode = 'name-asc' | 'name-desc' | 'enabled-first' | 'disabled-first';
