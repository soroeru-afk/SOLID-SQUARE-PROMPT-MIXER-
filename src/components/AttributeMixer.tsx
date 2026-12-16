import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Check, Save, ChevronDown, ChevronUp, ChevronRight, ChevronsUp, ChevronsDown, Edit2, RotateCcw, Trash2, SlidersHorizontal, Upload, X } from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import { Language, t } from '../i18n';
import { MixerCombination, VariationPart, WorkspaceMode } from '../types';
import { getOrderedCategories, getSectionDisplayName } from '../utils/categoryUtils';
import { safeStorage } from '../utils/safeStorage';

interface AttributeMixerProps {
  mode: WorkspaceMode;
  parts: VariationPart[];
  customCategories?: { name: string; section: number }[];
  customSectionNames?: Record<number, string>;
  sectionOrder?: number[];
  combinations: MixerCombination[];
  onUpdateCombinations: (updater: MixerCombination[] | ((prev: MixerCombination[]) => MixerCombination[])) => void;
  onApply: (pos: string, neg: string, target?: string) => void;
  onImportLegacyMixerToParts?: (parts: VariationPart[], categories: { name: string; section: number }[]) => void;
  onGoToParts?: () => void;
  theme?: string;
  lang?: Language;
}

const getLegacySectionForCat = (catId: string): 1 | 2 | 3 | 4 | 5 => {
  const sec1 = ['angle', 'camera', 'lens'];
  const sec2 = ['genderAndPeople', 'race', 'age', 'physique', 'pose', 'expression', 'clothing', 'hair', 'bodyHair', 'partner', 'bodyWet'];
  const sec3 = ['characteristics', 'accessories', 'artStyle', 'skinDetail', 'showerScene'];
  const sec4 = ['location', 'situation', 'weather', 'emptyLocation', 'lighting', 'background', 'environment'];
  if (sec1.includes(catId)) return 1;
  if (sec2.includes(catId)) return 2;
  if (sec3.includes(catId)) return 3;
  if (sec4.includes(catId)) return 4;
  return 5;
};

export const AttributeMixer: React.FC<AttributeMixerProps> = ({
  mode,
  parts,
  customCategories = [],
  customSectionNames = {},
  sectionOrder = [1, 2, 3, 4, 5],
  combinations,
  onUpdateCombinations,
  onApply,
  onImportLegacyMixerToParts,
  onGoToParts,
  theme = 'default',
  lang = 'ja' as Language,
}) => {
  const selectionStorageKey = `unified_mixer_selections_${mode}`;
  const negStorageKey = `unified_mixer_neg_${mode}`;

  const [selections, setSelections] = useState<Record<string, string[]>>(() => {
    const saved = safeStorage.getItem(selectionStorageKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {}
    }
    return {};
  });

  const [negativePrompt, setNegativePrompt] = useState<string>(() => {
    return safeStorage.getItem(negStorageKey) || '';
  });

  const [activeCombinationId, setActiveCombinationId] = useState<string>('');
  const [isSavedListOpen, setIsSavedListOpen] = useState(false);
  const [editingCombId, setEditingCombId] = useState<string | null>(null);
  const [editingCombName, setEditingCombName] = useState<string>('');
  const [confirmDeleteCombId, setConfirmDeleteCombId] = useState<string | null>(null);
  const [confirmResetState, setConfirmResetState] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const loadCollapsedForMode = (targetMode: WorkspaceMode): Record<number, boolean> => {
    const saved = safeStorage.getItem(`unified_mixer_collapsed_${targetMode}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {}
    }
    return { 1: true, 2: true, 3: true, 4: true, 5: true };
  };

  const [collapsedByMode, setCollapsedByMode] = useState<Record<WorkspaceMode, Record<number, boolean>>>(() => ({
    character: loadCollapsedForMode('character'),
    object_space: loadCollapsedForMode('object_space'),
  }));
  const collapsedSections = collapsedByMode[mode];
  const setCollapsedSections = (
    updater: Record<number, boolean> | ((prev: Record<number, boolean>) => Record<number, boolean>)
  ) => {
    setCollapsedByMode((prev) => ({
      ...prev,
      [mode]: typeof updater === 'function' ? updater(prev[mode]) : updater,
    }));
  };
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Legacy mixer migration availability check (only in character mode if legacy storage exists and wasn't dismissed)
  const [hasLegacyMixerData, setHasLegacyMixerData] = useState<boolean>(() => {
    if (safeStorage.getItem('unified_mixer_legacy_dismissed') === 'true') return false;
    const savedPresets =
      safeStorage.getItem('attribute_mixer_custom_presets_v7') ||
      safeStorage.getItem('attribute_mixer_custom_presets_v6') ||
      safeStorage.getItem('attribute_mixer_custom_presets_v5') ||
      safeStorage.getItem('attribute_mixer_custom_presets_v4') ||
      safeStorage.getItem('attribute_mixer_custom_presets_v3') ||
      safeStorage.getItem('attribute_mixer_custom_presets_v2') ||
      safeStorage.getItem('attribute_mixer_custom_presets_v1') ||
      safeStorage.getItem('attribute_mixer_custom_presets');
    return Boolean(savedPresets);
  });

  // Reload per-mode selections and negativePrompt when workspace mode switches
  useEffect(() => {
    const savedSel = safeStorage.getItem(`unified_mixer_selections_${mode}`);
    if (savedSel) {
      try {
        const parsed = JSON.parse(savedSel);
        setSelections(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        setSelections({});
      }
    } else {
      setSelections({});
    }
    setNegativePrompt(safeStorage.getItem(`unified_mixer_neg_${mode}`) || '');
    setActiveCombinationId('');
    setActiveDropdown(null);
  }, [mode]);

  useEffect(() => {
    safeStorage.setItem(selectionStorageKey, JSON.stringify(selections));
  }, [selections, selectionStorageKey]);

  useEffect(() => {
    safeStorage.setItem('unified_mixer_collapsed_character', JSON.stringify(collapsedByMode.character));
    safeStorage.setItem('unified_mixer_collapsed_object_space', JSON.stringify(collapsedByMode.object_space));
  }, [collapsedByMode]);

  useEffect(() => {
    safeStorage.setItem(negStorageKey, negativePrompt);
  }, [negativePrompt, negStorageKey]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Build ordered categories and parts map directly from Parts (Single Source of Truth)
  const orderedCategories = useMemo(() => {
    return getOrderedCategories(parts, customCategories, sectionOrder);
  }, [parts, customCategories, sectionOrder]);

  const partsByCategoryKey = useMemo(() => {
    const map = new Map<string, VariationPart[]>();
    const getEffSec = (s: number) => ([1, 2, 3, 4].includes(s) ? s : 5);
    parts.forEach((p) => {
      const key = `${getEffSec(p.section)}:::${p.category}`;
      const list = map.get(key) || [];
      list.push(p);
      map.set(key, list);
    });
    return map;
  }, [parts]);

  const partById = useMemo(() => {
    const map = new Map<string, VariationPart>();
    parts.forEach((p) => map.set(p.id, p));
    return map;
  }, [parts]);

  // Restore selections from image metadata prompt event
  useEffect(() => {
    const handleRestore = (e: any) => {
      const { positive, negative } = e.detail || {};
      const next: Record<string, string[]> = { ...selections };
      let remainingNeg = negative || '';
      let hasChanges = false;

      orderedCategories.forEach(([catName, secId]) => {
        const key = `${secId}:::${catName}`;
        const catParts = partsByCategoryKey.get(key) || [];
        const matchedIds: string[] = [];

        catParts.forEach((p) => {
          const val = (p.content || '').trim().replace(/,+$/, '');
          if (!val) return;
          const targetStr = p.isNegative ? negative : positive;
          if (targetStr && targetStr.includes(val)) {
            matchedIds.push(p.id);
            if (p.isNegative) {
              remainingNeg = remainingNeg.replace(val, '');
            }
          }
        });

        if (matchedIds.length > 0) {
          next[key] = matchedIds;
          hasChanges = true;
        }
      });

      if (hasChanges) {
        setSelections(next);
      }
      const cleanedNeg = remainingNeg
        .split(',')
        .map((s: string) => s.trim())
        .filter((s: string) => s)
        .join(', ');
      if (cleanedNeg !== negativePrompt) {
        setNegativePrompt(cleanedNeg);
      }
      if (hasChanges || cleanedNeg !== negativePrompt) {
        setSaveSuccessMessage(lang === 'en' ? 'Restored from Image!' : '画像からプロンプトを復元しました！');
        setTimeout(() => setSaveSuccessMessage(null), 3000);
      }
    };

    window.addEventListener('restore_mixer_from_prompt', handleRestore);
    return () => window.removeEventListener('restore_mixer_from_prompt', handleRestore);
  }, [orderedCategories, partsByCategoryKey, selections, negativePrompt, lang]);

  const getSelectedPartIdsForCategory = (catKey: string): string[] => {
    const raw = selections[catKey];
    if (!Array.isArray(raw)) return [];
    // Filter out IDs that may have been deleted from Parts
    return raw.filter((id) => partById.has(id));
  };

  const togglePartSelection = (catKey: string, partId: string | null) => {
    setSelections((prev) => {
      if (partId === null) {
        const next = { ...prev };
        delete next[catKey];
        return next;
      }
      const current = Array.isArray(prev[catKey]) ? prev[catKey].filter((id) => partById.has(id)) : [];
      const exists = current.includes(partId);
      const nextList = exists ? current.filter((id) => id !== partId) : [...current, partId];
      const next = { ...prev };
      if (nextList.length === 0) {
        delete next[catKey];
      } else {
        next[catKey] = nextList;
      }
      return next;
    });
  };

  const handleApply = () => {
    const posParts: string[] = [];
    const negParts: string[] = [];

    orderedCategories.forEach(([catName, secId]) => {
      const key = `${secId}:::${catName}`;
      const selectedIds = getSelectedPartIdsForCategory(key);
      selectedIds.forEach((id) => {
        const p = partById.get(id);
        if (!p || !p.content.trim()) return;
        if (p.isNegative) {
          negParts.push(p.content);
        } else {
          posParts.push(p.content);
        }
      });
    });

    const cleanAndJoinList = (itemsList: string[]) => {
      const combined = itemsList.join(',\n');
      if (!combined.trim()) return '';
      const tokens = combined
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      return tokens.join(',\n') + (tokens.length > 0 ? ',' : '');
    };

    const pos = cleanAndJoinList(posParts);
    const neg = cleanAndJoinList([negativePrompt, ...negParts].filter((s) => s.trim().length > 0));
    onApply(pos, neg, '');
  };

  const saveCurrentCombination = () => {
    const defaultName =
      lang === 'en' ? `Preset ${combinations.length + 1}` : `カスタム設定 ${combinations.length + 1}`;
    const newComb: MixerCombination = {
      id: `comb_${Date.now()}`,
      name: defaultName,
      selections: { ...selections },
      negativePrompt,
    };

    onUpdateCombinations((prev) => [newComb, ...prev]);
    setActiveCombinationId(newComb.id);
    setIsSavedListOpen(true);
    setEditingCombId(newComb.id);
    setEditingCombName(defaultName);
    setSaveSuccessMessage(lang === 'en' ? 'Saved as new!' : '新規保存しました！');
    setTimeout(() => setSaveSuccessMessage(null), 2500);
  };

  const loadCombination = (id: string) => {
    const comb = combinations.find((c) => c.id === id);
    if (!comb) return;
    setSelections(comb.selections || {});
    setNegativePrompt(comb.negativePrompt || '');
    setActiveCombinationId(id);
    setSaveSuccessMessage(lang === 'en' ? 'Loaded!' : '読み込みました！');
    setTimeout(() => setSaveSuccessMessage(null), 2500);
  };

  const updateCombination = () => {
    if (!activeCombinationId) return;
    onUpdateCombinations((prev) =>
      prev.map((c) =>
        c.id === activeCombinationId ? { ...c, selections: { ...selections }, negativePrompt } : c
      )
    );
    setSaveSuccessMessage(lang === 'en' ? 'Updated!' : '上書き保存しました！');
    setTimeout(() => setSaveSuccessMessage(null), 2500);
  };

  const deleteCombination = (id: string) => {
    onUpdateCombinations((prev) => prev.filter((c) => c.id !== id));
    if (activeCombinationId === id) setActiveCombinationId('');
  };

  const saveEditedCombination = (id: string) => {
    if (editingCombName.trim()) {
      onUpdateCombinations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, name: editingCombName.trim() } : c))
      );
    }
    setEditingCombId(null);
  };

  const handleImportLegacy = () => {
    if (!onImportLegacyMixerToParts) return;
    try {
      const savedCats =
        safeStorage.getItem('attribute_mixer_categories_v2') ||
        safeStorage.getItem('attribute_mixer_categories_v1') ||
        safeStorage.getItem('attribute_mixer_categories');
      const savedPresets =
        safeStorage.getItem('attribute_mixer_custom_presets_v7') ||
        safeStorage.getItem('attribute_mixer_custom_presets_v6') ||
        safeStorage.getItem('attribute_mixer_custom_presets_v5') ||
        safeStorage.getItem('attribute_mixer_custom_presets_v4') ||
        safeStorage.getItem('attribute_mixer_custom_presets_v3') ||
        safeStorage.getItem('attribute_mixer_custom_presets_v2') ||
        safeStorage.getItem('attribute_mixer_custom_presets_v1') ||
        safeStorage.getItem('attribute_mixer_custom_presets');

      if (!savedPresets) {
        setHasLegacyMixerData(false);
        return;
      }

      const parsedPresets: Record<string, { label: string; value: string }[]> = JSON.parse(savedPresets);
      const parsedCats: { id: string; label: string; isNegative?: boolean }[] = savedCats ? JSON.parse(savedCats) : [];
      const catLabelMap = new Map<string, { label: string; isNegative?: boolean }>();
      parsedCats.forEach((c) => catLabelMap.set(c.id, c));

      const importedParts: VariationPart[] = [];
      const importedCats: { name: string; section: number }[] = [];

      Object.entries(parsedPresets).forEach(([catId, items]) => {
        if (!Array.isArray(items)) return;
        const catMeta = catLabelMap.get(catId);
        const catLabel = catMeta?.label || catId;
        const section = getLegacySectionForCat(catId);
        let addedInCat = false;

        items.forEach((item, idx) => {
          if (idx === 0 && !item.value) return;
          const val = (item.value || '').trim().replace(/,\s*$/, '');
          if (!val) return;
          addedInCat = true;
          importedParts.push({
            id: `legacy_${catId}_${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            section,
            category: catLabel,
            name: item.label || val,
            content: val,
            isPinned: false,
            isNegative: Boolean(catMeta?.isNegative),
          });
        });

        if (addedInCat) {
          importedCats.push({ name: catLabel, section });
        }
      });

      if (importedParts.length > 0) {
        onImportLegacyMixerToParts(importedParts, importedCats);
      }
      safeStorage.setItem('unified_mixer_legacy_dismissed', 'true');
      setHasLegacyMixerData(false);
      setSaveSuccessMessage(
        lang === 'en' ? 'Imported legacy mixer items to Parts' : '旧ミキサー項目をパーツへ取り込みました'
      );
      setTimeout(() => setSaveSuccessMessage(null), 3000);
    } catch (e) {
      console.error('Failed to migrate legacy mixer items', e);
    }
  };

  const getSectionBorderBar = (secId: number) => {
    switch (secId) {
      case 1:
        return 'border-l-blue-500';
      case 2:
        return 'border-l-orange-500';
      case 3:
        return 'border-l-green-500';
      case 4:
        return 'border-l-purple-500';
      default:
        return 'border-l-gray-500';
    }
  };

  // Group ordered categories by sectionOrder
  const groupedSections = useMemo(() => {
    const fullOrder = [...sectionOrder];
    [1, 2, 3, 4, 5].forEach((s) => {
      if (!fullOrder.includes(s)) fullOrder.push(s);
    });
    return fullOrder
      .map((secId) => {
        const cats = orderedCategories.filter(([, s]) => s === secId).map(([name]) => name);
        return {
          secId,
          secName: getSectionDisplayName(secId, customSectionNames, lang, mode),
          categories: cats,
        };
      })
      .filter((sec) => sec.categories.length > 0);
  }, [sectionOrder, orderedCategories, customSectionNames, lang, mode]);

  const totalSelectedCount = useMemo(() => {
    return Object.keys(selections).reduce((acc, k) => acc + getSelectedPartIdsForCategory(k).length, 0);
  }, [selections, partById]);

  return (
    <div className="w-full h-full flex flex-col relative min-h-0 bg-bg-panel">
      <ConfirmModal
        isOpen={confirmResetState}
        message={t('reset_selection_confirm', lang)}
        onConfirm={() => {
          setSelections({});
          setNegativePrompt('');
          setActiveCombinationId('');
          setConfirmResetState(false);
        }}
        onCancel={() => setConfirmResetState(false)}
        lang={lang}
      />

      {saveSuccessMessage && (
        <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[999] bg-green-600 text-white shadow-lg border border-green-500 px-4 py-2 text-[12px] font-mono font-bold animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-none flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          {saveSuccessMessage}
        </div>
      )}

      {/* 上部固定領域: 組み合わせ保存・ロード */}
      <div className="shrink-0 p-4 pb-2 flex flex-col gap-2 border-b border-border-main z-10 shadow-sm">
        <div className="flex flex-col gap-2 p-2.5 bg-bg-surface border border-border-main relative shrink-0">
          <div className="flex gap-2 items-center justify-between">
            <label className="text-[11px] font-bold text-text-main font-mono flex items-center gap-1.5 tracking-wider uppercase truncate">
              <Save className={`w-3.5 h-3.5 shrink-0 ${theme === 'mono' ? 'text-black' : 'text-text-main'}`} />
              <span className="truncate">{t('save_and_load_settings', lang)}</span>
            </label>
            {onGoToParts && (
              <button
                type="button"
                onClick={onGoToParts}
                className="px-2 py-1 bg-bg-input hover:bg-bg-panel border border-border-main text-text-dim hover:text-text-main text-[10px] font-mono font-bold transition-colors flex items-center gap-1 shrink-0"
                title={lang === 'en' ? 'Edit categories & items in Parts tab' : 'パーツ選択タブで項目を編集'}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>{lang === 'en' ? 'Edit Parts' : 'パーツ編集'}</span>
              </button>
            )}
          </div>

          <div className="flex gap-1.5 items-center min-w-0">
            <select
              onChange={(e) => loadCombination(e.target.value)}
              className="flex-1 min-w-0 bg-bg-input border border-border-main px-2 py-1 text-[12px] text-text-main font-mono truncate focus:outline-none focus:border-border-hover"
              value={activeCombinationId || ''}
            >
              <option value="" disabled>
                {t('load_saved_settings', lang)}
              </option>
              {combinations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {activeCombinationId && (
              <button
                onClick={() => loadCombination(activeCombinationId)}
                className="p-1 bg-bg-input hover:bg-bg-panel border border-border-main text-text-main transition-colors shrink-0"
                title={lang === 'en' ? 'Revert to saved' : '保存状態に戻す'}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 mt-0.5">
            <button
              onClick={saveCurrentCombination}
              className="py-1 bg-bg-input hover:bg-bg-panel border border-border-main text-text-main text-[10px] font-mono font-bold transition-colors text-center"
            >
              {t('save_new', lang)}
            </button>
            {activeCombinationId && (
              <button
                onClick={updateCombination}
                className="py-1 bg-text-main text-bg-base hover:opacity-85 border border-text-main text-[10px] font-mono font-bold transition-opacity text-center"
              >
                {t('overwrite_save', lang)}
              </button>
            )}
          </div>

          {combinations.length > 0 && (
            <div className="mt-1 flex flex-col gap-1 border-t border-border-main pt-1.5">
              <button
                onClick={() => setIsSavedListOpen(!isSavedListOpen)}
                className="flex items-center justify-between w-full text-[11px] font-mono text-text-dim hover:text-text-main py-0.5"
              >
                <span>
                  {lang === 'en' ? `Saved Presets (${combinations.length})` : `保存済み一覧 (${combinations.length}件)`}
                </span>
                {isSavedListOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {isSavedListOpen && (
                <div className="flex flex-col gap-1 mt-1 max-h-[180px] overflow-y-auto sidebar-scrollbar pr-0.5">
                  {combinations.map((c) => (
                    <div key={c.id} className="flex flex-col gap-1 bg-bg-input p-1.5 border border-border-main">
                      <div className="flex items-center justify-between">
                        {editingCombId === c.id ? (
                          <div className="flex items-center gap-1 flex-1 mr-1">
                            <input
                              type="text"
                              value={editingCombName}
                              onChange={(e) => setEditingCombName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEditedCombination(c.id);
                              }}
                              className="flex-1 bg-bg-surface border border-border-main px-1.5 py-0.5 text-[11px] text-text-main font-mono focus:outline-none focus:border-border-hover"
                              autoFocus
                            />
                            <button
                              onClick={() => saveEditedCombination(c.id)}
                              className="p-1 border border-border-main bg-bg-surface text-text-main hover:bg-bg-panel"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-text-main font-bold font-mono truncate flex-1">{c.name}</span>
                        )}

                        <div className="flex items-center gap-0.5 shrink-0">
                          {editingCombId !== c.id && (
                            <button
                              onClick={() => {
                                setEditingCombId(c.id);
                                setEditingCombName(c.name);
                              }}
                              className="text-text-dim hover:text-text-main p-1 transition-colors"
                              title={lang === 'en' ? 'Rename' : '名前を変更'}
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (confirmDeleteCombId === c.id) {
                                deleteCombination(c.id);
                                setConfirmDeleteCombId(null);
                              } else {
                                setConfirmDeleteCombId(c.id);
                                setTimeout(() => setConfirmDeleteCombId(null), 3000);
                              }
                            }}
                            className={`p-1 transition-colors ${
                              confirmDeleteCombId === c.id
                                ? 'text-red-500 bg-red-500/20'
                                : 'text-text-dim hover:text-red-500'
                            }`}
                            title={confirmDeleteCombId === c.id ? 'クリックして削除' : '削除'}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <button
                        onClick={() => loadCombination(c.id)}
                        className="w-full text-center py-1 text-[10px] font-mono font-bold transition-colors bg-bg-surface hover:bg-bg-panel border border-border-main text-text-main"
                      >
                        {lang === 'en' ? 'Load this preset' : 'この設定を呼び出す'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {mode === 'character' && hasLegacyMixerData && onImportLegacyMixerToParts && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-bg-input border border-border-main text-[10px] font-mono">
            <span className="text-text-dim truncate">
              {lang === 'en'
                ? 'Legacy Mixer items detected'
                : '旧ミキサーのデータが残っています'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleImportLegacy}
                className="px-2 py-0.5 bg-bg-surface hover:bg-text-main hover:text-bg-base border border-border-main text-text-main font-bold transition-colors flex items-center gap-1"
              >
                <Upload className="w-3 h-3" />
                <span>{lang === 'en' ? 'Merge to Parts' : 'パーツへ取込'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  safeStorage.setItem('unified_mixer_legacy_dismissed', 'true');
                  setHasLegacyMixerData(false);
                }}
                className="p-0.5 text-text-dim hover:text-text-main"
                title={lang === 'en' ? 'Dismiss' : '非表示'}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 操作バー */}
      <div className="flex justify-between items-center px-4 py-2 shrink-0 border-b border-border-main bg-bg-surface">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setConfirmResetState(true)}
            className="px-3 py-1 bg-bg-input hover:bg-bg-panel border border-border-main text-text-main text-[10px] font-mono font-bold transition-colors"
          >
            {lang === 'en' ? 'Reset' : 'リセット'}
          </button>
          <button
            onClick={handleApply}
            className="px-3 py-1 bg-text-main text-bg-base hover:opacity-85 border border-text-main text-[10px] font-mono font-bold transition-opacity flex items-center gap-1"
          >
            <Check className="w-3 h-3" /> {lang === 'en' ? 'Apply' : '適用する'}
          </button>
        </div>
        <span className="text-[10px] font-mono text-text-dim font-bold">
          {lang === 'en' ? `SELECTED: ${totalSelectedCount}` : `選択中: ${totalSelectedCount}件`}
        </span>
      </div>

      {/* 開閉バー */}
      <div className="flex items-center justify-end px-4 py-1.5 shrink-0 border-b border-border-main bg-bg-panel">
        <div className="flex items-center border border-border-main bg-bg-input shadow-xs">
          <button
            type="button"
            onClick={() => {
              const next: Record<number, boolean> = { 1: true, 2: true, 3: true, 4: true, 5: true };
              groupedSections.forEach((s) => {
                next[s.secId] = true;
              });
              setCollapsedSections(next);
            }}
            className="px-2 py-1 text-[10px] font-mono font-bold hover:bg-bg-surface text-text-main transition-colors flex items-center gap-1 border-r border-border-main cursor-pointer"
            title={lang === 'en' ? 'Collapse all' : '全て閉じる'}
          >
            <ChevronsUp size={12} />
            {lang === 'en' ? 'Collapse' : '全て閉じる'}
          </button>
          <button
            type="button"
            onClick={() => {
              setCollapsedSections({});
            }}
            className="px-2.5 py-1 text-[10px] font-mono font-bold hover:bg-bg-surface text-text-main transition-colors flex items-center gap-1 cursor-pointer"
            title={lang === 'en' ? 'Expand all' : '全て開く'}
          >
            <ChevronsDown size={12} />
            {lang === 'en' ? 'Expand' : '全て開く'}
          </button>
        </div>
      </div>

      {/* プルダウン選択一覧（パーツ選択と完全連動） */}
      <div className="flex-1 overflow-y-scroll sidebar-scrollbar p-4 pt-3 flex flex-col gap-3">
        {groupedSections.length === 0 ? (
          <div className="text-center py-8 text-text-dim text-[11px] font-mono border border-dashed border-border-main p-4">
            {lang === 'en'
              ? 'No parts registered yet. Add categories & parts in the Parts tab.'
              : 'パーツが登録されていません。「パーツ選択」タブからカテゴリやパーツを追加してください。'}
          </div>
        ) : (
          groupedSections.map((sec) => {
            const isSecCollapsed = !!collapsedSections[sec.secId];
            return (
              <div key={sec.secId} className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedSections((prev) => ({ ...prev, [sec.secId]: !prev[sec.secId] }))
                  }
                  className={`flex items-center justify-between px-2 py-1.5 border border-border-main border-l-4 ${getSectionBorderBar(
                    sec.secId
                  )} bg-gray-500/15 hover:bg-gray-500/20 text-text-main text-[11px] font-mono font-bold uppercase tracking-wider transition-colors`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {isSecCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    <span className="truncate">{sec.secName}</span>
                  </span>
                  <span className="text-[9px] text-text-dim shrink-0">{sec.categories.length} CAT</span>
                </button>

                {!isSecCollapsed && (
                  <div className="flex flex-col gap-1.5">
                    {sec.categories.map((catName) => {
                      const catKey = `${sec.secId}:::${catName}`;
                      const catParts = partsByCategoryKey.get(catKey) || [];
                      const selectedIds = getSelectedPartIdsForCategory(catKey);
                      const isSelected = selectedIds.length > 0;
                      const allNegative = catParts.length > 0 && catParts.every((p) => p.isNegative);

                      return (
                        <div
                          key={catKey}
                          className="flex flex-col gap-1 p-2 border border-border-main bg-bg-surface min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono font-bold text-text-main truncate flex items-center gap-1.5">
                              {allNegative && <span className="text-red-500 text-[10px]">NEG</span>}
                              {isSelected && (
                                <span
                                  className={`inline-flex items-center justify-center min-w-[16px] h-4 px-1 shrink-0 text-[10px] font-mono font-bold ${
                                    theme === 'mono'
                                      ? 'bg-black text-white'
                                      : theme === 'navy'
                                        ? 'bg-blue-600 text-white'
                                        : theme === 'peper' || theme === 'paper'
                                          ? 'bg-[#D95430] text-white'
                                          : 'bg-gray-500 text-white'
                                  }`}
                                >
                                  {selectedIds.length}
                                </span>
                              )}
                              <span className="truncate">{t(catName as any, lang) || catName}</span>
                            </span>
                            <span className="text-[9px] font-mono text-text-dim shrink-0">
                              {catParts.length}
                            </span>
                          </div>

                          <div
                            className="relative flex-1 min-w-0"
                            ref={activeDropdown === catKey ? dropdownRef : undefined}
                          >
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveDropdown(activeDropdown === catKey ? null : catKey);
                              }}
                              className={`w-full bg-bg-input border ${
                                isSelected
                                  ? theme === 'mono'
                                    ? 'border-black'
                                    : theme === 'peper' || theme === 'paper'
                                      ? 'border-[#D95430]'
                                      : 'border-border-hover'
                                  : 'border-border-main'
                              } px-2.5 py-1.5 text-[12px] text-text-main font-mono truncate transition-colors cursor-pointer flex justify-between items-center hover:border-border-hover`}
                            >
                              <span className="truncate">
                                {catParts.length === 0
                                  ? lang === 'en'
                                    ? 'No parts in category'
                                    : 'パーツ未登録'
                                  : !isSelected
                                    ? lang === 'en'
                                      ? 'None'
                                      : '指定なし / None'
                                    : selectedIds
                                        .map((id) => partById.get(id)?.name)
                                        .filter(Boolean)
                                        .join(', ')}
                              </span>
                              <ChevronDown className="w-3.5 h-3.5 ml-2 shrink-0 text-text-dim" />
                            </div>

                            {activeDropdown === catKey && (
                              <div className="absolute z-50 top-full left-0 right-0 mt-0.5 bg-bg-panel border border-border-main shadow-xl max-h-60 overflow-y-auto sidebar-scrollbar">
                                {catParts.length === 0 ? (
                                  <div className="px-3 py-2 text-[11px] font-mono text-text-dim italic">
                                    {lang === 'en'
                                      ? 'Add parts to this category in the Parts tab.'
                                      : '「パーツ選択」タブでこのカテゴリに項目を追加してください。'}
                                  </div>
                                ) : (
                                  <>
                                    <label className="flex items-center gap-2 px-3 py-1.5 hover:bg-bg-input cursor-pointer font-mono text-[12px] border-b border-border-main/40">
                                      <input
                                        type="checkbox"
                                        checked={!isSelected}
                                        onChange={(e) => {
                                          e.stopPropagation();
                                          togglePartSelection(catKey, null);
                                        }}
                                        className="w-3.5 h-3.5 cursor-pointer accent-gray-600"
                                      />
                                      <span className="text-[12px] text-text-dim">
                                        {lang === 'en' ? 'None' : '指定なし / None'}
                                      </span>
                                    </label>
                                    {catParts.map((part) => {
                                      const checked = selectedIds.includes(part.id);
                                      return (
                                        <label
                                          key={part.id}
                                          className="flex items-center gap-2 px-3 py-1.5 hover:bg-bg-input cursor-pointer font-mono text-[12px] border-b border-border-main/30 last:border-b-0"
                                          title={part.content}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={(e) => {
                                              e.stopPropagation();
                                              togglePartSelection(catKey, part.id);
                                            }}
                                            className="w-3.5 h-3.5 cursor-pointer accent-gray-600 shrink-0"
                                          />
                                          {part.isNegative && (
                                            <span className="text-[9px] font-bold text-red-500 shrink-0">NEG</span>
                                          )}
                                          <span className="text-[12px] text-text-main truncate">{part.name}</span>
                                        </label>
                                      );
                                    })}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* 自由入力ネガティブプロンプト */}
        <div className="flex flex-col gap-1.5 pt-3 border-t border-border-main mt-2 pb-6">
          <label className="text-[11px] font-bold text-text-main font-mono">
            {lang === 'en' ? 'NEGATIVE PROMPT (FREE INPUT)' : 'ネガティブプロンプト (自由入力)'}
          </label>
          <textarea
            value={negativePrompt}
            onChange={(e) => setNegativePrompt(e.target.value)}
            placeholder={lang === 'en' ? 'Additional negative prompts...' : '追加のネガティブプロンプトを入力...'}
            className="w-full bg-bg-input border border-border-main px-2 py-1.5 text-[12px] text-text-main font-mono min-h-[60px] resize-y focus:outline-none focus:border-border-hover"
          />
        </div>
      </div>
    </div>
  );
};
