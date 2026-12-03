import {
	type FileView,
	Keymap,
	MarkdownView,
	Notice,
	Platform,
	Plugin,
	sanitizeHTMLToDom,
	type View,
	type WorkspaceLeaf,
} from "obsidian";
import { ln, resources, translationLanguage } from "./i18n";
import {
	type Button,
	DEFAULT_SETTINGS,
	type Modes,
	type ShortcutEditSettings,
} from "./interfaces";
import { IgnoreModals } from "./modal";
import { ShorcutEditTab } from "./settings";

export default class ShortcutEditMode extends Plugin {
	declare settings: ShortcutEditSettings;
	button!: {
		live: Button;
		source: Button;
		preview: Button;
	};

	private getActiveLeafAndView() {
		const activeLeaf = this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf;
		const view = activeLeaf?.getViewState();
		return { activeLeaf, view };
	}

	private getMode(lpState: FileView): Modes {
		const actualMode = lpState.getState().mode;
		if (actualMode === "source")
			return lpState.getState().source === true ? "source" : "live";
		return "preview";
	}

	private getNext(actualMode: Modes) {
		const order = this.settings.order ?? ["live", "source", "preview"];
		const index = order.indexOf(actualMode);
		let next = index + 1;
		if (next >= order.length) next = 0;
		return order[next];
	}

	private getNextMode(mode: Modes): Modes {
		if (this.settings.includeReadingMode) return this.getNext(mode);
		return mode === "live" ? "source" : "live";
	}

	private modClickTooltip() {
		return ln.t("openToTheRight", { key: Platform.isMacOS ? "Cmd" : "Ctrl" });
	}

	/** Same as Obsidian's native mod+click: open to the right, linked to the current leaf. */
	private openLinked(view: MarkdownView, mode: Modes) {
		const leaf = this.app.workspace.getLeaf("split", "vertical");
		leaf.setViewState({
			type: "markdown",
			state: {
				...view.getState(),
				mode: mode === "preview" ? "preview" : "source",
				source: mode === "source",
			},
			active: true,
			group: view.leaf,
		});
	}

	displayNextStateButton(mode: Modes): Button {
		if (!this.button) throw new Error("Button not initialized");

		// Create result button (more efficient than deep cloning)
		const result: Button = { icon: "", tooltip: "" };

		const nextMode = this.getNextMode(mode);

		if (!this.settings.reverseButtonGraphics) {
			// Show current mode button
			result.icon = this.button[mode].icon;
			result.tooltip = `${ln.t("actualMode")} ${this.button[mode].tooltip}`;

			// Add info about what clicking will do
			const nextModeTooltip =
				nextMode === "preview"
					? this.button.preview.tooltip
					: this.button[nextMode].tooltip;

			result.tooltip += `\n${i18next.t("interface.menu.switch-to-edit-view")} (${nextModeTooltip})`;
		} else {
			// Show button for next mode
			let buttonMode: Modes;

			if (this.settings.includeReadingMode && nextMode) {
				buttonMode = nextMode;
			} else {
				buttonMode = mode === "source" ? "live" : "source";
			}

			result.icon = this.button[buttonMode].icon;

			// Determine appropriate action text
			const actionText =
				buttonMode === "preview"
					? i18next.t("interface.menu.switch-to-edit-view")
					: i18next.t("interface.menu.switch-to-read-view");

			result.tooltip = `${actionText} (${this.button[buttonMode].tooltip})`;
		}

		result.tooltip += `\n${this.modClickTooltip()}`;
		return result;
	}

	private toSourceMode() {
		const { activeLeaf, view } = this.getActiveLeafAndView() ?? {};
		if (!activeLeaf || !view || !view.state) return;
		view.state.mode = "source";
		view.state.source = true;
		activeLeaf.setViewState(view);
		const editor = this.app.workspace.activeEditor?.editor;
		if (!editor) return;
		editor.focus();
	}

	private toReadingMode() {
		const { activeLeaf, view } = this.getActiveLeafAndView() ?? {};
		if (!activeLeaf || !view || !view.state) return;
		view.state.mode = "preview";
		activeLeaf.setViewState(view);
	}

	private toLive() {
		const { activeLeaf, view } = this.getActiveLeafAndView() ?? {};
		if (!activeLeaf || !view || !view.state) return;
		view.state.mode = "source";
		view.state.source = false;
		activeLeaf.setViewState(view);
		//set focus in the page
		const editor = this.app.workspace.activeEditor?.editor;
		if (!editor) return;
		editor.focus();
	}

	private switchTo(mode: Modes) {
		if (mode === "preview") this.toReadingMode();
		else if (mode === "live") this.toLive();
		else this.toSourceMode();
	}

	private toggleMode(lpState: FileView) {
		if (this.settings.includeReadingMode)
			this.switchTo(this.getNext(this.getMode(lpState)));
		else this.app.commands.executeCommandById(`editor:toggle-source`);
	}

	private isAllButtonMode() {
		return this.settings.allButtonMode && !this.settings.includeReadingMode;
	}

	private enableMode() {
		this.updateDefaultButton();
		const lpState = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!lpState) return;
		if (this.isAllButtonMode()) this.addAllButtons(lpState);
		else if (this.settings.includeReadingMode)
			this.addButton(this.getMode(lpState), lpState);
		else if (lpState.getState().mode === "source")
			this.addButton(this.getMode(lpState), lpState);
	}

	/** One fixed button per mode; the native reading button is hidden. */
	private addAllButtons(view: MarkdownView) {
		const current = this.getMode(view);
		const actions = (["live", "source", "preview"] as Modes[]).map((mode) => {
			const tooltip = `${this.button[mode].tooltip}\n${this.modClickTooltip()}`;
			const action = view.addAction(this.button[mode].icon, tooltip, (evt) => {
				if (Keymap.isModEvent(evt)) this.openLinked(view, mode);
				else if (this.getMode(view) !== mode) this.switchTo(mode);
			});
			action.addClass("edit-mode-button");
			if (mode === "preview") action.addClass("edit-mode-default-button");
			action.toggleClass("is-active", mode === current);
			return action;
		});
		this.getDefaultButton(view, true)?.before(actions[0]);
		for (let i = 1; i < actions.length; i++) actions[i - 1].after(actions[i]);
	}

	async onload() {
		console.log(`[${this.manifest.name}] Loaded`);

		await this.loadSettings();
		this.addSettingTab(new ShorcutEditTab(this.app, this));
		const translation = {
			live: i18next.t("plugins.editor-status.edit-live-preview"),
			source: i18next.t("plugins.editor-status.edit-source"),
			showViewHeader: i18next.t("setting.appearance.option-show-view-header"),
			preview: i18next.t("setting.editor.option-default-new-tab-view-reading"),
		};

		await ln.init({
			lng: translationLanguage,
			fallbackLng: "en",
			ns: ["default"],
			defaultNS: "default",
			returnNull: false,
			returnEmptyString: false,
			resources,
		});

		this.button = {
			live: {
				icon: "pencil-ruler",
				tooltip: translation.live,
			},
			source: {
				icon: "code",
				tooltip: translation.source,
			},
			preview: {
				icon: "book-open",
				tooltip: translation.preview,
			},
		};

		//verify if live-preview/file-header is enabled
		const config = this.app.vault.config;
		const errorMessage = function (type: "livePreview" | "showViewHeader") {
			const isDisabled =
				type === "livePreview" ? translation.live : translation.showViewHeader;
			const text = `<span class="error">Error: « <u>${isDisabled}</u> » is disabled. Enable it in settings.</span>`;
			return sanitizeHTMLToDom(text);
		};
		if (config.livePreview === false || config.showViewHeader === false) {
			if (!this.settings.ignoreWarning) {
				new Notice(
					errorMessage(config.livePreview === false ? "livePreview" : "showViewHeader"),
					0
				);
				new IgnoreModals(this.app, async (result) => {
					if (result) {
						this.settings.ignoreWarning = true;
						await this.saveSettings();
					}
				}).open();
			}
		}

		this.enableMode();

		this.registerEvent(
			this.app.workspace.on("active-leaf-change", (leaf) => {
				this.setOnlyIfNotExists(leaf);
			})
		);
		this.registerEvent(
			this.app.workspace.on("layout-change", () => {
				this.removeAction();
				this.enableMode();
			})
		);

		this.addCommand({
			id: "switch-mode",
			name: "Switch mode",
			checkCallback: (checking: boolean) => {
				const lpState = this.app.workspace.getActiveFileView();
				if (lpState) {
					if (!checking) {
						this.toggleMode(lpState);
					}
					return true;
				}
				return false;
			},
		});
	}

	private getOriginalButtons() {
		return Array.from(document.querySelectorAll(this.defaultButtonQuery())).filter(
			(button) => !button.hasClass("edit-mode-button")
		);
	}

	updateDefaultButton() {
		const hide = this.settings.includeReadingMode
			? !!this.settings.removeReadingButton
			: this.settings.allButtonMode;
		for (const button of this.getOriginalButtons())
			button.toggleClass("edit-mode-hide", hide);
	}

	private defaultButtonQuery() {
		return `.clickable-icon.view-action[aria-label*="${i18next.t("interface.menu.read-view")}"], .clickable-icon.view-action[aria-label*="${i18next.t("interface.menu.edit-view")}"]`;
	}

	getDefaultButton(lpState?: FileView, original: boolean = false) {
		const query = this.defaultButtonQuery();
		let elem;
		if (lpState) elem = lpState.leaf.containerEl.querySelectorAll(query);
		else elem = document.querySelectorAll(query);
		if (original)
			return Array.from(elem).filter((button) => !button.hasClass("edit-mode-button"))[0];
		else return Array.from(elem)[0];
	}

	showDefaultButton() {
		for (const button of this.getOriginalButtons()) button.removeClass("edit-mode-hide");
	}

	getViewAction(view: View) {
		//@ts-ignore
		return view.actionsEl?.querySelector(".edit-mode-button");
	}

	setOnlyIfNotExists(leaf?: WorkspaceLeaf | null) {
		const view = leaf?.view;
		if (view) {
			const viewState = view.getState() as Record<string, unknown>;
			const needsButton =
				((this.settings.includeReadingMode || this.settings.allButtonMode) &&
					viewState.file) ||
				viewState.mode === "source";
			if (needsButton && !this.getViewAction(view)) this.enableMode();
		}
	}

	onunload() {
		this.removeAction();
		console.log(`[${this.manifest.name}] Unloaded`);
		this.showDefaultButton();
	}

	removeAction() {
		activeDocument.querySelectorAll(".edit-mode-button").forEach((el) => {
			el.remove();
		});
	}

	addButton(mode: Modes, lpState: MarkdownView) {
		const button = this.displayNextStateButton(mode);
		const action = lpState.addAction(button.icon, button.tooltip, (evt) => {
			if (Keymap.isModEvent(evt)) this.openLinked(lpState, this.getNextMode(mode));
			else this.toggleMode(lpState);
		});
		action.addClass("edit-mode-button");
		//move action right after the other button
		const defaultButton = this.getDefaultButton(lpState);
		if (defaultButton) action.after(defaultButton);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
