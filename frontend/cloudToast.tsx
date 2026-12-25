import { toaster } from 'millennium';
import { useEffect, useState } from 'react';
import { PLUGIN_LOGO_DATA_URI } from './PluginLogo';
import { getGameImageUrls } from './steamCloudApi';

export type CloudToastVariant = 'on' | 'off' | 'error';

export interface CloudToastOptions {
	enabled: boolean;
	variant: CloudToastVariant;
	title: string;
	statusText: string;
	detailText?: string;
	appId?: number;
	imageUrls?: string[];
	duration?: number;
}

const TOAST_CSS = `
.scs-toast.scs-toast-on,
[class*="StandardTemplateContainer"]:has(.scs-toast-on),
[class*="DesktopToastTemplate"]:has(.scs-toast-on) {
	box-shadow: inset 3px 0 0 #1a9fff !important;
	background-image: linear-gradient(90deg, rgba(26, 159, 255, 0.13) 0%, rgba(26, 159, 255, 0) 40%) !important;
}
.scs-toast.scs-toast-off,
[class*="StandardTemplateContainer"]:has(.scs-toast-off),
[class*="DesktopToastTemplate"]:has(.scs-toast-off) {
	box-shadow: inset 3px 0 0 #7b8898 !important;
	background-image: linear-gradient(90deg, rgba(139, 146, 154, 0.12) 0%, rgba(139, 146, 154, 0) 40%) !important;
}
.scs-toast.scs-toast-error,
[class*="StandardTemplateContainer"]:has(.scs-toast-error),
[class*="DesktopToastTemplate"]:has(.scs-toast-error) {
	box-shadow: inset 3px 0 0 #e05252 !important;
	background-image: linear-gradient(90deg, rgba(224, 82, 82, 0.15) 0%, rgba(224, 82, 82, 0) 40%) !important;
}
.scs-toast-logo-wrap {
	width: 100%;
	height: 100%;
	border-radius: 2px;
	background: #141920;
	overflow: hidden;
	display: flex;
	align-items: center;
	justify-content: center;
}
.scs-toast-logo-img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	object-position: center;
	display: block;
}
.scs-toast-brand-img {
	width: 100%;
	height: 100%;
	padding: 2px;
	box-sizing: border-box;
	object-fit: contain;
	display: block;
}
.scs-toast-title {
	font-size: 13.5px;
	font-weight: 600;
	color: #f2f5f7;
	line-height: 1.25;
}
.scs-toast-body {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 12px;
	font-weight: 600;
	line-height: 1.3;
}
.scs-toast-body.scs-toast-on {
	color: #66c0f4;
}
.scs-toast-body.scs-toast-off {
	color: #b4bcc5;
}
.scs-toast-body.scs-toast-error {
	color: #f7b2b2;
}
.scs-toast-icon {
	display: inline-flex;
	align-items: center;
	flex-shrink: 0;
}
.scs-toast-sep {
	opacity: 0.45;
	font-weight: 400;
}
.scs-toast-detail {
	color: #9aa3ad;
	font-weight: 400;
}
`;

const StatusIcon = ({ variant }: { variant: CloudToastVariant }) => {
	if (variant === 'on') {
		return (
			<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
				<path d="M18.5 18.5H6.5a4.5 4.5 0 0 1-.42-8.98A6 6 0 0 1 17.5 7.6 4.5 4.5 0 0 1 18.5 18.5Z" />
			</svg>
		);
	}
	if (variant === 'off') {
		return (
			<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
				<defs>
					<mask id="scs-toast-off-mask">
						<rect x="0" y="0" width="24" height="24" fill="white" />
						<line
							x1="2.5"
							y1="2.5"
							x2="21.5"
							y2="21.5"
							stroke="black"
							strokeWidth="4.4"
							strokeLinecap="round"
						/>
					</mask>
				</defs>
				<path
					d="M18.5 18.5H6.5a4.5 4.5 0 0 1-.42-8.98A6 6 0 0 1 17.5 7.6 4.5 4.5 0 0 1 18.5 18.5Z"
					mask="url(#scs-toast-off-mask)"
				/>
				<line
					x1="3.5"
					y1="3.5"
					x2="20.5"
					y2="20.5"
					stroke="currentColor"
					strokeWidth="2.1"
					strokeLinecap="round"
				/>
			</svg>
		);
	}
	return (
		<svg
			viewBox="0 0 24 24"
			width="14"
			height="14"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="9" />
			<line x1="12" y1="8" x2="12" y2="12.5" />
			<circle cx="12" cy="16.2" r="0.8" fill="currentColor" stroke="none" />
		</svg>
	);
};

const ToastLogo = ({ urls }: { urls?: string[] }) => {
	const [srcIndex, setSrcIndex] = useState(0);

	useEffect(() => {
		setSrcIndex(0);
	}, [urls]);

	const activeSrc = urls && urls.length > 0 ? urls[srcIndex] : undefined;

	return (
		<div className="scs-toast-logo-wrap">
			{activeSrc ? (
				<img
					className="scs-toast-logo-img"
					src={activeSrc}
					alt=""
					referrerPolicy="no-referrer"
					onError={() => setSrcIndex((idx) => idx + 1)}
				/>
			) : (
				<img
					className="scs-toast-brand-img"
					src={PLUGIN_LOGO_DATA_URI}
					alt=""
					draggable={false}
				/>
			)}
		</div>
	);
};

export function showCloudToast(options: CloudToastOptions): void {
	if (!options.enabled) {
		return;
	}
	try {
		const resolvedUrls =
			options.imageUrls && options.imageUrls.length > 0
				? options.imageUrls
				: typeof options.appId === 'number' && options.appId > 0
					? getGameImageUrls(options.appId)
					: undefined;

		const variantClass = `scs-toast-${options.variant}`;

		toaster.toast({
			className: `scs-toast ${variantClass}`,
			logo: <ToastLogo urls={resolvedUrls} />,
			title: <span className="scs-toast-title">{options.title}</span>,
			body: (
				<span className={`scs-toast-body ${variantClass}`}>
					<style>{TOAST_CSS}</style>
					<span className="scs-toast-icon" aria-hidden="true">
						<StatusIcon variant={options.variant} />
					</span>
					<span>{options.statusText}</span>
					{options.detailText && (
						<>
							<span className="scs-toast-sep">·</span>
							<span className="scs-toast-detail">{options.detailText}</span>
						</>
					)}
				</span>
			),
			duration: options.duration ?? (options.variant === 'error' ? 4000 : 3200),
			playSound: false,
		});
	} catch (err) {
		console.warn('[Steam Cloud Switch] Failed to show toast:', err);
	}
}
