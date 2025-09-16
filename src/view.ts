import { ItemView, TFile, WorkspaceLeaf, MarkdownRenderer } from 'obsidian';
import { TIMELINE_VIEW_TYPE } from './constants';
import { TimelineEvent } from './types';
import TimelineTrackerPlugin from './main';

export class TimelineView extends ItemView {
    plugin: TimelineTrackerPlugin;
    statsElement: HTMLElement | null = null;
    itemsContainer: HTMLElement | null = null;
    loadingElement: HTMLElement | null = null;
    subheaderFilterContainer: HTMLElement | null = null;
    subheaderCheckboxes: Map<string, HTMLInputElement> = new Map();
    allSubheaders: Set<string> = new Set();
    currentSelectedSubheaders: Set<string> = new Set();

    constructor(leaf: WorkspaceLeaf) {
        super(leaf);
    }

    getViewType() {
        return TIMELINE_VIEW_TYPE;
    }

    getDisplayText() {
        return "Timeline Tracker";
    }

    async onOpen() {
        const container = this.containerEl.children[1];
        container.empty();

        // 创建时间线容器
        const timelineContainer = container.createEl("div", { cls: "timeline-container" });

        // 创建头部
        const header = timelineContainer.createEl("div", { cls: "timeline-header" });
        header.createEl("h2", { text: "Timeline Tracker" });

        // 创建统计区域（移到前面）
        const statsContainer = timelineContainer.createEl("div", { cls: "timeline-stats" });
        statsContainer.createEl("h3", { text: "Statistics" });
        this.statsElement = statsContainer.createEl("p", { text: "Loading..." });

        // 创建过滤器区域
        const filterContainer = timelineContainer.createEl("div", { cls: "timeline-filter" });
        const filterInput = filterContainer.createEl("input", {
            attr: {
                type: "text",
                placeholder: "Filter timeline items..."
            }
        });

        // 创建三级标题过滤器区域
        this.subheaderFilterContainer = timelineContainer.createEl("div", { cls: "timeline-subheader-filter" });
        this.subheaderFilterContainer.hide(); // 初始隐藏，等数据加载后再显示

        // 创建时间线项目容器
        this.itemsContainer = timelineContainer.createEl("div", { cls: "timeline-items" });

        // 显示加载状态
        this.loadingElement = this.itemsContainer.createEl("div", { cls: "timeline-loading", text: "Loading timeline events..." });

        // 加载时间线数据
        await this.loadTimelineData();

        // 添加过滤器功能
        filterInput.addEventListener('input', (e) => {
            const filterText = (e.target as HTMLInputElement).value.toLowerCase();
            if (this.itemsContainer) {
                this.filterTimelineItems(this.itemsContainer, filterText);
            }
        });
    }

    async loadTimelineData(changedFile?: TFile) {
        if (!this.itemsContainer || !this.statsElement || !this.loadingElement) {
            console.error("View elements not initialized");
            return;
        }

        try {
            // 获取插件实例
            const plugin = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
            if (!plugin || !plugin.dataFetcher) {
                this.statsElement.textContent = "Plugin not initialized properly";
                this.loadingElement.textContent = "Error loading timeline";
                return;
            }

            // 从配置的日记文件夹获取事件，如果指定了变更的文件则只处理该文件
            const events = await plugin.dataFetcher.fetchTimelineEvents(changedFile);

            // 移除加载状态
            this.loadingElement.remove();

            // 如果是局部更新（指定了changedFile），则只更新相关事件
            if (changedFile) {
                // 为了减少闪烁，我们采用更精细的更新方式
                // 1. 先获取所有事件（已排序）
                const allEvents = await plugin.dataFetcher.fetchTimelineEvents();

                // 2. 创建一个新的文档片段来构建更新后的内容
                const fragment = document.createDocumentFragment();

                // 3. 将所有事件添加到文档片段中
                allEvents.forEach(event => {
                    // 创建临时容器来构建事件元素
                    const tempContainer = document.createElement('div');
                    // 获取插件实例以获取showSameDaySubheaders设置
                    const plugin = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
                    const showSameDaySubheaders = plugin?.settings?.showSameDaySubheaders ?? true;
                    this.addTimelineItem(tempContainer, event, this.currentSelectedSubheaders, showSameDaySubheaders);
                    // 将创建的事件元素移动到文档片段中
                    while (tempContainer.firstChild) {
                        fragment.appendChild(tempContainer.firstChild);
                    }
                });

                // 4. 一次性替换容器内容，减少闪烁
                if (this.itemsContainer) {
                    this.itemsContainer.empty();
                    this.itemsContainer.appendChild(fragment);

                    // 更新统计信息
                    this.statsElement.textContent = `Total events: ${allEvents.length}`;
                }
            } else {
                // 完全重新加载所有事件
                this.itemsContainer.empty();

                // 检查是否有事件
                if (events.length === 0) {
                    // 显示空状态
                    const emptyState = this.itemsContainer.createEl("div", { cls: "timeline-empty" });
                    emptyState.createEl("div", { cls: "timeline-empty-icon", text: "📅" });
                    emptyState.createEl("div", { cls: "timeline-empty-text", text: "No timeline events found" });
                    emptyState.createEl("div", { cls: "timeline-empty-text", text: "Add events in your diary files using the format: - [时间线] Event description" });
                    this.statsElement.textContent = "Total events: 0";
                    return;
                }

                // 收集所有三级标题
                this.allSubheaders.clear();
                events.forEach(event => {
                    const contentLines = event.content.split('\n');
                    contentLines.forEach(line => {
                        if (line.startsWith('[SUBHEADER]')) {
                            const subheader = line.substring(11); // 移除 [SUBHEADER] 前缀
                            this.allSubheaders.add(subheader);
                        }
                    });
                });

                // 创建三级标题过滤器
                this.createSubheaderFilter();

                // 添加时间线项目
                events.forEach(event => {
                    if (this.itemsContainer) {
                        // 获取插件实例以获取showSameDaySubheaders设置
                        const plugin = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
                        const showSameDaySubheaders = plugin?.settings?.showSameDaySubheaders ?? true;
                        this.addTimelineItem(this.itemsContainer, event, this.currentSelectedSubheaders, showSameDaySubheaders);
                    }
                });

                // 更新统计信息
                this.statsElement.textContent = `Total events: ${events.length}`;
            }
        } catch (error) {
            console.error("Error loading timeline data:", error);
            if (this.loadingElement) {
                this.loadingElement.textContent = "Error loading timeline data";
            }
            if (this.statsElement) {
                this.statsElement.textContent = "Error loading timeline data";
            }
        }
    }

    addTimelineItem(container: HTMLElement, event: TimelineEvent, selectedSubheaders?: Set<string>, showSameDaySubheaders?: boolean) {
        // 创建事件项容器
        const item = container.createEl("div", {
            cls: "timeline-item",
            attr: {
                "data-content": event.content.toLowerCase(),
                "data-source-file": event.sourceFile,
                "data-date": event.date
            }
        });

        // 创建事件卡片
        const card = item.createEl("div", { cls: "timeline-event-card" });

        // 添加日期
        card.createEl("div", {
            cls: "timeline-date",
            text: new Date(event.date).toLocaleDateString()
        });

        // 处理内容以支持过滤和 Markdown 渲染
        let filteredContent = event.content;

        // 如果提供了选中的三级标题且showSameDaySubheaders为false，则只显示选中的三级标题
        if (selectedSubheaders && showSameDaySubheaders === false) {
            filteredContent = this.filterContentBySubheaders(event.content, selectedSubheaders);
        }

        // 转换 [SUBHEADER] 标记为 Markdown 格式
        const processedContent = this.convertSubheaderMarkers(filteredContent);

        // 添加内容（使用 Markdown 渲染器渲染 Markdown 内容）
        const contentContainer = card.createEl("div", { cls: "timeline-content-container" });

        // 使用 MarkdownRenderer 渲染内容
        MarkdownRenderer.render(
            this.app,
            processedContent,
            contentContainer,
            event.sourceFile,
            this
        );
    }

    private filterContentBySubheaders(content: string, selectedSubheaders: Set<string>): string {
        const lines = content.split('\n');
        const filteredLines: string[] = [];
        let currentSubheader: string | null = null;
        let shouldShowCurrentSection = false;

        for (const line of lines) {
            if (line.startsWith('[SUBHEADER]')) {
                // 遇到新的三级标题
                currentSubheader = line.substring(11); // 移除 [SUBHEADER] 前缀
                shouldShowCurrentSection = selectedSubheaders.has(currentSubheader);

                if (shouldShowCurrentSection) {
                    filteredLines.push(line);
                }
            } else if (shouldShowCurrentSection) {
                // 只有在当前三级标题被选中时才显示内容
                filteredLines.push(line);
            }
        }

        return filteredLines.join('\n');
    }

    private convertSubheaderMarkers(content: string): string {
        // 将 [SUBHEADER] 标记转换为 Markdown 三级标题
        return content.replace(/^\[SUBHEADER\](.+)$/gm, '### $1');
    }

    filterTimelineItems(container: HTMLElement, filterText: string) {
        console.log("过滤时间线项目，过滤文本:", filterText);
        const items = container.querySelectorAll('.timeline-item');
        let visibleCount = 0;

        if (filterText === '') {
            // 如果没有过滤文本，重新应用三级标题过滤
            this.applySubheaderFilter();
            visibleCount = container.querySelectorAll('.timeline-item').length;
        } else {
            // 如果有过滤文本，重新创建事件内容以应用过滤
            // 需要考虑当前已选中的三级标题
            this.recreateEventContentForSearch(filterText, this.currentSelectedSubheaders);
            visibleCount = container.querySelectorAll('.timeline-item').length;
        }

        // 更新统计信息
        const statsElement = container.parentElement?.parentElement?.querySelector('.timeline-stats p');
        if (statsElement) {
            const totalText = statsElement.textContent || '';
            const totalMatch = totalText.match(/Total events: (\d+)/);
            if (totalMatch) {
                const totalCount = parseInt(totalMatch[1]);
                statsElement.textContent = `Total events: ${totalCount}, Visible: ${visibleCount}`;
            }
        }
    }

    createSubheaderFilter() {
        if (!this.subheaderFilterContainer || this.allSubheaders.size === 0) {
            if (this.subheaderFilterContainer) {
                this.subheaderFilterContainer.hide();
            }
            return;
        }

        // 清空现有的过滤器
        this.subheaderFilterContainer.empty();
        this.subheaderCheckboxes.clear();

        // 添加标题和全选切换按钮容器
        const titleContainer = this.subheaderFilterContainer.createEl("div", { cls: "timeline-subheader-filter-header" });
        titleContainer.createEl("div", {
            cls: "timeline-subheader-filter-title",
            text: "Filter by Subheaders:"
        });

        // 添加全选切换按钮
        const buttonContainer = titleContainer.createEl("div", { cls: "timeline-subheader-filter-buttons" });
        const toggleAllButton = buttonContainer.createEl("button", {
            cls: "timeline-subheader-toggle-all",
            text: "全选"
        });

        // 添加切换按钮事件监听器
        toggleAllButton.addEventListener('click', () => {
            // 检查当前是否所有项都被选中
            let isAllSelected = true;
            this.subheaderCheckboxes.forEach(checkbox => {
                if (!checkbox.checked) {
                    isAllSelected = false;
                }
            });

            // 切换状态：如果当前全选则变为全不选，否则变为全选
            const newState = !isAllSelected;

            this.subheaderCheckboxes.forEach(checkbox => {
                checkbox.checked = newState;
            });

            toggleAllButton.textContent = newState ? "全不选" : "全选";
            this.applySubheaderFilter();
        });

        // 为每个三级标题创建复选框
        Array.from(this.allSubheaders).sort().forEach(subheader => {
            const filterItem = this.subheaderFilterContainer!.createEl("div", { cls: "timeline-subheader-filter-item" });

            const checkbox = filterItem.createEl("input", {
                attr: {
                    type: "checkbox",
                    id: `subheader-${subheader}`
                }
            });

            checkbox.checked = true; // 默认选中所有项

            filterItem.createEl("label", {
                text: subheader,
                attr: {
                    for: `subheader-${subheader}`
                }
            });

            // 保存复选框引用
            this.subheaderCheckboxes.set(subheader, checkbox);

            // 添加事件监听器
            checkbox.addEventListener('change', () => {
                this.applySubheaderFilter();
            });
        });

        // 根据初始选中状态设置按钮文本
        let isAllInitiallySelected = true;
        this.subheaderCheckboxes.forEach(checkbox => {
            if (!checkbox.checked) {
                isAllInitiallySelected = false;
            }
        });
        toggleAllButton.textContent = isAllInitiallySelected ? "全不选" : "全选";

        // 显示过滤器
        this.subheaderFilterContainer.show();

        // 初始化时更新选中的三级标题
        this.applySubheaderFilter();
    }

    async applySubheaderFilter() {
        if (!this.itemsContainer) return;

        // 获取插件实例
        const plugin = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
        if (!plugin) return;

        // 获取选中的三级标题
        const selectedSubheaders = new Set<string>();
        this.subheaderCheckboxes.forEach((checkbox, subheader) => {
            if (checkbox.checked) {
                selectedSubheaders.add(subheader);
            }
        });

        // 保存当前选中的三级标题
        this.currentSelectedSubheaders = selectedSubheaders;

        console.log("=== 应用三级标题过滤器 ===");
        console.log("插件设置:", plugin.settings);
        console.log("所有三级标题:", Array.from(this.allSubheaders));
        console.log("选中的三级标题:", Array.from(selectedSubheaders));
        console.log("选中的三级标题数量:", selectedSubheaders.size);
        console.log("总三级标题数量:", this.allSubheaders.size);

        // 重新创建事件内容以根据选中的三级标题和showSameDaySubheaders设置进行过滤
        await this.recreateEventContentForFiltering(selectedSubheaders, plugin.settings.showSameDaySubheaders);
        console.log("过滤完成，选中的三级标题:", Array.from(selectedSubheaders));
    }

    async refreshData(changedFile?: TFile) {
        await this.loadTimelineData(changedFile);
    }

    // 根据选中的三级标题重新创建事件内容
    private async recreateEventContent() {
        // 获取插件实例以获取showSameDaySubheaders设置
        const plugin = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
        const showSameDaySubheaders = plugin?.settings?.showSameDaySubheaders ?? true;

        // 重新加载数据以获取最新的事件内容
        const pluginInstance = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
        if (pluginInstance && pluginInstance.dataFetcher) {
            const events = await pluginInstance.dataFetcher.fetchTimelineEvents();

            // 重新创建每个事件
            if (this.itemsContainer) {
                this.itemsContainer.empty();

                // 检查是否应该显示事件
                // 如果没有选中任何三级标题，则不显示任何事件
                if (this.currentSelectedSubheaders.size === 0) {
                    console.log("没有选中任何三级标题，不显示任何事件");
                    return;
                }

                events.forEach(event => {
                    if (this.itemsContainer) {
                        this.addTimelineItem(this.itemsContainer, event, this.currentSelectedSubheaders, showSameDaySubheaders);
                    }
                });
            }
        }
    }

    // 根据选中的三级标题和showSameDaySubheaders设置重新创建事件内容以进行过滤
    private async recreateEventContentForFiltering(selectedSubheaders: Set<string>, showSameDaySubheaders: boolean) {
        // 重新加载数据以获取最新的事件内容
        const pluginInstance = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
        if (pluginInstance && pluginInstance.dataFetcher) {
            const events = await pluginInstance.dataFetcher.fetchTimelineEvents();

            // 重新创建每个事件
            if (this.itemsContainer) {
                this.itemsContainer.empty();

                // 检查是否应该显示事件
                // 如果没有选中任何三级标题，则不显示任何事件
                if (selectedSubheaders.size === 0) {
                    console.log("没有选中任何三级标题，不显示任何事件");
                    return;
                }

                // 如果所有项都被选中，则显示所有事件
                if (selectedSubheaders.size === this.allSubheaders.size) {
                    console.log("所有项都被选中，显示所有事件");
                    events.forEach(event => {
                        if (this.itemsContainer) {
                            this.addTimelineItem(this.itemsContainer, event, selectedSubheaders, showSameDaySubheaders);
                        }
                    });
                    return;
                }

                // 过滤事件，只显示包含选中三级标题的事件
                for (const event of events) {
                    // 检查事件是否包含选中的三级标题
                    const contentLines = event.content.split('\n');
                    let shouldShowEvent = false;

                    // 检查事件是否包含任何选中的三级标题
                    for (const line of contentLines) {
                        if (line.startsWith('[SUBHEADER]')) {
                            const subheader = line.substring(11); // 移除 [SUBHEADER] 前缀
                            if (selectedSubheaders.has(subheader)) {
                                shouldShowEvent = true;
                                break;
                            }
                        }
                    }

                    // 如果启用了showSameDaySubheaders，检查是否与选中项同一天
                    if (!shouldShowEvent && showSameDaySubheaders) {
                        const eventDate = event.date;
                        // 检查是否有其他选中项与当前事件同一天
                        for (const otherEvent of events) {
                            if (otherEvent.date === eventDate && otherEvent !== event) {
                                // 检查这个同一天的事件是否包含选中的三级标题
                                const otherContentLines = otherEvent.content.split('\n');
                                for (const line of otherContentLines) {
                                    if (line.startsWith('[SUBHEADER]')) {
                                        const subheader = line.substring(11); // 移除 [SUBHEADER] 前缀
                                        if (selectedSubheaders.has(subheader)) {
                                            shouldShowEvent = true;
                                            break;
                                        }
                                    }
                                }
                                if (shouldShowEvent) break;
                            }
                        }
                    }

                    // 如果事件应该显示，则添加到容器中
                    if (shouldShowEvent) {
                        if (this.itemsContainer) {
                            this.addTimelineItem(this.itemsContainer, event, selectedSubheaders, showSameDaySubheaders);
                        }
                    }
                }
            }
        }
    }

    // 根据搜索文本和当前选中的三级标题重新创建事件内容以进行搜索过滤
    private async recreateEventContentForSearch(filterText: string, selectedSubheaders?: Set<string>) {
        // 重新加载数据以获取最新的事件内容
        const pluginInstance = (this.app as any).plugins.plugins['timeline-tracker'] as TimelineTrackerPlugin;
        if (pluginInstance && pluginInstance.dataFetcher) {
            const events = await pluginInstance.dataFetcher.fetchTimelineEvents();

            // 重新创建每个事件
            if (this.itemsContainer) {
                this.itemsContainer.empty();

                // 过滤事件，只显示包含搜索文本的事件
                for (const event of events) {
                    // 检查事件是否包含搜索文本
                    if (event.content.toLowerCase().includes(filterText.toLowerCase())) {
                        // 创建一个特殊的选中三级标题集合，用于搜索过滤
                        const searchFilteredSubheaders = new Set<string>();

                        // 提取事件中包含搜索文本的三级标题
                        const contentLines = event.content.split('\n');
                        let currentSubheader: string | null = null;

                        for (const line of contentLines) {
                            if (line.startsWith('[SUBHEADER]')) {
                                currentSubheader = line.substring(11); // 移除 [SUBHEADER] 前缀
                            } else if (currentSubheader &&
                                      (line.toLowerCase().includes(filterText.toLowerCase()) ||
                                       currentSubheader.toLowerCase().includes(filterText.toLowerCase()))) {
                                // 如果当前行包含搜索文本，或者三级标题本身包含搜索文本，则添加该三级标题
                                searchFilteredSubheaders.add(currentSubheader);
                            }
                        }

                        // 如果没有三级标题包含搜索文本，但事件内容包含搜索文本，则显示所有三级标题
                        if (searchFilteredSubheaders.size === 0) {
                            for (const line of contentLines) {
                                if (line.startsWith('[SUBHEADER]')) {
                                    const subheader = line.substring(11); // 移除 [SUBHEADER] 前缀
                                    searchFilteredSubheaders.add(subheader);
                                }
                            }
                        }

                        // 如果有选中的三级标题过滤器，需要进一步过滤
                        if (selectedSubheaders && selectedSubheaders.size > 0) {
                            // 只保留同时在搜索结果和选中三级标题中的三级标题
                            const intersection = new Set<string>();
                            searchFilteredSubheaders.forEach(subheader => {
                                if (selectedSubheaders.has(subheader)) {
                                    intersection.add(subheader);
                                }
                            });

                            // 如果没有交集，则不显示该事件
                            if (intersection.size === 0) {
                                continue;
                            }

                            searchFilteredSubheaders.clear();
                            intersection.forEach(subheader => searchFilteredSubheaders.add(subheader));
                        }

                        if (this.itemsContainer) {
                            // 对于搜索过滤，我们总是将showSameDaySubheaders设置为false，只显示匹配的内容
                            this.addTimelineItem(this.itemsContainer, event, searchFilteredSubheaders, false);
                        }
                    }
                }
            }
        }
    }

    async onClose() {
        // 清理操作
    }
}