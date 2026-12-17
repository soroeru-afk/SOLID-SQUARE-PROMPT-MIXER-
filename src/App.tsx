import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { MasterColumn } from './components/MasterColumn';
import { VariationColumn } from './components/VariationColumn';

import { PreviewColumn } from './components/PreviewColumn';
import { MemoColumn } from './components/MemoColumn';
import { SavePartModal } from './components/SavePartModal';
import { SaveMasterModal } from './components/SaveMasterModal';
import { PromptComparisonImportModal } from './components/PromptComparisonImportModal';
import { PartComparisonImportModal } from './components/PartComparisonImportModal';
import { OverallImportModal, OverallImportSummary, WorkspaceSummaryCounts } from './components/OverallImportModal';
import { ColorSettingsModal } from './components/ColorSettingsModal';
import { ConfirmModal } from './components/ConfirmModal';
import { Toast } from './components/Toast';
import { initialData, initialObjectSpaceData } from './data';
import { AppData, EditorTab, MasterPrompt, MixerCombination, VariationPart, WorkspaceMode } from './types';
import { Language, t, translations } from './i18n';
import { ArrowLeftRight, Undo2, Redo2, ChevronLeft, ChevronRight, Check, Maximize, Minimize, Layers, FileText, Bookmark, HardDrive, ChevronDown, ChevronUp, Palette, User, Box } from 'lucide-react';
import { getFileHandle, setFileHandle, clearFileHandle } from './idb';
import { calculateCursorPos } from './utils/cursorUtils';
import { applyThemeColors, ThemeName, THEME_DEFAULT_COLORS } from './utils/themeColors';
import { getOrderedCategories } from './utils/categoryUtils';
import { detectBackupSourceMode, detectExternalToolImport, isExternalToolFilename } from './utils/importGuard';
import { safeStorage } from './utils/safeStorage';

const THEME_CYCLE: ThemeName[] = ['mono', 'light', 'navy', 'dark', 'black', 'peper', 'red'];

const STORAGE_KEYS: Record<WorkspaceMode, string> = {
  character: 'prompt_console_data',
  object_space: 'prompt_console_data_object_space',
};

const TABS_STORAGE_KEYS: Record<WorkspaceMode, string> = {
  character: 'ui_editor_tabs',
  object_space: 'ui_editor_tabs_object_space',
};

const ACTIVE_TAB_STORAGE_KEYS: Record<WorkspaceMode, string> = {
  character: 'ui_active_tab_id',
  object_space: 'ui_active_tab_id_object_space',
};

const SECTION_ORDER_STORAGE_KEYS: Record<WorkspaceMode, string> = {
  character: 'variation_section_order',
  object_space: 'variation_section_order_object_space',
};

const MIXER_COMBOS_STORAGE_KEYS: Record<WorkspaceMode, string> = {
  character: 'unified_mixer_combinations_character',
  object_space: 'unified_mixer_combinations_object_space',
};

const SELECTED_MASTER_KEYS: Record<WorkspaceMode, string> = {
  character: 'ui_selected_master_id',
  object_space: 'ui_selected_master_id_object_space',
};

const SELECTED_NEGATIVE_KEYS: Record<WorkspaceMode, string> = {
  character: 'ui_selected_negative_id',
  object_space: 'ui_selected_negative_id_object_space',
};

const safeParseStorageJson = (raw: string | null): any => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

const normalizeLoadedTabs = (raw: any, mode: WorkspaceMode): EditorTab[] => {
  if (Array.isArray(raw) && raw.length > 0) {
    let normalCount = 0;
    return raw.map((tab: any, idx: number) => {
      if (tab.isMemo) {
        return {
          id: String(tab.id || `${mode}-memo-${idx}`),
          name: String(tab.name || 'MEMO'),
          pos: String(tab.pos || ''),
          neg: String(tab.neg || ''),
          isMemo: true,
        };
      }
      normalCount++;
      return {
        id: String(tab.id || `${mode}-tab-${idx + 1}`),
        name: `TAB ${String(normalCount).padStart(2, '0')}`,
        pos: String(tab.pos || ''),
        neg: String(tab.neg || ''),
      };
    });
  }
  if (mode === 'character') {
    return [{
      id: 'tab-1',
      name: 'TAB 01',
      pos: safeStorage.getItem('ui_editor_text') || '',
      neg: safeStorage.getItem('ui_negative_editor_text') || '',
    }];
  }
  return [{
    id: 'obj-tab-1',
    name: 'TAB 01',
    pos: '',
    neg: '',
  }];
};

const cloneAppData = (src: AppData): AppData => ({
  masters: (src.masters || []).map(m => ({ ...m })),
  negatives: (src.negatives || []).map(n => ({ ...n })),
  memos: (src.memos || []).map(m => ({ ...m })),
  parts: (src.parts || []).map(p => ({ ...p })),
  customCategories: (src.customCategories || []).map(c => ({ ...c })),
  customSectionNames: src.customSectionNames ? { ...src.customSectionNames } : {},
});

const isObjectSpacePollutedWithCharacter = (appData: AppData): boolean => {
  const parts = appData.parts || [];
  const hasOsMarkers = parts.some(
    p =>
      (typeof p.id === 'string' && p.id.startsWith('os_')) ||
      [
        'カメラ・画角',
        '構図・余白',
        'オブジェクト種別',
        '配置・設置状態',
        '空間・インテリア',
        '風景・屋外空間',
        'マテリアル・質感',
        'ライティング・空気感',
        '除外・ネガティブ指定',
      ].includes(p.category)
  );
  if (hasOsMarkers) return false;
  const sec1Name = appData.customSectionNames?.[1];
  const hasCharSectionName = sec1Name === 'キャラクター' || sec1Name === 'CHARACTER';
  const hasCharCategories = parts.some(p =>
    ['身体のパーツ', '身体エフェクト', '身体の特徴', 'Composition', 'Pose', 'Costume'].includes(p.category)
  );
  return hasCharSectionName || hasCharCategories;
};

const loadWorkspaceAppData = (mode: WorkspaceMode): AppData => {
  const saved = safeStorage.getItem(STORAGE_KEYS[mode]);
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as AppData;
      if (parsed && Array.isArray(parsed.parts) && Array.isArray(parsed.masters)) {
        if (mode === 'object_space' && safeStorage.getItem('object_space_sanitized_v1') !== 'true') {
          safeStorage.setItem('object_space_sanitized_v1', 'true');
          if (isObjectSpacePollutedWithCharacter(parsed)) {
            safeStorage.setItem(SECTION_ORDER_STORAGE_KEYS.object_space, JSON.stringify([1, 2, 3, 4, 5]));
            safeStorage.setItem('object_space_auto_reset_notice', 'true');
            return cloneAppData(initialObjectSpaceData);
          }
        }
        return parsed;
      }
    } catch (e) {
      console.error(`Failed to parse saved data for ${mode}`, e);
    }
  }
  if (mode === 'object_space' && safeStorage.getItem('object_space_sanitized_v1') !== 'true') {
    safeStorage.setItem('object_space_sanitized_v1', 'true');
  }
  return cloneAppData(mode === 'character' ? initialData : initialObjectSpaceData);
};

const loadSectionOrderForMode = (mode: WorkspaceMode): number[] => {
  try {
    const saved = safeStorage.getItem(SECTION_ORDER_STORAGE_KEYS[mode]);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean = parsed.filter((n: any) => [1, 2, 3, 4, 5].includes(Number(n))).map(Number);
        [1, 2, 3, 4, 5].forEach(n => {
          if (!clean.includes(n)) clean.push(n);
        });
        return clean;
      }
    }
  } catch (e) {}
  return [1, 2, 3, 4, 5];
};

const loadMixerCombinationsForMode = (mode: WorkspaceMode): MixerCombination[] => {
  try {
    const saved = safeStorage.getItem(MIXER_COMBOS_STORAGE_KEYS[mode]);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
};

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    return (safeStorage.getItem('ui_lang') as Language) || 'ja';
  });
  const [theme, setTheme] = useState<ThemeName>(() => {
    const saved = safeStorage.getItem('ui_theme');
    if (saved === 'paper') return 'peper';
    if (saved && THEME_CYCLE.includes(saved as ThemeName)) {
      return saved as ThemeName;
    }
    return 'light';
  });
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setIsThemeMenuOpen(false);
      }
    };
    if (isThemeMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isThemeMenuOpen]);

  const handleToggleTheme = () => {
    setTheme(current => {
      const idx = THEME_CYCLE.indexOf(current);
      const nextIdx = (idx + 1) % THEME_CYCLE.length;
      return THEME_CYCLE[nextIdx];
    });
  };
  const [paperMode, setPaperMode] = useState<boolean>(() => {
    return safeStorage.getItem('ui_paper_mode') === 'true';
  });
  const [sidebarCardPaperMode, setSidebarCardPaperMode] = useState<boolean>(() => {
    return safeStorage.getItem('ui_sidebar_card_paper_mode') === 'true';
  });
  const [activeMasterTab, setActiveMasterTab] = useState<'master' | 'negative'>(() => {
    return (safeStorage.getItem('ui_active_master_tab') as any) || 'master';
  });
  const [activeVariationTab, setActiveVariationTab] = useState<'parts' | 'mixer'>(() => {
    return (safeStorage.getItem('ui_active_variation_tab') as any) || 'parts';
  });
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() => {
    const saved = safeStorage.getItem('ui_workspace_mode');
    return saved === 'object_space' ? 'object_space' : 'character';
  });
  const otherMode: WorkspaceMode = workspaceMode === 'character' ? 'object_space' : 'character';

  useEffect(() => {
    safeStorage.setItem('ui_workspace_mode', workspaceMode);
  }, [workspaceMode]);

  const [workspaces, setWorkspaces] = useState<Record<WorkspaceMode, AppData>>(() => ({
    character: loadWorkspaceAppData('character'),
    object_space: loadWorkspaceAppData('object_space'),
  }));

  const data = workspaces[workspaceMode];
  const setData = useCallback((updater: AppData | ((prev: AppData) => AppData)) => {
    setWorkspaces(prev => ({
      ...prev,
      [workspaceMode]: typeof updater === 'function' ? updater(prev[workspaceMode]) : updater,
    }));
  }, [workspaceMode]);

    const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error('Error attempting to enable fullscreen:', err);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const [autoOptimize, setAutoOptimize] = useState<boolean>(() => {
    const saved = safeStorage.getItem('auto_optimize');
    return saved !== null ? saved === 'true' : true;
  });

  useEffect(() => {
    safeStorage.setItem('auto_optimize', String(autoOptimize));
  }, [autoOptimize]);

  useEffect(() => {
    safeStorage.setItem('ui_lang', lang);
  }, [lang]);

  useEffect(() => {
    safeStorage.setItem('ui_theme', theme);
  }, [theme]);

  useEffect(() => {
    safeStorage.setItem('ui_paper_mode', String(paperMode));
  }, [paperMode]);

  useEffect(() => {
    safeStorage.setItem('ui_sidebar_card_paper_mode', String(sidebarCardPaperMode));
  }, [sidebarCardPaperMode]);

  useEffect(() => {
    safeStorage.setItem('ui_active_master_tab', activeMasterTab);
  }, [activeMasterTab]);
  useEffect(() => {
    safeStorage.setItem('ui_active_variation_tab', activeVariationTab);
  }, [activeVariationTab]);

  const [savePartFromMasterData, setSavePartFromMasterData] = useState<{name?: string, content?: string, items?: {name: string, content: string}[]} | null>(null);
  const [saveMasterFromPartData, setSaveMasterFromPartData] = useState<{name?: string, content?: string, items?: {name: string, content: string}[]} | null>(null);
  const [toastMessage, setToastMessage] = useState<{msg: string, id: number} | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage({ msg, id: Date.now() });
  }, []);

  useEffect(() => {
    if (safeStorage.getItem('object_space_auto_reset_notice') === 'true') {
      safeStorage.removeItem('object_space_auto_reset_notice');
      showToast(
        lang === 'en'
          ? 'Object & Space mode contained Character data and was restored to its initial state.'
          : '「物体と空間」モードに人物データが混入していたため、初期状態へ自動復元しました'
      );
    }
  }, [lang, showToast]);

  const [isColorSettingsOpen, setIsColorSettingsOpen] = useState(false);

  useEffect(() => {
    document.documentElement.className = (theme === 'peper' || (theme as string) === 'paper') ? 'theme-peper theme-paper' : `theme-${theme}`;
    applyThemeColors(theme);
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      const panelColorMap: Record<string, string> = {
        dark: '#14161A',
        black: '#050505',
        red: '#1c0a0a',
        light: '#e4e4e7',
        mono: '#f4f4f5',
        navy: '#0d1222',
        peper: '#EBE4D5',
        paper: '#EBE4D5'
      };
      const computedPanel = getComputedStyle(document.documentElement).getPropertyValue('--bg-panel').trim();
      const finalColor = computedPanel || panelColorMap[theme] || '#14161A';
      metaThemeColor.setAttribute('content', finalColor);
    }
  }, [theme]);

  const [selectedMasterIdByMode, setSelectedMasterIdByMode] = useState<Record<WorkspaceMode, string | null>>(() => ({
    character: safeStorage.getItem(SELECTED_MASTER_KEYS.character),
    object_space: safeStorage.getItem(SELECTED_MASTER_KEYS.object_space),
  }));
  const [selectedNegativeIdByMode, setSelectedNegativeIdByMode] = useState<Record<WorkspaceMode, string | null>>(() => ({
    character: safeStorage.getItem(SELECTED_NEGATIVE_KEYS.character),
    object_space: safeStorage.getItem(SELECTED_NEGATIVE_KEYS.object_space),
  }));
  const [selectedMemoIdByMode, setSelectedMemoIdByMode] = useState<Record<WorkspaceMode, string | null>>({
    character: null,
    object_space: null,
  });
  const [activePartIdByMode, setActivePartIdByMode] = useState<Record<WorkspaceMode, string | null>>({
    character: null,
    object_space: null,
  });

  const selectedMasterId = selectedMasterIdByMode[workspaceMode];
  const setSelectedMasterId = useCallback((id: string | null) => {
    setSelectedMasterIdByMode(prev => ({ ...prev, [workspaceMode]: id }));
  }, [workspaceMode]);

  const selectedNegativeId = selectedNegativeIdByMode[workspaceMode];
  const setSelectedNegativeId = useCallback((id: string | null) => {
    setSelectedNegativeIdByMode(prev => ({ ...prev, [workspaceMode]: id }));
  }, [workspaceMode]);

  const selectedMemoId = selectedMemoIdByMode[workspaceMode];
  const setSelectedMemoId = useCallback((id: string | null) => {
    setSelectedMemoIdByMode(prev => ({ ...prev, [workspaceMode]: id }));
  }, [workspaceMode]);

  const activePartId = activePartIdByMode[workspaceMode];
  const setActivePartId = useCallback((id: string | null) => {
    setActivePartIdByMode(prev => ({ ...prev, [workspaceMode]: id }));
  }, [workspaceMode]);

  const [tabsByMode, setTabsByMode] = useState<Record<WorkspaceMode, EditorTab[]>>(() => ({
    character: normalizeLoadedTabs(safeParseStorageJson(safeStorage.getItem(TABS_STORAGE_KEYS.character)), 'character'),
    object_space: normalizeLoadedTabs(safeParseStorageJson(safeStorage.getItem(TABS_STORAGE_KEYS.object_space)), 'object_space'),
  }));

  const [activeTabIdByMode, setActiveTabIdByMode] = useState<Record<WorkspaceMode, string>>(() => ({
    character: safeStorage.getItem(ACTIVE_TAB_STORAGE_KEYS.character) || 'tab-1',
    object_space: safeStorage.getItem(ACTIVE_TAB_STORAGE_KEYS.object_space) || 'obj-tab-1',
  }));

  const tabs = tabsByMode[workspaceMode];
  const activeTabId = activeTabIdByMode[workspaceMode];

  const setTabs = useCallback((updater: EditorTab[] | ((prev: EditorTab[]) => EditorTab[])) => {
    setTabsByMode(prev => ({
      ...prev,
      [workspaceMode]: typeof updater === 'function' ? updater(prev[workspaceMode]) : updater,
    }));
  }, [workspaceMode]);

  const setActiveTabId = useCallback((id: string) => {
    setActiveTabIdByMode(prev => ({ ...prev, [workspaceMode]: id }));
  }, [workspaceMode]);

  const activeTab = useMemo(() => tabs.find(t => t.id === activeTabId) || tabs[0], [tabs, activeTabId]);
  const editorText = activeTab.pos;
  const negativeEditorText = activeTab.neg;

  useEffect(() => {
    safeStorage.setItem(TABS_STORAGE_KEYS.character, JSON.stringify(tabsByMode.character));
    safeStorage.setItem(TABS_STORAGE_KEYS.object_space, JSON.stringify(tabsByMode.object_space));
  }, [tabsByMode]);

  useEffect(() => {
    safeStorage.setItem(ACTIVE_TAB_STORAGE_KEYS.character, activeTabIdByMode.character);
    safeStorage.setItem(ACTIVE_TAB_STORAGE_KEYS.object_space, activeTabIdByMode.object_space);
  }, [activeTabIdByMode]);

  const setEditorText = useCallback((updater: string | ((prev: string) => string)) => {
    setTabs(prev => prev.map(t => {
      if (t.id === activeTabId) {
        const newVal = typeof updater === 'function' ? updater(t.pos) : updater;
        return { ...t, pos: newVal };
      }
      return t;
    }));
  }, [activeTabId, setTabs]);

  const setNegativeEditorText = useCallback((updater: string | ((prev: string) => string)) => {
    setTabs(prev => prev.map(t => {
      if (t.id === activeTabId) {
        const newVal = typeof updater === 'function' ? updater(t.neg) : updater;
        return { ...t, neg: newVal };
      }
      return t;
    }));
  }, [activeTabId, setTabs]);
  const [activeEditor, setActiveEditor] = useState<'positive' | 'negative' | 'find' | 'replace'>(() => {
    return (safeStorage.getItem('ui_active_editor') as any) || 'positive';
  });
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [findCursorPos, setFindCursorPos] = useState<number | null>(null);
  const [replaceCursorPos, setReplaceCursorPos] = useState<number | null>(null);
  const [findSelectionEnd, setFindSelectionEnd] = useState<number | null>(null);
  const [replaceSelectionEnd, setReplaceSelectionEnd] = useState<number | null>(null);

  useEffect(() => {
    if (selectedMasterIdByMode.character) safeStorage.setItem(SELECTED_MASTER_KEYS.character, selectedMasterIdByMode.character);
    else safeStorage.removeItem(SELECTED_MASTER_KEYS.character);
    if (selectedMasterIdByMode.object_space) safeStorage.setItem(SELECTED_MASTER_KEYS.object_space, selectedMasterIdByMode.object_space);
    else safeStorage.removeItem(SELECTED_MASTER_KEYS.object_space);
  }, [selectedMasterIdByMode]);

  useEffect(() => {
    if (selectedNegativeIdByMode.character) safeStorage.setItem(SELECTED_NEGATIVE_KEYS.character, selectedNegativeIdByMode.character);
    else safeStorage.removeItem(SELECTED_NEGATIVE_KEYS.character);
    if (selectedNegativeIdByMode.object_space) safeStorage.setItem(SELECTED_NEGATIVE_KEYS.object_space, selectedNegativeIdByMode.object_space);
    else safeStorage.removeItem(SELECTED_NEGATIVE_KEYS.object_space);
  }, [selectedNegativeIdByMode]);

  

  useEffect(() => {
    safeStorage.setItem('ui_active_editor', activeEditor);
  }, [activeEditor]);
  const [positiveCursorPos, setPositiveCursorPos] = useState<number | null>(null);
  const [positiveSelectionEnd, setPositiveSelectionEnd] = useState<number | null>(null);
  const [negativeCursorPos, setNegativeCursorPos] = useState<number | null>(null);
  const [negativeSelectionEnd, setNegativeSelectionEnd] = useState<number | null>(null);

  // History State for Undo/Redo
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const historyRef = useRef<Record<string, {pos: string, neg: string}[]>>({});
  const indexRef = useRef<Record<string, number>>({});

  const getHistory = useCallback((tabId: string) => {
    if (!historyRef.current[tabId]) {
      const tab = tabs.find(t => t.id === tabId) || tabs[0];
      historyRef.current[tabId] = [{pos: tab?.pos || '', neg: tab?.neg || ''}];
      indexRef.current[tabId] = 0;
    }
    return {
      history: historyRef.current[tabId],
      index: indexRef.current[tabId]
    };
  }, [tabs]);

  const updateUndoState = useCallback(() => {
    const { index, history } = getHistory(activeTabId);
    setCanUndo(index > 0);
    setCanRedo(index < history.length - 1);
  }, [activeTabId, getHistory]);

  const saveHistoryState = useCallback((pos: string, neg: string) => {
    const { history, index } = getHistory(activeTabId);
    const current = history[index];
    
    if (current && current.pos === pos && current.neg === neg) {
      return;
    }
    
    const newHistory = history.slice(0, index + 1);
    newHistory.push({pos, neg});
    if (newHistory.length > 50) {
      newHistory.shift();
    }
    indexRef.current[activeTabId] = newHistory.length - 1;
    historyRef.current[activeTabId] = newHistory;
    updateUndoState();
  }, [activeTabId, getHistory, updateUndoState]);

  const undo = useCallback(() => {
    const { index, history } = getHistory(activeTabId);
    if (index > 0) {
      const newIdx = index - 1;
      indexRef.current[activeTabId] = newIdx;
      const state = history[newIdx];
      
      setTabs(prev => prev.map(t => {
        if (t.id === activeTabId) return { ...t, pos: state.pos, neg: state.neg };
        return t;
      }));
      updateUndoState();
    }
  }, [activeTabId, getHistory, setTabs, updateUndoState]);

  const redo = useCallback(() => {
    const { index, history } = getHistory(activeTabId);
    if (index < history.length - 1) {
      const newIdx = index + 1;
      indexRef.current[activeTabId] = newIdx;
      const state = history[newIdx];
      
      setTabs(prev => prev.map(t => {
        if (t.id === activeTabId) return { ...t, pos: state.pos, neg: state.neg };
        return t;
      }));
      updateUndoState();
    }
  }, [activeTabId, getHistory, setTabs, updateUndoState]);
  
  // Tab Management
  const handleTabAdd = useCallback(() => {
    const newId = `tab-${Date.now()}`;
    setTabs(prev => {
      const newTabs = [...prev, { id: newId, name: '', pos: '', neg: '' }];
      let normalCount = 0;
      return newTabs.map((t) => {
        if (t.isMemo) return t;
        normalCount++;
        return { ...t, name: `TAB ${String(normalCount).padStart(2, '0')}` };
      });
    });
    setActiveTabId(newId);
  }, [setTabs, setActiveTabId]);

  const handleTabChange = useCallback((id: string) => {
    setActiveTabId(id);
  }, [setActiveTabId]);

  const handleTabClose = useCallback((id: string) => {
    setTabs(prev => {
      if (prev.length <= 1) {
        const newId = `tab-${Date.now()}`;
        delete historyRef.current[prev[0]?.id || ''];
        delete indexRef.current[prev[0]?.id || ''];
        setActiveTabId(newId);
        return [{ id: newId, name: 'TAB 01', pos: '', neg: '' }];
      }
      const closedIndex = prev.findIndex(t => t.id === id);
      const newTabs = prev.filter(t => t.id !== id);
      if (activeTabId === id && newTabs.length > 0) {
        const nextIndex = Math.min(Math.max(0, closedIndex), newTabs.length - 1);
        setActiveTabId(newTabs[nextIndex].id);
      }
      delete historyRef.current[id];
      delete indexRef.current[id];
      let normalCount = 0;
      return newTabs.map((t) => {
        if (t.isMemo) return t;
        normalCount++;
        return { ...t, name: `TAB ${String(normalCount).padStart(2, '0')}` };
      });
    });
  }, [activeTabId, setTabs, setActiveTabId]);

  const handleTabsClear = useCallback(() => {
    setActivePartId(null);
    const newId = `tab-${Date.now()}`;
    setTabs([{ id: newId, name: 'TAB 01', pos: '', neg: '' }]);
    setActiveTabId(newId);
    historyRef.current = {};
    indexRef.current = {};
    updateUndoState();
  }, [setActivePartId, setTabs, setActiveTabId, updateUndoState]);

  const handleTabsDeleteBulk = useCallback((idsToDelete: string[]) => {
    if (!idsToDelete || idsToDelete.length === 0) return;
    const deleteSet = new Set(idsToDelete);
    setTabs(prev => {
      const remaining = prev.filter(t => !deleteSet.has(t.id));
      idsToDelete.forEach(id => {
        delete historyRef.current[id];
        delete indexRef.current[id];
      });
      if (remaining.length === 0) {
        setActivePartId(null);
        const newId = `tab-${Date.now()}`;
        setActiveTabId(newId);
        return [{ id: newId, name: 'TAB 01', pos: '', neg: '' }];
      }
      if (deleteSet.has(activeTabId)) {
        const firstDeletedIndex = prev.findIndex(t => deleteSet.has(t.id));
        const nextIndex = Math.min(Math.max(0, firstDeletedIndex), remaining.length - 1);
        setActiveTabId(remaining[nextIndex].id);
      }
      let normalCount = 0;
      return remaining.map((t) => {
        if (t.isMemo) return t;
        normalCount++;
        return { ...t, name: `TAB ${String(normalCount).padStart(2, '0')}` };
      });
    });
  }, [activeTabId, setActivePartId, setTabs, setActiveTabId]);

  const handleTabReorder = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    setTabs(prev => {
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return prev;
      const updated = [...prev];
      const [moved] = updated.splice(fromIndex, 1);
      updated.splice(toIndex, 0, moved);
      let normalCount = 0;
      return updated.map(t => {
        if (t.isMemo) return t;
        normalCount++;
        return { ...t, name: `TAB ${String(normalCount).padStart(2, '0')}` };
      });
    });
  }, [setTabs]);

  useEffect(() => {
    const timer = setTimeout(() => {
      saveHistoryState(editorText, negativeEditorText);
    }, 1000);
    return () => clearTimeout(timer);
  }, [editorText, negativeEditorText, saveHistoryState]);

  const selectedPartIds = useMemo(() => {
    const ids = new Set<string>();
    data.parts.forEach(p => {
      if (editorText.includes(p.content) || negativeEditorText.includes(p.content)) {
        ids.add(p.id);
      }
    });
    return ids;
  }, [data.parts, editorText, negativeEditorText]);

  const [sidebarPosition, setSidebarPosition] = useState<'left' | 'right'>(() => {
    return (safeStorage.getItem('sidebar_position') as 'left' | 'right') || 'left';
  });
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    return Math.max(340, Number(safeStorage.getItem('sidebar_width')) || 420);
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    return safeStorage.getItem('ui_is_sidebar_open') !== 'false';
  });
  const [sidebarTab, setSidebarTab] = useState<'parts' | 'master' | 'memo'>(() => {
    return (safeStorage.getItem('ui_sidebar_tab') as 'parts' | 'master' | 'memo') || 'parts';
  });
  const [isDataManagementOpen, setIsDataManagementOpen] = useState(() => {
    return safeStorage.getItem('ui_is_data_management_open') === 'true';
  });
  const [confirmDeleteScope, setConfirmDeleteScope] = useState<'parts' | 'masters' | 'negatives' | 'memos' | null>(null);
  const [confirmResetMode, setConfirmResetMode] = useState<WorkspaceMode | null>(null);

  useEffect(() => {
    safeStorage.setItem('sidebar_position', sidebarPosition);
  }, [sidebarPosition]);

  useEffect(() => {
    safeStorage.setItem('sidebar_width', String(sidebarWidth));
  }, [sidebarWidth]);

  useEffect(() => {
    safeStorage.setItem('ui_is_sidebar_open', String(isSidebarOpen));
  }, [isSidebarOpen]);

  useEffect(() => {
    safeStorage.setItem('ui_sidebar_tab', sidebarTab);
  }, [sidebarTab]);

  useEffect(() => {
    safeStorage.setItem('ui_is_data_management_open', String(isDataManagementOpen));
  }, [isDataManagementOpen]);

  const [exportDirectoryName, setExportDirectoryName] = useState<string>('');
  const [iframeWarning, setIframeWarning] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [comparisonImportState, setComparisonImportState] = useState<{
    isOpen: boolean;
    type: 'master' | 'negative' | 'memo';
    incoming: MasterPrompt[];
    existing: MasterPrompt[];
  } | null>(null);
  const [partComparisonImportState, setPartComparisonImportState] = useState<{
    isOpen: boolean;
    incomingParts: VariationPart[];
    incomingCustomCategories: { name: string; section: 1 | 2 | 3 | 4 | 5 }[];
    existingParts: VariationPart[];
    importedMixerData?: {
      presets?: any;
      combos?: any;
      categories?: any;
    };
  } | null>(null);
  const [pendingOverallImport, setPendingOverallImport] = useState<{
    parsed: any;
    filename?: string;
    targetMode?: WorkspaceMode;
    summary: OverallImportSummary;
  } | null>(null);
  const [importErrorMessage, setImportErrorMessage] = useState<string | null>(null);
  useEffect(() => {
    getFileHandle('export_directory').then(async handle => {
      if (handle && handle.name) {
        setExportDirectoryName(handle.name);
      }
    });
  }, []);

  
  const loadLatestFileFromDir = async (dirHandle: any) => {
    try {
      const jsonFiles: File[] = [];
      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) {
          const file = await entry.getFile();
          jsonFiles.push(file);
        }
      }
      jsonFiles.sort((a, b) => b.lastModified - a.lastModified);

      if (jsonFiles.length === 0) {
        setSaveSuccessMessage('No JSON files found in directory');
        setTimeout(() => setSaveSuccessMessage(null), 3000);
        return;
      }

      let skippedExternalCount = 0;
      for (const file of jsonFiles) {
        if (isExternalToolFilename(file.name, lang)) {
          skippedExternalCount++;
          continue;
        }
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          if (detectExternalToolImport(parsed, file.name, lang)) {
            skippedExternalCount++;
            continue;
          }
          prepareOverallImport(parsed, file.name);
          return;
        } catch (err) {
          // Skip unreadable or invalid JSON file and check next candidate
        }
      }

      if (skippedExternalCount > 0) {
        setImportErrorMessage(
          lang === 'en'
            ? 'No Prompt Mixer backup was found in this folder (files from Link Manager or other tools were automatically skipped).'
            : 'このフォルダ内に有効な Prompt Mixer のバックアップが見つかりませんでした（リンクマネージャー等の別ツール用JSONファイルは自動で除外しました）。'
        );
      } else {
        setSaveSuccessMessage('No JSON files found in directory');
        setTimeout(() => setSaveSuccessMessage(null), 3000);
      }
    } catch (e) {
      console.error("Failed to load latest file", e);
    }
  };

  const handleResumeFromDir = async () => {
    if ('showDirectoryPicker' in window && window.self === window.top) {
      try {
        let dirHandle = await getFileHandle('export_directory');
        if (dirHandle) {
          const permission = await dirHandle.queryPermission({ mode: 'read' });
          if (permission !== 'granted') {
            const req = await dirHandle.requestPermission({ mode: 'read' });
            if (req !== 'granted') return;
          }
          await loadLatestFileFromDir(dirHandle);
        }
      } catch (err) {
        console.error('Resume API Error:', err);
      }
    }
  };

  const handleChangeExportDir = async () => {
    if ('showDirectoryPicker' in window && window.self === window.top) {
      try {
        const handle = await (window as any).showDirectoryPicker({
          id: 'prompt_mixer_export_dir',
          mode: 'readwrite'
        });
        if (handle) {
          await setFileHandle('export_directory', handle);
          setExportDirectoryName(handle.name);
          await loadLatestFileFromDir(handle);
        }
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.error('Directory Picker API Error:', err);
        }
      }
    } else {
      setIframeWarning(true);
    }
  };

  const handleClearExportDir = async () => {
    await clearFileHandle('export_directory');
    setExportDirectoryName('');
  };


  const startSidebarResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const newWidth = sidebarPosition === 'left' 
        ? startWidth + delta 
        : startWidth - delta;
      setSidebarWidth(Math.max(340, Math.min(850, newWidth)));
    };
    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [sidebarWidth, sidebarPosition]);

  useEffect(() => {
    safeStorage.setItem(STORAGE_KEYS.character, JSON.stringify(workspaces.character));
    safeStorage.setItem(STORAGE_KEYS.object_space, JSON.stringify(workspaces.object_space));
  }, [workspaces]);

  useEffect(() => {
    updateUndoState();
  }, [activeTabId, workspaceMode, updateUndoState]);

  const cleanString = (text: string) => {
    if (!autoOptimize || activeTab?.isMemo) return text;
    return text
      .split('\n')
      .map(line => {
        let cleanedLine = line
          .replace(/[\u3000]/g, ' ')
          .replace(/[ \t]+/g, ' ')
          .replace(/[ \t]+,/g, ',')
          .replace(/,+/g, ',')
          .replace(/,[ \t]*,/g, ',')
          .replace(/,([^\s])/g, ', $1')
          .trim();
        if (cleanedLine.length > 0) {
          const isDividerLine = /^[─━═\-・·~～]{3,}$/.test(cleanedLine);
          if (!isDividerLine && !/[。！？：…・、,」』】）]$/.test(cleanedLine)) {
            cleanedLine = cleanedLine.replace(/[\s,]*$/, ',');
          }
        }
        return cleanedLine;
      })
      .join('\n')
      .replace(/^[ \t,]+/g, '')
      .replace(/[ \t]+$/g, '');
  };

  const otherModeLabel = otherMode === 'character' ? t('workspace_character', lang) : t('workspace_object_space', lang);

  const handleImportLegacyMixerToParts = useCallback((newParts: VariationPart[], newCategories: { name: string, section: number }[]) => {
    let added = 0;
    let skipped = 0;
    const charParts = workspaces.character.parts;
    const existingPartsSet = new Set(
      charParts.map(p => `${p.section}-${p.category}-${p.name}-${p.content}`)
    );

    const uniqueNewParts = newParts.filter(p => {
      const key = `${p.section}-${p.category}-${p.name}-${p.content}`;
      if (existingPartsSet.has(key)) {
        skipped++;
        return false;
      }
      existingPartsSet.add(key);
      added++;
      return true;
    });

    setWorkspaces(prev => {
      const charData = prev.character;
      const existingCats = new Set((charData.customCategories || []).map(c => `${c.section}-${c.name}`));
      charData.parts.forEach(p => existingCats.add(`${p.section}-${p.category}`));

      const additionalCatsUnique: { name: string, section: 1 | 2 | 3 | 4 | 5 }[] = [];
      for (const cat of newCategories) {
        if (!existingCats.has(`${cat.section}-${cat.name}`)) {
          existingCats.add(`${cat.section}-${cat.name}`);
          additionalCatsUnique.push({ name: cat.name, section: cat.section as 1 | 2 | 3 | 4 | 5 });
        }
      }

      if (uniqueNewParts.length === 0 && additionalCatsUnique.length === 0) return prev;

      return {
        ...prev,
        character: {
          ...charData,
          parts: [...uniqueNewParts, ...charData.parts],
          customCategories: [...(charData.customCategories || []), ...additionalCatsUnique],
        }
      };
    });

    showToast(
      lang === 'en'
        ? `Imported ${added} legacy mixer items to Parts (${skipped} skipped)`
        : `旧ミキサーから ${added}件をパーツへ取り込みました（重複スキップ: ${skipped}件）`
    );
  }, [workspaces.character.parts, showToast, lang]);

  const handleMovePartsToOtherMode = useCallback((partIds: string[], targetSection: number) => {
    if (!partIds || partIds.length === 0) return;
    const idSet = new Set(partIds);
    const movedParts = workspaces[workspaceMode].parts.filter(p => idSet.has(p.id));
    if (movedParts.length === 0) return;

    const targetSec = ([1, 2, 3, 4].includes(targetSection) ? targetSection : 5) as 1 | 2 | 3 | 4 | 5;

    setWorkspaces(prev => {
      const sourceData = prev[workspaceMode];
      const destData = prev[otherMode];

      const remainingParts = sourceData.parts.filter(p => !idSet.has(p.id));
      const reassignedParts = movedParts.map(p => ({ ...p, section: targetSec }));

      const destCats = [...(destData.customCategories || [])];
      const existingDestKeys = new Set([
        ...destCats.map(c => `${c.section}:::${c.name}`),
        ...destData.parts.map(p => `${[1, 2, 3, 4].includes(p.section) ? p.section : 5}:::${p.category}`),
      ]);
      reassignedParts.forEach(p => {
        const key = `${targetSec}:::${p.category}`;
        if (!existingDestKeys.has(key)) {
          existingDestKeys.add(key);
          destCats.push({ name: p.category, section: targetSec });
        }
      });

      return {
        ...prev,
        [workspaceMode]: { ...sourceData, parts: remainingParts },
        [otherMode]: {
          ...destData,
          parts: [...reassignedParts, ...destData.parts],
          customCategories: destCats,
        },
      };
    });

    if (activePartId && idSet.has(activePartId)) {
      setActivePartId(null);
    }

    showToast(
      lang === 'en'
        ? `Moved ${movedParts.length} parts to ${otherModeLabel}`
        : `${movedParts.length}件のパーツを「${otherModeLabel}」へ移動しました`
    );
  }, [workspaces, workspaceMode, otherMode, otherModeLabel, activePartId, setActivePartId, showToast, lang]);

  const handleMoveCategoriesToOtherMode = useCallback((items: { section: number; name: string }[]) => {
    if (!items || items.length === 0) return;
    const getEffSec = (s: number) => ([1, 2, 3, 4].includes(s) ? s : 5);
    const keySet = new Set(items.map(i => `${getEffSec(i.section)}:::${i.name}`));

    const sourceDataSnapshot = workspaces[workspaceMode];
    const movedParts = sourceDataSnapshot.parts.filter(p => keySet.has(`${getEffSec(p.section)}:::${p.category}`));

    setWorkspaces(prev => {
      const sourceData = prev[workspaceMode];
      const destData = prev[otherMode];

      const remainingParts = sourceData.parts.filter(p => !keySet.has(`${getEffSec(p.section)}:::${p.category}`));
      const remainingCats = (sourceData.customCategories || []).filter(c => !keySet.has(`${getEffSec(c.section)}:::${c.name}`));

      const destCats = [...(destData.customCategories || [])];
      const existingDestKeys = new Set([
        ...destCats.map(c => `${getEffSec(c.section)}:::${c.name}`),
        ...destData.parts.map(p => `${getEffSec(p.section)}:::${p.category}`),
      ]);
      items.forEach(item => {
        const effSec = getEffSec(item.section) as 1 | 2 | 3 | 4 | 5;
        const key = `${effSec}:::${item.name}`;
        if (!existingDestKeys.has(key)) {
          existingDestKeys.add(key);
          destCats.push({ name: item.name, section: effSec });
        }
      });

      const normalizedMovedParts = movedParts.map(p => ({
        ...p,
        section: getEffSec(p.section) as 1 | 2 | 3 | 4 | 5,
      }));

      return {
        ...prev,
        [workspaceMode]: {
          ...sourceData,
          parts: remainingParts,
          customCategories: remainingCats,
        },
        [otherMode]: {
          ...destData,
          parts: [...normalizedMovedParts, ...destData.parts],
          customCategories: destCats,
        },
      };
    });

    if (activePartId && movedParts.some(p => p.id === activePartId)) {
      setActivePartId(null);
    }

    showToast(
      lang === 'en'
        ? `Moved ${items.length} categories (${movedParts.length} parts) to ${otherModeLabel}`
        : `${items.length}件のカテゴリー（パーツ ${movedParts.length}件）を「${otherModeLabel}」へ移動しました`
    );
  }, [workspaces, workspaceMode, otherMode, otherModeLabel, activePartId, setActivePartId, showToast, lang]);

  const handleMoveMasterOrNegativeToOtherMode = useCallback((ids: string[], type: 'master' | 'negative') => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    const key = type === 'master' ? 'masters' : 'negatives';
    const sourceList = workspaces[workspaceMode][key] || [];
    const movedItems = sourceList.filter(item => idSet.has(item.id));
    if (movedItems.length === 0) return;

    setWorkspaces(prev => {
      const sourceData = prev[workspaceMode];
      const destData = prev[otherMode];
      return {
        ...prev,
        [workspaceMode]: {
          ...sourceData,
          [key]: (sourceData[key] || []).filter(item => !idSet.has(item.id)),
        },
        [otherMode]: {
          ...destData,
          [key]: [...movedItems, ...(destData[key] || [])],
        },
      };
    });

    if (type === 'master' && selectedMasterId && idSet.has(selectedMasterId)) {
      setSelectedMasterId(null);
    }
    if (type === 'negative' && selectedNegativeId && idSet.has(selectedNegativeId)) {
      setSelectedNegativeId(null);
    }

    showToast(
      lang === 'en'
        ? `Moved ${movedItems.length} items to ${otherModeLabel}`
        : `${movedItems.length}件のデータを「${otherModeLabel}」へ移動しました`
    );
  }, [workspaces, workspaceMode, otherMode, otherModeLabel, selectedMasterId, selectedNegativeId, setSelectedMasterId, setSelectedNegativeId, showToast, lang]);

  const handleMoveMemosToOtherMode = useCallback((ids: string[]) => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    const movedMemos = (workspaces[workspaceMode].memos || []).filter(m => idSet.has(m.id));
    if (movedMemos.length === 0) return;

    setWorkspaces(prev => {
      const sourceData = prev[workspaceMode];
      const destData = prev[otherMode];
      return {
        ...prev,
        [workspaceMode]: {
          ...sourceData,
          memos: (sourceData.memos || []).filter(m => !idSet.has(m.id)),
        },
        [otherMode]: {
          ...destData,
          memos: [...movedMemos, ...(destData.memos || [])],
        },
      };
    });

    if (selectedMemoId && idSet.has(selectedMemoId)) {
      setSelectedMemoId(null);
    }

    showToast(
      lang === 'en'
        ? `Moved ${movedMemos.length} memos to ${otherModeLabel}`
        : `${movedMemos.length}件のメモを「${otherModeLabel}」へ移動しました`
    );
  }, [workspaces, workspaceMode, otherMode, otherModeLabel, selectedMemoId, setSelectedMemoId, showToast, lang]);

  const handleMixAttributes = useCallback((posStr: string, negStr: string, targetToReplace?: string) => {
    const escapeRegExp = (string: string) => {
      return string.replace(/[.*+?^\$\{\}()|[\]\\]/g, '\\$&');
    };

    setEditorText(prev => {
      let result = prev || '';
      let replaced = false;
      
      if (targetToReplace) {
        const targetRegex = new RegExp(escapeRegExp(targetToReplace), 'gi');
        const originalResult = result;
        result = result.replace(targetRegex, posStr);
        if (result !== originalResult) {
          replaced = true;
        }
      } 
      
      if (!replaced && posStr) {
        const actualPos = positiveCursorPos === null ? result.length : positiveCursorPos;
        const endPos = positiveSelectionEnd === null ? actualPos : positiveSelectionEnd;
        const start = Math.min(actualPos, endPos);
        const end = Math.max(actualPos, endPos);
        
        if (start !== end) {
          // If there is a selection, replace the selection
          const before = result.slice(0, start);
          const after = result.slice(end);
          const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
          const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
          const insertedStr = prefix + posStr + suffix;
          const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
          setPositiveCursorPos(finalPos);
          setPositiveSelectionEnd(finalPos);
          result = before + insertedStr + after;
        } else {
          // Otherwise, insert at cursor position
          const before = result.slice(0, start);
          const after = result.slice(start);
          const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
          const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
          const insertedStr = prefix + posStr + suffix;
          const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
          setPositiveCursorPos(finalPos);
          setPositiveSelectionEnd(finalPos);
          result = before + insertedStr + after;
        }
      }
      
      result = result.replace(/,\s*,/g, ',');
      result = result.replace(/^[ \t,]+/, '');
      return result.replace(/[ \t]+$/, '');
    });

    setNegativeEditorText(prev => {
      let result = prev || '';
      let replaced = false;
      
      if (targetToReplace) {
        const targetRegex = new RegExp(escapeRegExp(targetToReplace), 'gi');
        if (result.match(targetRegex)) {
            result = result.replace(targetRegex, negStr);
            replaced = true;
        }
      }
      
      if (!replaced && negStr) {
        const actualPos = negativeCursorPos === null ? result.length : negativeCursorPos;
        const endPos = negativeSelectionEnd === null ? actualPos : negativeSelectionEnd;
        const start = Math.min(actualPos, endPos);
        const end = Math.max(actualPos, endPos);

        if (start !== end) {
          const before = result.slice(0, start);
          const after = result.slice(end);
          const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
          const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
          const insertedStr = prefix + negStr + suffix;
          const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
          setNegativeCursorPos(finalPos);
          setNegativeSelectionEnd(finalPos);
          result = before + insertedStr + after;
        } else {
          const before = result.slice(0, start);
          const after = result.slice(start);
          const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
          const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
          const insertedStr = prefix + negStr + suffix;
          const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
          setNegativeCursorPos(finalPos);
          setNegativeSelectionEnd(finalPos);
          result = before + insertedStr + after;
        }
      }
      
      result = result.replace(/,\s*,/g, ',');
      result = result.replace(/^[ \t,]+/, '');
      return result.replace(/[ \t]+$/, '');
    });
  }, [autoOptimize, positiveCursorPos, positiveSelectionEnd, negativeCursorPos, negativeSelectionEnd, setEditorText, setNegativeEditorText]);

  const handleInsertText = useCallback((text: string, forceNegative?: boolean) => {
    if (activeEditor === 'find') {
      setFindText(prev => {
        const safePrev = prev || '';
        const actualPos = findCursorPos === null ? safePrev.length : findCursorPos;
        const endPos = findSelectionEnd === null ? actualPos : findSelectionEnd;
        const start = Math.min(actualPos, endPos);
        const end = Math.max(actualPos, endPos);
        const before = safePrev.slice(0, start);
        const after = safePrev.slice(end);
        const insertedStr = text;
        const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
        setFindCursorPos(finalPos);
        setFindSelectionEnd(finalPos);
        return before + insertedStr + after;
      });
      return;
    }

    if (activeEditor === 'replace') {
      setReplaceText(prev => {
        const safePrev = prev || '';
        const actualPos = replaceCursorPos === null ? safePrev.length : replaceCursorPos;
        const endPos = replaceSelectionEnd === null ? actualPos : replaceSelectionEnd;
        const start = Math.min(actualPos, endPos);
        const end = Math.max(actualPos, endPos);
        const before = safePrev.slice(0, start);
        const after = safePrev.slice(end);
        const insertedStr = text;
        const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
        setReplaceCursorPos(finalPos);
        setReplaceSelectionEnd(finalPos);
        return before + insertedStr + after;
      });
      return;
    }

    const isNegative = forceNegative !== undefined ? forceNegative : activeEditor === 'negative';
    
    if (isNegative) {
      setNegativeEditorText(prev => {
        const safePrev = prev || '';
        const actualPos = negativeCursorPos === null ? safePrev.length : negativeCursorPos;
        const endPos = negativeSelectionEnd === null ? actualPos : negativeSelectionEnd;
        const start = Math.min(actualPos, endPos);
        const end = Math.max(actualPos, endPos);
        const before = safePrev.slice(0, start);
        const after = safePrev.slice(end);
        const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
        const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
        const insertedStr = prefix + text + suffix;
        const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
        setNegativeCursorPos(finalPos);
        setNegativeSelectionEnd(finalPos);
        return cleaned;
      });
    } else {
      setEditorText(prev => {
        const safePrev = prev || '';
        const actualPos = positiveCursorPos === null ? safePrev.length : positiveCursorPos;
        const endPos = positiveSelectionEnd === null ? actualPos : positiveSelectionEnd;
        const start = Math.min(actualPos, endPos);
        const end = Math.max(actualPos, endPos);
        const before = safePrev.slice(0, start);
        const after = safePrev.slice(end);
        const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
        const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
        const insertedStr = prefix + text + suffix;
        const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
        setPositiveCursorPos(finalPos);
        setPositiveSelectionEnd(finalPos);
        return cleaned;
      });
    }
  }, [autoOptimize, positiveCursorPos, positiveSelectionEnd, negativeCursorPos, negativeSelectionEnd, findCursorPos, findSelectionEnd, replaceCursorPos, replaceSelectionEnd, activeEditor, setEditorText, setNegativeEditorText, setFindText, setReplaceText]);

  const handleTogglePart = (id: string) => {
    setActivePartId(id);
    const part = data.parts.find(p => p.id === id);
    if (!part) return;
    
    handleInsertText(part.content, part.isNegative);
  };

  
  const handleTogglePartNegative = (id: string) => {
    setData((prev) => ({
      ...prev,
      parts: prev.parts.map((p) =>
        p.id === id ? { ...p, isNegative: !p.isNegative } : p
      ),
    }));
  };

  const handleTogglePin = (id: string) => {
    setData((prev) => ({
      ...prev,
      parts: prev.parts.map((p) =>
        p.id === id ? { ...p, isPinned: !p.isPinned } : p
      ),
    }));
  };

  const handleUpdateMaster = (id: string, updates: Partial<MasterPrompt>) => {
    setData(prev => ({ ...prev, masters: prev.masters.map(m => m.id === id ? { ...m, ...updates } : m) }));
  };

  const handleDeleteMaster = (id: string) => {
    setData(prev => ({ ...prev, masters: prev.masters.filter(m => m.id !== id) }));
    if (selectedMasterId === id) setSelectedMasterId(null);
  };

  const handleDeleteBulkMaster = (ids: string[]) => {
    setData(prev => ({ ...prev, masters: prev.masters.filter(m => !ids.includes(m.id)) }));
    if (selectedMasterId && ids.includes(selectedMasterId)) setSelectedMasterId(null);
  };

    const handleDuplicateMaster = (id: string) => {
    setData(prev => {
      const original = prev.masters.find(m => m.id === id);
      if (!original) return prev;
      const copy = { ...original, id: `m_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name: `${original.name} コピー` };
      return { ...prev, masters: [copy, ...prev.masters] };
    });
  };

  const handleDuplicateNegative = (id: string) => {
    setData(prev => {
      const original = (prev.negatives || []).find(m => m.id === id);
      if (!original) return prev;
      const copy = { ...original, id: `m_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name: `${original.name} コピー` };
      return { ...prev, negatives: [copy, ...(prev.negatives || [])] };
    });
  };

  const handleDuplicatePart = (id: string) => {
    setData(prev => {
      const original = prev.parts.find(p => p.id === id);
      if (!original) return prev;
      const copy = { ...original, id: `p_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name: `${original.name} コピー` };
      return { ...prev, parts: [copy, ...prev.parts] };
    });
  };

  const handleAddMaster = (name: string = 'NEW_MASTER', content: string = '', negativeContent?: string) => {
    const newMaster: MasterPrompt = { id: `m_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name, content, negativeContent };
    setData(prev => ({ ...prev, masters: [newMaster, ...prev.masters] }));
  };

  const handleUpdateNegative = (id: string, updates: Partial<MasterPrompt>) => {
    setData(prev => ({ ...prev, negatives: (prev.negatives || []).map(m => m.id === id ? { ...m, ...updates } : m) }));
  };

  const handleDeleteNegative = (id: string) => {
    setData(prev => ({ ...prev, negatives: (prev.negatives || []).filter(m => m.id !== id) }));
    if (selectedNegativeId === id) setSelectedNegativeId(null);
    setActivePartId(null);
  };

  const handleDeleteBulkNegative = (ids: string[]) => {
    setData(prev => ({ ...prev, negatives: (prev.negatives || []).filter(m => !ids.includes(m.id)) }));
    if (selectedNegativeId && ids.includes(selectedNegativeId)) setSelectedNegativeId(null);
  };

  const handleDeleteAllMaster = () => {
    setData(prev => ({ ...prev, masters: [] }));
    setSelectedMasterId(null);
  };

  const handleDeleteAllNegative = () => {
    setData(prev => ({ ...prev, negatives: [] }));
    setSelectedNegativeId(null);
  };

  const handleAddNegative = (name: string = 'NEW_NEGATIVE', content: string = '') => {
    const newNegative: MasterPrompt = { id: `n_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name, content };
    setData(prev => ({ ...prev, negatives: [newNegative, ...(prev.negatives || [])] }));
  };

  const [sectionOrderByMode, setSectionOrderByMode] = useState<Record<WorkspaceMode, number[]>>(() => ({
    character: loadSectionOrderForMode('character'),
    object_space: loadSectionOrderForMode('object_space'),
  }));

  useEffect(() => {
    safeStorage.setItem(SECTION_ORDER_STORAGE_KEYS.character, JSON.stringify(sectionOrderByMode.character));
    safeStorage.setItem(SECTION_ORDER_STORAGE_KEYS.object_space, JSON.stringify(sectionOrderByMode.object_space));
  }, [sectionOrderByMode]);

  const sectionOrder = sectionOrderByMode[workspaceMode];
  const handleChangeSectionOrder = useCallback((nextOrder: number[]) => {
    setSectionOrderByMode(prev => ({ ...prev, [workspaceMode]: nextOrder }));
  }, [workspaceMode]);

  const [mixerCombinationsByMode, setMixerCombinationsByMode] = useState<Record<WorkspaceMode, MixerCombination[]>>(() => ({
    character: loadMixerCombinationsForMode('character'),
    object_space: loadMixerCombinationsForMode('object_space'),
  }));

  useEffect(() => {
    safeStorage.setItem(MIXER_COMBOS_STORAGE_KEYS.character, JSON.stringify(mixerCombinationsByMode.character));
    safeStorage.setItem(MIXER_COMBOS_STORAGE_KEYS.object_space, JSON.stringify(mixerCombinationsByMode.object_space));
  }, [mixerCombinationsByMode]);

  const mixerCombinations = mixerCombinationsByMode[workspaceMode];
  const handleUpdateMixerCombinations = useCallback((updater: MixerCombination[] | ((prev: MixerCombination[]) => MixerCombination[])) => {
    setMixerCombinationsByMode(prev => ({
      ...prev,
      [workspaceMode]: typeof updater === 'function' ? updater(prev[workspaceMode]) : updater,
    }));
  }, [workspaceMode]);

  const uniqueCategories = useMemo(() => {
    return getOrderedCategories(data.parts, data.customCategories, sectionOrder);
  }, [data.parts, data.customCategories, sectionOrder]);

  const handleSaveAsMaster = (name: string, content: string, isNegative: boolean, negativeContent?: string, isUpdate?: boolean) => {
    showToast(lang === 'en' ? 'Copied to Master Prompts' : 'マスタープロンプトへコピーしました');
    if (isUpdate) {
      if (isNegative && selectedNegativeId) {
        handleUpdateNegative(selectedNegativeId, { name, content });
      } else if (!isNegative && selectedMasterId) {
        handleUpdateMaster(selectedMasterId, { name, content, negativeContent });
      } else {
        if (isNegative) handleAddNegative(name, content);
        else handleAddMaster(name, content, negativeContent);
      }
    } else {
      if (isNegative) {
        handleAddNegative(name, content);
      } else {
        handleAddMaster(name, content, negativeContent);
      }
    }
  };

  const handleReorderNegatives = (startIndex: number, endIndex: number) => {
    setData(prev => {
      const newNegatives = Array.from(prev.negatives || []);
      const [removed] = newNegatives.splice(startIndex, 1);
      newNegatives.splice(endIndex, 0, removed);
      return { ...prev, negatives: newNegatives };
    });
  };

  const moveItems = (list: any[], ids: string[], direction: 'top' | 'up' | 'down' | 'bottom') => {
    const selectedSet = new Set(ids);
    const selectedItems = list.filter(item => selectedSet.has(item.id));
    const unselectedItems = list.filter(item => !selectedSet.has(item.id));
    
    if (selectedItems.length === 0) return list;

    if (direction === 'top') {
      return [...selectedItems, ...unselectedItems];
    }
    if (direction === 'bottom') {
      return [...unselectedItems, ...selectedItems];
    }
    
    const newList = [...list];
    if (direction === 'up') {
      for (let i = 1; i < newList.length; i++) {
        if (selectedSet.has(newList[i].id) && !selectedSet.has(newList[i-1].id)) {
          const temp = newList[i-1];
          newList[i-1] = newList[i];
          newList[i] = temp;
        }
      }
    } else if (direction === 'down') {
      for (let i = newList.length - 2; i >= 0; i--) {
        if (selectedSet.has(newList[i].id) && !selectedSet.has(newList[i+1].id)) {
          const temp = newList[i+1];
          newList[i+1] = newList[i];
          newList[i] = temp;
        }
      }
    }
    return newList;
  };

  const handleMoveBulkMasters = (ids: string[], direction: 'top' | 'up' | 'down' | 'bottom') => {
    setData(prev => ({
      ...prev,
      masters: moveItems(prev.masters, ids, direction)
    }));
  };

  const handleMoveBulkNegatives = (ids: string[], direction: 'top' | 'up' | 'down' | 'bottom') => {
    setData(prev => ({
      ...prev,
      negatives: moveItems(prev.negatives || [], ids, direction)
    }));
  };

  const handleUpdatePart = (id: string, updates: Partial<VariationPart>) => {
    setData(prev => ({ ...prev, parts: prev.parts.map(p => p.id === id ? { ...p, ...updates } : p) }));
  };

  const handleDeletePart = (id: string) => {
    setData(prev => ({ ...prev, parts: prev.parts.filter(p => p.id !== id) }));
    if (activePartId === id) setActivePartId(null);
    if (selectedPartIds.has(id)) handleTogglePart(id);
  };

  const handleDeleteBulkParts = (ids: string[]) => {
    setData(prev => ({ ...prev, parts: prev.parts.filter(p => !ids.includes(p.id)) }));
    if (activePartId && ids.includes(activePartId)) setActivePartId(null);
  };

  const handleDeleteAllParts = () => {
    setData(prev => ({ ...prev, parts: [] }));
    setActivePartId(null);
  };

  const handleAddCategory = (section: number, name: string) => {
    setData(prev => ({
      ...prev,
      customCategories: [...(prev.customCategories || []), { name, section: section as 1 | 2 | 3 | 4 | 5 }]
    }));
  };

  const handleRenameCategory = (section: number, oldName: string, newName: string) => {
    setData(prev => {
      const newParts = prev.parts.map(p => 
        (p.section === section && p.category === oldName) ? { ...p, category: newName } : p
      );
      let newCustomCategories = prev.customCategories ? [...prev.customCategories] : [];
      const existingIdx = newCustomCategories.findIndex(c => c.section === section && c.name === oldName);
      if (existingIdx !== -1) {
        newCustomCategories[existingIdx] = { ...newCustomCategories[existingIdx], name: newName };
      } else {
        newCustomCategories.push({ name: newName, section: section as 1 | 2 | 3 | 4 | 5 });
      }
      return { ...prev, parts: newParts, customCategories: newCustomCategories };
    });
  };

  const handleDeleteCategory = (section: number, name: string) => {
    const getEffSec = (s: number) => ([1, 2, 3, 4].includes(s) ? s : 5);
    setData(prev => {
      const newParts = prev.parts.filter(p => !(getEffSec(p.section) === section && p.category === name));
      const newCustomCategories = (prev.customCategories || []).filter(c => !(getEffSec(c.section) === section && c.name === name));
      return { ...prev, parts: newParts, customCategories: newCustomCategories };
    });
  };

  const handleDeleteCategoriesBulk = (categoriesToDelete: { section: number; name: string }[]) => {
    if (!categoriesToDelete || categoriesToDelete.length === 0) return;
    const getEffSec = (s: number) => ([1, 2, 3, 4].includes(s) ? s : 5);
    const deleteKeys = new Set(categoriesToDelete.map(c => `${c.section}:::${c.name}`));

    setData(prev => {
      const removedPartIds = new Set<string>();
      const newParts = prev.parts.filter(p => {
        const key = `${getEffSec(p.section)}:::${p.category}`;
        if (deleteKeys.has(key)) {
          removedPartIds.add(p.id);
          return false;
        }
        return true;
      });
      if (activePartId && removedPartIds.has(activePartId)) {
        setActivePartId(null);
      }
      const newCustomCategories = (prev.customCategories || []).filter(
        c => !deleteKeys.has(`${getEffSec(c.section)}:::${c.name}`)
      );
      return { ...prev, parts: newParts, customCategories: newCustomCategories };
    });
  };

  const handleMoveBulkCategories = (
    items: { section: number; name: string }[],
    direction: 'top' | 'up' | 'down' | 'bottom'
  ) => {
    if (!items || items.length === 0) return;
    const getEffSec = (s: number) => ([1, 2, 3, 4].includes(s) ? s : 5);

    const bySection = new Map<number, Set<string>>();
    items.forEach(item => {
      const sec = getEffSec(item.section);
      if (!bySection.has(sec)) bySection.set(sec, new Set());
      bySection.get(sec)!.add(item.name);
    });

    setData(prev => {
      const normalizedCustom = (prev.customCategories || []).map(c => ({
        ...c,
        section: getEffSec(c.section) as 1 | 2 | 3 | 4 | 5,
      }));

      const untouchedCustom = normalizedCustom.filter(c => !bySection.has(c.section));
      const reorderedCustom: { name: string; section: 1 | 2 | 3 | 4 | 5 }[] = [];

      bySection.forEach((selectedSet, sec) => {
        const secList: string[] = [];
        const seen = new Set<string>();

        normalizedCustom
          .filter(c => c.section === sec)
          .forEach(c => {
            if (!seen.has(c.name)) {
              seen.add(c.name);
              secList.push(c.name);
            }
          });

        prev.parts
          .filter(p => getEffSec(p.section) === sec)
          .forEach(p => {
            if (!seen.has(p.category)) {
              seen.add(p.category);
              secList.push(p.category);
            }
          });

        const selectedItems = secList.filter(name => selectedSet.has(name));
        if (selectedItems.length === 0) {
          secList.forEach(name => reorderedCustom.push({ name, section: sec as 1 | 2 | 3 | 4 | 5 }));
          return;
        }

        let nextSecList = [...secList];
        if (direction === 'top') {
          const unselectedItems = secList.filter(name => !selectedSet.has(name));
          nextSecList = [...selectedItems, ...unselectedItems];
        } else if (direction === 'bottom') {
          const unselectedItems = secList.filter(name => !selectedSet.has(name));
          nextSecList = [...unselectedItems, ...selectedItems];
        } else if (direction === 'up') {
          for (let i = 1; i < nextSecList.length; i++) {
            if (selectedSet.has(nextSecList[i]) && !selectedSet.has(nextSecList[i - 1])) {
              const temp = nextSecList[i - 1];
              nextSecList[i - 1] = nextSecList[i];
              nextSecList[i] = temp;
            }
          }
        } else if (direction === 'down') {
          for (let i = nextSecList.length - 2; i >= 0; i--) {
            if (selectedSet.has(nextSecList[i]) && !selectedSet.has(nextSecList[i + 1])) {
              const temp = nextSecList[i + 1];
              nextSecList[i + 1] = nextSecList[i];
              nextSecList[i] = temp;
            }
          }
        }

        nextSecList.forEach(name => reorderedCustom.push({ name, section: sec as 1 | 2 | 3 | 4 | 5 }));
      });

      return {
        ...prev,
        customCategories: [...untouchedCustom, ...reorderedCustom],
      };
    });
  };

  const handleRenameSection = (section: number, newName: string) => {
    setData(prev => ({
      ...prev,
      customSectionNames: {
        ...(prev.customSectionNames || {}),
        [section]: newName
      }
    }));
  };

  const handleReorderCategory = (draggedSection: number, draggedCat: string, targetSection: number, targetCat?: string) => {
    if (draggedSection === targetSection && draggedCat === targetCat) return;
    const getEffSec = (s: number) => ([1, 2, 3, 4].includes(s) ? s : 5);

    setData(prev => {
      // Update section for all parts in the dragged category
      const newParts = prev.parts.map(p =>
        (getEffSec(p.section) === draggedSection && p.category === draggedCat)
          ? { ...p, section: targetSection as 1 | 2 | 3 | 4 | 5 }
          : p
      );

      // Clone customCategories to avoid mutating previous state, and drop draggedCat from its old slot
      const allCustomCats = (prev.customCategories || [])
        .map(c => ({ ...c, section: getEffSec(c.section) as 1 | 2 | 3 | 4 | 5 }))
        .filter(c => !(c.section === draggedSection && c.name === draggedCat));

      // Build ordered list of categories currently in targetSection
      const targetSectionOrder: string[] = [];
      const seenTarget = new Set<string>();

      allCustomCats
        .filter(c => c.section === targetSection)
        .forEach(c => {
          if (!seenTarget.has(c.name)) {
            seenTarget.add(c.name);
            targetSectionOrder.push(c.name);
          }
        });

      // Include any categories present only via parts in targetSection (preserve their current relative order)
      newParts
        .filter(p => getEffSec(p.section) === targetSection)
        .forEach(p => {
          if (!seenTarget.has(p.category) && p.category !== draggedCat) {
            seenTarget.add(p.category);
            targetSectionOrder.push(p.category);
          }
        });

      // Determine insertion index BEFORE splicing out draggedCat so downward moves advance properly
      const draggedIdx = targetSectionOrder.indexOf(draggedCat);
      const origTargetIdx = targetCat ? targetSectionOrder.indexOf(targetCat) : targetSectionOrder.length;

      if (draggedIdx !== -1) {
        targetSectionOrder.splice(draggedIdx, 1);
      }

      const insertIdx =
        targetCat && origTargetIdx !== -1
          ? Math.min(origTargetIdx, targetSectionOrder.length)
          : targetSectionOrder.length;

      targetSectionOrder.splice(insertIdx, 0, draggedCat);

      const otherSections = allCustomCats.filter(c => c.section !== targetSection);
      const newCustomCategories = [
        ...otherSections,
        ...targetSectionOrder.map(name => ({ name, section: targetSection as 1 | 2 | 3 | 4 | 5 }))
      ];

      return { ...prev, parts: newParts, customCategories: newCustomCategories };
    });
  };



  const handleAddPart = (category: string, section: number, name: string = 'NEW_PART', content: string = '') => {
    const newPart: VariationPart = { id: `p_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name, content, category, section: section as 1 | 2 | 3 | 4 | 5, isPinned: false };
    setData(prev => ({ ...prev, parts: [newPart, ...prev.parts] }));
  };

  const handleReorderMasters = (startIndex: number, endIndex: number) => {
    setData(prev => {
      const newMasters = Array.from(prev.masters);
      const [removed] = newMasters.splice(startIndex, 1);
      newMasters.splice(endIndex, 0, removed);
      return { ...prev, masters: newMasters };
    });
  };

  const handleReorderParts = (draggedId: string, targetId: string) => {
    setData(prev => {
      const draggedIndex = prev.parts.findIndex(p => p.id === draggedId);
      const targetIndex = prev.parts.findIndex(p => p.id === targetId);
      
      if (draggedIndex === -1 || targetIndex === -1 || draggedIndex === targetIndex) return prev;
      
      const newParts = Array.from(prev.parts);
      const [removed] = newParts.splice(draggedIndex, 1);
      newParts.splice(targetIndex, 0, removed);

      return { ...prev, parts: newParts };
    });
  };



  const normalizeAppDataBlock = (rawBlock: any): {
    masters: MasterPrompt[] | null;
    negatives: MasterPrompt[] | null;
    memos: MasterPrompt[] | null;
    parts: VariationPart[] | null;
    customCategories: { name: string; section: 1 | 2 | 3 | 4 | 5 }[] | null;
    customSectionNames: Record<number, string> | null;
    hasData: boolean;
  } => {
    if (!rawBlock || typeof rawBlock !== 'object') {
      return { masters: null, negatives: null, memos: null, parts: null, customCategories: null, customSectionNames: null, hasData: false };
    }
    const rawMasters = rawBlock.masters || rawBlock.masterPrompts || rawBlock.master || rawBlock.prompts || rawBlock.positivePrompts;
    const rawNegatives = rawBlock.negatives || rawBlock.negativePrompts || rawBlock.negative || rawBlock.neg;
    const rawMemos = rawBlock.memos || rawBlock.promptMemos || rawBlock.memoList || rawBlock.memo || rawBlock.notes;
    const rawParts = rawBlock.parts || rawBlock.variationParts || rawBlock.partList;
    const rawCustomCats =
      rawBlock.customCategories ||
      (Array.isArray(rawBlock.categories) && rawBlock.categories.every((c: any) => c && typeof c.name === 'string' && c.url === undefined && c.href === undefined && !Array.isArray(c.links) && !Array.isArray(c.bookmarks))
        ? rawBlock.categories
        : undefined);
    const rawSectionNames = rawBlock.customSectionNames || rawBlock.sectionNames;

    let hasData = false;
    let masters: MasterPrompt[] | null = null;
    if (Array.isArray(rawMasters)) {
      if (rawMasters.length > 0) hasData = true;
      masters = rawMasters.map((m: any, idx: number) => ({
        id: String(m.id || `m_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`),
        name: String(m.name || m.title || `Master ${idx + 1}`),
        content: String(m.content || m.value || m.prompt || ''),
        negativeContent: m.negativeContent !== undefined ? String(m.negativeContent) : (m.neg !== undefined ? String(m.neg) : (m.negative !== undefined ? String(m.negative) : undefined)),
        mark: m.mark
      }));
    }

    let negatives: MasterPrompt[] | null = null;
    if (Array.isArray(rawNegatives)) {
      if (rawNegatives.length > 0) hasData = true;
      negatives = rawNegatives.map((n: any, idx: number) => ({
        id: String(n.id || `n_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`),
        name: String(n.name || n.title || `Negative ${idx + 1}`),
        content: String(n.content || n.value || n.prompt || ''),
        mark: n.mark
      }));
    }

    let memos: MasterPrompt[] | null = null;
    if (Array.isArray(rawMemos)) {
      if (rawMemos.length > 0) hasData = true;
      memos = rawMemos.map((memo: any, idx: number) => ({
        id: String(memo.id || `memo_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`),
        name: String(memo.name || memo.title || `Memo ${idx + 1}`),
        content: String(memo.content || memo.value || memo.text || memo.prompt || ''),
        mark: memo.mark
      }));
    }

    let parts: VariationPart[] | null = null;
    if (Array.isArray(rawParts)) {
      if (rawParts.length > 0) hasData = true;
      parts = rawParts.map((p: any, idx: number) => ({
        id: String(p.id || `p_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`),
        section: (Number(p.section) || 1) as 1 | 2 | 3 | 4 | 5,
        category: String(p.category || 'General'),
        name: String(p.name || p.title || `Part ${idx + 1}`),
        content: String(p.content || p.value || ''),
        isPinned: Boolean(p.isPinned),
        isNegative: Boolean(p.isNegative)
      }));
    }

    let customCategories: { name: string; section: 1 | 2 | 3 | 4 | 5 }[] | null = null;
    if (Array.isArray(rawCustomCats)) {
      if (rawCustomCats.length > 0) hasData = true;
      customCategories = rawCustomCats.map((c: any) => ({
        name: String(c.name || c.category || ''),
        section: (Number(c.section) || 1) as 1 | 2 | 3 | 4 | 5
      })).filter(c => c.name.trim().length > 0);
    }

    let customSectionNames: Record<number, string> | null = null;
    if (rawSectionNames && typeof rawSectionNames === 'object') {
      if (Object.keys(rawSectionNames).length > 0) hasData = true;
      customSectionNames = rawSectionNames;
    }

    return { masters, negatives, memos, parts, customCategories, customSectionNames, hasData };
  };

  const applyOverallImport = useCallback((parsed: any, filename?: string, options?: { includeTabs?: boolean; targetMode?: WorkspaceMode }) => {
    try {
      const detectedExternal = detectExternalToolImport(parsed, filename, lang);
      if (detectedExternal) {
        setImportErrorMessage(
          lang === 'en'
            ? `Blocked import: "${filename || detectedExternal}" appears to be data for ${detectedExternal}, not Prompt Mixer.`
            : `「${detectedExternal}」のデータが選択されたため、誤インポート防止のため取り込みを中止しました。${filename ? `（ファイル名: ${filename}）` : ''}`
        );
        return false;
      }

      const root = parsed.data || parsed.prompt_console_data || parsed.state || parsed;
      const sourceMode = detectBackupSourceMode(parsed, filename);

      // Dual-workspace overall backup format (only apply to both modes when no single targetMode was requested)
      if (!options?.targetMode && root.workspaces && (root.workspaces.character || root.workspaces.object_space)) {
        const charNorm = normalizeAppDataBlock(root.workspaces.character);
        const objNorm = normalizeAppDataBlock(root.workspaces.object_space);

        setWorkspaces(prev => ({
          character: {
            ...prev.character,
            masters: charNorm.masters !== null ? charNorm.masters : prev.character.masters,
            negatives: charNorm.negatives !== null ? charNorm.negatives : (prev.character.negatives || []),
            memos: charNorm.memos !== null ? charNorm.memos : (prev.character.memos || []),
            parts: charNorm.parts !== null ? charNorm.parts : prev.character.parts,
            customCategories: charNorm.customCategories !== null ? charNorm.customCategories : (prev.character.customCategories || []),
            customSectionNames: charNorm.customSectionNames !== null ? charNorm.customSectionNames : (prev.character.customSectionNames || {}),
          },
          object_space: {
            ...prev.object_space,
            masters: objNorm.masters !== null ? objNorm.masters : prev.object_space.masters,
            negatives: objNorm.negatives !== null ? objNorm.negatives : (prev.object_space.negatives || []),
            memos: objNorm.memos !== null ? objNorm.memos : (prev.object_space.memos || []),
            parts: objNorm.parts !== null ? objNorm.parts : prev.object_space.parts,
            customCategories: objNorm.customCategories !== null ? objNorm.customCategories : (prev.object_space.customCategories || []),
            customSectionNames: objNorm.customSectionNames !== null ? objNorm.customSectionNames : (prev.object_space.customSectionNames || {}),
          },
        }));

        if (root.sectionOrderByMode && typeof root.sectionOrderByMode === 'object') {
          setSectionOrderByMode(prev => ({
            character: Array.isArray(root.sectionOrderByMode.character) ? root.sectionOrderByMode.character : prev.character,
            object_space: Array.isArray(root.sectionOrderByMode.object_space) ? root.sectionOrderByMode.object_space : prev.object_space,
          }));
        }

        if (root.mixerCombinationsByMode && typeof root.mixerCombinationsByMode === 'object') {
          setMixerCombinationsByMode(prev => ({
            character: Array.isArray(root.mixerCombinationsByMode.character) ? root.mixerCombinationsByMode.character : prev.character,
            object_space: Array.isArray(root.mixerCombinationsByMode.object_space) ? root.mixerCombinationsByMode.object_space : prev.object_space,
          }));
        }

        if (options?.includeTabs && root.editorTabsByMode && typeof root.editorTabsByMode === 'object') {
          const nextCharTabs = Array.isArray(root.editorTabsByMode.character) && root.editorTabsByMode.character.length > 0
            ? normalizeLoadedTabs(root.editorTabsByMode.character, 'character')
            : tabsByMode.character;
          const nextObjTabs = Array.isArray(root.editorTabsByMode.object_space) && root.editorTabsByMode.object_space.length > 0
            ? normalizeLoadedTabs(root.editorTabsByMode.object_space, 'object_space')
            : tabsByMode.object_space;
          setTabsByMode({ character: nextCharTabs, object_space: nextObjTabs });
          setActiveTabIdByMode({
            character: nextCharTabs[0].id,
            object_space: nextObjTabs[0].id,
          });
        }

        setSelectedMasterIdByMode({
          character: charNorm.masters && charNorm.masters.length > 0 ? charNorm.masters[0].id : null,
          object_space: objNorm.masters && objNorm.masters.length > 0 ? objNorm.masters[0].id : null,
        });
        setSelectedNegativeIdByMode({
          character: charNorm.negatives && charNorm.negatives.length > 0 ? charNorm.negatives[0].id : null,
          object_space: objNorm.negatives && objNorm.negatives.length > 0 ? objNorm.negatives[0].id : null,
        });
        setSelectedMemoIdByMode({
          character: charNorm.memos && charNorm.memos.length > 0 ? charNorm.memos[0].id : null,
          object_space: objNorm.memos && objNorm.memos.length > 0 ? objNorm.memos[0].id : null,
        });

        const msg = filename
          ? `Resumed from ${filename}`
          : (lang === 'en' ? 'Overall Import completed!' : '両モード全体のインポートが完了しました！');
        setSaveSuccessMessage(msg);
        setTimeout(() => setSaveSuccessMessage(null), 3000);
        return true;
      }

      // Single-mode, legacy, or mode-scoped import from dual backup -> NEVER cross-contaminate modes
      const resolvedTarget: WorkspaceMode =
        options?.targetMode || (sourceMode === 'object_space' ? 'object_space' : 'character');

      if (resolvedTarget === 'object_space' && (sourceMode === 'character' || sourceMode === 'legacy_character')) {
        setImportErrorMessage(
          lang === 'en'
            ? 'Blocked import: Character/legacy backup data cannot be imported into Object & Space mode.'
            : '人物モード用（または旧形式）のバックアップデータは、「物体と空間」モードへインポートできません。'
        );
        return false;
      }
      if (resolvedTarget === 'character' && sourceMode === 'object_space') {
        setImportErrorMessage(
          lang === 'en'
            ? 'Blocked import: Object & Space backup data cannot be imported into Character mode.'
            : '「物体と空間」モード用のバックアップデータは、「人物」モードへインポートできません。'
        );
        return false;
      }

      const targetRoot =
        root.workspaces && (root.workspaces.character || root.workspaces.object_space)
          ? root.workspaces[resolvedTarget]
          : root;

      const norm = normalizeAppDataBlock(targetRoot);
      const mixerPresets = targetRoot?.attributeMixerPresets || targetRoot?.mixerPresets || targetRoot?.presets;
      const mixerCombos =
        (root.workspaces ? root.mixerCombinationsByMode?.[resolvedTarget] : undefined) ||
        targetRoot?.mixerCombinations ||
        targetRoot?.attributeMixerCombos ||
        targetRoot?.mixerCombos ||
        targetRoot?.combos ||
        targetRoot?.combinations;
      const mixerCategories = targetRoot?.attributeMixerCategories || targetRoot?.mixerCategories;
      const tabsData =
        (root.workspaces ? root.editorTabsByMode?.[resolvedTarget] : undefined) ||
        targetRoot?.uiEditorTabs ||
        targetRoot?.tabs;
      const incomingSectionOrder =
        (root.workspaces ? root.sectionOrderByMode?.[resolvedTarget] : undefined) ||
        targetRoot?.variationSectionOrder ||
        targetRoot?.sectionOrder;

      const hasAnyData =
        norm.hasData ||
        Boolean(mixerPresets || mixerCombos || mixerCategories || tabsData || incomingSectionOrder);

      if (!hasAnyData) {
        alert(lang === 'en' ? 'No recognized data found in JSON file.' : '有効なデータが見つかりませんでした。');
        return false;
      }

      setWorkspaces(prev => ({
        ...prev,
        [resolvedTarget]: {
          ...prev[resolvedTarget],
          masters: norm.masters !== null ? norm.masters : prev[resolvedTarget].masters,
          negatives: norm.negatives !== null ? norm.negatives : (prev[resolvedTarget].negatives || []),
          memos: norm.memos !== null ? norm.memos : (prev[resolvedTarget].memos || []),
          parts: norm.parts !== null ? norm.parts : prev[resolvedTarget].parts,
          customCategories: norm.customCategories !== null ? norm.customCategories : (prev[resolvedTarget].customCategories || []),
          customSectionNames: norm.customSectionNames !== null ? norm.customSectionNames : (prev[resolvedTarget].customSectionNames || {}),
        },
      }));

      // Legacy mixer storage keys belong strictly to Character mode
      if (resolvedTarget === 'character') {
        if (mixerCategories) {
          const catData = typeof mixerCategories === 'string' ? mixerCategories : JSON.stringify(mixerCategories);
          safeStorage.setItem('attribute_mixer_categories_v2', catData);
        }
        if (mixerPresets) {
          const presetData = typeof mixerPresets === 'string' ? mixerPresets : JSON.stringify(mixerPresets);
          safeStorage.setItem('attribute_mixer_custom_presets_v7', presetData);
        }
      }

      if (Array.isArray(mixerCombos) && mixerCombos.some((c: any) => c && c.selections)) {
        setMixerCombinationsByMode(prev => ({ ...prev, [resolvedTarget]: mixerCombos }));
      } else if (resolvedTarget === 'character' && mixerCombos) {
        const comboData = typeof mixerCombos === 'string' ? mixerCombos : JSON.stringify(mixerCombos);
        safeStorage.setItem('attribute_mixer_combinations_v1', comboData);
      }

      if (Array.isArray(incomingSectionOrder) && incomingSectionOrder.length > 0) {
        setSectionOrderByMode(prev => ({ ...prev, [resolvedTarget]: incomingSectionOrder.map(Number) }));
      }

      if (options?.includeTabs && tabsData && Array.isArray(tabsData) && tabsData.length > 0) {
        const normalizedTabs = normalizeLoadedTabs(tabsData, resolvedTarget);
        setTabsByMode(prev => ({ ...prev, [resolvedTarget]: normalizedTabs }));
        setActiveTabIdByMode(prev => ({ ...prev, [resolvedTarget]: normalizedTabs[0].id }));
      }

      if (norm.masters && norm.masters.length > 0) {
        setSelectedMasterIdByMode(prev => ({ ...prev, [resolvedTarget]: norm.masters![0].id }));
      }
      if (norm.negatives && norm.negatives.length > 0) {
        setSelectedNegativeIdByMode(prev => ({ ...prev, [resolvedTarget]: norm.negatives![0].id }));
      }
      if (norm.memos && norm.memos.length > 0) {
        setSelectedMemoIdByMode(prev => ({ ...prev, [resolvedTarget]: norm.memos![0].id }));
      }

      if (resolvedTarget === 'character') {
        window.dispatchEvent(new Event('attributeMixerDataImported'));
      }

      const targetLabel = resolvedTarget === 'object_space' ? t('workspace_object_space', lang) : t('workspace_character', lang);
      const msg = filename
        ? `Resumed ${targetLabel} from ${filename}`
        : (lang === 'en' ? `Imported into ${targetLabel}!` : `「${targetLabel}」へのインポートが完了しました！`);
      setSaveSuccessMessage(msg);
      setTimeout(() => setSaveSuccessMessage(null), 3500);
      return true;
    } catch (err) {
      console.error('Failed to import overall data', err);
      alert(lang === 'en' ? 'Failed to parse overall JSON file.' : 'JSONファイルの解析に失敗しました。');
      return false;
    }
  }, [lang, tabsByMode]);

  const prepareOverallImport = useCallback((parsed: any, filename?: string, requestedTarget: 'auto' | WorkspaceMode = 'auto') => {
    try {
      const detectedExternal = detectExternalToolImport(parsed, filename, lang);
      if (detectedExternal) {
        setImportErrorMessage(
          lang === 'en'
            ? `Blocked import: "${filename || detectedExternal}" appears to be data for ${detectedExternal}, not Prompt Mixer.`
            : `「${detectedExternal}」のデータが選択されたため、誤インポート防止のため取り込みを中止しました。${filename ? `（ファイル名: ${filename}）` : ''}`
        );
        return;
      }

      const root = parsed.data || parsed.prompt_console_data || parsed.state || parsed;
      const detectedSource = detectBackupSourceMode(parsed, filename);

      // Strict cross-mode import guard when a mode-specific button was used
      if (requestedTarget === 'character' && detectedSource === 'object_space') {
        setImportErrorMessage(
          lang === 'en'
            ? 'Blocked import: This file is for "Object & Space" mode and cannot be imported into "Character" mode.'
            : '選択されたファイルは「物体と空間」モード用のデータのため、「人物」モードへの誤インポートを防ぐため中止しました。「物体と空間」用のインポートをご利用ください。'
        );
        return;
      }
      if (requestedTarget === 'object_space' && (detectedSource === 'character' || detectedSource === 'legacy_character')) {
        setImportErrorMessage(
          lang === 'en'
            ? 'Blocked import: This file is for "Character" mode (or legacy backup) and cannot be imported into "Object & Space" mode.'
            : '選択されたファイルは「人物」モード用（または旧形式）のデータのため、「物体と空間」モードへはインポートできません。「人物」用のインポートをご利用ください。'
        );
        return;
      }

      // Dual-workspace JSON
      if (root.workspaces && (root.workspaces.character || root.workspaces.object_space)) {
        if (requestedTarget === 'auto') {
          const countBlock = (block: any, tabsList: any): WorkspaceSummaryCounts => ({
            mastersCount: Array.isArray(block?.masters) ? block.masters.length : 0,
            negativesCount: Array.isArray(block?.negatives) ? block.negatives.length : 0,
            memosCount: Array.isArray(block?.memos) ? block.memos.length : 0,
            partsCount: Array.isArray(block?.parts) ? block.parts.length : 0,
            tabsCount: Array.isArray(tabsList) ? tabsList.length : 0,
          });
          const charSum = countBlock(root.workspaces.character, root.editorTabsByMode?.character);
          const objSum = countBlock(root.workspaces.object_space, root.editorTabsByMode?.object_space);
          const totalTabs = charSum.tabsCount + objSum.tabsCount;

          setPendingOverallImport({
            parsed,
            filename,
            targetMode: undefined,
            summary: {
              filename,
              exportDate: typeof parsed.exportDate === 'string' ? parsed.exportDate : undefined,
              isDualWorkspace: true,
              activeMode: workspaceMode,
              mastersCount: charSum.mastersCount + objSum.mastersCount,
              negativesCount: charSum.negativesCount + objSum.negativesCount,
              memosCount: charSum.memosCount + objSum.memosCount,
              partsCount: charSum.partsCount + objSum.partsCount,
              hasMixer: Boolean(root.mixerCombinationsByMode),
              tabsCount: totalTabs,
              characterSummary: charSum,
              objectSpaceSummary: objSum,
            },
          });
          return;
        }

        // Single-mode extraction from a dual-workspace backup
        const scopedBlock = root.workspaces[requestedTarget];
        if (!scopedBlock) {
          showToast(lang === 'en' ? 'No data found for the selected mode in this backup.' : 'このバックアップ内に該当モードのデータが見つかりませんでした。');
          return;
        }
        const scopedTabs = root.editorTabsByMode?.[requestedTarget];
        const scopedMixer = root.mixerCombinationsByMode?.[requestedTarget];
        setPendingOverallImport({
          parsed,
          filename,
          targetMode: requestedTarget,
          summary: {
            filename,
            exportDate: typeof parsed.exportDate === 'string' ? parsed.exportDate : undefined,
            isDualWorkspace: false,
            sourceMode: requestedTarget,
            targetMode: requestedTarget,
            activeMode: workspaceMode,
            mastersCount: Array.isArray(scopedBlock.masters) ? scopedBlock.masters.length : 0,
            negativesCount: Array.isArray(scopedBlock.negatives) ? scopedBlock.negatives.length : 0,
            memosCount: Array.isArray(scopedBlock.memos) ? scopedBlock.memos.length : 0,
            partsCount: Array.isArray(scopedBlock.parts) ? scopedBlock.parts.length : 0,
            hasMixer: Array.isArray(scopedMixer) && scopedMixer.length > 0,
            tabsCount: Array.isArray(scopedTabs) ? scopedTabs.length : 0,
          },
        });
        return;
      }

      // Single-mode or legacy backup: ALWAYS route legacy_character / character strictly to 'character'
      const resolvedTarget: WorkspaceMode =
        requestedTarget !== 'auto'
          ? requestedTarget
          : detectedSource === 'object_space'
            ? 'object_space'
            : 'character';

      const rawMasters = root.masters || root.masterPrompts || root.master || root.prompts || root.positivePrompts;
      const rawNegatives = root.negatives || root.negativePrompts || root.negative || root.neg;
      const rawMemos = root.memos || root.promptMemos || root.memoList || root.memo || root.notes;
      const rawParts = root.parts || root.variationParts || root.partList;
      const rawCustomCats =
        root.customCategories ||
        (Array.isArray(root.categories) && root.categories.every((c: any) => c && typeof c.name === 'string' && c.url === undefined && c.href === undefined && !Array.isArray(c.links) && !Array.isArray(c.bookmarks))
          ? root.categories
          : undefined);
      const rawSectionNames = root.customSectionNames || root.sectionNames;

      const mixerPresets = root.attributeMixerPresets || root.mixerPresets || root.presets;
      const mixerCombos = root.mixerCombinations || root.attributeMixerCombos || root.mixerCombos || root.combos || root.combinations;
      const mixerCategories = root.attributeMixerCategories || root.mixerCategories;
      const tabsData = root.uiEditorTabs || root.tabs;
      const incomingSectionOrder = root.variationSectionOrder || root.sectionOrder;

      const mastersCount = Array.isArray(rawMasters) ? rawMasters.length : 0;
      const negativesCount = Array.isArray(rawNegatives) ? rawNegatives.length : 0;
      const memosCount = Array.isArray(rawMemos) ? rawMemos.length : 0;
      const partsCount = Array.isArray(rawParts) ? rawParts.length : 0;
      const tabsCount = Array.isArray(tabsData) ? tabsData.length : 0;
      const hasMixer = Boolean(mixerPresets || mixerCombos || mixerCategories);

      const hasAnyData =
        mastersCount > 0 ||
        negativesCount > 0 ||
        memosCount > 0 ||
        partsCount > 0 ||
        (Array.isArray(rawCustomCats) && rawCustomCats.length > 0) ||
        Boolean(rawSectionNames && typeof rawSectionNames === 'object') ||
        hasMixer ||
        tabsCount > 0 ||
        Boolean(incomingSectionOrder);

      if (!hasAnyData) {
        showToast(lang === 'en' ? 'No recognized data found in JSON file.' : '有効なデータが見つかりませんでした。');
        return;
      }

      const sourceMode: WorkspaceMode = detectedSource === 'object_space' ? 'object_space' : 'character';

      setPendingOverallImport({
        parsed,
        filename,
        targetMode: resolvedTarget,
        summary: {
          filename,
          exportDate: typeof parsed.exportDate === 'string' ? parsed.exportDate : undefined,
          isDualWorkspace: false,
          isLegacy: detectedSource === 'legacy_character',
          sourceMode,
          targetMode: resolvedTarget,
          activeMode: workspaceMode,
          mastersCount,
          negativesCount,
          memosCount,
          partsCount,
          hasMixer,
          tabsCount,
        },
      });
    } catch (err) {
      console.error('Failed to inspect overall JSON', err);
      showToast(lang === 'en' ? 'Failed to parse overall JSON file.' : 'JSONファイルの解析に失敗しました。');
    }
  }, [lang, workspaceMode, showToast]);

  const getFormattedTimestamps = () => {
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    return {
      formattedDate: `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
      dateStr: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
    };
  };

  const getModeFileTag = (mode: WorkspaceMode) => {
    if (lang === 'en') return mode === 'character' ? '[Character]' : '[ObjectSpace]';
    return mode === 'character' ? '[人物]' : '[物体と空間]';
  };

  const sanitizeAppDataForExport = (appData: AppData) => ({
    masters: (appData.masters || []).map(m => ({ ...m, content: cleanString(m.content) })),
    negatives: (appData.negatives || []).map(n => ({ ...n, content: cleanString(n.content) })),
    memos: (appData.memos || []).map(m => ({ ...m, content: cleanString(m.content) })),
    parts: (appData.parts || []).map(p => ({ ...p, content: cleanString(p.content) })),
    customCategories: appData.customCategories || [],
    customSectionNames: appData.customSectionNames || {},
  });

  const saveExportFile = async (fileName: string, jsonString: string, pickerId: string, successMessage: string) => {
    const fallbackDownload = () => {
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };

    if ('showSaveFilePicker' in window && window.self === window.top) {
      try {
        let dirHandle = await getFileHandle('export_directory');
        let fileHandle = null;
        let hasDirPermission = false;

        if (dirHandle) {
          const permission = await dirHandle.queryPermission({ mode: 'readwrite' });
          if (permission === 'granted') {
            hasDirPermission = true;
          } else {
            const request = await dirHandle.requestPermission({ mode: 'readwrite' });
            if (request === 'granted') {
              hasDirPermission = true;
            }
          }
        }

        if (hasDirPermission && dirHandle) {
          fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
        } else {
          fileHandle = await (window as any).showSaveFilePicker({
            id: pickerId,
            suggestedName: fileName,
            types: [{
              description: 'JSON Files',
              accept: { 'application/json': ['.json'] },
            }],
          });
        }

        if (fileHandle) {
          const writable = await fileHandle.createWritable();
          await writable.write(jsonString);
          await writable.close();
          setSaveSuccessMessage(successMessage);
          setTimeout(() => setSaveSuccessMessage(null), 3000);
        }
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.error('File System API Error:', err);
          fallbackDownload();
          setSaveSuccessMessage(`${successMessage} (Downloaded)`);
          setTimeout(() => setSaveSuccessMessage(null), 3000);
        }
      }
    } else {
      fallbackDownload();
      setSaveSuccessMessage(`${successMessage} (Downloaded)`);
      setTimeout(() => setSaveSuccessMessage(null), 3000);
    }
  };

  const handleExportOverall = async () => {
    const { formattedDate, dateStr } = getFormattedTimestamps();
    const exportData = {
      title: "Solid Square Prompt Mixer (All Workspaces)",
      exportDate: formattedDate,
      activeWorkspaceMode: workspaceMode,
      workspaces: {
        character: sanitizeAppDataForExport(workspaces.character),
        object_space: sanitizeAppDataForExport(workspaces.object_space),
      },
      editorTabsByMode: tabsByMode,
      sectionOrderByMode,
      mixerCombinationsByMode,
    };
    await saveExportFile(
      `PM-全体バックアップ_${dateStr}.json`,
      JSON.stringify(exportData, null, 2),
      'prompt_mixer_export',
      lang === 'en' ? 'Full backup exported!' : '両モード全体エクスポート完了！'
    );
  };

  const handleExportForMode = async (targetMode: WorkspaceMode) => {
    const { formattedDate, dateStr } = getFormattedTimestamps();
    const modeTag = getModeFileTag(targetMode);
    const targetData = workspaces[targetMode];
    const cleanedData = sanitizeAppDataForExport(targetData);
    const exportData = {
      title: `Solid Square Prompt Mixer (${targetMode})`,
      exportDate: formattedDate,
      workspaceMode: targetMode,
      ...cleanedData,
      mixerCombinations: mixerCombinationsByMode[targetMode],
      uiEditorTabs: tabsByMode[targetMode],
      variationSectionOrder: sectionOrderByMode[targetMode],
    };
    await saveExportFile(
      `PM-${modeTag}-全体_${dateStr}.json`,
      JSON.stringify(exportData, null, 2),
      `prompt_mixer_export_${targetMode}`,
      lang === 'en'
        ? `${targetMode === 'character' ? 'Character' : 'Object & Space'} exported!`
        : `${modeTag} エクスポート完了！`
    );
  };

  const handleResetWorkspaceToDefault = useCallback((targetMode: WorkspaceMode) => {
    const freshData = cloneAppData(targetMode === 'character' ? initialData : initialObjectSpaceData);
    setWorkspaces(prev => ({ ...prev, [targetMode]: freshData }));
    setSectionOrderByMode(prev => ({ ...prev, [targetMode]: [1, 2, 3, 4, 5] }));
    setMixerCombinationsByMode(prev => ({ ...prev, [targetMode]: [] }));
    setSelectedMasterIdByMode(prev => ({ ...prev, [targetMode]: null }));
    setSelectedNegativeIdByMode(prev => ({ ...prev, [targetMode]: null }));
    setSelectedMemoIdByMode(prev => ({ ...prev, [targetMode]: null }));
    setActivePartIdByMode(prev => ({ ...prev, [targetMode]: null }));
    const modeLabel = targetMode === 'character' ? t('workspace_character', lang) : t('workspace_object_space', lang);
    showToast(
      lang === 'en'
        ? `Reset "${modeLabel}" to default settings.`
        : `「${modeLabel}」を初期設定に戻しました`
    );
  }, [lang, showToast]);

  const handleExportParts = async () => {
    const { formattedDate, dateStr } = getFormattedTimestamps();
    const modeTag = getModeFileTag(workspaceMode);
    const exportData = {
      title: `Solid Square Prompt Mixer (Parts - ${workspaceMode})`,
      exportDate: formattedDate,
      workspaceMode,
      parts: (data.parts || []).map(p => ({ ...p, content: cleanString(p.content) })),
      customCategories: data.customCategories || [],
      customSectionNames: data.customSectionNames || {},
      variationSectionOrder: sectionOrder,
      mixerCombinations,
    };
    await saveExportFile(
      `PM-${modeTag}-パーツ_${dateStr}.json`,
      JSON.stringify(exportData, null, 2),
      'prompt_mixer_export_parts',
      lang === 'en' ? 'Parts exported!' : `${modeTag} パーツエクスポート完了！`
    );
  };

  const handleExportMaster = async (targetType: 'master' | 'negative' = 'master') => {
    const { formattedDate, dateStr } = getFormattedTimestamps();
    const modeTag = getModeFileTag(workspaceMode);
    const isNeg = targetType === 'negative';
    const exportData = {
      title: isNeg
        ? `Solid Square Prompt Mixer (Negative Prompts - ${workspaceMode})`
        : `Solid Square Prompt Mixer (Master Prompts - ${workspaceMode})`,
      exportDate: formattedDate,
      workspaceMode,
      masters: (data.masters || []).map(m => ({ ...m, content: cleanString(m.content) })),
      negatives: (data.negatives || []).map(n => ({ ...n, content: cleanString(n.content) })),
    };
    const fileName = isNeg
      ? `PM-${modeTag}-ネガティブ_${dateStr}.json`
      : `PM-${modeTag}-マスター_${dateStr}.json`;
    await saveExportFile(
      fileName,
      JSON.stringify(exportData, null, 2),
      'prompt_mixer_export_master',
      isNeg
        ? (lang === 'en' ? 'Negatives exported!' : `${modeTag} ネガティブエクスポート完了！`)
        : (lang === 'en' ? 'Masters exported!' : `${modeTag} マスターエクスポート完了！`)
    );
  };

  const handleExportMemos = async () => {
    const { formattedDate, dateStr } = getFormattedTimestamps();
    const modeTag = getModeFileTag(workspaceMode);
    const exportData = {
      title: `Solid Square Prompt Mixer (Memos - ${workspaceMode})`,
      exportDate: formattedDate,
      workspaceMode,
      memos: (data.memos || []).map(m => ({ ...m, content: cleanString(m.content) })),
    };
    await saveExportFile(
      `PM-${modeTag}-メモ_${dateStr}.json`,
      JSON.stringify(exportData, null, 2),
      'prompt_mixer_export_memo',
      lang === 'en' ? 'Memos exported!' : `${modeTag} メモエクスポート完了！`
    );
  };

  const handlePrepareComparisonImport = (file: File, targetType: 'master' | 'negative' | 'memo') => {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        let parsed: any;
        try {
          parsed = JSON.parse(text);
        } catch (e) {
          setImportErrorMessage(lang === 'en' ? 'Failed to parse JSON file.' : 'JSONファイルの解析に失敗しました。');
          return;
        }

        const detectedExternal = detectExternalToolImport(parsed, file.name, lang);
        if (detectedExternal) {
          setImportErrorMessage(
            lang === 'en'
              ? `Blocked import: "${file.name}" appears to be data for ${detectedExternal}, not Prompt Mixer.`
              : `「${detectedExternal}」のデータが選択されたため、誤インポート防止のため取り込みを中止しました。（ファイル名: ${file.name}）`
          );
          return;
        }

        const sourceMode = detectBackupSourceMode(parsed, file.name);
        if (workspaceMode === 'object_space' && (sourceMode === 'character' || sourceMode === 'legacy_character')) {
          setImportErrorMessage(
            lang === 'en'
              ? `Blocked import: "${file.name}" is Character mode (or legacy) data and cannot be imported into Object & Space mode.`
              : `「${file.name}」は人物モード用（または旧形式）のデータのため、「物体と空間」モードへはインポートできません。誤混入防止のため中止しました。`
          );
          return;
        }
        if (workspaceMode === 'character' && sourceMode === 'object_space') {
          setImportErrorMessage(
            lang === 'en'
              ? `Blocked import: "${file.name}" is Object & Space mode data and cannot be imported into Character mode.`
              : `「${file.name}」は「物体と空間」モード用のデータのため、「人物」モードへはインポートできません。誤混入防止のため中止しました。`
          );
          return;
        }

        const rawRoot = parsed.data || parsed.prompt_console_data || parsed.state || parsed;
        const root = rawRoot.workspaces && (rawRoot.workspaces.character || rawRoot.workspaces.object_space)
          ? (rawRoot.workspaces[workspaceMode] || {})
          : rawRoot;

        let rawItems: any[] = [];
        if (targetType === 'master') {
          rawItems = root.masters || root.masterPrompts || (Array.isArray(root) ? root : []);
        } else if (targetType === 'negative') {
          rawItems = root.negatives || root.negativePrompts || root.masters || (Array.isArray(root) ? root : []);
        } else if (targetType === 'memo') {
          rawItems = root.memos || root.memoList || root.prompts || (Array.isArray(root) ? root : []);
        }

        if (!Array.isArray(rawItems) || rawItems.length === 0) {
          const possible = targetType === 'memo' ? (root.memos || root.masters) : (root.masters || root.negatives || root.memos);
          if (Array.isArray(possible) && possible.length > 0) {
            rawItems = possible;
          } else {
            alert(lang === 'en' ? 'No valid items found in this file.' : '選択されたファイル内に読み込めるデータが見つかりませんでした。');
            return;
          }
        }

        const normalized: MasterPrompt[] = rawItems.map((item: any, idx: number) => ({
          id: String(item.id || `inc_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`),
          name: String(item.name || item.title || `Item ${idx + 1}`),
          content: String(item.content || item.value || item.prompt || ''),
          negativeContent: item.negativeContent !== undefined ? String(item.negativeContent) : undefined,
          mark: item.mark ? String(item.mark) : undefined,
        }));

        let existing: MasterPrompt[] = [];
        if (targetType === 'master') {
          existing = data.masters || [];
        } else if (targetType === 'negative') {
          existing = data.negatives || [];
        } else if (targetType === 'memo') {
          existing = data.memos || [];
        }

        setComparisonImportState({
          isOpen: true,
          type: targetType,
          incoming: normalized,
          existing,
        });
      } catch (err) {
        console.error('Failed to prepare comparison import', err);
        alert(lang === 'en' ? 'Failed to process import file.' : 'インポートファイルの処理中にエラーが発生しました。');
      }
    };
    reader.readAsText(file);
  };

  const handleApplyComparisonImport = (
    { toAdd, toUpdate }: { toAdd: MasterPrompt[]; toUpdate: { id: string; updates: Partial<MasterPrompt> }[] },
    targetType: 'master' | 'negative' | 'memo'
  ) => {
    setData(prev => {
      const updateMap = new Map(toUpdate.map(u => [u.id, u.updates]));

      if (targetType === 'master') {
        const updatedMasters = (prev.masters || []).map(item => {
          if (updateMap.has(item.id)) {
            return { ...item, ...updateMap.get(item.id) };
          }
          return item;
        });
        return {
          ...prev,
          masters: [...toAdd, ...updatedMasters],
        };
      } else if (targetType === 'negative') {
        const updatedNegatives = (prev.negatives || []).map(item => {
          if (updateMap.has(item.id)) {
            return { ...item, ...updateMap.get(item.id) };
          }
          return item;
        });
        return {
          ...prev,
          negatives: [...toAdd, ...updatedNegatives],
        };
      } else {
        const updatedMemos = (prev.memos || []).map(item => {
          if (updateMap.has(item.id)) {
            return { ...item, ...updateMap.get(item.id) };
          }
          return item;
        });
        return {
          ...prev,
          memos: [...toAdd, ...updatedMemos],
        };
      }
    });

    const totalCount = toAdd.length + toUpdate.length;
    const typeLabel = targetType === 'memo' ? 'メモ' : (targetType === 'negative' ? 'ネガティブプロンプト' : 'マスタープロンプト');
    setSaveSuccessMessage(`${typeLabel} を ${totalCount} 件取り込みました（新規: ${toAdd.length}件, 上書き: ${toUpdate.length}件）`);
    setTimeout(() => setSaveSuccessMessage(null), 3500);
  };

  const handleImportOverall = (e: React.ChangeEvent<HTMLInputElement>, requestedTarget: 'auto' | WorkspaceMode = 'auto') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        prepareOverallImport(parsed, file.name, requestedTarget);
      } catch (err) {
        showToast(lang === 'en' ? 'Failed to parse JSON file.' : 'JSONファイルの解析に失敗しました。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportPartsFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        const detectedExternal = detectExternalToolImport(parsed, file.name, lang);
        if (detectedExternal) {
          setImportErrorMessage(
            lang === 'en'
              ? `Blocked import: "${file.name}" appears to be data for ${detectedExternal}, not Prompt Mixer.`
              : `「${detectedExternal}」のデータが選択されたため、誤インポート防止のため取り込みを中止しました。（ファイル名: ${file.name}）`
          );
          return;
        }

        const sourceMode = detectBackupSourceMode(parsed, file.name);
        if (workspaceMode === 'object_space' && (sourceMode === 'character' || sourceMode === 'legacy_character')) {
          setImportErrorMessage(
            lang === 'en'
              ? `Blocked import: "${file.name}" is Character mode (or legacy) data and cannot be imported into Object & Space mode.`
              : `「${file.name}」は人物モード用（または旧形式）のデータのため、「物体と空間」モードへはインポートできません。誤混入防止のため中止しました。`
          );
          return;
        }
        if (workspaceMode === 'character' && sourceMode === 'object_space') {
          setImportErrorMessage(
            lang === 'en'
              ? `Blocked import: "${file.name}" is Object & Space mode data and cannot be imported into Character mode.`
              : `「${file.name}」は「物体と空間」モード用のデータのため、「人物」モードへはインポートできません。誤混入防止のため中止しました。`
          );
          return;
        }

        const rawRoot = parsed.data || parsed.prompt_console_data || parsed.state || parsed;
        const isDual = Boolean(rawRoot.workspaces && (rawRoot.workspaces.character || rawRoot.workspaces.object_space));
        const root = isDual ? (rawRoot.workspaces[workspaceMode] || {}) : rawRoot;
        const rawParts = root.parts || root.variationParts || root.partList;
        const rawCustomCats =
          root.customCategories ||
          (Array.isArray(root.categories) && root.categories.every((c: any) => c && typeof c.name === 'string' && c.url === undefined && c.href === undefined && !Array.isArray(c.links) && !Array.isArray(c.bookmarks))
            ? root.categories
            : undefined);
        const mixerPresets = root.attributeMixerPresets || root.mixerPresets || root.presets;
        const mixerCombos = isDual
          ? rawRoot.mixerCombinationsByMode?.[workspaceMode]
          : (root.mixerCombinations || root.attributeMixerCombos || root.mixerCombos || root.combos || root.combinations);
        const mixerCategories = root.attributeMixerCategories || root.mixerCategories;

        if (!Array.isArray(rawParts) || rawParts.length === 0) {
          setImportErrorMessage(lang === 'en' ? 'No variation parts found in this JSON file.' : '選択されたファイル内に読み込めるパーツデータが見つかりませんでした。');
          return;
        }

        const normalizedParts: VariationPart[] = rawParts.map((p: any, idx: number) => ({
          id: String(p.id || `p_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`),
          section: (Number(p.section) || 1) as 1 | 2 | 3 | 4 | 5,
          category: String(p.category || 'General'),
          name: String(p.name || p.title || `Part ${idx + 1}`),
          content: String(p.content || p.value || ''),
          isPinned: Boolean(p.isPinned),
          isNegative: Boolean(p.isNegative),
        }));

        let normalizedCustomCategories: { name: string; section: 1 | 2 | 3 | 4 | 5 }[] = [];
        if (Array.isArray(rawCustomCats)) {
          normalizedCustomCategories = rawCustomCats.map((c: any) => ({
            name: String(c.name || c.category || ''),
            section: (Number(c.section) || 1) as 1 | 2 | 3 | 4 | 5,
          })).filter(c => c.name.trim().length > 0);
        }

        setPartComparisonImportState({
          isOpen: true,
          incomingParts: normalizedParts,
          incomingCustomCategories: normalizedCustomCategories,
          existingParts: data.parts || [],
          importedMixerData: {
            presets: mixerPresets,
            combos: mixerCombos,
            categories: mixerCategories,
          },
        });
      } catch (err) {
        console.error('Failed to parse parts import JSON', err);
        alert(lang === 'en' ? 'Failed to parse JSON file.' : 'JSONファイルの解析に失敗しました。');
      }
    };
    reader.readAsText(file);
  };

  const handleApplyPartComparisonImport = (
    {
      toAdd,
      toUpdate,
      newCategories,
    }: {
      toAdd: VariationPart[];
      toUpdate: { id: string; updates: Partial<VariationPart> }[];
      newCategories: { name: string; section: 1 | 2 | 3 | 4 | 5 }[];
    },
    importedMixerData?: {
      presets?: any;
      combos?: any;
      categories?: any;
    }
  ) => {
    setData(prev => {
      const updateMap = new Map(toUpdate.map(u => [u.id, u.updates]));
      const updatedExistingParts = (prev.parts || []).map(p => {
        if (updateMap.has(p.id)) {
          return { ...p, ...updateMap.get(p.id) };
        }
        return p;
      });

      // Merge custom categories
      const existingCatsSet = new Set((prev.customCategories || []).map(c => `${c.section}:::${c.name.trim().toLowerCase()}`));
      const additionalCats: { name: string; section: 1 | 2 | 3 | 4 | 5 }[] = [];

      newCategories.forEach(cat => {
        const key = `${cat.section}:::${cat.name.trim().toLowerCase()}`;
        if (!existingCatsSet.has(key)) {
          existingCatsSet.add(key);
          additionalCats.push(cat);
        }
      });

      toAdd.forEach(p => {
        const key = `${p.section}:::${p.category.trim().toLowerCase()}`;
        if (!existingCatsSet.has(key)) {
          existingCatsSet.add(key);
          additionalCats.push({ name: p.category, section: p.section });
        }
      });

      return {
        ...prev,
        parts: [...toAdd, ...updatedExistingParts],
        customCategories: [...(prev.customCategories || []), ...additionalCats],
      };
    });

    if (importedMixerData) {
      if (Array.isArray(importedMixerData.combos) && importedMixerData.combos.some((c: any) => c && c.selections)) {
        handleUpdateMixerCombinations(prev => {
          const existingIds = new Set(prev.map(c => c.id));
          const merged = [...prev];
          for (const combo of importedMixerData.combos) {
            if (!existingIds.has(combo.id)) {
              merged.push(combo);
              existingIds.add(combo.id);
            }
          }
          return merged;
        });
      } else {
        if (importedMixerData.categories) {
          const catData = typeof importedMixerData.categories === 'string' ? importedMixerData.categories : JSON.stringify(importedMixerData.categories);
          safeStorage.setItem('attribute_mixer_categories_v2', catData);
        }
        if (importedMixerData.presets) {
          const presetData = typeof importedMixerData.presets === 'string' ? importedMixerData.presets : JSON.stringify(importedMixerData.presets);
          safeStorage.setItem('attribute_mixer_custom_presets_v7', presetData);
        }
        if (importedMixerData.combos) {
          const comboData = typeof importedMixerData.combos === 'string' ? importedMixerData.combos : JSON.stringify(importedMixerData.combos);
          safeStorage.setItem('attribute_mixer_combinations_v1', comboData);
        }
        window.dispatchEvent(new Event('attributeMixerDataImported'));
      }
    }

    const totalCount = toAdd.length + toUpdate.length;
    setSaveSuccessMessage(
      lang === 'en'
        ? `Parts imported: ${totalCount} (New: ${toAdd.length}, Updated: ${toUpdate.length})`
        : `パーツを ${totalCount} 件取り込みました（新規: ${toAdd.length}件, 上書き: ${toUpdate.length}件）`
    );
    setTimeout(() => setSaveSuccessMessage(null), 3500);
  };

  const handleImportParts = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    handleImportPartsFile(file);
    e.target.value = '';
  };


  const handleSelectMasterId = (id: string | null, insert: boolean = true) => {
    if (id && insert) {
      const newMaster = data.masters.find(m => m.id === id);
      if (newMaster) {
        if (newMaster.negativeContent !== undefined) {
          setEditorText(prev => {
            const safePrev = prev || '';
            const actualPos = positiveCursorPos === null ? safePrev.length : positiveCursorPos;
            const endPos = positiveSelectionEnd === null ? actualPos : positiveSelectionEnd;
            const start = Math.min(actualPos, endPos);
            const end = Math.max(actualPos, endPos);
            const before = safePrev.slice(0, start);
            const after = safePrev.slice(end);
            const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
            const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
            const insertedStr = prefix + newMaster.content + suffix;
            const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
            setPositiveCursorPos(finalPos);
            setPositiveSelectionEnd(finalPos);
            return cleaned;
          });
          setNegativeEditorText(prev => {
            const safePrev = prev || '';
            const actualPos = negativeCursorPos === null ? safePrev.length : negativeCursorPos;
            const endPos = negativeSelectionEnd === null ? actualPos : negativeSelectionEnd;
            const start = Math.min(actualPos, endPos);
            const end = Math.max(actualPos, endPos);
            const before = safePrev.slice(0, start);
            const after = safePrev.slice(end);
            const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
            const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
            const insertedStr = prefix + newMaster.negativeContent! + suffix;
            const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
            setNegativeCursorPos(finalPos);
            setNegativeSelectionEnd(finalPos);
            return cleaned;
          });
        } else {
          setEditorText(prev => {
            const safePrev = prev || '';
            const actualPos = positiveCursorPos === null ? safePrev.length : positiveCursorPos;
            const endPos = positiveSelectionEnd === null ? actualPos : positiveSelectionEnd;
            const start = Math.min(actualPos, endPos);
            const end = Math.max(actualPos, endPos);
            const before = safePrev.slice(0, start);
            const after = safePrev.slice(end);
            const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
            const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
            const insertedStr = prefix + newMaster.content + suffix;
            const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
            setPositiveCursorPos(finalPos);
            setPositiveSelectionEnd(finalPos);
            return cleaned;
          });
        }
      }
    }
    setSelectedMasterId(id);
    setActivePartId(null);
  };

  const handleSelectNegativeId = (id: string | null, insert: boolean = true) => {
    if (id && insert) {
      const newNeg = data.negatives?.find(m => m.id === id);
      if (newNeg) {
        setNegativeEditorText(prev => {
          const safePrev = prev || '';
          const actualPos = negativeCursorPos === null ? safePrev.length : negativeCursorPos;
          const endPos = negativeSelectionEnd === null ? actualPos : negativeSelectionEnd;
          const start = Math.min(actualPos, endPos);
          const end = Math.max(actualPos, endPos);
          const before = safePrev.slice(0, start);
          const after = safePrev.slice(end);
          const prefix = autoOptimize && before.length > 0 && !before.match(/,\s*$/) && !before.endsWith('\n') ? ', ' : '';
          const suffix = autoOptimize && after.length > 0 && !after.match(/^\s*,/) && !after.startsWith('\n') ? ', ' : '';
          const insertedStr = prefix + newNeg.content + suffix;
          const cleaned = cleanString(before + insertedStr + after);
          const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
          const finalPos = calculateCursorPos(before, insertedStr, cleaned, isAtEnd);
          setNegativeCursorPos(finalPos);
          setNegativeSelectionEnd(finalPos);
          return cleaned;
        });
      }
    }
    setSelectedNegativeId(id);
    setActivePartId(null);
  };

  const handleSelectMemoId = (id: string | null, insert: boolean = true) => {
    setSelectedMemoId(id);
    if (insert && id) {
      const memo = data.memos?.find(m => m.id === id);
      if (memo) {
        if (editorText && editorText.trim().length > 0) {
          const newId = `tab-${Date.now()}`;
          setTabs(prev => {
            const newTabs = [...prev, { id: newId, name: `📝 ${memo.name}`, pos: memo.content, neg: '', isMemo: true }];
            let normalCount = 0;
            return newTabs.map((t) => {
              if (t.isMemo) return t;
              normalCount++;
              return { ...t, name: `TAB ${String(normalCount).padStart(2, '0')}` };
            });
          });
          setActiveTabId(newId);
        } else {
          setTabs(prev => prev.map(t => {
            if (t.id === activeTabId) return { ...t, name: `📝 ${memo.name}`, pos: memo.content, isMemo: true };
            return t;
          }));
        }
      }
    }
  };
  const handleAddMemo = (name: string, content: string = '') => {
    const newMemo = { id: `memo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name, content };
    setData(prev => ({ ...prev, memos: [newMemo, ...(prev.memos || [])] }));
  };

  const handleImportMemos = (newItems: { name: string; content: string }[]) => {
    if (!newItems || newItems.length === 0) return;
    const newMemos: MasterPrompt[] = newItems.map((item, idx) => ({
      id: `memo_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`,
      name: item.name,
      content: item.content
    }));
    setData(prev => ({
      ...prev,
      memos: [...newMemos, ...(prev.memos || [])]
    }));
  };
  
  const handleDuplicateMemo = (id: string) => {
    setData(prev => {
      const original = (prev.memos || []).find(m => m.id === id);
      if (!original) return prev;
      const copy = { ...original, id: `memo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name: `${original.name} コピー` };
      return { ...prev, memos: [copy, ...(prev.memos || [])] };
    });
  };

  const handleUpdateMemo = (id: string, updates: Partial<MasterPrompt>) => {
    setData(prev => ({
      ...prev,
      memos: (prev.memos || []).map(m => m.id === id ? { ...m, ...updates } : m)
    }));
  };
  const handleDeleteMemo = (id: string) => {
    setData(prev => ({ ...prev, memos: (prev.memos || []).filter(m => m.id !== id) }));
    if (selectedMemoId === id) setSelectedMemoId(null);
  };
  const handleDeleteBulkMemo = (ids: string[]) => {
    const idSet = new Set(ids);
    setData(prev => ({ ...prev, memos: (prev.memos || []).filter(m => !idSet.has(m.id)) }));
    if (selectedMemoId && idSet.has(selectedMemoId)) setSelectedMemoId(null);
  };
  const handleDeleteAllMemo = () => {
    setData(prev => ({ ...prev, memos: [] }));
    setSelectedMemoId(null);
  };
  const handleMoveBulkMemos = (ids: string[], direction: 'top' | 'up' | 'down' | 'bottom') => {
    setData(prev => {
      const items = prev.memos || [];
      const idSet = new Set(ids);
      const selected = items.filter(m => idSet.has(m.id));
      const unselected = items.filter(m => !idSet.has(m.id));
      if (direction === 'top') {
        return { ...prev, memos: [...selected, ...unselected] };
      } else if (direction === 'bottom') {
        return { ...prev, memos: [...unselected, ...selected] };
      }
      return prev;
    });
  };
  const handleReorderMemos = (startIndex: number, endIndex: number) => {
    setData(prev => {
      const result = Array.from(prev.memos || []);
      const [removed] = result.splice(startIndex, 1);
      result.splice(endIndex, 0, removed);
      return { ...prev, memos: result };
    });
  };

  const appMinWidth = (isSidebarOpen ? sidebarWidth : 0) + 600;

  return (
    <div className={`h-screen flex flex-col overflow-hidden bg-bg-base transition-colors duration-300`} style={{ zoom: 1, minWidth: `${appMinWidth}px` }}>
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-2 border-b border-border-main bg-bg-panel h-14 shrink-0">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <div className="w-2.5 h-2.5 bg-accent-main"></div>
            <h1 className="font-mono font-bold text-sm sm:text-base tracking-widest text-text-main uppercase">{t('app_title', lang)}</h1>
          </div>
          <div className="h-4 w-px bg-border-main"></div>
          <span className="text-[10px] font-mono opacity-50 text-text-main hidden md:inline">{t('local_system_ready', lang)}</span>
        </div>
        <div className="flex items-center space-x-2">
          <button 
            onClick={() => setSidebarPosition(pos => pos === 'left' ? 'right' : 'left')}
            className="h-8 w-[116px] bg-bg-input hover:bg-bg-surface border border-border-main text-text-main transition-colors flex items-center justify-center gap-1.5 text-[10px] font-mono font-bold shrink-0"
            title={sidebarPosition === 'left' ? (lang === 'en' ? 'Move Sidebar to Right' : 'サイドバーを右側に配置') : (lang === 'en' ? 'Move Sidebar to Left' : 'サイドバーを左側に配置')}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>
              {sidebarPosition === 'left' ? (lang === 'en' ? 'SIDEBAR: L' : 'サイドバー: 左') : (lang === 'en' ? 'SIDEBAR: R' : 'サイドバー: 右')}
            </span>
          </button>
          {/* Theme Selector with Dropdown and Toggle */}
          <div className="relative shrink-0" ref={themeMenuRef}>
            <div className="flex items-center h-8 bg-bg-input border border-border-main hover:border-border-hover transition-colors">
              <button 
                onClick={handleToggleTheme}
                className="h-full px-2.5 flex items-center gap-1.5 text-[10px] font-mono font-bold text-text-main hover:bg-bg-surface transition-colors"
                title={lang === 'en' ? 'Click to cycle theme (Toggle)' : 'クリックでテーマ順送り切替（トグル）'}
              >
                <span 
                  className="w-2 h-2 shrink-0 border border-black/40" 
                  style={{ backgroundColor: THEME_DEFAULT_COLORS[theme]?.dotColor || '#64748B' }} 
                />
                <span className="uppercase tracking-wider">
                  {THEME_DEFAULT_COLORS[theme]?.label || theme.toUpperCase()}
                </span>
              </button>

              <div className="h-4 w-px bg-border-main" />

              <button 
                onClick={() => setIsThemeMenuOpen(prev => !prev)}
                className={`h-full px-1.5 flex items-center justify-center text-text-dim hover:text-text-main hover:bg-bg-surface transition-colors ${
                  isThemeMenuOpen ? 'bg-bg-surface text-text-main' : ''
                }`}
                title={lang === 'en' ? 'Select Theme Menu' : 'テーマ選択メニューを開く'}
              >
                {isThemeMenuOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Dropdown Menu */}
            {isThemeMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-bg-panel border border-border-main shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-100 flex flex-col font-mono">
                <div className="px-2.5 py-1.5 border-b border-border-main flex items-center gap-1.5 text-[9px] text-text-dim uppercase tracking-wider bg-bg-surface/50">
                  <Palette className="w-3 h-3 text-accent-main" />
                  <span>THEME SWITCH</span>
                </div>
                <div className="py-1">
                  {THEME_CYCLE.map((tName) => {
                    const config = THEME_DEFAULT_COLORS[tName];
                    const isSelected = theme === tName;
                    return (
                      <button
                        key={tName}
                        onClick={() => {
                          setTheme(tName);
                          setIsThemeMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 text-[10px] font-bold flex items-center justify-between text-left transition-colors ${
                          isSelected 
                            ? 'bg-accent-dim/30 text-text-main font-black' 
                            : 'text-text-dim hover:text-text-main hover:bg-bg-surface'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span 
                            className="w-2 h-2 shrink-0 border border-black/40" 
                            style={{ backgroundColor: config.dotColor }} 
                          />
                          <span className="uppercase tracking-wider">{config.label}</span>
                          {lang === 'ja' && (
                            <span className="text-[9px] opacity-60 font-normal">({config.nameJa})</span>
                          )}
                        </div>
                        {isSelected && <Check className="w-3 h-3 text-accent-main" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setIsColorSettingsOpen(true)}
            className="h-8 px-2.5 bg-bg-input hover:bg-bg-surface border border-border-main text-text-main transition-colors flex items-center justify-center gap-1.5 text-[10px] font-mono font-bold shrink-0 cursor-pointer"
            title={lang === 'en' ? 'Theme & Icon Color Settings' : 'テーマ別 アイコン・マーク色設定'}
          >
            <Palette className="w-3.5 h-3.5 text-accent-main shrink-0" />
            <span>{lang === 'en' ? 'Colors' : '色設定'}</span>
          </button>
          <button 
            onClick={() => setPaperMode(!paperMode)}
            className={`h-8 w-[138px] text-[10px] font-mono font-bold border transition-colors flex items-center justify-center shrink-0 ${
              paperMode 
                ? 'bg-text-main text-bg-base border-text-main' 
                : 'bg-bg-input hover:bg-bg-surface border-border-main text-text-main'
            }`}
            title={lang === 'en' ? 'Toggle Paper Mode' : 'ペーパーモード切り替え'}
          >
            {t('paper_mode', lang)}: {paperMode ? 'ON' : 'OFF'}
          </button>
          <button 
            onClick={() => setLang(l => l === 'en' ? 'ja' : 'en')}
            className="h-8 w-10 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors flex items-center justify-center shrink-0"
            title={lang === 'en' ? 'Switch Language' : '言語切り替え'}
          >
            {lang === 'en' ? 'JP' : 'EN'}
          </button>
          <button 
            onClick={toggleFullscreen}
            className="w-8 h-8 bg-bg-input hover:bg-bg-surface border border-border-main text-text-main transition-colors flex items-center justify-center shrink-0"
            title={isFullscreen ? (lang === 'en' ? 'Exit Fullscreen' : 'フルスクリーン解除') : (lang === 'en' ? 'Fullscreen' : 'フルスクリーン')}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Layout (2 Columns: Sidebar ⇄ Editor) */}
      <main className="flex-1 flex overflow-x-auto overflow-y-hidden">
        {(() => {
          const sidebarContent = (
            <aside 
              style={{ width: sidebarWidth, minWidth: sidebarWidth, maxWidth: sidebarWidth }} 
              className={`bg-bg-panel flex flex-col shrink-0 relative overflow-hidden ${
                sidebarPosition === 'left' ? 'border-r border-border-main' : 'border-l border-border-main'
              }`}
            >
              {/* Resize handle */}
              <div 
                onMouseDown={startSidebarResize}
                className={`group absolute top-0 w-1.5 h-full cursor-col-resize z-20 flex justify-center ${
                  sidebarPosition === 'left' ? 'right-0 -mr-[2px]' : 'left-0 -ml-[2px]'
                }`}
              >
                <div className="w-[1px] h-full bg-transparent group-hover:bg-text-dim/45 group-active:bg-text-dim/75 transition-colors" />
              </div>

              {/* Sidebar Header: Workspace Mode Switcher + Main Navigation Tabs */}
              <div className="p-2 bg-bg-panel border-b border-border-main shrink-0 overflow-hidden flex flex-col gap-1.5">
                {/* Workspace Mode Tabs (Character vs Object & Space) */}
                <div className="flex w-full bg-bg-base border border-border-main p-0.5 gap-0.5 text-[10px] font-mono uppercase tracking-wider">
                  <button
                    onClick={() => setWorkspaceMode('character')}
                    className={`flex-1 py-1 px-2 border font-bold transition-colors text-center flex items-center justify-center gap-1.5 cursor-pointer ${
                      workspaceMode === 'character'
                        ? (theme === 'mono' ? 'bg-black text-white border-black' : ((theme === 'peper' || (theme as string) === 'paper') ? 'bg-[#73634F] text-white border-[#73634F]' : 'bg-bg-surface text-text-main border-text-main'))
                        : 'border-transparent text-text-dim hover:text-text-main'
                    }`}
                  >
                    <User className="w-3 h-3 shrink-0" />
                    <span className="truncate">{t('workspace_character', lang)}</span>
                  </button>
                  <button
                    onClick={() => setWorkspaceMode('object_space')}
                    className={`flex-1 py-1 px-2 border font-bold transition-colors text-center flex items-center justify-center gap-1.5 cursor-pointer ${
                      workspaceMode === 'object_space'
                        ? (theme === 'mono' ? 'bg-black text-white border-black' : ((theme === 'peper' || (theme as string) === 'paper') ? 'bg-[#73634F] text-white border-[#73634F]' : 'bg-bg-surface text-text-main border-text-main'))
                        : 'border-transparent text-text-dim hover:text-text-main'
                    }`}
                  >
                    <Box className="w-3 h-3 shrink-0" />
                    <span className="truncate">{t('workspace_object_space', lang)}</span>
                  </button>
                </div>

                <div className="flex w-full bg-bg-base border border-border-main p-1 gap-1 text-[11px] font-mono uppercase tracking-wider">
                  <button 
                    onClick={() => {
                      setSidebarTab('parts');
                      setActiveVariationTab('parts');
                    }}
                    className={`flex-1 py-1.5 px-2 border font-bold transition-colors text-center flex items-center justify-center gap-1.5 ${
                      sidebarTab === 'parts' 
                        ? (theme === 'mono' ? 'bg-black text-white border-black' : ((theme === 'peper' || (theme as string) === 'paper') ? 'bg-[#73634F] text-white border-[#73634F]' : 'bg-bg-surface text-text-main border-text-main')) 
                        : 'border-transparent text-text-dim hover:text-text-main'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{t('parts_settings', lang)}</span>
                  </button>
                  <button 
                    onClick={() => setSidebarTab('master')}
                    className={`flex-1 py-1.5 px-2 border font-bold transition-colors text-center flex items-center justify-center gap-1.5 ${
                      sidebarTab === 'master' 
                        ? (theme === 'mono' ? 'bg-black text-white border-black' : ((theme === 'peper' || (theme as string) === 'paper') ? 'bg-[#73634F] text-white border-[#73634F]' : 'bg-bg-surface text-text-main border-text-main')) 
                        : 'border-transparent text-text-dim hover:text-text-main'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{t('prompt_settings', lang)}</span>
                  </button>
                  <button 
                    onClick={() => {
                      setSidebarTab('memo');
                    }}
                    className={`flex-1 py-1.5 px-2 border font-bold transition-colors text-center flex items-center justify-center gap-1.5 ${
                      sidebarTab === 'memo' 
                        ? (theme === 'mono' ? 'bg-black text-white border-black' : ((theme === 'peper' || (theme as string) === 'paper') ? 'bg-[#73634F] text-white border-[#73634F]' : 'bg-bg-surface text-text-main border-text-main')) 
                        : 'border-transparent text-text-dim hover:text-text-main'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{t('prompt_memo', lang)}</span>
                  </button>
                </div>
              </div>

              {/* Sidebar Body */}
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {sidebarTab === 'parts' && (
                  <VariationColumn
                    workspaceMode={workspaceMode}
                    otherModeSectionNames={workspaces[otherMode].customSectionNames}
                    sectionOrder={sectionOrder}
                    onChangeSectionOrder={handleChangeSectionOrder}
                    onMovePartsToOtherMode={handleMovePartsToOtherMode}
                    onMoveCategoriesToOtherMode={handleMoveCategoriesToOtherMode}
                    mixerCombinations={mixerCombinations}
                    onUpdateMixerCombinations={handleUpdateMixerCombinations}
                    onImportLegacyMixerToParts={handleImportLegacyMixerToParts}
                    parts={data.parts}
                    customCategories={data.customCategories}
                    customSectionNames={data.customSectionNames}
                    onRenameSection={handleRenameSection}
                    onAddCategory={handleAddCategory}
                    onRenameCategory={handleRenameCategory}
                    onDeleteCategory={handleDeleteCategory}
                    onDeleteCategoriesBulk={handleDeleteCategoriesBulk}
                    onMoveCategoriesBulk={handleMoveBulkCategories}
                    onReorderCategory={handleReorderCategory}
                    selectedIds={selectedPartIds}
                    onTogglePart={handleTogglePart}
                    onTogglePin={handleTogglePin}
                    onTogglePartNegative={handleTogglePartNegative}
                    onAdd={handleAddPart}
                    onUpdate={handleUpdatePart}
                    onDuplicate={handleDuplicatePart}
                    onDelete={handleDeletePart}
                    onDeleteBulk={handleDeleteBulkParts}
                    onDeleteAll={handleDeleteAllParts}
                    onReorder={handleReorderParts}
                    onCopyToMaster={(part) => setSaveMasterFromPartData({ name: part.name, content: part.content })}
                    onCopyBulkToMaster={(items) => setSaveMasterFromPartData({ items: items.map(i => ({name: i.name, content: i.content})) })}
                    onMixAttributes={handleMixAttributes}
                    lang={lang}
                    theme={theme}
                    activeTab={activeVariationTab}
                    setActiveTab={setActiveVariationTab}
                    onExport={handleExportParts}
                    onImportFileSelect={handleImportPartsFile}
                  />
                )}

                {sidebarTab === 'master' && (
                  <MasterColumn
                    workspaceMode={workspaceMode}
                    customSectionNames={data.customSectionNames}
                    onMoveBulkToOtherMode={handleMoveMasterOrNegativeToOtherMode}
                    theme={theme}
                    cardPaperMode={sidebarCardPaperMode}
                    onToggleCardPaperMode={() => setSidebarCardPaperMode(prev => !prev)}
                    masters={data.masters}
                    negatives={data.negatives}
                    selectedId={selectedMasterId}
                    selectedNegativeId={selectedNegativeId}
                    onSelect={handleSelectMasterId}
                    onSelectNegative={handleSelectNegativeId}
                    onAdd={handleAddMaster}
                    onAddNegative={handleAddNegative}
                    onUpdate={handleUpdateMaster}
                    onUpdateNegative={handleUpdateNegative}
                    onDuplicate={handleDuplicateMaster}
                    onDuplicateNegative={handleDuplicateNegative}
                    onDelete={handleDeleteMaster}
                    onDeleteNegative={handleDeleteNegative}
                    onDeleteBulk={handleDeleteBulkMaster}
                    onDeleteBulkNegative={handleDeleteBulkNegative}
                    onDeleteAll={handleDeleteAllMaster}
                    onDeleteAllNegative={handleDeleteAllNegative}
                    onMoveBulk={handleMoveBulkMasters}
                    onMoveBulkNegative={handleMoveBulkNegatives}
                    onReorder={handleReorderMasters}
                    onReorderNegative={handleReorderNegatives}
                    onCopyToPart={(master) => setSavePartFromMasterData({ name: master.name, content: master.content })}
                    onCopyBulkToPart={(masters) => setSavePartFromMasterData({ items: masters.map(m => ({ name: m.name, content: m.content })) })}
                    onCopyBulkToPartDirect={(masters, category, section) => {
                      masters.forEach(m => handleAddPart(category, section, m.name, m.content));
                    }}
                    uniqueCategories={uniqueCategories}
                    activeTab={activeMasterTab}
                    setActiveTab={setActiveMasterTab}
                    onExport={() => handleExportMaster(activeMasterTab)}
                    onImportFileSelect={(file) => handlePrepareComparisonImport(file, activeMasterTab)}
                    lang={lang}
                  />
                )}

                {sidebarTab === 'memo' && (
                  <MemoColumn
                    workspaceMode={workspaceMode}
                    onMoveBulkToOtherMode={handleMoveMemosToOtherMode}
                    theme={theme}
                    cardPaperMode={sidebarCardPaperMode}
                    onToggleCardPaperMode={() => setSidebarCardPaperMode(prev => !prev)}
                    masters={data.memos || []}
                    selectedId={selectedMemoId}
                    onSelect={handleSelectMemoId}
                    onAdd={handleAddMemo}
                    onImportFiles={handleImportMemos}
                    onUpdate={handleUpdateMemo}
                    onDuplicate={handleDuplicateMemo}
                    onDelete={handleDeleteMemo}
                    onDeleteBulk={handleDeleteBulkMemo}
                    onDeleteAll={handleDeleteAllMemo}
                    onMoveBulk={handleMoveBulkMemos}
                    onReorder={handleReorderMemos}
                    onExport={handleExportMemos}
                    onImportFileSelect={(file) => handlePrepareComparisonImport(file, 'memo')}
                    lang={lang}
                  />
                )}
              </div>

              {/* Sidebar Footer: Data Management & Export Directory (Drawer slides upward above fixed bottom bar) */}
              <div className="border-t border-border-main bg-bg-panel shrink-0 flex flex-col">
                {isDataManagementOpen && (
                  <div className="p-3 border-b border-border-main flex flex-col gap-2.5 bg-bg-panel max-h-[440px] overflow-y-auto sidebar-scrollbar animate-in fade-in slide-in-from-bottom-2 duration-150">
                    <div className="bg-bg-input border border-border-main p-2 flex flex-col">
                      <div className="flex justify-between items-center mb-1.5">
                        <span className="text-[10px] font-mono text-text-main font-bold tracking-widest">{t('drive_destination', lang)}</span>
                        <div className="flex space-x-1">
                          <button onClick={handleChangeExportDir} className="text-[10px] font-mono text-text-main font-bold hover:text-accent-main transition-colors">{t('change', lang)}</button>
                          {exportDirectoryName && (
                            <>
                              <button onClick={handleResumeFromDir} className="text-[10px] font-mono text-text-main font-bold hover:text-accent-main transition-colors">(RESUME)</button>
                              <button onClick={handleClearExportDir} className="text-[10px] font-mono text-text-main font-bold hover:text-accent-main transition-colors">(CLEAR)</button>
                            </>
                          )}
                        </div>
                      </div>
                      <button 
                        onClick={handleChangeExportDir}
                        className={`w-full text-center px-2 py-1.5 bg-bg-panel border border-border-main text-[10px] font-mono truncate transition-colors ${theme === 'mono' ? 'hover:bg-gray-500 hover:text-white text-text-main' : 'hover:bg-border-main text-text-main'}`}
                      >
                        {exportDirectoryName || t('not_set', lang)}
                      </button>
                    </div>

                    {/* Side-by-side Mode Dedicated Import / Export / Reset (Left: Character, Right: Object & Space) */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border-main">
                      {/* Left Column: Character Mode */}
                      <div className="border border-border-main bg-bg-base/50 p-2 flex flex-col gap-1.5 min-w-0">
                        <div className="flex items-center justify-center gap-1 text-[10px] font-mono text-text-main font-bold uppercase tracking-wider pb-1 border-b border-border-main">
                          <User className="w-3 h-3 shrink-0" />
                          <span className="truncate">{lang === 'en' ? 'Character' : '人物データ専用'}</span>
                        </div>
                        <label className="w-full flex items-center justify-center px-2 py-1.5 text-[10px] font-mono font-bold border transition-colors cursor-pointer bg-bg-input hover:bg-bg-surface text-text-main border-border-main">
                          {lang === 'en' ? 'Import' : 'インポート'}
                          <input type="file" accept=".json" className="hidden" onChange={(e) => handleImportOverall(e, 'character')} />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleExportForMode('character')}
                          className="w-full flex items-center justify-center px-2 py-1.5 text-[10px] font-mono font-bold border transition-colors cursor-pointer bg-bg-input hover:bg-bg-surface text-text-main border-border-main"
                        >
                          {lang === 'en' ? 'Export' : 'エクスポート'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetMode('character')}
                          className="w-full px-2 py-1 text-[10px] font-mono border border-border-main bg-bg-panel hover:bg-bg-surface text-text-dim hover:text-text-main transition-colors cursor-pointer truncate"
                        >
                          {lang === 'en' ? 'Reset Default' : '初期設定に戻す'}
                        </button>
                      </div>

                      {/* Right Column: Object & Space Mode */}
                      <div className="border border-border-main bg-bg-base/50 p-2 flex flex-col gap-1.5 min-w-0">
                        <div className="flex items-center justify-center gap-1 text-[10px] font-mono text-text-main font-bold uppercase tracking-wider pb-1 border-b border-border-main">
                          <Box className="w-3 h-3 shrink-0" />
                          <span className="truncate">{lang === 'en' ? 'Object & Space' : '物体と空間専用'}</span>
                        </div>
                        <label className="w-full flex items-center justify-center px-2 py-1.5 text-[10px] font-mono font-bold border transition-colors cursor-pointer bg-bg-input hover:bg-bg-surface text-text-main border-border-main">
                          {lang === 'en' ? 'Import' : 'インポート'}
                          <input type="file" accept=".json" className="hidden" onChange={(e) => handleImportOverall(e, 'object_space')} />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleExportForMode('object_space')}
                          className="w-full flex items-center justify-center px-2 py-1.5 text-[10px] font-mono font-bold border transition-colors cursor-pointer bg-bg-input hover:bg-bg-surface text-text-main border-border-main"
                        >
                          {lang === 'en' ? 'Export' : 'エクスポート'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetMode('object_space')}
                          className="w-full px-2 py-1 text-[10px] font-mono border border-border-main bg-bg-panel hover:bg-bg-surface text-text-dim hover:text-text-main transition-colors cursor-pointer truncate"
                        >
                          {lang === 'en' ? 'Reset Default' : '初期設定に戻す'}
                        </button>
                      </div>
                    </div>

                    {/* All Data (Both Modes) */}
                    <div className="flex flex-col gap-1.5 pt-1.5 border-t border-border-main">
                      <div className="text-[10px] font-mono text-text-dim text-center uppercase tracking-wider font-bold">
                        {lang === 'en' ? 'All Data (Both Modes)' : '全体 (人物 ＋ 物体と空間 全て)'}
                      </div>
                      <div className="flex gap-1.5">
                        <label className="flex-1 flex items-center justify-center px-2 py-1.5 text-[10px] font-mono font-bold border transition-colors cursor-pointer bg-bg-input hover:bg-bg-surface text-text-main border-border-main">
                          {lang === 'en' ? 'Import (All)' : 'インポート (全体)'}
                          <input type="file" accept=".json" className="hidden" onChange={(e) => handleImportOverall(e, 'auto')} />
                        </label>
                        <button 
                          type="button"
                          onClick={handleExportOverall} 
                          className="flex-1 flex items-center justify-center px-2 py-1.5 text-[10px] font-mono font-bold border transition-colors cursor-pointer bg-text-main text-bg-base border-text-main hover:opacity-80"
                        >
                          {lang === 'en' ? 'Export (All)' : 'エクスポート (全体)'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 pt-2 border-t border-border-main">
                      <div className="text-[10px] font-mono text-red-500/80 text-center uppercase tracking-wider font-bold">
                        {lang === 'en'
                          ? `Delete Data (${workspaceMode === 'character' ? t('workspace_character', lang) : t('workspace_object_space', lang)})`
                          : `データ削除 (${workspaceMode === 'character' ? t('workspace_character', lang) : t('workspace_object_space', lang)})`}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={data.parts.length === 0}
                          onClick={() => setConfirmDeleteScope('parts')}
                          className="px-2 py-1.5 bg-bg-input border border-dashed border-red-500/40 text-[10px] font-mono text-red-500 hover:bg-red-500 hover:text-white disabled:opacity-35 disabled:hover:bg-bg-input disabled:hover:text-red-500 transition-colors cursor-pointer disabled:cursor-not-allowed truncate"
                        >
                          {lang === 'en' ? `Parts (${data.parts.length})` : `パーツ全削除 (${data.parts.length})`}
                        </button>
                        <button
                          type="button"
                          disabled={data.masters.length === 0}
                          onClick={() => setConfirmDeleteScope('masters')}
                          className="px-2 py-1.5 bg-bg-input border border-dashed border-red-500/40 text-[10px] font-mono text-red-500 hover:bg-red-500 hover:text-white disabled:opacity-35 disabled:hover:bg-bg-input disabled:hover:text-red-500 transition-colors cursor-pointer disabled:cursor-not-allowed truncate"
                        >
                          {lang === 'en' ? `Master (${data.masters.length})` : `マスター全削除 (${data.masters.length})`}
                        </button>
                        <button
                          type="button"
                          disabled={(data.negatives || []).length === 0}
                          onClick={() => setConfirmDeleteScope('negatives')}
                          className="px-2 py-1.5 bg-bg-input border border-dashed border-red-500/40 text-[10px] font-mono text-red-500 hover:bg-red-500 hover:text-white disabled:opacity-35 disabled:hover:bg-bg-input disabled:hover:text-red-500 transition-colors cursor-pointer disabled:cursor-not-allowed truncate"
                        >
                          {lang === 'en' ? `Negative (${(data.negatives || []).length})` : `ネガティブ全削除 (${(data.negatives || []).length})`}
                        </button>
                        <button
                          type="button"
                          disabled={(data.memos || []).length === 0}
                          onClick={() => setConfirmDeleteScope('memos')}
                          className="px-2 py-1.5 bg-bg-input border border-dashed border-red-500/40 text-[10px] font-mono text-red-500 hover:bg-red-500 hover:text-white disabled:opacity-35 disabled:hover:bg-bg-input disabled:hover:text-red-500 transition-colors cursor-pointer disabled:cursor-not-allowed truncate"
                        >
                          {lang === 'en' ? `Memo (${(data.memos || []).length})` : `メモ全削除 (${(data.memos || []).length})`}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Always-fixed bottom bar with Data Management */}
                <div className="w-full flex items-stretch border-t border-border-main bg-bg-input/60">
                  <button 
                    onClick={() => setIsDataManagementOpen(!isDataManagementOpen)}
                    className="flex-1 px-3 py-2.5 flex items-center justify-between text-[11px] font-mono font-bold text-text-main hover:bg-border-main/50 transition-colors select-none cursor-pointer"
                    title={isDataManagementOpen ? (lang === 'en' ? 'Collapse Data Management' : 'データ管理を閉じる') : (lang === 'en' ? 'Expand Data Management' : 'データ管理を開く')}
                  >
                    <span className="flex items-center gap-1.5 tracking-wide truncate">
                      <HardDrive className="w-4 h-4 text-accent-main shrink-0" />
                      <span className="truncate">{lang === 'en' ? 'Data & Drive' : 'データ・ドライブ'}</span>
                    </span>
                    <div className="flex items-center gap-1 text-[10px] font-mono text-text-dim shrink-0">
                      <span>{isDataManagementOpen ? (lang === 'en' ? '[CLOSE]' : '[閉じる]') : (lang === 'en' ? '[OPEN]' : '[開く]')}</span>
                      {isDataManagementOpen ? <ChevronDown className="w-3.5 h-3.5 text-text-main" /> : <ChevronUp className="w-3.5 h-3.5 text-text-main" />}
                    </div>
                  </button>
                </div>
              </div>
            </aside>
          );

          const toggleButton = (
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="self-center shrink-0 z-20 flex items-center justify-center w-5 h-24 bg-bg-panel hover:bg-bg-input text-text-main border border-border-main shadow-md transition-colors"
              title={isSidebarOpen ? (lang === 'en' ? 'Collapse Sidebar' : 'サイドバーを閉じる') : (lang === 'en' ? 'Open Sidebar' : 'サイドバーを開く')}
            >
              {sidebarPosition === 'left' ? (
                isSidebarOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />
              ) : (
                isSidebarOpen ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          );

          const editorSection = (
            <section className="flex-1 flex flex-col bg-bg-base relative min-w-0" style={{ minWidth: '550px' }}>
              <PreviewColumn
                workspaceMode={workspaceMode}
                selectedMasterId={selectedMasterId}
                selectedMasterName={selectedMasterId ? data.masters.find(m => m.id === selectedMasterId)?.name : undefined}
                selectedNegativeId={selectedNegativeId}
                selectedNegativeName={selectedNegativeId ? data.negatives?.find(m => m.id === selectedNegativeId)?.name : undefined}
                selectedPartId={activePartId || undefined}
                selectedPartName={activePartId ? data.parts.find(p => p.id === activePartId)?.name : undefined}
                tabs={tabs}
                activeTabId={activeTabId}
                isMemoTab={activeTab.isMemo}
                hideNegativeArea={Boolean(activeTab.isMemo) || sidebarTab === 'memo'}
                onTabChange={handleTabChange}
                onTabAdd={handleTabAdd}
                onTabClose={handleTabClose}
                onTabsClear={handleTabsClear}
                onTabsDeleteBulk={handleTabsDeleteBulk}
                onTabReorder={handleTabReorder}
                editorText={editorText}
                setEditorText={setEditorText}
                negativeEditorText={negativeEditorText}
                setNegativeEditorText={setNegativeEditorText}
                activeEditor={activeEditor}
                setActiveEditor={setActiveEditor}
                findText={findText}
                setFindText={setFindText}
                replaceText={replaceText}
                setReplaceText={setReplaceText}
                findCursorPos={findCursorPos}
                setFindCursorPos={setFindCursorPos}
                findSelectionEnd={findSelectionEnd}
                setFindSelectionEnd={setFindSelectionEnd}
                replaceCursorPos={replaceCursorPos}
                setReplaceCursorPos={setReplaceCursorPos}
                replaceSelectionEnd={replaceSelectionEnd}
                setReplaceSelectionEnd={setReplaceSelectionEnd}
                positiveCursorPos={positiveCursorPos}
                negativeCursorPos={negativeCursorPos}
                positiveSelectionEnd={positiveSelectionEnd}
                negativeSelectionEnd={negativeSelectionEnd}
                setPositiveCursorPos={setPositiveCursorPos}
                setNegativeCursorPos={setNegativeCursorPos}
                setPositiveSelectionEnd={setPositiveSelectionEnd}
                setNegativeSelectionEnd={setNegativeSelectionEnd}
                onSaveAsMaster={handleSaveAsMaster}
                onSaveAsPart={(name, content, category, section, items, isUpdate) => {
                  if (items && items.length > 0) {
                    setData(prev => {
                      const newParts: VariationPart[] = items.map((item, i) => ({
                        id: `p_${Date.now()}_${i}_${Math.random().toString(36).substr(2, 9)}`,
                        name: item.name,
                        content: item.content,
                        category,
                        section: section as 1 | 2 | 3 | 4 | 5,
                        isPinned: false
                      }));
                      return { ...prev, parts: [...newParts, ...prev.parts] };
                    });
                  } else {
                    const selectedPartId = selectedPartIds.size === 1 ? Array.from<string>(selectedPartIds)[0] : null;
                    if (isUpdate && selectedPartId) {
                      handleUpdatePart(selectedPartId, { name, content, category, section: section as 1|2|3|4|5 });
                    } else {
                      handleAddPart(category, section, name, content);
                    }
                  }
                }}
                onSaveAsMemo={(name, content, isUpdate) => {
                  if (isUpdate && selectedMemoId) {
                    handleUpdateMemo(selectedMemoId, { name, content });
                  } else {
                    const newMemo = { id: `memo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, name, content };
                    setData(prev => ({ ...prev, memos: [newMemo, ...(prev.memos || [])] }));
                    setSelectedMemoId(newMemo.id);
                  }
                }}
                selectedMemoId={selectedMemoId}
                selectedMemoName={data.memos?.find(m => m.id === selectedMemoId)?.name || ''}
                uniqueCategories={uniqueCategories}
                customSectionNames={data.customSectionNames}
                activeMasterTab={activeMasterTab}
                lang={lang}
                paperMode={paperMode}
                theme={theme}
                undo={undo}
                redo={redo}
                canUndo={canUndo}
                canRedo={canRedo}
                autoOptimize={autoOptimize}
                onToggleAutoOptimize={() => setAutoOptimize(prev => !prev)}
              />
            </section>
          );

          return (
            <>
              {sidebarPosition === 'left' ? (
                <>
                  {isSidebarOpen && sidebarContent}
                  {toggleButton}
                  {editorSection}
                </>
              ) : (
                <>
                  {editorSection}
                  {toggleButton}
                  {isSidebarOpen && sidebarContent}
                </>
              )}
            </>
          );
        })()}

        {/* Modals */}
        <SavePartModal
          isOpen={savePartFromMasterData !== null}
          content={savePartFromMasterData?.content || ''}
          defaultName={savePartFromMasterData?.name || ''}
          items={savePartFromMasterData?.items}
          categories={uniqueCategories}
          customSectionNames={data.customSectionNames}
          workspaceMode={workspaceMode}
          onConfirm={(name, category, section, items) => {
            if (items && items.length > 0) {
              items.forEach(item => {
                handleAddPart(category, section, item.name, item.content);
              });
            } else {
              handleAddPart(category, section, name, savePartFromMasterData?.content || '');
            }
            setSavePartFromMasterData(null);
          }}
          onCancel={() => setSavePartFromMasterData(null)}
          lang={lang}
        />

        <SaveMasterModal
          isOpen={saveMasterFromPartData !== null}
          content={saveMasterFromPartData?.content || ''}
          defaultTitle={saveMasterFromPartData?.name || ''}
          items={saveMasterFromPartData?.items}
          isNegative={false}
          onConfirm={(title, content, isNegative, items, negativeContent) => {
            if (items && items.length > 0) {
              items.forEach(item => {
                handleSaveAsMaster(item.name, item.content, isNegative);
              });
            } else {
              handleSaveAsMaster(title, content, isNegative, negativeContent);
            }
            setSaveMasterFromPartData(null);
          }}
          onCancel={() => setSaveMasterFromPartData(null)}
          lang={lang}
        />
      </main>

      {/* Footer Status Bar */}
      <footer className="h-8 border-t border-border-main bg-bg-panel flex items-center px-4 justify-between shrink-0">
        <div className="flex items-center space-x-4">
          <span className="text-[9px] font-mono text-green-500">● {t('local_system_ready', lang)}</span>
          <span className="text-[9px] font-mono text-text-dim">{t('latency', lang)}: 0.04ms</span>
        </div>
        <div className="flex space-x-4">
          <span className="text-[9px] font-mono text-text-dim uppercase">{t('cpu', lang)}: 12%</span>
          <span className="text-[9px] font-mono text-text-dim uppercase">{t('mem', lang)}: 1.4GB</span>
          <span className="text-[9px] font-mono text-text-main">{new Date().toISOString().slice(0, 19).replace('T', ' ')}</span>
        </div>
      </footer>
      {saveSuccessMessage && (
        <div className="fixed bottom-10 right-10 bg-accent-main text-white px-4 py-2 shadow-lg text-sm font-bold font-mono z-50 flex items-center space-x-2 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <Check className="w-4 h-4" />
          <span>{saveSuccessMessage}</span>
        </div>
      )}
      
      {iframeWarning && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-bg-panel border border-border-main p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-sm font-bold text-text-main mb-4 uppercase">機能制限のお知らせ</h3>
            <p className="text-xs text-text-main leading-relaxed mb-6">
              AI Studioのプレビュー画面（iframe）の中では、セキュリティの制限によりフォルダを選択するダイアログを表示することができません。
              <br/><br/>
              右上の「新しいタブで開く」アイコン（矢印のマーク）をクリックして、<strong>新しいタブでアプリを開き直してから</strong>、再度設定をお試しください。
            </p>
            <div className="flex justify-end">
              <button
                onClick={() => setIframeWarning(false)}
                className="px-4 py-2 bg-text-main text-bg-base text-xs hover:opacity-80 transition-opacity"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {importErrorMessage && (
        <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-bg-panel border border-border-main p-6 max-w-md w-full shadow-2xl font-mono">
            <h3 className="text-sm font-bold text-text-main mb-3 uppercase">
              {lang === 'en' ? 'Import Blocked' : 'インポートを中止しました'}
            </h3>
            <p className="text-xs text-text-main leading-relaxed mb-6 whitespace-pre-wrap">
              {importErrorMessage}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setImportErrorMessage(null)}
                className="px-4 py-2 bg-text-main text-bg-base text-xs font-bold hover:opacity-80 transition-opacity cursor-pointer"
              >
                {lang === 'en' ? 'Close' : '閉じる'}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {comparisonImportState && (
        <PromptComparisonImportModal
          isOpen={comparisonImportState.isOpen}
          onClose={() => setComparisonImportState(null)}
          type={comparisonImportState.type}
          existingItems={comparisonImportState.existing}
          incomingRawItems={comparisonImportState.incoming}
          onApply={(params) => handleApplyComparisonImport(params, comparisonImportState.type)}
          lang={lang}
        />
      )}

      {partComparisonImportState && (
        <PartComparisonImportModal
          isOpen={partComparisonImportState.isOpen}
          onClose={() => setPartComparisonImportState(null)}
          existingParts={partComparisonImportState.existingParts}
          incomingParts={partComparisonImportState.incomingParts}
          incomingCustomCategories={partComparisonImportState.incomingCustomCategories}
          customSectionNames={data.customSectionNames}
          workspaceMode={workspaceMode}
          onApply={(params) => handleApplyPartComparisonImport(params, partComparisonImportState.importedMixerData)}
          lang={lang}
        />
      )}

      <OverallImportModal
        isOpen={pendingOverallImport !== null}
        summary={pendingOverallImport?.summary || null}
        onConfirm={(includeTabs) => {
          if (pendingOverallImport) {
            applyOverallImport(pendingOverallImport.parsed, pendingOverallImport.filename, {
              includeTabs,
              targetMode: pendingOverallImport.targetMode,
            });
          }
          setPendingOverallImport(null);
        }}
        onCancel={() => setPendingOverallImport(null)}
        lang={lang}
      />

      <ColorSettingsModal
        isOpen={isColorSettingsOpen}
        onClose={() => setIsColorSettingsOpen(false)}
        currentTheme={theme}
        lang={lang}
        onColorsUpdated={() => {
          applyThemeColors(theme);
        }}
      />

      <ConfirmModal
        isOpen={confirmDeleteScope !== null}
        message={(() => {
          const modeLabel = workspaceMode === 'character' ? t('workspace_character', lang) : t('workspace_object_space', lang);
          if (confirmDeleteScope === 'parts') {
            return lang === 'en'
              ? `Delete ALL Parts (${data.parts.length}) in "${modeLabel}"? Other tabs and the other workspace mode will not be affected. This cannot be undone.`
              : `「${modeLabel}」内のパーツ（${data.parts.length}件）を全て削除してもよろしいですか？（他のタブや別モードのデータには影響しません。この操作は取り消せません）`;
          }
          if (confirmDeleteScope === 'masters') {
            return lang === 'en'
              ? `Delete ALL Master Prompts (${data.masters.length}) in "${modeLabel}"? Other tabs and the other workspace mode will not be affected. This cannot be undone.`
              : `「${modeLabel}」内のマスタープロンプト（${data.masters.length}件）を全て削除してもよろしいですか？（他のタブや別モードのデータには影響しません。この操作は取り消せません）`;
          }
          if (confirmDeleteScope === 'negatives') {
            return lang === 'en'
              ? `Delete ALL Negative Prompts (${(data.negatives || []).length}) in "${modeLabel}"? Other tabs and the other workspace mode will not be affected. This cannot be undone.`
              : `「${modeLabel}」内のネガティブプロンプト（${(data.negatives || []).length}件）を全て削除してもよろしいですか？（他のタブや別モードのデータには影響しません。この操作は取り消せません）`;
          }
          if (confirmDeleteScope === 'memos') {
            return lang === 'en'
              ? `Delete ALL Prompt Memos (${(data.memos || []).length}) in "${modeLabel}"? Other tabs and the other workspace mode will not be affected. This cannot be undone.`
              : `「${modeLabel}」内のプロンプトメモ（${(data.memos || []).length}件）を全て削除してもよろしいですか？（他のタブや別モードのデータには影響しません。この操作は取り消せません）`;
          }
          return '';
        })()}
        onConfirm={() => {
          if (confirmDeleteScope === 'parts') handleDeleteAllParts();
          else if (confirmDeleteScope === 'masters') handleDeleteAllMaster();
          else if (confirmDeleteScope === 'negatives') handleDeleteAllNegative();
          else if (confirmDeleteScope === 'memos') handleDeleteAllMemo();
          setConfirmDeleteScope(null);
        }}
        onCancel={() => setConfirmDeleteScope(null)}
        lang={lang}
      />

      <ConfirmModal
        isOpen={confirmResetMode !== null}
        message={(() => {
          if (!confirmResetMode) return '';
          const modeLabel = confirmResetMode === 'character' ? t('workspace_character', lang) : t('workspace_object_space', lang);
          return lang === 'en'
            ? `Reset "${modeLabel}" (Parts, Masters, Negatives, Memos, Categories, Section Names) to initial default settings? Your editor tabs and the other workspace mode will not be changed.`
            : `「${modeLabel}」のデータ（パーツ・マスター・ネガティブ・メモ・カテゴリー・セクション名）を初期設定に戻しますか？（エディターのタブ内容や、もう一方のモードのデータは変更されません）`;
        })()}
        onConfirm={() => {
          if (confirmResetMode) {
            handleResetWorkspaceToDefault(confirmResetMode);
          }
          setConfirmResetMode(null);
        }}
        onCancel={() => setConfirmResetMode(null)}
        lang={lang}
      />
        
      <Toast 
        message={toastMessage?.msg || ''} 
        isVisible={toastMessage !== null} 
        onClose={() => setToastMessage(null)} 
      />

    </div>
  );
}