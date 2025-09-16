import { PluginSettingTab, Setting } from 'obsidian';
import TimelineTrackerPlugin from './main';

export interface TimelineSettings {
    diaryPath: string;
    eventMarker: string;
    tagIdentifier: string;
    showSameDaySubheaders: boolean;
}

export const DEFAULT_SETTINGS: TimelineSettings = {
    diaryPath: "日记",
    eventMarker: "[时间线]",
    tagIdentifier: "时间线",
    showSameDaySubheaders: true
}

export class TimelineSettingTab extends PluginSettingTab {
    plugin: TimelineTrackerPlugin;

    constructor(app: any, plugin: TimelineTrackerPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const containerEl = (this as any).containerEl;

        containerEl.empty();

        containerEl.createEl('h2', {text: 'Timeline Tracker Settings'});

        new Setting(containerEl)
            .setName('Diary Folder Path')
            .setDesc('Path to the folder containing your diary files')
            .addText((text: any) => text
                .setPlaceholder('diary/')
                .setValue(this.plugin.settings.diaryPath)
                .onChange(async (value: string) => {
                    this.plugin.settings.diaryPath = value;
                    await this.plugin.saveSettings();
                    console.log('Diary folder path changed to:', value);
                }));

        new Setting(containerEl)
            .setName('Event Marker')
            .setDesc('Marker used to identify timeline events in diary files')
            .addText((text: any) => text
                .setPlaceholder('[时间线]')
                .setValue(this.plugin.settings.eventMarker)
                .onChange(async (value: string) => {
                    this.plugin.settings.eventMarker = value;
                    await this.plugin.saveSettings();
                    console.log('Event marker changed to:', value);
                }));

        new Setting(containerEl)
            .setName('Tag Identifier')
            .setDesc('Identifier used to extract tagged content (e.g., ## 时间线 or ## Timeline)')
            .addText((text: any) => text
                .setPlaceholder('时间线')
                .setValue(this.plugin.settings.tagIdentifier)
                .onChange(async (value: string) => {
                    this.plugin.settings.tagIdentifier = value;
                    await this.plugin.saveSettings();
                    console.log('Tag identifier changed to:', value);
                }));

        new Setting(containerEl)
            .setName('Show Same Day Subheaders')
            .setDesc('When filtering by subheader, show all subheaders from the same day')
            .addToggle((toggle: any) => toggle
                .setValue(this.plugin.settings.showSameDaySubheaders)
                .onChange(async (value: boolean) => {
                    console.log('Show same day subheaders toggle changed from', this.plugin.settings.showSameDaySubheaders, 'to', value);
                    this.plugin.settings.showSameDaySubheaders = value;
                    await this.plugin.saveSettings();
                    console.log('Show same day subheaders changed to:', value);
                    // 刷新时间线视图以应用新设置
                    await this.plugin.refreshTimelineView();
                    console.log('Settings after save:', this.plugin.settings);
                }));
    }
}