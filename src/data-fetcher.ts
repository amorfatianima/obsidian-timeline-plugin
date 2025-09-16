import { App, TFile, Vault } from 'obsidian';

export interface TimelineEvent {
    id: string;
    date: string;
    content: string;
    sourceFile: string;
    tags?: string[];
}

export class TimelineDataFetcher {
    app: App;
    diaryPath: string;
    eventMarker: string;
    tagIdentifier: string;

    constructor(app: App, diaryPath: string = "日记", eventMarker: string = "[时间线]", tagIdentifier: string = "时间线") {
        this.app = app;
        this.diaryPath = diaryPath;
        this.eventMarker = eventMarker;
        this.tagIdentifier = tagIdentifier;
    }

    async fetchTimelineEvents(changedFile?: TFile): Promise<TimelineEvent[]> {
        const events: TimelineEvent[] = [];

        try {
            let files: TFile[] = [];

            // 如果指定了变更的文件，只处理该文件
            if (changedFile) {
                files = [changedFile];
            } else {
                // 否则获取日记文件夹中的所有文件
                files = this.getDiaryFiles(this.diaryPath);
            }

            // 从每个文件中提取事件
            for (const file of files) {
                const fileEvents = await this.extractEventsFromFile(file);
                events.push(...fileEvents);
            }

            // 按日期排序
            return this.sortEventsByDate(events);
        } catch (error) {
            console.error("获取时间线事件时出错:", error);
            return [];
        }
    }

    private getDiaryFiles(diaryPath: string): TFile[] {
        const files: TFile[] = [];
        const folder = this.app.vault.getFolderByPath(diaryPath);

        if (!folder) {
            console.warn(`未找到日记文件夹: ${diaryPath}`);
            return files;
        }

        // 递归遍历文件夹中的所有文件
        Vault.recurseChildren(folder, (file: any) => {
            if (file instanceof TFile && file.extension === 'md') {
                files.push(file);
            }
        });

        return files;
    }

    private async extractEventsFromFile(file: TFile): Promise<TimelineEvent[]> {
        const events: TimelineEvent[] = [];

        try {
            // 从文件名中提取日期
            const date = this.extractDateFromFile(file);

            // 读取文件内容
            const content = await this.app.vault.read(file);

            // 提取内联事件（使用特定标记的列表项）
            const inlineEvents = this.extractInlineEvents(content, date, file.path);
            events.push(...inlineEvents);

            // 提取特定标识下的内容（如 Dataview 风格的标签内容）
            const taggedEvents = this.extractTaggedEvents(content, date, file.path);
            events.push(...taggedEvents);

            // 不再使用兜底逻辑，只有明确标记的时间线事件才会显示
        } catch (error) {
            console.error(`读取文件时出错 ${file.path}:`, error);
        }

        return events;
    }

    private extractDateFromFile(file: TFile): string | null {
        // 尝试从文件名中提取日期 (YYYY-MM-DD 格式)
        const dateRegex = /(\d{4}-\d{2}-\d{2})/;
        const match = file.basename.match(dateRegex);

        if (match) {
            return match[1];
        }

        // 也可以尝试从文件路径中提取日期
        const pathMatch = file.path.match(dateRegex);
        if (pathMatch) {
            return pathMatch[1];
        }

        return null;
    }

    private extractInlineEvents(content: string, date: string | null, sourceFile: string): TimelineEvent[] {
        const events: TimelineEvent[] = [];
        // 使用配置的事件标记创建正则表达式
        const escapedMarker = this.eventMarker.replace(/[\[\]]/g, '\\$&'); // 转义方括号
        const eventRegex = new RegExp(`^\\s*-\\s*\\[${escapedMarker}\\]\\s*(.+)$`, 'gm');

        let match;
        while ((match = eventRegex.exec(content)) !== null) {
            // 如果没有从文件名中提取到日期，则尝试从内容中提取
            let eventDate = date;
            if (!eventDate) {
                // 尝试从匹配的内容中提取日期
                const dateInContent = content.match(/(\d{4}-\d{2}-\d{2})/);
                if (dateInContent) {
                    eventDate = dateInContent[1];
                }
            }

            if (eventDate) {
                events.push({
                    id: `${sourceFile}-${match.index}`,
                    date: eventDate,
                    content: match[1].trim(),
                    sourceFile: sourceFile
                });
            }
        }

        return events;
    }

    private extractTaggedEvents(content: string, date: string | null, sourceFile: string): TimelineEvent[] {
        const events: TimelineEvent[] = [];

        // 查找特定标签下的内容，如 ## 时间线 或 ### Timeline 等
        const tagRegex = new RegExp(`^#{2,3}\\s*(${this.tagIdentifier}|Timeline)\\s*$`, 'gm');
        let tagMatch;

        while ((tagMatch = tagRegex.exec(content)) !== null) {
            const tagStartIndex = tagMatch.index;
            const tagEndIndex = content.indexOf('\n', tagStartIndex);

            // 找到下一个同级标题（相同或更高级别的标题）
            const currentHeaderLevel = tagMatch[0].split('#').length - 1;
            const nextSameOrHigherLevelHeaderRegex = new RegExp(`^#{1,${currentHeaderLevel}}\\s`, 'gm');

            // 从当前标签之后开始查找
            nextSameOrHigherLevelHeaderRegex.lastIndex = tagEndIndex + 1;
            const nextHeaderMatch = nextSameOrHigherLevelHeaderRegex.exec(content);

            // 提取标签下的内容
            let sectionContent = '';
            if (nextHeaderMatch) {
                sectionContent = content.substring(tagEndIndex + 1, nextHeaderMatch.index);
            } else {
                sectionContent = content.substring(tagEndIndex + 1);
            }

            // 进一步处理，移除下一个同级标题及其后的内容
            const lines = sectionContent.split('\n');
            const filteredLines = [];
            for (const line of lines) {
                // 如果遇到下一个同级或更高级别的标题，则停止
                if (/^#{1,2}\s/.test(line)) {
                    break;
                }
                filteredLines.push(line);
            }
            sectionContent = filteredLines.join('\n');

            if (date) {
                // 处理标签下的所有内容，包括子标题和列表项
                const processedContent = this.processSectionContent(sectionContent);

                events.push({
                    id: `${sourceFile}-${tagStartIndex}`,
                    date: date,
                    content: processedContent,
                    sourceFile: sourceFile
                });
            }
        }

        return events;
    }

    private processSectionContent(sectionContent: string): string {
        // 移除开头和结尾的空白行
        sectionContent = sectionContent.trim();

        // 处理内容，保留子标题和列表项的结构
        const lines = sectionContent.split('\n');
        const processedLines: string[] = [];

        for (const line of lines) {
            // 保留子标题（比h2更深层级的标题）
            if (/^#{3,}\s/.test(line)) {
                // 将子标题转换为特殊标记格式
                const headerText = line.replace(/^#+\s*/, '');
                processedLines.push(`[SUBHEADER]${headerText}`);
            }
            // 保留列表项和待办事项（保持原有格式，包括缩进）
            else if (/^(\s*)([\-*]\s)/.test(line)) {
                processedLines.push(line);
            }
            // 保留待办事项（包括缩进的待办事项）
            else if (/^(\s*)(- \[[ xX]\] )/.test(line)) {
                processedLines.push(line);
            }
            // 保留普通段落文本
            else if (line.trim() !== '') {
                processedLines.push(line);
            }
        }

        return processedLines.join('\n');
    }

    private sortEventsByDate(events: TimelineEvent[]): TimelineEvent[] {
        return events.sort((a, b) => {
            return new Date(b.date).getTime() - new Date(a.date).getTime();
        });
    }
}