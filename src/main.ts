import { Plugin, TFile } from 'obsidian';
import { TimelineView } from './view';
import { TimelineSettingTab, TimelineSettings, DEFAULT_SETTINGS } from './settings';
import { TIMELINE_VIEW_TYPE } from './constants';
import { TimelineDataFetcher } from './data-fetcher';

export default class TimelineTrackerPlugin extends Plugin {
    dataFetcher: TimelineDataFetcher;
    settings: TimelineSettings;

    async onload() {
        // 不需要调用super.onload()

        console.log('Timeline Tracker plugin loaded');

        // 加载设置
        await this.loadSettings();

        // 初始化数据获取器
        this.dataFetcher = new TimelineDataFetcher(this.app, this.settings.diaryPath, this.settings.eventMarker, this.settings.tagIdentifier);

        // 添加设置选项
        this.addSettingTab(new TimelineSettingTab(this.app, this));

        // 添加视图
        this.registerView(
            TIMELINE_VIEW_TYPE,
            (leaf: any) => new TimelineView(leaf)
        );

        // 添加命令
        this.addCommand({
            id: 'open-timeline-view',
            name: 'Open Timeline View',
            callback: () => {
                this.activateView();
            }
        });

        // 监听文件变化以自动更新时间线
        this.registerEvent(
            this.app.vault.on('create', (file: TFile) => {
                if (file.extension === 'md') {
                    this.refreshTimelineView(file);
                }
            })
        );

        this.registerEvent(
            this.app.vault.on('modify', (file: TFile) => {
                if (file.extension === 'md') {
                    this.refreshTimelineView(file);
                }
            })
        );

        this.registerEvent(
            this.app.vault.on('delete', (file: TFile) => {
                if (file.extension === 'md') {
                    this.refreshTimelineView();
                }
            })
        );
    }

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
        console.log('Loaded settings:', this.settings);
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    async onunload() {
        console.log('Timeline Tracker plugin unloaded');
    }

    async refreshTimelineView(changedFile?: TFile) {
        // 获取当前的时间线视图
        const leaves = this.app.workspace.getLeavesOfType(TIMELINE_VIEW_TYPE);
        if (leaves.length > 0) {
            // 重新加载视图数据
            const timelineView = leaves[0].view as TimelineView;
            if (timelineView && typeof timelineView.refreshData === 'function') {
                await timelineView.refreshData(changedFile);
            }
        }
    }

    async activateView() {
        this.app.workspace.detachLeavesOfType(TIMELINE_VIEW_TYPE);

        const rightLeaf = this.app.workspace.getRightLeaf(false);
        if (rightLeaf) {
            await rightLeaf.setViewState({
                type: TIMELINE_VIEW_TYPE,
                active: true,
            });

            const leaf = this.app.workspace.getLeavesOfType(TIMELINE_VIEW_TYPE)[0];
            if (leaf) {
                this.app.workspace.revealLeaf(leaf);
            }
        }
    }
}