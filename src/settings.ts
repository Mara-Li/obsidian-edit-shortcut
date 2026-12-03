import { type App, PluginSettingTab, type SettingDefinitionItem } from "obsidian";
import { ln } from "./i18n";
import type { Modes } from "./interfaces";
import type ShortcutEditMode from "./main";

export class ShorcutEditTab extends PluginSettingTab {
	plugin: ShortcutEditMode;

	constructor(app: App, plugin: ShortcutEditMode) {
		super(app, plugin);
		this.plugin = plugin;
	}

	private refreshLayout() {
		this.plugin.app.workspace.trigger("layout-change");
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const settings = this.plugin.settings;
		const translation: Record<Modes, string> = {
			live: i18next.t("plugins.editor-status.edit-live-preview"),
			source: i18next.t("plugins.editor-status.edit-source"),
			preview: i18next.t("setting.editor.option-default-new-tab-view-reading"),
		};
		const orders = settings.order ?? ["live", "source", "preview"];

		return [
			{
				name: ln.t("settings.reverseButton.title"),
				desc: ln.t("settings.reverseButton.desc"),
				render: (setting) => {
					setting.addToggle((toggle) =>
						toggle.setValue(settings.reverseButtonGraphics).onChange(async (value) => {
							settings.reverseButtonGraphics = value;
							settings.allButtonMode = false;
							await this.plugin.saveSettings();
							this.refreshLayout();
							this.update();
						})
					);
				},
			},
			{
				name: ln.t("settings.includeReadingMode.title"),
				desc: ln.t("settings.includeReadingMode.desc"),
				render: (setting) => {
					setting.addToggle((toggle) =>
						toggle.setValue(settings.includeReadingMode).onChange(async (value) => {
							settings.includeReadingMode = value;
							settings.allButtonMode = false;
							if (!value) {
								settings.removeReadingButton = false;
								this.plugin.showDefaultButton();
							}
							await this.plugin.saveSettings();
							this.refreshLayout();
							this.update();
						})
					);
				},
			},
			{
				name: ln.t("settings.removeButton"),
				visible: () => settings.includeReadingMode,
				render: (setting) => {
					setting.addToggle((toggle) =>
						toggle
							.setValue(settings.removeReadingButton ?? false)
							.onChange(async (value) => {
								settings.removeReadingButton = value;
								await this.plugin.saveSettings();
								if (value) this.plugin.hideDefaultButton();
								else this.plugin.showDefaultButton();
							})
					);
				},
			},
			{
				name: ln.t("settings.allButtonMode.title"),
				desc: ln.t("settings.allButtonMode.desc"),
				visible: () => !settings.includeReadingMode && !settings.reverseButtonGraphics,
				render: (setting) => {
					setting.addToggle((toggle) =>
						toggle.setValue(settings.allButtonMode).onChange(async (value) => {
							settings.allButtonMode = value;
							await this.plugin.saveSettings();
							this.refreshLayout();
						})
					);
				},
			},
			{
				type: "list",
				heading: ln.t("settings.orderToggle.title"),
				visible: () => settings.includeReadingMode,
				onReorder: async (oldIndex, newIndex) => {
					const [moved] = orders.splice(oldIndex, 1);
					orders.splice(newIndex, 0, moved);
					settings.order = orders;
					await this.plugin.saveSettings();
					this.refreshLayout();
				},
				items: orders.map((mode) => ({
					id: mode,
					name: translation[mode],
				})),
			},
		];
	}
}
