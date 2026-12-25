import { definePlugin, ModalRoot, showModal } from 'millennium';
import { useEffect, useState } from 'react';
import {
	loadPluginSettings,
	savePluginSettings,
	settingsStore,
} from './backendClient';
import { CloudManagerView } from './CloudManagerView';
import { installLibraryQuickButton } from './LibraryQuickButton';
import { PluginLogo } from './PluginLogo';
import { globalCloudStore, startGlobalCloudMonitor } from './steamCloudApi';
import { installSteamSettingsCloudSection } from './SteamSettingsCloudSection';
import type { PluginSettings } from './types';

const MODAL_CSS = `
[class*="ModalPosition"]:has(.scm-shell) > div:has(.scm-shell),
.steamcloudswitch-modal-outer:has(.scm-shell),
.steamcloudswitch-modal-inner:has(.scm-shell),
.steamcloudswitch-modal-outer [class*="DialogContent"]:has(.scm-shell),
.steamcloudswitch-modal-inner [class*="DialogContent"]:has(.scm-shell) {
	width: 100% !important;
	height: 100% !important;
	max-width: 100% !important;
	max-height: 100% !important;
	min-width: 0 !important;
	padding: 0 !important;
	margin: 0 !important;
	display: flex !important;
	flex-direction: column !important;
	overflow: hidden !important;
	box-sizing: border-box !important;
}
.steamcloudswitch-modal-inner:has(.scm-shell) {
	background: #1b2028 !important;
	border: none !important;
}
/* Keep Steam's popout drag titlebar confined to the 34px header so it never overlaps toolbar controls */
body:has(.scm-shell) [class*="TitleBar"] {
	max-height: 34px !important;
	z-index: 5 !important;
}
`;

const CloudManagerModal = ({ closeModal }: { closeModal?: () => void }) => {
	return (
		<ModalRoot
			onCancel={closeModal}
			closeModal={closeModal}
			bAllowFullSize
			modalClassName="steamcloudswitch-modal-outer"
			className="steamcloudswitch-modal-inner"
		>
			<style>{MODAL_CSS}</style>
			<CloudManagerView />
		</ModalRoot>
	);
};

export function openCloudManagerModal(preferredWindow?: Window | null): void {
	try {
		const targetWindow =
			preferredWindow ??
			window.SteamUIStore?.GetFocusedWindowInstance?.()?.BrowserWindow ??
			window;
		showModal(<CloudManagerModal />, targetWindow, {
			strTitle: 'Steam Cloud Switch',
			popupWidth: 920,
			popupHeight: 720,
		});
	} catch (err) {
		console.error('[Steam Cloud Switch] Failed to open modal:', err);
	}
}

const SETTINGS_CSS = `
.scs-cfg {
	display: flex;
	flex-direction: column;
	gap: 14px;
	width: 100%;
	padding: 2px 0 4px;
	font-family: "Motiva Sans", "Segoe UI", Arial, sans-serif;
	color: #dcdedf;
	user-select: none;
	-webkit-user-select: none;
}
.scs-cfg, .scs-cfg * {
	box-sizing: border-box;
}
.scs-cfg-group {
	display: flex;
	flex-direction: column;
	gap: 6px;
}
.scs-cfg-heading {
	font-size: 11px;
	font-weight: 600;
	letter-spacing: 0.06em;
	text-transform: uppercase;
	color: #7c8590;
	padding-left: 2px;
	line-height: 1;
}
.scs-cfg-card {
	display: flex;
	flex-direction: column;
	background: rgba(255, 255, 255, 0.03);
	border: 1px solid rgba(255, 255, 255, 0.07);
	border-radius: 3px;
	overflow: hidden;
}
.scs-cfg-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	padding: 10px 14px;
	transition: background 0.12s ease;
}
.scs-cfg-row + .scs-cfg-row {
	border-top: 1px solid rgba(255, 255, 255, 0.055);
}
.scs-cfg-row.is-clickable {
	cursor: pointer;
}
.scs-cfg-row.is-clickable:hover {
	background: rgba(255, 255, 255, 0.035);
}
.scs-cfg-text {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}
.scs-cfg-label {
	font-size: 13px;
	font-weight: 500;
	color: #eef0f2;
	line-height: 1.25;
}
.scs-cfg-desc {
	font-size: 11.5px;
	color: #8b929a;
	line-height: 1.3;
}
.scs-cfg-desc.is-warn {
	color: #e6b86a;
}
.scs-cfg-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	height: 28px;
	padding: 0 13px;
	border: none;
	border-radius: 2px;
	background: #1a9fff;
	color: #ffffff;
	font-family: inherit;
	font-size: 12px;
	font-weight: 500;
	line-height: 1;
	white-space: nowrap;
	flex-shrink: 0;
	cursor: pointer;
	transition: background 0.12s ease, opacity 0.12s ease;
}
.scs-cfg-btn:hover:not(:disabled) {
	background: #33abff;
}
.scs-cfg-btn:disabled {
	opacity: 0.4;
	cursor: not-allowed;
}
.scs-cfg-switch {
	position: relative;
	width: 36px;
	height: 20px;
	border-radius: 10px;
	border: none;
	background: #3d4450;
	padding: 0;
	flex-shrink: 0;
	cursor: pointer;
	transition: background 0.15s ease;
}
.scs-cfg-switch.is-on {
	background: #1a9fff;
}
.scs-cfg-switch-knob {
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
.scs-cfg-switch.is-on .scs-cfg-switch-knob {
	transform: translateX(16px);
}
`;

interface SettingToggleRowProps {
	label: string;
	description: string;
	checked: boolean;
	onChange: (next: boolean) => void;
}

const SettingToggleRow = ({
	label,
	description,
	checked,
	onChange,
}: SettingToggleRowProps) => (
	<div
		className="scs-cfg-row is-clickable"
		onClick={() => onChange(!checked)}
		role="switch"
		aria-checked={checked}
	>
		<div className="scs-cfg-text">
			<span className="scs-cfg-label">{label}</span>
			<span className="scs-cfg-desc">{description}</span>
		</div>
		<button
			type="button"
			className={`scs-cfg-switch${checked ? ' is-on' : ''}`}
			aria-label={label}
			aria-checked={checked}
			onMouseDown={(e) => e.preventDefault()}
			onClick={(e) => {
				e.stopPropagation();
				onChange(!checked);
			}}
		>
			<span className="scs-cfg-switch-knob" />
		</button>
	</div>
);

const SettingsContent = () => {
	const [settings, setSettings] = useState<PluginSettings>(() => settingsStore.get());
	const [accountCloudEnabled, setAccountCloudEnabled] = useState<boolean>(() =>
		globalCloudStore.get()
	);

	useEffect(() => {
		const unsubSettings = settingsStore.subscribe(setSettings);
		const unsubCloud = globalCloudStore.subscribe(setAccountCloudEnabled);
		return () => {
			unsubSettings();
			unsubCloud();
		};
	}, []);

	const updateSetting = (patch: Partial<PluginSettings>) => {
		void savePluginSettings(patch);
	};

	return (
		<div className="scs-cfg">
			<style>{SETTINGS_CSS}</style>

			<div className="scs-cfg-group">
				<div className="scs-cfg-heading">Manager</div>
				<div className="scs-cfg-card">
					<div className="scs-cfg-row">
						<div className="scs-cfg-text">
							<span className="scs-cfg-label">Installed Games</span>
							<span
								className={`scs-cfg-desc${accountCloudEnabled ? '' : ' is-warn'}`}
							>
								{accountCloudEnabled
									? 'Bulk toggle Steam Cloud sync in a separate window.'
									: 'Turn on Steam Cloud in Steam → Settings → Cloud first.'}
							</span>
						</div>
						<button
							type="button"
							className="scs-cfg-btn"
							disabled={!accountCloudEnabled}
							onMouseDown={(e) => e.preventDefault()}
							onClick={() => openCloudManagerModal()}
						>
							Open Window
						</button>
					</div>
				</div>
			</div>

			<div className="scs-cfg-group">
				<div className="scs-cfg-heading">Steam Integration</div>
				<div className="scs-cfg-card">
					<SettingToggleRow
						label="Library Quick Button"
						description="Cloud toggle next to Settings on game pages."
						checked={settings.enableLibraryQuickButton}
						onChange={(checked) =>
							updateSetting({ enableLibraryQuickButton: checked })
						}
					/>
					<SettingToggleRow
						label="Settings → Cloud Shortcut"
						description="Adds a launch button inside Steam's Cloud settings."
						checked={settings.enableSteamSettingsSection}
						onChange={(checked) =>
							updateSetting({ enableSteamSettingsSection: checked })
						}
					/>
				</div>
			</div>

			<div className="scs-cfg-group">
				<div className="scs-cfg-heading">Notifications</div>
				<div className="scs-cfg-card">
					<SettingToggleRow
						label="Toast Alerts"
						description="Show Steam popups after toggling Cloud sync."
						checked={settings.enableToasts}
						onChange={(checked) => updateSetting({ enableToasts: checked })}
					/>
				</div>
			</div>
		</div>
	);
};

export default definePlugin(() => {
	console.log('[Steam Cloud Switch] Frontend initialized');
	void loadPluginSettings();

	const cleanupGlobalCloudMonitor = startGlobalCloudMonitor();
	const cleanupLibraryHook = installLibraryQuickButton(openCloudManagerModal);
	const cleanupSteamSettingsHook = installSteamSettingsCloudSection(openCloudManagerModal);

	return {
		icon: <PluginLogo size={20} />,
		titleView: <span>Steam Cloud Switch</span>,
		content: <SettingsContent />,
		onDismount() {
			cleanupLibraryHook();
			cleanupSteamSettingsHook();
			cleanupGlobalCloudMonitor();
			console.log('[Steam Cloud Switch] Frontend dismounted');
		},
	};
});
