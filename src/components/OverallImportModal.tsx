import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { CheckSquare, Square, X, AlertTriangle } from 'lucide-react';
import { Language, t } from '../i18n';
import { WorkspaceMode } from '../types';

export interface WorkspaceSummaryCounts {
  mastersCount: number;
  negativesCount: number;
  memosCount: number;
  partsCount: number;
  tabsCount: number;
}

export interface OverallImportSummary {
  filename?: string;
  exportDate?: string;
  isDualWorkspace?: boolean;
  isLegacy?: boolean;
  sourceMode?: WorkspaceMode;
  targetMode?: WorkspaceMode;
  activeMode?: WorkspaceMode;
  mastersCount: number;
  negativesCount: number;
  memosCount: number;
  partsCount: number;
  hasMixer: boolean;
  tabsCount: number;
  characterSummary?: WorkspaceSummaryCounts;
  objectSpaceSummary?: WorkspaceSummaryCounts;
}

interface OverallImportModalProps {
  isOpen: boolean;
  summary: OverallImportSummary | null;
  onConfirm: (includeTabs: boolean) => void;
  onCancel: () => void;
  lang: Language;
}

export const OverallImportModal: React.FC<OverallImportModalProps> = ({
  isOpen,
  summary,
  onConfirm,
  onCancel,
  lang,
}) => {
  const [includeTabs, setIncludeTabs] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIncludeTabs(false);
    }
  }, [isOpen, summary]);

  const getModeLabel = (mode?: WorkspaceMode) => {
    if (mode === 'object_space') return t('workspace_object_space', lang);
    return t('workspace_character', lang);
  };

  const modalContent = (
    <AnimatePresence>
      {isOpen && summary && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="bg-bg-panel border border-border-main shadow-2xl w-full max-w-md flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border-main bg-bg-surface shrink-0">
              <span className="text-xs font-mono font-bold text-text-main uppercase tracking-wider">
                {lang === 'en' ? 'Confirm Import' : 'インポートの確認'}
              </span>
              <button
                onClick={onCancel}
                className="text-text-dim hover:text-text-main p-1 hover:bg-bg-input transition-colors"
                title={t('cancel', lang)}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 flex flex-col gap-4 text-xs font-mono">
              {(summary.filename || summary.exportDate || summary.isDualWorkspace !== undefined) && (
                <div className="bg-bg-base border border-border-main px-3 py-2 flex flex-col gap-1 text-[11px]">
                  {summary.filename && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-text-dim shrink-0">{lang === 'en' ? 'FILE:' : 'ファイル:'}</span>
                      <span className="text-text-main font-bold truncate" title={summary.filename}>
                        {summary.filename}
                      </span>
                    </div>
                  )}
                  {summary.exportDate && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-text-dim shrink-0">{lang === 'en' ? 'EXPORTED:' : '書出日時:'}</span>
                      <span className="text-text-main">{summary.exportDate}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-text-dim shrink-0">{lang === 'en' ? 'TARGET:' : '取り込み先:'}</span>
                    <span className="text-text-main font-bold">
                      {summary.isDualWorkspace
                        ? lang === 'en'
                          ? 'Both Modes (Character + Object & Space)'
                          : '両モード全体（人物 ＋ 物体と空間）'
                        : lang === 'en'
                          ? `${getModeLabel(summary.targetMode || summary.activeMode)} Only`
                          : `${getModeLabel(summary.targetMode || summary.activeMode)} のみ`}
                    </span>
                  </div>
                </div>
              )}

              {/* Data summary */}
              {summary.isDualWorkspace && summary.characterSummary && summary.objectSpaceSummary ? (
                <div className="flex flex-col gap-2">
                  {[
                    { title: getModeLabel('character'), data: summary.characterSummary },
                    { title: getModeLabel('object_space'), data: summary.objectSpaceSummary },
                  ].map((block, idx) => (
                    <div key={idx} className="bg-bg-input border border-border-main p-2.5">
                      <div className="text-[10px] text-text-main font-bold uppercase tracking-wider mb-1.5">
                        {block.title}
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-text-dim">{lang === 'en' ? 'Masters:' : 'マスター:'}</span>
                          <span className="text-text-main font-bold">{block.data.mastersCount}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-text-dim">{lang === 'en' ? 'Negatives:' : 'ネガティブ:'}</span>
                          <span className="text-text-main font-bold">{block.data.negativesCount}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-text-dim">{lang === 'en' ? 'Memos:' : 'メモ:'}</span>
                          <span className="text-text-main font-bold">{block.data.memosCount}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-text-dim">{lang === 'en' ? 'Parts:' : 'パーツ:'}</span>
                          <span className="text-text-main font-bold">{block.data.partsCount}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-bg-input border border-border-main p-3">
                  <div className="text-[10px] text-text-dim uppercase tracking-wider mb-2">
                    {lang === 'en' ? 'DETECTED DATA' : '読み込まれるデータ内容'}
                    {summary.sourceMode ? ` (${getModeLabel(summary.sourceMode)})` : ''}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-text-dim">{lang === 'en' ? 'Masters:' : 'マスター:'}</span>
                      <span className="text-text-main font-bold">{summary.mastersCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-dim">{lang === 'en' ? 'Negatives:' : 'ネガティブ:'}</span>
                      <span className="text-text-main font-bold">{summary.negativesCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-dim">{lang === 'en' ? 'Memos:' : 'メモ:'}</span>
                      <span className="text-text-main font-bold">{summary.memosCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-dim">{lang === 'en' ? 'Parts:' : 'パーツ:'}</span>
                      <span className="text-text-main font-bold">{summary.partsCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-dim">{lang === 'en' ? 'Mixer:' : 'ミキサー設定:'}</span>
                      <span className="text-text-main font-bold">
                        {summary.hasMixer ? (lang === 'en' ? 'Included' : 'あり') : (lang === 'en' ? 'None' : 'なし')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-dim">{lang === 'en' ? 'Editor Tabs:' : 'タブ情報:'}</span>
                      <span className="text-text-main font-bold">{summary.tabsCount}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Overwrite note */}
              <div className="flex items-start gap-2 text-[11px] text-text-dim leading-relaxed">
                <AlertTriangle className="w-3.5 h-3.5 text-text-main shrink-0 mt-0.5" />
                <span>
                  {summary.isDualWorkspace
                    ? lang === 'en'
                      ? 'Both Character and Object & Space data (Masters, Negatives, Memos, Parts, Mixer Presets) will be overwritten.'
                      : '人物・物体と空間の両モードのデータ（マスター・ネガティブ・メモ・パーツ・組み合わせ設定）が上書き復元されます。'
                    : (() => {
                        const resolvedTarget = summary.targetMode || summary.activeMode;
                        const otherTarget: WorkspaceMode = resolvedTarget === 'object_space' ? 'character' : 'object_space';
                        if (lang === 'en') {
                          return `Only "${getModeLabel(resolvedTarget)}" data (except editor tabs) will be overwritten. "${getModeLabel(otherTarget)}" will remain unchanged.${summary.isLegacy ? ' (Legacy backup automatically routed to Character mode.)' : ''}`;
                        }
                        return `「${getModeLabel(resolvedTarget)}」のタブ以外のデータが上書き復元されます。「${getModeLabel(otherTarget)}」のデータは一切変更されません。${summary.isLegacy ? '（旧形式のバックアップのため自動で「人物」へ取り込まれます）' : ''}`;
                      })()}
                </span>
              </div>

              {/* Tab restoration checkbox */}
              {summary.tabsCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setIncludeTabs((prev) => !prev)}
                  className={`w-full text-left border p-3 transition-colors flex items-start gap-2.5 cursor-pointer ${
                    includeTabs
                      ? 'bg-bg-surface border-border-hover'
                      : 'bg-bg-base border-border-main hover:border-border-hover'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {includeTabs ? (
                      <CheckSquare className="w-4 h-4 text-accent-main" />
                    ) : (
                      <Square className="w-4 h-4 text-text-dim" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1 min-w-0">
                    <span className="text-text-main font-bold text-xs">
                      {lang === 'en'
                        ? `Also restore editor tabs (${summary.tabsCount})`
                        : `エディターのタブ情報も復元する（${summary.tabsCount}件）`}
                    </span>
                    <span className="text-[10px] text-text-dim leading-relaxed">
                      {includeTabs
                        ? lang === 'en'
                          ? `Current open tabs will be replaced with ${summary.tabsCount} tabs from this file.`
                          : `現在開いているタブは破棄され、ファイル内のタブ（${summary.tabsCount}件）で上書きされます。`
                        : lang === 'en'
                          ? 'Current open tabs on this PC will be preserved (tab data in file will be skipped).'
                          : '現在このPCで開いているタブをそのまま維持します（ファイル内のタブは読み込みません）。'}
                    </span>
                  </div>
                </button>
              ) : (
                <div className="border border-border-main bg-bg-base p-3 text-[11px] text-text-dim">
                  {lang === 'en'
                    ? 'No editor tab data found in this file. Current open tabs will be preserved.'
                    : 'このファイルにはタブ情報が含まれていないため、現在開いているタブが維持されます。'}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-border-main bg-bg-surface flex justify-end gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 bg-bg-input hover:bg-border-main text-text-dim hover:text-text-main text-[11px] font-mono border border-border-main transition-colors cursor-pointer"
              >
                {t('cancel', lang)}
              </button>
              <button
                type="button"
                onClick={() => onConfirm(includeTabs)}
                className="px-4 py-2 bg-text-main text-bg-base hover:opacity-90 text-[11px] font-mono font-bold transition-opacity cursor-pointer"
              >
                {lang === 'en' ? 'Execute Import' : 'インポート実行'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return createPortal(modalContent, document.body);
};
