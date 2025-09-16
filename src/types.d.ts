// 添加类型定义文件来解决TypeScript错误
import { App, TFile, Vault, Workspace } from 'obsidian';

export interface TimelineEvent {
    id: string;
    date: string;  // 改为字符串类型，与数据获取模块保持一致
    content: string;
    sourceFile: string;
    tags?: string[];
}