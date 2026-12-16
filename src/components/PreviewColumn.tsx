import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trash2, ChevronDown, Save, PlusSquare, Undo2, Redo2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RotateCcw, ArrowDown, ArrowUp, Copy, Plus, X, List, ArrowRightLeft, Search, CheckSquare, Square, GripVertical, User, Box } from 'lucide-react';
import { Language, t } from '../i18n';
import { SavePartModal } from './SavePartModal';
import { SaveMasterModal } from './SaveMasterModal';
import { SaveMemoModal } from './SaveMemoModal';
import { ConfirmModal } from './ConfirmModal';
import { extractMetadataFromImage } from '../utils/imageMetadata';
import { calculateCursorPos } from '../utils/cursorUtils';
import { safeStorage } from '../utils/safeStorage';
import { WorkspaceMode } from '../types';


interface PreviewColumnProps {
  workspaceMode?: WorkspaceMode;
  tabs?: { id: string, name: string, pos: string, neg: string, isMemo?: boolean }[];
  activeTabId?: string;
  isMemoTab?: boolean;
  hideNegativeArea?: boolean;
  onTabChange?: (id: string) => void;
  onTabAdd?: () => void;
  onTabClose?: (id: string) => void;
  onTabsClear?: () => void;
  onTabsDeleteBulk?: (ids: string[]) => void;
  onTabReorder?: (fromIndex: number, toIndex: number) => void;
  editorText: string;
  setEditorText: React.Dispatch<React.SetStateAction<string>>;
  negativeEditorText: string;
  setNegativeEditorText: React.Dispatch<React.SetStateAction<string>>;
  positiveCursorPos: number | null;
  negativeCursorPos: number | null;
  positiveSelectionEnd?: number | null;
  negativeSelectionEnd?: number | null;
  setPositiveCursorPos: (pos: number) => void;
  setNegativeCursorPos: (pos: number) => void;
  setPositiveSelectionEnd?: (pos: number) => void;
  setNegativeSelectionEnd?: (pos: number) => void;
  activeEditor: 'positive' | 'negative' | 'find' | 'replace';
  findText: string;
  setFindText: React.Dispatch<React.SetStateAction<string>>;
  replaceText: string;
  setReplaceText: React.Dispatch<React.SetStateAction<string>>;
  findCursorPos: number | null;
  replaceCursorPos: number | null;
  findSelectionEnd: number | null;
  replaceSelectionEnd: number | null;
  setFindCursorPos: (pos: number) => void;
  setReplaceCursorPos: (pos: number) => void;
  setFindSelectionEnd: (pos: number) => void;
  setReplaceSelectionEnd: (pos: number) => void;
  setActiveEditor: (editor: 'positive' | 'negative' | 'find' | 'replace') => void;
  onSaveAsMaster?: (title: string, content: string, isNegative: boolean, negativeContent?: string, isUpdate?: boolean) => void;
  onSaveAsPart?: (name: string, content: string, category: string, section: number, items?: {name: string, content: string}[], isUpdate?: boolean) => void;
  onSaveAsMemo?: (name: string, content: string, isUpdate: boolean) => void;
  selectedMemoId?: string | null;
  selectedMemoName?: string;
  selectedMasterId?: string | null;
  selectedMasterName?: string;
  selectedNegativeId?: string | null;
  selectedNegativeName?: string;
  selectedPartId?: string | null;
  selectedPartName?: string;
  uniqueCategories?: [string, number][];
  customSectionNames?: Record<number, string>;
  activeMasterTab?: 'master' | 'negative';
  lang: Language;
  paperMode?: boolean;
  theme?: string;
  undo?: () => void;
  redo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  autoOptimize?: boolean;
  onToggleAutoOptimize?: () => void;
}

type ToolRailSectionId = 'actions' | 'format' | 'weight' | 'order' | 'text' | 'divider' | 'display';

const PREVIOUS_DEFAULT_TOOL_RAIL_ORDERS: ToolRailSectionId[][] = [
  ['actions', 'format', 'weight', 'order', 'text', 'divider', 'display'],
  ['format', 'weight', 'order', 'text', 'divider', 'display', 'actions'],
];

const DEFAULT_TOOL_RAIL_ORDER: ToolRailSectionId[] = [
  'format',
  'weight',
  'text',
  'divider',
  'order',
  'display',
  'actions',
];

const TOOL_RAIL_ORDER_STORAGE_KEY = 'editor_tool_rail_order';

export const PreviewColumn: React.FC<PreviewColumnProps> = ({
  tabs = [],
  activeTabId = '',
  isMemoTab = false,
  hideNegativeArea = false,
  onTabChange,
  onTabAdd,
  onTabClose,
  onTabsClear,
  onTabsDeleteBulk,
  onTabReorder,
  editorText, setEditorText,
  negativeEditorText, setNegativeEditorText,
  activeEditor, setActiveEditor, findText, setFindText, replaceText, setReplaceText, findCursorPos, setFindCursorPos, replaceCursorPos, setReplaceCursorPos, findSelectionEnd, setFindSelectionEnd, replaceSelectionEnd, setReplaceSelectionEnd, positiveCursorPos, negativeCursorPos, positiveSelectionEnd, negativeSelectionEnd, setPositiveCursorPos, setNegativeCursorPos, setPositiveSelectionEnd, setNegativeSelectionEnd,
  onSaveAsMaster,
  onSaveAsPart,
  onSaveAsMemo,
  selectedMemoId,
  selectedMemoName,
  selectedMasterId,
  selectedMasterName,
  selectedNegativeId,
  selectedNegativeName,
  selectedPartId,
  selectedPartName,
  uniqueCategories = [],
  customSectionNames,
  workspaceMode = 'character',
  activeMasterTab = 'master',
  lang,
  paperMode = false,
  theme = 'dark',
  undo,
  redo,
  canUndo = false,
  canRedo = false,
  autoOptimize = true,
  onToggleAutoOptimize
}) => {
  
  const [copied, setCopied] = useState(false);
  
  const [showFormatOptions, setShowFormatOptions] = useState(false);
  const [showScrollButtons, setShowScrollButtons] = useState(false);
  const [searchSelectionActive, setSearchSelectionActive] = useState(false);
  const [appliedFindText, setAppliedFindText] = useState('');
  const [draggedTabIndex, setDraggedTabIndex] = useState<number | null>(null);
  const [dragOverTabIndex, setDragOverTabIndex] = useState<number | null>(null);

  const [toolRailOrder, setToolRailOrder] = useState<ToolRailSectionId[]>(() => {
    try {
      const saved = safeStorage.getItem(TOOL_RAIL_ORDER_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const validSet = new Set<ToolRailSectionId>(DEFAULT_TOOL_RAIL_ORDER);
          const filtered = parsed.filter((id): id is ToolRailSectionId => validSet.has(id));
          const missing = DEFAULT_TOOL_RAIL_ORDER.filter(id => !filtered.includes(id));
          const merged = [...filtered, ...missing];
          const mergedJson = JSON.stringify(merged);
          if (PREVIOUS_DEFAULT_TOOL_RAIL_ORDERS.some(prev => JSON.stringify(prev) === mergedJson)) {
            return DEFAULT_TOOL_RAIL_ORDER;
          }
          return merged;
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_TOOL_RAIL_ORDER;
  });
  const [draggedToolSection, setDraggedToolSection] = useState<ToolRailSectionId | null>(null);
  const [toolSectionDropTarget, setToolSectionDropTarget] = useState<{ id: ToolRailSectionId; position: 'before' | 'after' } | null>(null);
  const toolSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    try {
      safeStorage.setItem(TOOL_RAIL_ORDER_STORAGE_KEY, JSON.stringify(toolRailOrder));
    } catch {
      // ignore storage errors
    }
  }, [toolRailOrder]);

  const commitToolSectionMove = (sourceId: ToolRailSectionId, targetId: ToolRailSectionId, position: 'before' | 'after') => {
    if (sourceId === targetId) return;
    setToolRailOrder(prev => {
      const next = prev.filter(id => id !== sourceId);
      const targetIdx = next.indexOf(targetId);
      if (targetIdx === -1) return prev;
      const insertIdx = position === 'before' ? targetIdx : targetIdx + 1;
      next.splice(insertIdx, 0, sourceId);
      return next;
    });
  };

  const positiveHighlightRef = useRef<HTMLDivElement>(null);
  const negativeHighlightRef = useRef<HTMLDivElement>(null);
  
  const positiveTextRef = useRef<HTMLTextAreaElement>(null);
  const negativeTextRef = useRef<HTMLTextAreaElement>(null);
  const findTextRef = useRef<HTMLInputElement>(null);
  const replaceTextRef = useRef<HTMLInputElement>(null);
  const lastUserTextRef = useRef(editorText);
  const lastUserNegativeTextRef = useRef(negativeEditorText);
  const lastFindTextRef = useRef(findText);
  const lastReplaceTextRef = useRef(replaceText);
  
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const scrollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const startScroll = (direction: 'left' | 'right') => {
    if (scrollIntervalRef.current) clearInterval(scrollIntervalRef.current);
    const scroll = () => {
      if (tabsScrollRef.current) {
        tabsScrollRef.current.scrollBy({ left: direction === 'left' ? -10 : 10, behavior: 'auto' });
      }
    };
    scroll();
    scrollIntervalRef.current = setInterval(scroll, 20);
  };

  const stopScroll = () => {
    if (scrollIntervalRef.current) {
      clearInterval(scrollIntervalRef.current);
      scrollIntervalRef.current = null;
    }
  };

  const tabsBarRef = useRef<HTMLDivElement>(null);
  const lastWheelTimeRef = useRef<number>(0);
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  useEffect(() => {
    return () => {
      stopScroll();
    };
  }, []);

  // Mouse wheel tab navigation (like Square Editor)
  useEffect(() => {
    const tabsContainer = tabsBarRef.current;
    if (!tabsContainer || !onTabChange) return;

    const handleWheel = (e: WheelEvent) => {
      // If Shift key is pressed, allow horizontal scrolling without switching active tab
      if (e.shiftKey) {
        if (tabsScrollRef.current) {
          e.preventDefault();
          tabsScrollRef.current.scrollLeft += e.deltaY || e.deltaX;
        }
        return;
      }

      // Prevent outer page/panel scrolling while hovering over tabs
      e.preventDefault();

      const currentTabs = tabsRef.current;
      const currentActiveId = activeTabIdRef.current;
      if (!currentTabs || currentTabs.length <= 1) return;

      const now = Date.now();
      const isHorizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      // Square Editor behavior:
      // Wheel UP (deltaY < 0) increases tab number / moves right (+1)
      // Wheel DOWN (deltaY > 0) decreases tab number / moves left (-1)
      // Horizontal tilt right (deltaX > 0) moves right (+1), left (deltaX < 0) moves left (-1)
      const primaryDelta = isHorizontal ? e.deltaX : -e.deltaY;

      // Ignore zero or tiny noise
      if (Math.abs(primaryDelta) < 1) return;

      const direction = primaryDelta > 0 ? 1 : -1;

      // Ensure minimum delay between tab steps to prevent rapid-fire or bounce
      if (now - lastWheelTimeRef.current < 200) {
        return;
      }

      const currentIndex = currentTabs.findIndex(t => t.id === currentActiveId);
      if (currentIndex === -1) return;

      const nextIndex = currentIndex + direction;

      // If already at boundary, do nothing
      if (nextIndex < 0 || nextIndex >= currentTabs.length) {
        return;
      }

      lastWheelTimeRef.current = now;
      onTabChange(currentTabs[nextIndex].id);
    };

    tabsContainer.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      tabsContainer.removeEventListener('wheel', handleWheel);
    };
  }, [onTabChange]);

  // Ensure active tab is scrolled into view smoothly with comfortable margin before edge
  useEffect(() => {
    const container = tabsScrollRef.current;
    if (!container || !activeTabId || !tabs || tabs.length === 0) return;

    const activeIndex = tabs.findIndex(t => t.id === activeTabId);
    if (activeIndex === -1) return;

    const tabElements = container.querySelectorAll('[data-tab-element]');
    const targetTab = tabElements[activeIndex] as HTMLElement | undefined;
    if (!targetTab) return;

    // Special handling for the very first or last tab
    if (activeIndex === 0) {
      container.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    if (activeIndex === tabs.length - 1) {
      container.scrollTo({ left: container.scrollWidth - container.clientWidth, behavior: 'smooth' });
      return;
    }

    // Comfortable margin (around 60px) so the switch happens gently before reaching the screen edge
    const MARGIN = 60;
    const containerLeft = container.scrollLeft;
    const containerRight = containerLeft + container.clientWidth;

    const tabLeft = targetTab.offsetLeft;
    const tabRight = tabLeft + targetTab.offsetWidth;

    if (tabLeft - MARGIN < containerLeft) {
      container.scrollTo({
        left: Math.max(0, tabLeft - MARGIN),
        behavior: 'smooth'
      });
    } else if (tabRight + MARGIN > containerRight) {
      const targetScroll = tabRight + MARGIN - container.clientWidth;
      container.scrollTo({
        left: Math.max(0, targetScroll),
        behavior: 'smooth'
      });
    }
  }, [activeTabId, tabs]);

  
  
  const [isSavePartModalOpen, setIsSavePartModalOpen] = useState(false);
  const [savePartContent, setSavePartContent] = useState('');
  const [savePartDefaultName, setSavePartDefaultName] = useState('');
  const [savePartItems, setSavePartItems] = useState<{name: string, content: string}[] | undefined>(undefined);

    const [isSaveMasterModalOpen, setIsSaveMasterModalOpen] = useState(false);
  const [confirmClearTabs, setConfirmClearTabs] = useState(false);
  const [confirmCloseTabId, setConfirmCloseTabId] = useState<string | null>(null);
  const [isTabSelectDeleteMode, setIsTabSelectDeleteMode] = useState(false);
  const [selectedDeleteTabIds, setSelectedDeleteTabIds] = useState<Set<string>>(new Set());
  const [lastSelectedDeleteTabIdx, setLastSelectedDeleteTabIdx] = useState<number | null>(null);
  const [confirmBulkDeleteTabs, setConfirmBulkDeleteTabs] = useState(false);
  const [isSaveMemoModalOpen, setIsSaveMemoModalOpen] = useState(false);
  const [saveMemoContent, setSaveMemoContent] = useState('');
  const [saveMemoDefaultTitle, setSaveMemoDefaultTitle] = useState('');
  const [saveMasterContent, setSaveMasterContent] = useState('');
  const [saveMasterNegativeContent, setSaveMasterNegativeContent] = useState<string | undefined>(undefined);
  const [saveMasterDefaultTitle, setSaveMasterDefaultTitle] = useState('');
  const [saveMasterIsNegative, setSaveMasterIsNegative] = useState(false);
  const [saveMasterItems, setSaveMasterItems] = useState<{name: string, content: string}[] | undefined>(undefined);

  const parsePromptBlocks = (text: string): { name: string; content: string }[] => {
    const trimmed = text.trim();
    if (!trimmed) return [];

    // 1. Extract blocks starting with ▼ if ▼ exists anywhere in the text
    if (trimmed.includes('▼')) {
      const blocks = trimmed.split(/(?=^▼|\n▼)/).filter(b => b.trim());
      const items: { name: string; content: string }[] = [];
      blocks.forEach(block => {
        const match = block.trim().match(/^▼\s*([^\n]+)\n+([\s\S]*)$/);
        if (match) {
          items.push({ name: match[1].trim(), content: match[2].trim() });
        } else {
          const matchSingle = block.trim().match(/^▼\s*([^\n]+)$/);
          if (matchSingle) {
            items.push({ name: matchSingle[1].trim(), content: '' });
          } else {
            const lines = block.trim().split('\n');
            const name = lines[0].replace(/^▼\s*/, '').trim();
            const content = lines.slice(1).join('\n').trim();
            items.push({ name, content });
          }
        }
      });
      if (items.length > 0) return items;
    }

    // 2. Separate by empty lines (\n\s*\n+)
    const emptyLineBlocks = trimmed.split(/\n\s*\n+/).map(b => b.trim()).filter(Boolean);
    if (emptyLineBlocks.length > 1) {
      const items: { name: string; content: string }[] = [];
      emptyLineBlocks.forEach(block => {
        const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
        if (lines.length > 1) {
          const name = lines[0];
          const content = lines.slice(1).join('\n');
          items.push({ name, content });
        } else if (lines.length === 1) {
          const line = lines[0];
          const colonIdx = line.search(/[:：]/);
          if (colonIdx > 0 && colonIdx < line.length - 1) {
            items.push({
              name: line.slice(0, colonIdx).trim(),
              content: line.slice(colonIdx + 1).trim()
            });
          } else {
            const title = line.length > 20 ? line.slice(0, 20) + '...' : line;
            items.push({ name: title, content: line });
          }
        }
      });
      if (items.length > 0) return items;
    }

    // 3. Single block with multiple lines where every line has "name: content"
    const lines = trimmed.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      const colonLines = lines.filter(l => /[:：]/.test(l));
      if (colonLines.length === lines.length) {
        const items: { name: string; content: string }[] = [];
        lines.forEach(line => {
          const colonIdx = line.search(/[:：]/);
          items.push({
            name: line.slice(0, colonIdx).trim(),
            content: line.slice(colonIdx + 1).trim()
          });
        });
        if (items.length > 0) return items;
      }
    }

    return [];
  };

  const handleSavePartClick = (isNegativeTextarea: boolean) => {
    const text = isNegativeTextarea ? negativeEditorText : editorText;
    if (!text.trim()) return;
    
    const items = parsePromptBlocks(text);
    if (items.length > 0) {
      setSavePartItems(items);
      setSavePartContent('');
      setSavePartDefaultName('');
      setIsSavePartModalOpen(true);
    } else {
      const firstLine = text.trim().split('\n')[0];
      const name = selectedPartId && selectedPartName ? selectedPartName : (firstLine.length > 20 ? firstLine.slice(0, 20) + '...' : firstLine);
      setSavePartItems(undefined);
      setSavePartContent(text.trim());
      setSavePartDefaultName(name);
      setIsSavePartModalOpen(true);
    }
  };

  const handleCopy = async (target: 'main' | 'negative' | 'all') => {
    try {
      const cleanEditor = cleanString(editorText);
      const cleanNegative = cleanString(negativeEditorText);
      
      // Update editor state with cleaned version as well
      setEditorText(cleanEditor);
      if (negativeEditorText) setNegativeEditorText(cleanNegative);

      let textToCopy = '';
      if (target === 'main') {
        if (!cleanEditor) return;
        textToCopy = cleanEditor;
      } else if (target === 'negative') {
        if (!cleanNegative) return;
        textToCopy = cleanNegative;
      } else {
        if (!cleanEditor && !cleanNegative) return;
        textToCopy = cleanEditor;
        if (cleanNegative) {
          textToCopy += (textToCopy ? `\n\nNegative Prompt:\n` : `Negative Prompt:\n`) + cleanNegative;
        }
      }

      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  const escapeRegExp = (str: string) => {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  };

  const handleFindNext = () => {
    if (!findText) return;
    setAppliedFindText(findText);

    const searchFromPos = (text: string, pos: number, ref: React.RefObject<HTMLTextAreaElement>, setActive: () => void, setCursor: (p: number) => void, setSelectionEnd: (p: number) => void) => {
      const lowerText = text.toLowerCase();
      const lowerFind = findText.toLowerCase();
      let index = lowerText.indexOf(lowerFind, pos);
      if (index === -1) {
        // Wrap around
        index = lowerText.indexOf(lowerFind, 0);
      }
      if (index !== -1) {
        setActive();
        if (ref.current) {
          ref.current.focus();
          ref.current.setSelectionRange(index, index + findText.length);
          // Browsers usually scroll to selection automatically, but just in case:
          const textBefore = text.substring(0, index);
          const newLines = (textBefore.match(/\n/g) || []).length;
          // Approximate scrolling
          const lineHeight = parseInt(getComputedStyle(ref.current).lineHeight) || 20;
          ref.current.scrollTop = newLines * lineHeight;
        }
        setCursor(index);
        setSelectionEnd(index + findText.length);
        setSearchSelectionActive(true);
        return true;
      }
      return false;
    };

    const isNegativeFocused = activeEditor === 'negative';
    
    if (isNegativeFocused) {
       const foundInNeg = searchFromPos(
         negativeEditorText,
         negativeSelectionEnd !== null && negativeSelectionEnd !== undefined ? negativeSelectionEnd : (negativeCursorPos || 0),
         negativeTextRef,
         () => setActiveEditor('negative'),
         setNegativeCursorPos,
         setNegativeSelectionEnd!
       );
       if (!foundInNeg) {
         searchFromPos(editorText, 0, positiveTextRef, () => setActiveEditor('positive'), setPositiveCursorPos, setPositiveSelectionEnd!);
       }
    } else {
       const foundInPos = searchFromPos(
         editorText,
         positiveSelectionEnd !== null && positiveSelectionEnd !== undefined ? positiveSelectionEnd : (positiveCursorPos || 0),
         positiveTextRef,
         () => setActiveEditor('positive'),
         setPositiveCursorPos,
         setPositiveSelectionEnd!
       );
       if (!foundInPos) {
         searchFromPos(negativeEditorText, 0, negativeTextRef, () => setActiveEditor('negative'), setNegativeCursorPos, setNegativeSelectionEnd!);
       }
    }
  };


  const handleFindPrev = () => {
    if (!findText) return;
    setAppliedFindText(findText);

    const searchFromPos = (text: string, pos: number, ref: React.RefObject<HTMLTextAreaElement>, setActive: () => void, setCursor: (p: number) => void, setSelectionEnd: (p: number) => void) => {
      const lowerText = text.toLowerCase();
      const lowerFind = findText.toLowerCase();
      
      let searchPos = Math.max(0, pos - findText.length - 1);
      let index = lowerText.lastIndexOf(lowerFind, searchPos);
      if (index === -1) {
        // Wrap around
        index = lowerText.lastIndexOf(lowerFind);
      }
      
      if (index !== -1) {
        setActive();
        if (ref.current) {
          ref.current.focus();
          ref.current.setSelectionRange(index, index + findText.length);
          // Browsers usually scroll to selection automatically, but just in case:
          const textBefore = text.substring(0, index);
          const newLines = (textBefore.match(/\n/g) || []).length;
          const lineHeight = parseInt(getComputedStyle(ref.current).lineHeight) || 20;
          ref.current.scrollTop = newLines * lineHeight;
        }
        setCursor(index);
        setSelectionEnd(index + findText.length);
        setSearchSelectionActive(true);
        return true;
      }
      return false;
    };

    const isNegativeFocused = activeEditor === 'negative';
    
    if (isNegativeFocused) {
       const foundInNeg = searchFromPos(
         negativeEditorText,
         negativeSelectionEnd !== null && negativeSelectionEnd !== undefined ? negativeSelectionEnd : (negativeCursorPos || 0),
         negativeTextRef,
         () => setActiveEditor('negative'),
         setNegativeCursorPos,
         setNegativeSelectionEnd!
       );
       if (!foundInNeg) {
         searchFromPos(editorText, editorText.length, positiveTextRef, () => setActiveEditor('positive'), setPositiveCursorPos, setPositiveSelectionEnd!);
       }
    } else {
       const foundInPos = searchFromPos(
         editorText,
         positiveSelectionEnd !== null && positiveSelectionEnd !== undefined ? positiveSelectionEnd : (positiveCursorPos || 0),
         positiveTextRef,
         () => setActiveEditor('positive'),
         setPositiveCursorPos,
         setPositiveSelectionEnd!
       );
       if (!foundInPos) {
         searchFromPos(negativeEditorText, negativeEditorText.length, negativeTextRef, () => setActiveEditor('negative'), setNegativeCursorPos, setNegativeSelectionEnd!);
       }
    }
  };

  const handleReplace = () => {
    if (!findText) return;
    const regex = new RegExp(escapeRegExp(findText), 'i');
    setEditorText(prev => prev.replace(regex, replaceText));
    setNegativeEditorText(prev => prev.replace(regex, replaceText));
  };

  const handleReplaceAll = () => {
    if (!findText) return;
    const regex = new RegExp(escapeRegExp(findText), 'gi');
    setEditorText(prev => prev.replace(regex, replaceText));
    setNegativeEditorText(prev => prev.replace(regex, replaceText));
  };
  const cleanString = (text: string, force: boolean = false) => {
    if (!autoOptimize && !force) return text;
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

  const handleCleanText = () => {
    setEditorText(prev => cleanString(prev, true));
    setNegativeEditorText(prev => cleanString(prev, true));
  };

  const applyTransformToSelectionOrAll = (transformFn: (text: string) => string, skipClean: boolean = false) => {
    const isPositive = activeEditor !== 'negative';
    const textarea = isPositive ? positiveTextRef.current : negativeTextRef.current;
    const highlightEl = isPositive ? positiveHighlightRef.current : negativeHighlightRef.current;
    
    if (textarea) {
      const savedScrollTop = textarea.scrollTop;
      const savedScrollLeft = textarea.scrollLeft;
      const start = textarea.selectionStart;
      let end = textarea.selectionEnd;
      
      if (start !== end) {
        const text = isPositive ? editorText : negativeEditorText;
        
        // Expand selection to include trailing spaces/tabs to fix browser selection limitations
        while (end < text.length && /[ \t\u3000]/.test(text[end])) {
          end++;
        }
        
        const selectedText = text.substring(start, end);
        const transformedText = transformFn(selectedText);
        
        const newText = text.substring(0, start) + transformedText + text.substring(end);
        
        if (isPositive) {
          setEditorText(skipClean ? newText : cleanString(newText));
        } else {
          setNegativeEditorText(skipClean ? newText : cleanString(newText));
        }
        
        setTimeout(() => {
          if (textarea) {
            textarea.setSelectionRange(start, start + transformedText.length);
            textarea.focus({ preventScroll: true });
            textarea.scrollTop = savedScrollTop;
            textarea.scrollLeft = savedScrollLeft;
            if (highlightEl) {
              highlightEl.scrollTop = savedScrollTop;
              highlightEl.scrollLeft = savedScrollLeft;
            }
          }
        }, 0);
        return;
      }
    }
    
    if (isPositive) {
      setEditorText(prev => skipClean ? transformFn(prev) : cleanString(transformFn(prev)));
    } else {
      setNegativeEditorText(prev => skipClean ? transformFn(prev) : cleanString(transformFn(prev)));
    }
  };

  
  const applyTransformToSelectionOrWord = (transformFn: (text: string) => string) => {
    const isPositive = activeEditor !== 'negative';
    const textarea = isPositive ? positiveTextRef.current : negativeTextRef.current;
    const highlightEl = isPositive ? positiveHighlightRef.current : negativeHighlightRef.current;
    
    if (textarea) {
      const savedScrollTop = textarea.scrollTop;
      const savedScrollLeft = textarea.scrollLeft;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const text = isPositive ? editorText : negativeEditorText;
      
      let selStart = start;
      let selEnd = end;
      
      // Tokenize text by commas, respecting parentheses
      const tokens: { text: string; start: number; end: number }[] = [];
      let currentStart = 0;
      let inParen = 0;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '(') inParen++;
        else if (text[i] === ')') inParen--;
        
        if (text[i] === ',' && inParen <= 0) {
          tokens.push({ text: text.substring(currentStart, i), start: currentStart, end: i });
          currentStart = i + 1;
        }
      }
      tokens.push({ text: text.substring(currentStart), start: currentStart, end: text.length });
      
      const activeToken = tokens.find(t => t.start <= start && t.end >= start) || tokens[tokens.length - 1];
      let tStart = activeToken.start;
      let tEnd = activeToken.end;

      if (start === end) {
        selStart = tStart;
        selEnd = tEnd;
      } else {
        const startToken = tokens.find(t => t.start <= start && t.end >= start) || tokens[0];
        const endToken = tokens.find(t => t.start <= (end > 0 ? end - 1 : 0) && t.end >= (end > 0 ? end - 1 : 0)) || tokens[tokens.length - 1];
        selStart = startToken.start;
        selEnd = endToken.end;
      }
      
      while(selStart < selEnd && text[selStart].match(/\s/)) selStart++;
      while(selEnd > selStart && text[selEnd-1].match(/\s/)) selEnd--;
      if (selStart >= selEnd) return;
      
      const selectedText = text.substring(selStart, selEnd);
      const transformedText = transformFn(selectedText);
      
      const newText = text.substring(0, selStart) + transformedText + text.substring(selEnd);
      
      if (isPositive) {
        setEditorText(newText);
      } else {
        setNegativeEditorText(newText);
      }
      
      setTimeout(() => {
        if (textarea) {
          textarea.setSelectionRange(selStart, selStart + transformedText.length);
          textarea.focus({ preventScroll: true });
          textarea.scrollTop = savedScrollTop;
          textarea.scrollLeft = savedScrollLeft;
          if (highlightEl) {
            highlightEl.scrollTop = savedScrollTop;
            highlightEl.scrollLeft = savedScrollLeft;
          }
        }
      }, 0);
    }
  };



  const handleEmphasizeAdd = () => {
    applyTransformToSelectionOrWord((text) => {
      return text.split(',').map(part => {
        let trimmed = part.trim();
        if (!trimmed) return part;
        let weight = 1.0;
        let m = trimmed.match(/:([0-9.]+)[)\]]*$/);
        if (m) {
          weight = parseFloat(m[1]);
        } else if (/^[\(\[]/.test(trimmed)) {
          weight = 1.1;
        }
        
        let clean = trimmed.replace(/[\(\)\[\]]/g, '').replace(/:\s*[0-9.]+/g, '');
        if (!clean) return part;
        
        let newWeight = weight + 0.1;
        newWeight = Math.round(newWeight * 100) / 100;
        return part.replace(trimmed, `(${clean}:${newWeight})`);
      }).join(',');
    });
  };

  const handleEmphasizeRemove = () => {
    applyTransformToSelectionOrWord((text) => {
      return text.split(',').map(part => {
        let trimmed = part.trim();
        if (!trimmed) return part;
        let weight = 1.0;
        let m = trimmed.match(/:([0-9.]+)[)\]]*$/);
        if (m) {
          weight = parseFloat(m[1]);
        } else if (/^[\(\[]/.test(trimmed)) {
          weight = 1.1;
        }
        
        let clean = trimmed.replace(/[\(\)\[\]]/g, '').replace(/:\s*[0-9.]+/g, '');
        if (!clean) return part;
        
        let newWeight = weight - 0.1;
        newWeight = Math.max(0.1, Math.round(newWeight * 100) / 100);
        return part.replace(trimmed, `(${clean}:${newWeight})`);
      }).join(',');
    });
  };

  const handleEmphasizeClear = () => {
    applyTransformToSelectionOrWord((text) => {
      return text.split(',').map(part => {
        let trimmed = part.trim();
        if (!trimmed) return part;
        let clean = trimmed.replace(/[\(\)\[\]]/g, '').replace(/:\s*[0-9.]+/g, '');
        if (!clean) return part;
        return part.replace(trimmed, clean);
      }).join(',');
    });
  };

  const handleEmphasizeChange = (delta: number) => {
    applyTransformToSelectionOrWord((text) => {
      let match = text.match(/^\((.+?):([0-9.]+)\)$/);
      if (match) {
        let newWeight = parseFloat(match[2]) + delta;
        newWeight = Math.max(0.1, Math.round(newWeight * 100) / 100);
        return `(${match[1]}:${newWeight})`;
      }
      match = text.match(/^\((.+?)\)$/);
      if (match) {
        let newWeight = 1.1 + delta;
        newWeight = Math.max(0.1, Math.round(newWeight * 100) / 100);
        return `(${match[1]}:${newWeight})`;
      }
      let newWeight = 1.0 + delta;
      newWeight = Math.max(0.1, Math.round(newWeight * 100) / 100);
      return `(${text}:${newWeight})`;
    });
  };

  const handleFormatVertical = () => {
    const toggle = (text: string) => {
      if (!text || !text.trim()) return text;
      const toVertical = !text.includes('\n');
      
      // Clean up common typos: commas inside weights or at the end of parentheses
      let cleanedText = text.replace(/,\s*(:\d+(\.\d+)?\))/g, '$1'); // (..., :1.5) -> (...:1.5)
      cleanedText = cleanedText.replace(/,\s*\)/g, ')'); // (..., ) -> (...)
      cleanedText = cleanedText.replace(/,\s*\]/g, ']'); // [..., ] -> [...]
      
      // Fix missing commas around parentheses/brackets
      cleanedText = cleanedText.replace(/(\)|\])\s*([^,\])\s])/g, '$1, $2'); // after ) or ]
      cleanedText = cleanedText.replace(/([^,\[(\s])\s*(\(|\[)/g, '$1, $2'); // before ( or [

      const items = cleanedText.split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);
      
      if (!toVertical) {
        return items.join(', ') + (cleanedText.trim().endsWith(',') ? ',' : '');
      } else {
        return items.join(',\n') + (cleanedText.trim().endsWith(',') ? ',' : '');
      }
    };

    applyTransformToSelectionOrAll(toggle, true);
  };

  const handleFormatComma = () => {
    const toggle = (text: string) => {
      const periodCount = (text.match(/\./g) || []).length;
      const commaCount = (text.match(/,/g) || []).length;
      if (periodCount > 0 && commaCount === 0) {
        return text.replace(/\./g, ',');
      } else if (commaCount > 0 && periodCount === 0) {
        return text.replace(/,/g, '.');
      } else if (periodCount > 0 && commaCount > 0) {
        return text.replace(/[.,]/g, match => match === '.' ? ',' : '.');
      }
      return text;
    };
    applyTransformToSelectionOrAll(toggle, true);
  };

  const handleFormatHyphen = () => {
    const toggle = (text: string) => {
      const periodCount = (text.match(/\./g) || []).length;
      const hyphenCount = (text.match(/-/g) || []).length;
      if (periodCount > 0 && hyphenCount === 0) {
        return text.replace(/\./g, '-');
      } else if (hyphenCount > 0 && periodCount === 0) {
        return text.replace(/-/g, '.');
      } else if (periodCount > 0 && hyphenCount > 0) {
        return text.replace(/[.-]/g, match => match === '.' ? '-' : '.');
      }
      return text;
    };
    applyTransformToSelectionOrAll(toggle, true);
  };

  const runStripHtml = (text: string) => {
    const div = document.createElement("div");
    div.style.position = "fixed";
    div.style.left = "-9999px";
    div.style.whiteSpace = "pre-wrap";
    div.style.width = "1000px";
    document.body.appendChild(div);

    div.innerHTML = text.replace(/<iframe/gi, "&lt;iframe");

    div.querySelectorAll("p, div, li, tr, h1, h2, h3, h4").forEach((el) => {
      (el as HTMLElement).style.display = "block";
    });
    div.querySelectorAll("br").forEach(br => br.after("\n"));
    const clean = div.innerText.replace(/\n{3,}/g, "\n\n").trim();
    document.body.removeChild(div);
    return clean;
  };


  
  const handleStripPunctuation = () => {
    const toggle = (text: string) => {
      const commaOrPeriodCount = (text.match(/[.,、。]/g) || []).length;
      if (commaOrPeriodCount > 0) {
        return text.split('\n').map(line => 
          line.replace(/[.,、。]+[ \t\u3000]*/g, ' ').replace(/[ \t\u3000]{2,}/g, ' ').replace(/^[ \t\u3000]+/, '')
        ).join('\n');
      } else {
        return text.split('\n').map(line => 
          line.trim().length > 0 ? line.replace(/[ \t\u3000]+/g, ', ').replace(/, $/, ',') : ''
        ).join('\n');
      }
    };
    applyTransformToSelectionOrAll(toggle, true);
  };

  const handleCleanupChat = () => {
    const toggle = (text: string) => {
      let processText = text;
      if (processText.includes("<") && processText.includes(">")) {
        processText = runStripHtml(processText);
      }

      processText = processText.replace(/\u200B/g, "");

      const lines = processText.split(/\r?\n/).map(l => l.trim());
      const result: string[] = [];
      
      const timeRegex = /^(\d{1,2}:\d{2}|\[\d{1,2}:\d{2}\])/;
      const listRegex = /^(\d+[\.\)）]|[\・\-\*])/; 
      const headingRegex = /^(#+|(\d+[\.\)）]))\s+/;
      const labelRegex = /^([^:：\s]{1,15})[:：]/;
      const speakerRegex = /^(User|ChatGPT|Assistant|Gemini|You|Me|MGR|Manager|カオル|AI|Antigravity)[:：]/i;
      const citationRegex = /^(\+\d+|\[\d+\])$/; 
      
      const keywordHeadingRegex = /^.{1,30}(概要|まとめ|について|方法|原因|対策|手順|ポイント|メモ|注意|ヒント|ステップ|理由|背景|目的|結論|でした|ました|です|さい)$/;

      for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        if (line === "") {
          if (result.length > 0 && result[result.length-1] !== "") {
            result.push("");
          }
          continue;
        }

        if (citationRegex.test(line) && result.length > 0) {
          let lastIdx = result.length - 1;
          while (lastIdx >= 0 && result[lastIdx] === "") lastIdx--;
          if (lastIdx >= 0) {
            result[lastIdx] = result[lastIdx] + " " + line;
            continue;
          }
        }

        const isHeading = headingRegex.test(line) || keywordHeadingRegex.test(line) || (line.length < 25 && (!line.includes("。") || line.length < 15));
        
        const isList = listRegex.test(line);
        const isTime = timeRegex.test(line);
        const isSpeaker = speakerRegex.test(line);
        const isLabel = labelRegex.test(line) && !isTime && !isSpeaker && !isList && !isHeading;

        if (result.length > 0 && result[result.length-1] !== "") {
          if (isList || isTime || isSpeaker || isHeading || isLabel) {
            result.push("");
          }
        }

        if (isTime) {
          const parts = line.split(/\s+/);
          if (parts.length >= 2) {
            result.push(line);
          } else {
            const time = line;
            const name = lines[i+1] || "Unknown";
            const body = lines[i+2] || "";
            result.push(`[${time.replace(/[\[\]]/g, "")}] ${name}: ${body}`);
            i += 2;
          }
        } else {
          result.push(line);
          
          if (isHeading || isLabel) {
            const nextLine = (lines[i+1] || "").trim();
            if (nextLine !== "" && !headingRegex.test(nextLine) && !listRegex.test(nextLine) && !labelRegex.test(nextLine) && !keywordHeadingRegex.test(nextLine) && !citationRegex.test(nextLine)) {
              result.push("");
            }
          }
        }
      }

      const finalLines = result.join("\n").split("\n");
      const processed: string[] = [];
      for (let i = 0; i < finalLines.length; i++) {
        const l = finalLines[i];
        const trimmed = l.trim();
        if (trimmed === "") {
          if (processed.length > 0 && processed[processed.length-1] !== "") processed.push("");
          continue;
        }
        
        const isStrongHeading = headingRegex.test(trimmed) || keywordHeadingRegex.test(trimmed);
        
        if (i > 0 && (isStrongHeading || listRegex.test(trimmed) || labelRegex.test(trimmed)) && processed[processed.length - 1] !== "") {
          processed.push("");
        }
        
        processed.push(l);

        if (isStrongHeading || (labelRegex.test(trimmed) && trimmed.length < 40)) {
          const next = (finalLines[i+1] || "").trim();
          if (next !== "" && !headingRegex.test(next) && !listRegex.test(next) && !labelRegex.test(next) && !keywordHeadingRegex.test(next)) {
            processed.push("");
          }
        }
      }

      return processed.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    };
    applyTransformToSelectionOrAll(toggle, true);
  };



  const handleSaveSetClick = () => {
    if (!onSaveAsMaster) return;
    const posText = editorText.trim();
    const negText = negativeEditorText.trim();
    if (!posText && !negText) return;
    
    const firstLine = posText ? posText.split('\n')[0] : negText.split('\n')[0];
    const title = selectedMasterId && selectedMasterName ? selectedMasterName : (firstLine.length > 20 ? firstLine.slice(0, 20) + '...' : firstLine);
    
    setSaveMasterItems(undefined);
    setSaveMasterContent(posText);
    setSaveMasterNegativeContent(negText);
    setSaveMasterDefaultTitle(title);
    setSaveMasterIsNegative(false);
    setIsSaveMasterModalOpen(true);
  };

  const handleSaveMasterClick = (isNegativeTextarea: boolean, saveAsNegative?: boolean) => {
    setSaveMasterNegativeContent(undefined); // Reset for single save
    if (!onSaveAsMaster) return;
    const text = isNegativeTextarea ? negativeEditorText : editorText;
    const targetIsNegative = saveAsNegative !== undefined ? saveAsNegative : isNegativeTextarea;
    if (!text.trim()) return;

    const items = parsePromptBlocks(text);
    if (items.length > 0) {
      setSaveMasterItems(items);
      setSaveMasterContent('');
      setSaveMasterDefaultTitle('');
      setSaveMasterIsNegative(targetIsNegative);
      setIsSaveMasterModalOpen(true);
    } else {
      const firstLine = text.trim().split('\n')[0];
      const title = targetIsNegative 
        ? (selectedNegativeId && selectedNegativeName ? selectedNegativeName : (firstLine.length > 20 ? firstLine.slice(0, 20) + '...' : firstLine))
        : (selectedMasterId && selectedMasterName ? selectedMasterName : (firstLine.length > 20 ? firstLine.slice(0, 20) + '...' : firstLine));
      setSaveMasterItems(undefined);
      setSaveMasterContent(text.trim());
      setSaveMasterDefaultTitle(title);
      setSaveMasterIsNegative(targetIsNegative);
      setIsSaveMasterModalOpen(true);
    }
  };

  const handleMergeDupes = () => {
    const processMerge = (text: string) => {
      if (!text || !text.trim()) return text;
      const isVertical = text.includes('\n');
      const parts = text.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
      if (parts.length === 0) return text;
      
      const counts = new Map<string, number>();
      
      parts.forEach(part => {
        let cleanPart = part;
        let weight = 1;
        const match = part.match(/^\((.+?)[: ]x?([0-9.]+)\)$/);
        if (match) {
          cleanPart = match[1].trim();
          weight = parseFloat(match[2]);
        } else if (part.startsWith('(') && part.endsWith(')')) {
          const inner = part.slice(1, -1).trim();
          if (inner && !inner.includes('(') && !inner.includes(')')) {
            cleanPart = inner;
            weight = 1.1;
          }
        }
        counts.set(cleanPart, (counts.get(cleanPart) || 0) + weight);
      });
      
      let maxWeight = 0;
      for (const count of counts.values()) {
        if (count > maxWeight) maxWeight = count;
      }
      
      const scaleFactor = maxWeight > 1.4 ? maxWeight / 1.4 : 1;
      
      const result = [];
      for (const [part, count] of counts.entries()) {
        let newWeight = count / scaleFactor;
        
        // Lower limit guard
        if (newWeight < 0.1 && count > 0) {
          newWeight = 0.1;
        }
        
        const finalCount = Math.round(newWeight * 100) / 100;
        
        if (finalCount === 1) {
          result.push(part);
        } else {
          result.push(`(${part}:${finalCount})`);
        }
      }
      const separator = isVertical ? ',\n' : ', ';
      return result.join(separator);
    };

    applyTransformToSelectionOrAll(processMerge, false);
  };

  const handleClearAllWeights = () => {
    const processClear = (text: string) => {
      return text.split(',').map(part => {
        const trimmed = part.trim();
        const clean = trimmed.replace(/[\(\)\[\]]/g, '').replace(/:\s*[0-9.]+/g, '');
        return clean;
      }).filter(Boolean).join(', ');
    };

    if (activeMasterTab === 'master') {
      setEditorText(prev => processClear(prev));
    } else if (activeMasterTab === 'negative') {
      setNegativeEditorText(prev => processClear(prev));
    }
  };


  const handleAdjustWeights = (delta: number) => {
    const isPositive = activeMasterTab === 'master';
    const textarea = isPositive ? positiveTextRef.current : negativeTextRef.current;
    if (!textarea) return;

    const text = isPositive ? editorText : negativeEditorText;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const isSelected = start !== end;

    const processText = (targetText: string) => {
      return targetText.replace(/\(([^)]+?)[: ]([0-9.]+)\)/g, (fullMatch, content, weightStr) => {
        const weight = parseFloat(weightStr);
        if (isNaN(weight)) return fullMatch;
        const newWeight = Math.max(0.1, weight + delta);
        const finalWeightStr = parseFloat(newWeight.toFixed(2)).toString();
        return `(${content}:${finalWeightStr})`;
      });
    };

    if (isSelected) {
      const before = text.substring(0, start);
      const selected = text.substring(start, end);
      const after = text.substring(end);
      
      const newSelected = processText(selected);
      const newText = before + newSelected + after;
      
      if (isPositive) {
        setEditorText(newText);
      } else {
        setNegativeEditorText(newText);
      }
      
      setTimeout(() => {
        if (textarea) {
          textarea.focus();
          textarea.setSelectionRange(start, start + newSelected.length);
        }
      }, 0);
    } else {
      if (isPositive) {
        setEditorText(processText(text));
      } else {
        setNegativeEditorText(processText(text));
      }
    }
  };

  
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, isNegative: boolean) => {
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const hasSelection = start !== end;

    if (e.key === 'Enter' && hasSelection) {
      e.preventDefault();
      textarea.setSelectionRange(end, end);
      return;
    }
    
    // Alt + Up/Down OR (Selection exists and Up/Down without Shift)
    const isMoveUp = e.key === 'ArrowUp' && (e.altKey || (!e.shiftKey && hasSelection));
    const isMoveDown = e.key === 'ArrowDown' && (e.altKey || (!e.shiftKey && hasSelection));

    if (isMoveUp || isMoveDown) {
      e.preventDefault();
      const text = isNegative ? negativeEditorText : editorText;

      let lineStart = text.lastIndexOf('\n', start - 1) + 1;
      let lineEnd = text.indexOf('\n', end);
      if (lineEnd === -1) lineEnd = text.length;

      const selectedLines = text.substring(lineStart, lineEnd);
      
      if (isMoveUp && lineStart > 0) {
        const prevLineStart = text.lastIndexOf('\n', lineStart - 2) + 1;
        const prevLine = text.substring(prevLineStart, lineStart - 1);
        const newText = text.substring(0, prevLineStart) + selectedLines + '\n' + prevLine + text.substring(lineEnd);
        const newSelectionStart = prevLineStart;
        const newSelectionEnd = prevLineStart + selectedLines.length;

        if (isNegative) {
          setNegativeEditorText(newText);
        } else {
          setEditorText(newText);
        }
        
        setTimeout(() => {
          textarea.setSelectionRange(newSelectionStart, newSelectionEnd);
        }, 0);
      } else if (isMoveDown && lineEnd < text.length) {
        let nextLineEnd = text.indexOf('\n', lineEnd + 1);
        if (nextLineEnd === -1) nextLineEnd = text.length;
        const nextLine = text.substring(lineEnd + 1, nextLineEnd);
        const newText = text.substring(0, lineStart) + nextLine + '\n' + selectedLines + text.substring(nextLineEnd);
        const newSelectionStart = lineStart + nextLine.length + 1;
        const newSelectionEnd = newSelectionStart + selectedLines.length;
        
        if (isNegative) {
          setNegativeEditorText(newText);
        } else {
          setEditorText(newText);
        }

        setTimeout(() => {
          textarea.setSelectionRange(newSelectionStart, newSelectionEnd);
        }, 0);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>, isNegative: boolean) => {
    const html = e.clipboardData.getData("text/html");
    if (html) {
      e.preventDefault();
      let content = runStripHtml(html);
      
      const textarea = e.currentTarget;
      const start = textarea.selectionStart || 0;
      const end = textarea.selectionEnd || 0;
      
      const currentText = isNegative ? negativeEditorText : editorText;
      const rawNewText = currentText.slice(0, start) + content + currentText.slice(end);
      const newText = rawNewText;
      
      const after = currentText.slice(end);
      const isAtEnd = after.replace(/[\s,]/g, '').length === 0;
      const before = currentText.slice(0, start);
      const finalPos = calculateCursorPos(before, content, newText, isAtEnd);
      
      if (isNegative) {
        setNegativeEditorText(newText);
        setNegativeCursorPos(finalPos);
      } else {
        setEditorText(newText);
        setPositiveCursorPos(finalPos);
      }
      
      requestAnimationFrame(() => {
         textarea.setSelectionRange(finalPos, finalPos);
      });
    }
  };

  const handleOptimizeSyntax = () => {
    const process = (text: string) => {
      if (/\({2,}/.test(text)) {
        return text.replace(/(\(+)([^():]+?)(\)+)/g, (match, p1, p2, p3) => {
          const depth = Math.min(p1.length, p3.length);
          if (depth > 1) {
            const extraLeft = p1.slice(depth);
            const extraRight = p3.slice(0, p3.length - depth);
            const val = 1.0 + (depth * 0.1); 
            return `${extraLeft}(${p2}:${val.toFixed(1)})${extraRight}`;
          }
          return match;
        });
      } else {
        return text.replace(/\(([^():]+?):([0-9.]+)\)/g, (match, p1, p2) => {
          const val = parseFloat(p2);
          if (val > 1.0) {
            const depth = Math.round((val - 1.0) * 10);
            if (depth > 1 && depth <= 10) {
              return '('.repeat(depth) + p1 + ')'.repeat(depth);
            }
          }
          return match;
        });
      }
    };
    
    applyTransformToSelectionOrAll(process);
  };

  const handleUppercase = () => {
    applyTransformToSelectionOrAll(text => text.toUpperCase());
  };

  const handleLowercase = () => {
    applyTransformToSelectionOrAll(text => text.toLowerCase());
  };

  const handleInsertDivider = (dividerStr: string) => {
    const isNegative = activeEditor === 'negative';
    const textarea = isNegative ? negativeTextRef.current : positiveTextRef.current;
    const text = isNegative ? negativeEditorText : editorText;

    const fallbackPos = isNegative
      ? (negativeCursorPos ?? text.length)
      : (positiveCursorPos ?? text.length);

    const start = textarea ? textarea.selectionStart : fallbackPos;
    const end = textarea ? textarea.selectionEnd : start;
    const savedScrollTop = textarea ? textarea.scrollTop : 0;
    const savedScrollLeft = textarea ? textarea.scrollLeft : 0;

    const before = text.slice(0, start);
    const after = text.slice(end);
    const newText = before + dividerStr + after;
    const newCursor = before.length + dividerStr.length;

    setActiveEditor(isNegative ? 'negative' : 'positive');
    if (isNegative) {
      setNegativeCursorPos(newCursor);
      if (setNegativeSelectionEnd) setNegativeSelectionEnd(newCursor);
      setNegativeEditorText(newText);
    } else {
      setPositiveCursorPos(newCursor);
      if (setPositiveSelectionEnd) setPositiveSelectionEnd(newCursor);
      setEditorText(newText);
    }

    setTimeout(() => {
      if (textarea) {
        textarea.focus({ preventScroll: true });
        textarea.setSelectionRange(newCursor, newCursor);
        textarea.scrollTop = savedScrollTop;
        textarea.scrollLeft = savedScrollLeft;
        const highlightEl = isNegative ? negativeHighlightRef.current : positiveHighlightRef.current;
        if (highlightEl) {
          highlightEl.scrollTop = savedScrollTop;
          highlightEl.scrollLeft = savedScrollLeft;
        }
      }
    }, 0);
  };

  const [editorFontSize, setEditorFontSize] = useState(() => {
    const saved = safeStorage.getItem('editorFontSize');
    return saved ? parseInt(saved, 10) : 14;
  });

  const [editorLineHeight, setEditorLineHeight] = useState(() => {
    const saved = safeStorage.getItem('editorLineHeight');
    return saved ? parseFloat(saved) : 1.625;
  });
  

  useEffect(() => {
    safeStorage.setItem('editorFontSize', editorFontSize.toString());
  }, [editorFontSize]);

  useEffect(() => {
    safeStorage.setItem('editorLineHeight', editorLineHeight.toString());
  }, [editorLineHeight]);

  const [editorFontWeight, setEditorFontWeight] = useState(() => {
    return safeStorage.getItem('editorFontWeight') || '400';
  });

  useEffect(() => {
    safeStorage.setItem('editorFontWeight', editorFontWeight);
  }, [editorFontWeight]);


  
  
  const [negativeHeight, setNegativeHeight] = useState(120);
  const [isNegativeOpen, setIsNegativeOpen] = useState(true);
  const [isPositiveOpen, setIsPositiveOpen] = useState(true);
  const dragStartY = useRef(0);
  const dragStartHeight = useRef(0);
  const [isResizing, setIsResizing] = useState(false);


  useLayoutEffect(() => {
    if (editorText !== lastUserTextRef.current) {
      if (positiveTextRef.current && positiveCursorPos !== null) {
        positiveTextRef.current.setSelectionRange(positiveCursorPos, positiveCursorPos);
        if (activeEditor === 'positive') {
          positiveTextRef.current.focus();
        }
      }
      lastUserTextRef.current = editorText;
    }
  }, [editorText, positiveCursorPos, activeEditor]);

  useLayoutEffect(() => {
    if (negativeEditorText !== lastUserNegativeTextRef.current) {
      if (negativeTextRef.current && negativeCursorPos !== null) {
        negativeTextRef.current.setSelectionRange(negativeCursorPos, negativeCursorPos);
        if (activeEditor === 'negative') {
          negativeTextRef.current.focus();
        }
      }
      lastUserNegativeTextRef.current = negativeEditorText;
    }
  }, [negativeEditorText, negativeCursorPos, activeEditor]);

  useLayoutEffect(() => {
    if (findText !== lastFindTextRef.current) {
      if (findTextRef.current && findCursorPos !== null) {
        findTextRef.current.setSelectionRange(findCursorPos, findCursorPos);
        if (activeEditor === 'find') {
          findTextRef.current.focus();
        }
      }
      lastFindTextRef.current = findText;
    }
  }, [findText, findCursorPos, activeEditor]);

  useLayoutEffect(() => {
    if (replaceText !== lastReplaceTextRef.current) {
      if (replaceTextRef.current && replaceCursorPos !== null) {
        replaceTextRef.current.setSelectionRange(replaceCursorPos, replaceCursorPos);
        if (activeEditor === 'replace') {
          replaceTextRef.current.focus();
        }
      }
      lastReplaceTextRef.current = replaceText;
    }
  }, [replaceText, replaceCursorPos, activeEditor]);


const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    dragStartY.current = e.clientY;
    dragStartHeight.current = negativeHeight;

    const handleMouseMove = (e: MouseEvent) => {
      const delta = dragStartY.current - e.clientY;
      const newHeight = Math.max(60, Math.min(800, dragStartHeight.current + delta));
      setNegativeHeight(newHeight);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  useLayoutEffect(() => {
    if (positiveTextRef.current && positiveHighlightRef.current) {
      positiveHighlightRef.current.scrollTop = positiveTextRef.current.scrollTop;
      positiveHighlightRef.current.scrollLeft = positiveTextRef.current.scrollLeft;
    }
  }, [editorText]);

  useLayoutEffect(() => {
    if (negativeTextRef.current && negativeHighlightRef.current) {
      negativeHighlightRef.current.scrollTop = negativeTextRef.current.scrollTop;
      negativeHighlightRef.current.scrollLeft = negativeTextRef.current.scrollLeft;
    }
  }, [negativeEditorText]);

  const handleDragOver = (e: React.DragEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
  };

  const handleDropFile = async (e: React.DragEvent<HTMLTextAreaElement>, isNegative: boolean) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.type.includes('image/')) {
        const metadata = await extractMetadataFromImage(file);
        if (metadata) {
          let pos = '';
          let neg = '';
          if (metadata.positive) {
            pos = metadata.positive;
            setEditorText(prev => cleanString(prev ? prev + '\n' + metadata.positive : metadata.positive));
          }
          if (metadata.negative) {
            neg = metadata.negative;
            setNegativeEditorText(prev => cleanString(prev ? prev + '\n' + metadata.negative : metadata.negative));
          }
          if (pos || neg) {
            window.dispatchEvent(new CustomEvent('restore_mixer_from_prompt', {
              detail: { positive: pos, negative: neg }
            }));
          }
        }
      } else if (file.type.includes('text') || file.name.endsWith('.txt')) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const content = event.target?.result as string;
          if (content) {
            if (isNegative) {
              setNegativeEditorText(prev => cleanString(prev ? prev + '\n' + content : content));
            } else {
              setEditorText(prev => cleanString(prev ? prev + '\n' + content : content));
            }
          }
        };
        reader.readAsText(file);
      }
    }
  };

  const isDocumentLineMode = (text: string): boolean => {
    if (!text.includes('\n')) return false;
    if (isMemoTab) return true;
    // Multi-line text with blank lines (e.g. chat-cleaned / paragraph-structured memo)
    if (/\n[ \t]*\n/.test(text)) return true;
    // Multi-line text containing Japanese prose/punctuation or structural dividers
    if (/[ぁ-んァ-ヶ一-龠。、！？「」『』【】※・─━═]/.test(text)) return true;
    return false;
  };

  const moveLinesInDocument = (
    currentText: string,
    start: number,
    end: number,
    mode: 'start' | 'end' | 'up' | 'down'
  ): { newText: string; newSelectionStart: number; newSelectionEnd: number } | null => {
    const lines = currentText.split('\n');
    if (lines.length <= 1) return null;

    const lineRanges: { start: number; end: number }[] = [];
    let offset = 0;
    for (let i = 0; i < lines.length; i++) {
      const lineStart = offset;
      const lineEnd = offset + lines[i].length;
      lineRanges.push({ start: lineStart, end: lineEnd });
      offset = lineEnd + 1;
    }

    const getLineIndex = (pos: number): number => {
      for (let i = 0; i < lineRanges.length; i++) {
        if (pos <= lineRanges[i].end) return i;
      }
      return lineRanges.length - 1;
    };

    const startLine = getLineIndex(start);
    const endLine = start === end ? startLine : getLineIndex(Math.max(start, end - 1));
    const selected = lines.slice(startLine, endLine + 1);
    const selectedCount = selected.length;

    let newLines: string[];
    let newStartLine: number;

    if (mode === 'start') {
      if (startLine === 0) return null;
      const remaining = [...lines.slice(0, startLine), ...lines.slice(endLine + 1)];
      newLines = [...selected, ...remaining];
      newStartLine = 0;
    } else if (mode === 'end') {
      if (endLine >= lines.length - 1) return null;
      const remaining = [...lines.slice(0, startLine), ...lines.slice(endLine + 1)];
      newLines = [...remaining, ...selected];
      newStartLine = remaining.length;
    } else if (mode === 'up') {
      if (startLine === 0) return null;
      newLines = [...lines];
      const prevLine = newLines[startLine - 1];
      newLines.splice(startLine - 1, selectedCount + 1, ...selected, prevLine);
      newStartLine = startLine - 1;
    } else {
      if (endLine >= lines.length - 1) return null;
      newLines = [...lines];
      const nextLine = newLines[endLine + 1];
      newLines.splice(startLine, selectedCount + 1, nextLine, ...selected);
      newStartLine = startLine + 1;
    }

    const newText = newLines.join('\n');
    let newSelectionStart = 0;
    for (let i = 0; i < newStartLine; i++) {
      newSelectionStart += newLines[i].length + 1;
    }
    const movedBlockLength = newLines.slice(newStartLine, newStartLine + selectedCount).join('\n').length;
    const newSelectionEnd = newSelectionStart + movedBlockLength;

    return { newText, newSelectionStart, newSelectionEnd };
  };

  const handleMoveSelection = (position: 'start' | 'end') => {
    const isPositive = activeEditor !== 'negative';
    const textarea = isPositive ? positiveTextRef.current : negativeTextRef.current;
    const highlightEl = isPositive ? positiveHighlightRef.current : negativeHighlightRef.current;
    if (!textarea) return;
    
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentText = isPositive ? editorText : negativeEditorText;

    if (isDocumentLineMode(currentText)) {
      const result = moveLinesInDocument(currentText, start, end, position);
      if (!result) return;
      if (isPositive) {
        setEditorText(result.newText);
        setPositiveCursorPos(result.newSelectionStart);
        if (setPositiveSelectionEnd) setPositiveSelectionEnd(result.newSelectionEnd);
      } else {
        setNegativeEditorText(result.newText);
        setNegativeCursorPos(result.newSelectionStart);
        if (setNegativeSelectionEnd) setNegativeSelectionEnd(result.newSelectionEnd);
      }
      setTimeout(() => {
        if (textarea) {
          textarea.focus();
          textarea.setSelectionRange(result.newSelectionStart, result.newSelectionEnd);
          if (position === 'start') {
            textarea.scrollTop = 0;
          } else {
            textarea.scrollTop = textarea.scrollHeight;
          }
          if (highlightEl) {
            highlightEl.scrollTop = textarea.scrollTop;
            highlightEl.scrollLeft = textarea.scrollLeft;
          }
        }
      }, 0);
      return;
    }
    
    const isCurrentlyVertical = currentText.includes('\n');
    const delimiter = isCurrentlyVertical ? ',\n' : ', ';

    // Tokenize text by commas or newlines, respecting parentheses
    const rawTokens: { text: string; start: number; end: number }[] = [];
    let currentStart = 0;
    let inParen = 0;
    for (let i = 0; i < currentText.length; i++) {
      if (currentText[i] === '(') inParen++;
      else if (currentText[i] === ')') inParen = Math.max(0, inParen - 1);
      
      if ((currentText[i] === ',' || currentText[i] === '\n') && inParen <= 0) {
        rawTokens.push({ text: currentText.substring(currentStart, i), start: currentStart, end: i });
        currentStart = i + 1;
      }
    }
    rawTokens.push({ text: currentText.substring(currentStart), start: currentStart, end: currentText.length });

    const tokens = rawTokens.filter(t => t.text.trim().length > 0);
    if (tokens.length === 0) return;

    let selStart = start;
    let selEnd = end;
    if (start === end) {
      let activeToken = tokens.find(t => t.start <= start && t.end >= start);
      if (!activeToken) {
        activeToken = tokens.slice().reverse().find(t => t.end < start) || tokens[0];
      }
      selStart = activeToken.start;
      selEnd = activeToken.end;
      while (selStart < selEnd && currentText[selStart].match(/\s/)) selStart++;
      while (selEnd > selStart && currentText[selEnd - 1].match(/\s/)) selEnd--;
      if (selStart >= selEnd) return;
    } else {
      while (selStart < selEnd && /[\s,]/.test(currentText[selStart])) selStart++;
      while (selEnd > selStart && /[\s,]/.test(currentText[selEnd - 1])) selEnd--;
      if (selStart >= selEnd) return;
    }
    
    // Find selected tokens
    let startIndex = tokens.findIndex(t => t.end > selStart);
    let endIndex = -1;
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (tokens[i].start < selEnd) {
        endIndex = i;
        break;
      }
    }
    
    if (startIndex === -1 || endIndex === -1 || startIndex > endIndex) return;

    const selectedTokens = tokens.slice(startIndex, endIndex + 1);
    const unselectedTokens = tokens.filter((_, i) => i < startIndex || i > endIndex);

    let newTokensList = [];
    if (position === 'start') {
      newTokensList = [...selectedTokens, ...unselectedTokens];
    } else {
      newTokensList = [...unselectedTokens, ...selectedTokens];
    }

    let newText = '';
    let newSelectionStart = -1;
    let newSelectionEnd = -1;
    const selectedTokensSet = new Set(selectedTokens);

    for (let i = 0; i < newTokensList.length; i++) {
      const t = newTokensList[i];
      const cleanText = t.text.trim();
      if (!cleanText) continue;
      
      if (newText.length > 0) {
        newText += delimiter;
      }
      
      const isSelected = selectedTokensSet.has(t);
      if (isSelected && newSelectionStart === -1) {
        newSelectionStart = newText.length;
      }
      
      newText += cleanText;
      
      if (isSelected) {
        newSelectionEnd = newText.length;
      }
    }
    
    if (isPositive) {
      setEditorText(newText);
    } else {
      setNegativeEditorText(newText);
    }
    
    setTimeout(() => {
      if (textarea && newSelectionStart !== -1) {
        textarea.focus();
        textarea.setSelectionRange(newSelectionStart, newSelectionEnd);
        if (highlightEl) {
          highlightEl.scrollTop = textarea.scrollTop;
          highlightEl.scrollLeft = textarea.scrollLeft;
        }
      }
    }, 0);
  };

  const handleMoveSelectionStep = (direction: 'left' | 'right') => {
    const isPositive = activeEditor !== 'negative';
    const textarea = isPositive ? positiveTextRef.current : negativeTextRef.current;
    const highlightEl = isPositive ? positiveHighlightRef.current : negativeHighlightRef.current;
    if (!textarea) return;
    
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentText = isPositive ? editorText : negativeEditorText;

    if (isDocumentLineMode(currentText)) {
      const savedScrollTop = textarea.scrollTop;
      const savedScrollLeft = textarea.scrollLeft;
      const result = moveLinesInDocument(currentText, start, end, direction === 'left' ? 'up' : 'down');
      if (!result) return;
      if (isPositive) {
        setEditorText(result.newText);
        setPositiveCursorPos(result.newSelectionStart);
        if (setPositiveSelectionEnd) setPositiveSelectionEnd(result.newSelectionEnd);
      } else {
        setNegativeEditorText(result.newText);
        setNegativeCursorPos(result.newSelectionStart);
        if (setNegativeSelectionEnd) setNegativeSelectionEnd(result.newSelectionEnd);
      }
      setTimeout(() => {
        if (textarea) {
          textarea.focus({ preventScroll: true });
          textarea.setSelectionRange(result.newSelectionStart, result.newSelectionEnd);
          textarea.scrollTop = savedScrollTop;
          textarea.scrollLeft = savedScrollLeft;
          if (highlightEl) {
            highlightEl.scrollTop = savedScrollTop;
            highlightEl.scrollLeft = savedScrollLeft;
          }
        }
      }, 0);
      return;
    }

    const isCurrentlyVertical = currentText.includes('\n');
    const delimiter = isCurrentlyVertical ? ',\n' : ', ';

    // Tokenize text by commas or newlines, respecting parentheses
    const rawTokens: { text: string; start: number; end: number }[] = [];
    let currentStart = 0;
    let inParen = 0;
    for (let i = 0; i < currentText.length; i++) {
      if (currentText[i] === '(') inParen++;
      else if (currentText[i] === ')') inParen = Math.max(0, inParen - 1);
      
      if ((currentText[i] === ',' || currentText[i] === '\n') && inParen <= 0) {
        rawTokens.push({ text: currentText.substring(currentStart, i), start: currentStart, end: i });
        currentStart = i + 1;
      }
    }
    rawTokens.push({ text: currentText.substring(currentStart), start: currentStart, end: currentText.length });

    const tokens = rawTokens.filter(t => t.text.trim().length > 0);
    if (tokens.length === 0) return;

    let selStart = start;
    let selEnd = end;
    if (start === end) {
      let activeToken = tokens.find(t => t.start <= start && t.end >= start);
      if (!activeToken) {
        activeToken = tokens.slice().reverse().find(t => t.end < start) || tokens[0];
      }
      selStart = activeToken.start;
      selEnd = activeToken.end;
      while (selStart < selEnd && currentText[selStart].match(/\s/)) selStart++;
      while (selEnd > selStart && currentText[selEnd - 1].match(/\s/)) selEnd--;
      if (selStart >= selEnd) return;
    } else {
      while (selStart < selEnd && /[\s,]/.test(currentText[selStart])) selStart++;
      while (selEnd > selStart && /[\s,]/.test(currentText[selEnd - 1])) selEnd--;
      if (selStart >= selEnd) return;
    }

    // Find selected tokens
    let startIndex = tokens.findIndex(t => t.end > selStart);
    let endIndex = -1;
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (tokens[i].start < selEnd) {
        endIndex = i;
        break;
      }
    }
    
    if (startIndex === -1 || endIndex === -1 || startIndex > endIndex) return;
    
    const selectedTokensSet = new Set(tokens.slice(startIndex, endIndex + 1));

    if (direction === 'left' && startIndex > 0) {
      const prev = tokens[startIndex - 1];
      const selected = tokens.slice(startIndex, endIndex + 1);
      tokens.splice(startIndex - 1, endIndex - startIndex + 2, ...selected, prev);
    } else if (direction === 'right' && endIndex < tokens.length - 1) {
      const next = tokens[endIndex + 1];
      const selected = tokens.slice(startIndex, endIndex + 1);
      tokens.splice(startIndex, endIndex - startIndex + 2, next, ...selected);
    } else {
      return; // Cannot move further
    }
    
    // Reconstruct text
    let newText = '';
    let newSelectionStart = -1;
    let newSelectionEnd = -1;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const cleanText = t.text.trim();
      if (!cleanText) continue;
      
      if (newText.length > 0) {
        newText += delimiter;
      }
      
      const isSelected = selectedTokensSet.has(t);
      if (isSelected && newSelectionStart === -1) {
        newSelectionStart = newText.length;
      }
      
      newText += cleanText;
      
      if (isSelected) {
        newSelectionEnd = newText.length;
      }
    }
    
    if (isPositive) {
      setEditorText(newText);
    } else {
      setNegativeEditorText(newText);
    }
    
    setTimeout(() => {
      if (textarea && newSelectionStart !== -1) {
        textarea.focus();
        textarea.setSelectionRange(newSelectionStart, newSelectionEnd);
        if (highlightEl) {
          highlightEl.scrollTop = textarea.scrollTop;
          highlightEl.scrollLeft = textarea.scrollLeft;
        }
      }
    }, 0);
  };

  const handleMoveTextBetweenEditors = (direction: 'down' | 'up') => {
    if (direction === 'down') {
      const textarea = positiveTextRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start === end) return;
      const selectedText = editorText.substring(start, end).trim();
      const newEditorText = editorText.substring(0, start) + editorText.substring(end);
      setEditorText(cleanString(newEditorText));
      
      const newNegativeText = negativeEditorText ? `${negativeEditorText}, ${selectedText}` : selectedText;
      setNegativeEditorText(cleanString(newNegativeText));
    } else {
      const textarea = negativeTextRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start === end) return;
      const selectedText = negativeEditorText.substring(start, end).trim();
      const newNegativeText = negativeEditorText.substring(0, start) + negativeEditorText.substring(end);
      setNegativeEditorText(cleanString(newNegativeText));
      
      const newEditorText = editorText ? `${editorText}, ${selectedText}` : selectedText;
      setEditorText(cleanString(newEditorText));
    }
  };

  const handleCopyTextBetweenEditors = (direction: 'down' | 'up') => {
    if (direction === 'down') {
      const textarea = positiveTextRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start === end) return;
      const selectedText = editorText.substring(start, end).trim();
      
      const newNegativeText = negativeEditorText ? `${negativeEditorText}, ${selectedText}` : selectedText;
      setNegativeEditorText(cleanString(newNegativeText));
    } else {
      const textarea = negativeTextRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start === end) return;
      const selectedText = negativeEditorText.substring(start, end).trim();
      
      const newEditorText = editorText ? `${editorText}, ${selectedText}` : selectedText;
      setEditorText(cleanString(newEditorText));
    }
  };

  const renderHighlightedText = (text: string, isNegative: boolean) => {
    const isLight = paperMode || (theme === 'light' || theme === 'mono') || theme === 'paper' || (theme as string) === 'peper';
    const highlightColorClass = isLight ? 'text-[#059669]' : 'text-[#34d399]';
    const highlightBgClass = isLight ? 'bg-[#059669]' : 'bg-[#34d399]';

    let currentGlobalIndex = 0;

    const parenParts = text.split(/(\([^)]+\))/g);

    return parenParts.map((parenPart, i) => {
      const isParen = parenPart.startsWith('(') && parenPart.endsWith(')');
      const baseClass = isParen ? highlightColorClass : '';

      if (appliedFindText) {
        const searchRegex = new RegExp(`(${escapeRegExp(appliedFindText)})`, 'gi');
        const searchParts = parenPart.split(searchRegex);

        return searchParts.map((sPart, j) => {
          const partStartIndex = currentGlobalIndex;
          currentGlobalIndex += sPart.length;

          if (sPart.toLowerCase() === appliedFindText.toLowerCase()) {
            const cursorPos = isNegative ? negativeCursorPos : positiveCursorPos;
            const isActiveEditor = activeEditor === (isNegative ? 'negative' : 'positive');
            const isMatchActive = searchSelectionActive && isActiveEditor && cursorPos !== null && partStartIndex === cursorPos;

            if (isMatchActive) {
              const activeStyle = 'bg-blue-600 text-white';

              return (
                <span key={`find-${i}-${j}`} className={`${activeStyle} z-10 relative`}>
                  {sPart}
                </span>
              );
            } else {
              return (
                <span key={`find-${i}-${j}`} className={`bg-amber-500/40 ${baseClass}`}>
                  {sPart}
                </span>
              );
            }
          }

          return <span key={`text-${i}-${j}`} className={baseClass}>{sPart}</span>;
        });
      }

      currentGlobalIndex += parenPart.length;
      return <span key={`text-${i}`} className={baseClass}>{parenPart}</span>;
    });
  };

  const charCount = (editorText?.length || 0) + (negativeEditorText?.length || 0);
  const MAX_CHARS = 4096;

  const isEditorLightBg = paperMode || theme === 'light' || theme === 'mono' || theme === 'paper' || (theme as string) === 'peper';
  const editorCaretColor = isEditorLightBg ? '#000000' : '#ffffff';

  const sharedEditorStyles: React.CSSProperties = {
    fontSize: `${editorFontSize}px`,
    lineHeight: editorLineHeight,
    fontWeight: editorFontWeight,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    letterSpacing: 'normal',
    wordSpacing: 'normal',
    tabSize: 2,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    overflowWrap: 'break-word',
    boxSizing: 'border-box',
  };

  return (
    <>
      
      {/* Top Header: Title, Auto Optimize, Mode Indicator, Char count */}
      <div className="p-2 border-b border-border-main flex items-center justify-between bg-bg-panel shrink-0 gap-2">
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap min-w-0">
          <span className="text-[10px] font-mono text-text-main font-bold uppercase tracking-widest hidden lg:inline">{t('output_synthesis', lang)}</span>
          <button 
            onClick={onToggleAutoOptimize}
            className={`px-2 py-1 text-[9px] font-mono border outline-none transition-colors bg-transparent ${autoOptimize 
              ? 'border-border-main text-text-main' 
              : 'border-border-main/50 text-text-dim hover:text-text-main'}`}
          >
            {autoOptimize ? t('auto_optimize_on', lang) : t('auto_optimize_off', lang)}
          </button>
          <span
            className={`px-2 py-1 text-[10px] font-mono font-bold border flex items-center gap-1.5 shrink-0 select-none ${
              workspaceMode === 'object_space'
                ? (theme === 'mono'
                    ? 'bg-black text-white border-black'
                    : (theme === 'peper' || (theme as string) === 'paper')
                    ? 'bg-[#73634F] text-white border-[#73634F]'
                    : 'bg-text-main text-bg-base border-text-main')
                : 'bg-bg-input text-text-main border-border-main'
            }`}
            title={
              workspaceMode === 'character'
                ? (lang === 'en' ? 'Active Workspace: Character Mode' : '現在選択中のモード: 人物モード')
                : (lang === 'en' ? 'Active Workspace: Object & Space Mode' : '現在選択中のモード: 物体と空間モード')
            }
          >
            {workspaceMode === 'character' ? (
              <User className="w-3 h-3 shrink-0" />
            ) : (
              <Box className="w-3 h-3 shrink-0" />
            )}
            <span>
              {workspaceMode === 'character'
                ? (lang === 'en' ? 'CHARACTER MODE' : '人物モード')
                : (lang === 'en' ? 'OBJECT & SPACE MODE' : '物体と空間モード')}
            </span>
          </span>
        </div>
        <div className="text-[10px] font-mono text-text-dim shrink-0">
          <span className="font-bold hidden sm:inline">CHAR:</span> {charCount} / {MAX_CHARS}
        </div>
      </div>

      {/* Tools Header: Search, Replace, Copy */}
      <div className="p-2 border-b border-border-main flex flex-wrap items-center justify-between bg-bg-panel shrink-0 gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <div className="flex items-center gap-1 shrink-0">
            <div className="relative flex items-center">
              <input 
                ref={findTextRef}
                type="text" 
                placeholder={t('find', lang)} 
                value={findText}
                onChange={e => {
                  setFindText(e.target.value);
                  if (e.target.value === '') setAppliedFindText('');
                  setActiveEditor('find');
                  setFindCursorPos(e.target.selectionStart || 0);
                  setFindSelectionEnd(e.target.selectionEnd || 0);
                }}
                onSelect={(e) => {
                  setActiveEditor('find');
                  setFindCursorPos(e.currentTarget.selectionStart || 0);
                  setFindSelectionEnd(e.currentTarget.selectionEnd || 0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (e.shiftKey) handleFindPrev();
                    else handleFindNext();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  const text = e.dataTransfer.getData('text/plain');
                  if (text) {
                    setFindText(text);
                    if (text === '') setAppliedFindText('');
                    setActiveEditor('find');
                  }
                }}
                className={`w-28 pl-2 pr-6 py-1.5 ${theme === 'mono' ? 'bg-bg-input text-text-main hover:bg-gray-500' : 'bg-bg-input text-text-main border-border-main hover:border-border-hover'} text-[10px] font-mono border outline-none transition-colors`}
              />
              {findText && (
                <button
                  onClick={() => {
                    setFindText('');
                    setAppliedFindText('');
                    setActiveEditor('find');
                    if (findTextRef.current) findTextRef.current.focus();
                  }}
                  className="absolute right-1 text-text-dim hover:text-text-main transition-colors"
                  title="Clear"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex -space-x-px">
              <button 
                onClick={() => {
                  if (!findText) return;
                  handleFindNext();
                }}
                className={`shrink-0 flex items-center justify-center px-2 py-1.5 ${theme === 'mono' ? 'bg-bg-surface hover:bg-gray-500 hover:text-white' : 'bg-bg-surface hover:bg-border-main'} text-[10px] border border-border-hover text-text-dim transition-colors`}
                title={lang === 'en' ? 'Search' : '検索'}
              >
                <Search className="w-3.5 h-3.5" />
              </button>
              <button 
                onClick={handleFindPrev}
                className={`shrink-0 whitespace-nowrap px-2 py-1.5 ${theme === 'mono' ? 'bg-bg-surface hover:bg-gray-500 hover:text-white' : 'bg-bg-surface hover:bg-border-main'} text-[10px] font-mono border border-border-hover text-text-dim transition-colors`}
                title="Shift+Enter"
              >
                {lang === 'en' ? 'Prev' : '前へ'}
              </button>
              <button 
                onClick={handleFindNext}
                className={`shrink-0 whitespace-nowrap px-2 py-1.5 ${theme === 'mono' ? 'bg-bg-surface hover:bg-gray-500 hover:text-white' : 'bg-bg-surface hover:bg-border-main'} text-[10px] font-mono border border-border-hover text-text-dim transition-colors`}
                title="Enter"
              >
                {lang === 'en' ? 'Next' : '次へ'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <input 
              ref={replaceTextRef}
              type="text" 
              placeholder={t('replace', lang)} 
              value={replaceText}
              onChange={e => {
                setReplaceText(e.target.value);
                setActiveEditor('replace');
                setReplaceCursorPos(e.target.selectionStart || 0);
                setReplaceSelectionEnd(e.target.selectionEnd || 0);
              }}
              onSelect={(e) => {
                setActiveEditor('replace');
                setReplaceCursorPos(e.currentTarget.selectionStart || 0);
                setReplaceSelectionEnd(e.currentTarget.selectionEnd || 0);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={(e) => {
                e.preventDefault();
                const text = e.dataTransfer.getData('text/plain');
                if (text) setReplaceText(text);
              }}
              className="bg-bg-input border border-border-main text-[11px] font-mono px-3 py-1.5 focus:outline-none focus:border-blue-500 text-text-main placeholder-gray-600 w-[120px] shrink-0"
            />
            <button 
              onClick={handleReplace}
              className={`shrink-0 whitespace-nowrap px-3 py-1.5 ${theme === 'mono' ? 'bg-bg-surface hover:bg-gray-500 hover:text-white' : 'bg-bg-surface hover:bg-border-main'} text-[10px] font-mono border border-border-hover text-text-dim transition-colors`}
            >
              {t('replace', lang)}
            </button>
            <button 
              onClick={handleReplaceAll}
              className={`shrink-0 whitespace-nowrap px-3 py-1.5 ${theme === 'mono' ? 'bg-bg-surface hover:bg-gray-500 hover:text-white' : 'bg-bg-surface hover:bg-border-main'} text-[10px] font-mono border border-border-hover text-text-dim transition-colors`}
            >
              {t('replace_all', lang)}
            </button>
          </div>

        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <span className="text-[10px] font-mono text-text-dim mr-1 flex items-center gap-1 font-bold whitespace-nowrap">
            <Copy className="w-3.5 h-3.5" /> COPY
          </span>
          <button 
            onClick={() => handleCopy('main')}
            className="shrink-0 w-20 h-8 text-[10px] font-mono font-bold transition-opacity btn-peper-orange bg-text-main text-bg-base border border-text-main hover:opacity-80 text-center whitespace-nowrap"
          >
            {t('copy_main', lang)}
          </button>
          <button 
            onClick={() => handleCopy('negative')}
            className="shrink-0 w-20 h-8 text-[10px] font-mono font-bold transition-opacity btn-peper-orange bg-text-main text-bg-base border border-text-main hover:opacity-80 text-center whitespace-nowrap"
          >
            {t('copy_negative_only', lang)}
          </button>
          <button 
            onClick={() => handleCopy('all')}
            className="shrink-0 w-20 h-8 text-[10px] font-mono font-bold transition-opacity btn-peper-orange bg-text-main text-bg-base border border-text-main hover:opacity-80 text-center whitespace-nowrap"
          >
            {t('copy_all', lang)}
          </button>
        </div>
      </div>

      {/* Main Editor Workspace + Always-Visible Right Tool Rail */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-bg-panel">
        <div className="flex-1 min-w-0 p-4 pt-2 overflow-y-auto bg-bg-panel flex flex-col gap-2">
          {/* Tabs */}

      {tabs && onTabChange && (
        <div 
          ref={tabsBarRef}
          className="group/tabs flex items-center w-full shrink-0 mb-1 gap-1"
          onMouseEnter={() => setShowScrollButtons(true)}
          onMouseLeave={() => {
            setShowScrollButtons(false);
            stopScroll();
          }}
        >
          <button 
            onClick={() => {
              if (tabs && tabs.length > 0 && onTabChange) {
                onTabChange(tabs[0].id);
              }
              tabsScrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
            }} 
            className="h-7 px-2 bg-bg-input hover:bg-bg-surface text-text-main border border-border-main transition-colors flex items-center justify-center shrink-0"
            title={lang === 'en' ? 'Jump to first tab' : '最初のタブへ移動'}
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </button>

          <div className="relative flex-1 flex overflow-hidden">
            {showScrollButtons && (
              <button
                onMouseDown={() => startScroll('left')} onTouchStart={() => startScroll('left')}
                onMouseUp={stopScroll}
                onMouseLeave={stopScroll} onTouchEnd={stopScroll}
                className="absolute left-0 z-10 flex h-full px-1 items-center justify-center bg-gradient-to-r from-bg-panel via-bg-panel to-transparent text-text-main opacity-70 hover:opacity-100"
              >
                <ChevronLeft className="w-4 h-4 drop-shadow-md" />
              </button>
            )}
            <div 
              ref={tabsScrollRef}
              className="flex-1 flex items-center overflow-x-auto pl-0 pt-0 pb-1 pr-8 bg-transparent [&::-webkit-scrollbar]:hidden" 
              style={{ gap: '4px', scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {tabs.map((tab, index) => {
                const isDragging = draggedTabIndex === index;
                const isDragOver = dragOverTabIndex === index && draggedTabIndex !== index;
                const isMarkedForDelete = isTabSelectDeleteMode && selectedDeleteTabIds.has(tab.id);
                const isPaper = theme === 'peper' || (theme as string) === 'paper';

                let tabStateClass = '';
                if (isTabSelectDeleteMode) {
                  if (isMarkedForDelete) {
                    const activeUnderline = activeTabId === tab.id ? ' underline decoration-2 underline-offset-4' : '';
                    tabStateClass = isPaper
                      ? `bg-white border-2 border-[#201D1A] ring-1 ring-inset ring-[#201D1A]/40 text-[#201D1A] font-bold${activeUnderline}`
                      : `bg-bg-surface border-2 border-text-main ring-1 ring-inset ring-text-main/50 text-text-main font-bold${activeUnderline}`;
                  } else if (activeTabId === tab.id) {
                    tabStateClass = isPaper
                      ? 'bg-white border border-[#201D1A] text-[#201D1A] font-bold underline decoration-2 underline-offset-4'
                      : 'bg-bg-surface border border-border-hover text-text-main font-bold underline decoration-2 underline-offset-4';
                  } else {
                    tabStateClass = isPaper
                      ? 'bg-white border border-border-main text-[#201D1A]/80 hover:border-border-hover hover:text-[#201D1A]'
                      : 'bg-bg-base border border-border-main text-text-dim hover:bg-bg-input hover:text-text-main hover:border-border-hover';
                  }
                } else {
                  tabStateClass = isDragOver
                    ? 'border border-border-hover bg-bg-surface'
                    : activeTabId === tab.id
                      ? (isPaper ? 'bg-white border-2 border-[#D95430] text-[#201D1A] font-bold shadow-xs' : 'bg-bg-surface border border-border-hover text-text-main font-bold ring-1 ring-inset ring-border-hover')
                      : (isPaper ? 'bg-white border border-border-main text-[#201D1A] font-semibold hover:border-border-hover' : 'bg-bg-base border-border-main text-text-dim hover:bg-bg-input hover:text-text-main hover:border-border-hover');
                }

                return (
                  <div 
                    key={tab.id}
                    data-tab-element="true"
                    draggable={!isTabSelectDeleteMode}
                    onDragStart={(e) => {
                      if (isTabSelectDeleteMode) return;
                      setDraggedTabIndex(index);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(index));
                    }}
                    onDragOver={(e) => {
                      if (isTabSelectDeleteMode) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverTabIndex !== index) {
                        setDragOverTabIndex(index);
                      }
                    }}
                    onDragEnter={(e) => {
                      if (isTabSelectDeleteMode) return;
                      e.preventDefault();
                      setDragOverTabIndex(index);
                    }}
                    onDragLeave={(e) => {
                      if (isTabSelectDeleteMode) return;
                      e.preventDefault();
                    }}
                    onDrop={(e) => {
                      if (isTabSelectDeleteMode) return;
                      e.preventDefault();
                      if (draggedTabIndex !== null && draggedTabIndex !== index) {
                        if (onTabReorder) {
                          onTabReorder(draggedTabIndex, index);
                        }
                      }
                      setDraggedTabIndex(null);
                      setDragOverTabIndex(null);
                    }}
                    onDragEnd={() => {
                      setDraggedTabIndex(null);
                      setDragOverTabIndex(null);
                    }}
                    className={`group flex items-center h-7 gap-1.5 px-3 text-[10px] font-mono ${isTabSelectDeleteMode ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'} select-none whitespace-nowrap box-border ${
                      isDragging ? 'opacity-40' : ''
                    } ${tabStateClass}`}
                    onClick={() => {
                      if (isTabSelectDeleteMode) {
                        if (onTabChange) {
                          onTabChange(tab.id);
                        }
                        return;
                      }
                      if (draggedTabIndex === null && onTabChange) {
                        onTabChange(tab.id);
                      }
                    }}
                  >
                    {isTabSelectDeleteMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.shiftKey && lastSelectedDeleteTabIdx !== null) {
                            const start = Math.min(lastSelectedDeleteTabIdx, index);
                            const end = Math.max(lastSelectedDeleteTabIdx, index);
                            const shouldSelect = !selectedDeleteTabIds.has(tab.id);
                            setSelectedDeleteTabIds(prev => {
                              const next = new Set(prev);
                              for (let i = start; i <= end; i++) {
                                if (tabs[i]) {
                                  if (shouldSelect) next.add(tabs[i].id);
                                  else next.delete(tabs[i].id);
                                }
                              }
                              return next;
                            });
                          } else {
                            setSelectedDeleteTabIds(prev => {
                              const next = new Set(prev);
                              if (next.has(tab.id)) next.delete(tab.id);
                              else next.add(tab.id);
                              return next;
                            });
                          }
                          setLastSelectedDeleteTabIdx(index);
                        }}
                        className="flex items-center justify-center p-0.5 -ml-1 shrink-0 cursor-pointer hover:opacity-80"
                        title={lang === 'en' ? 'Check to mark for deletion (Shift+Click for range)' : 'チェックを入れて削除対象に選択（Shift+クリックで範囲選択）'}
                      >
                        {isMarkedForDelete
                          ? <CheckSquare className={`w-3.5 h-3.5 shrink-0 ${isPaper ? 'text-[#201D1A]' : 'text-text-main'}`} />
                          : <Square className="w-3.5 h-3.5 opacity-55 shrink-0" />}
                      </button>
                    )}
                    <span className="truncate max-w-[120px]" title={tab.name}>{tab.name}</span>
                    {!isTabSelectDeleteMode && tabs.length > 1 ? (
                      <button 
                        draggable={false}
                        onClick={(e) => { 
                          e.stopPropagation(); 
                          setConfirmCloseTabId(tab.id);
                        }}
                        className={`ml-1 w-3.5 h-3.5 flex items-center justify-center rounded transition-all ${
                          activeTabId === tab.id 
                            ? 'opacity-60 hover:opacity-100 text-text-main hover:text-red-400 hover:bg-bg-base/40' 
                            : 'opacity-0 group-hover:opacity-60 hover:opacity-100 text-text-dim hover:text-red-400 hover:bg-bg-base/40'
                        }`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    ) : !isTabSelectDeleteMode ? (
                      <div className="ml-1 w-3.5 h-3.5 flex items-center justify-center opacity-0 pointer-events-none shrink-0">
                        <X className="w-3 h-3" />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {showScrollButtons && (
              <button
                onMouseDown={() => startScroll('right')} onTouchStart={() => startScroll('right')}
                onMouseUp={stopScroll}
                onMouseLeave={stopScroll} onTouchEnd={stopScroll}
                className="absolute right-0 z-10 flex h-full px-1 items-center justify-center bg-gradient-to-l from-bg-panel via-bg-panel to-transparent text-text-main opacity-70 hover:opacity-100"
              >
                <ChevronRight className="w-4 h-4 drop-shadow-md" />
              </button>
            )}
          </div>

          <button 
            onClick={() => {
              if (tabs && tabs.length > 0 && onTabChange) {
                onTabChange(tabs[tabs.length - 1].id);
              }
              if (tabsScrollRef.current) {
                tabsScrollRef.current.scrollTo({ left: tabsScrollRef.current.scrollWidth, behavior: 'smooth' });
              }
            }} 
            className="h-7 px-2 bg-bg-input hover:bg-bg-surface text-text-main border border-border-main transition-colors flex items-center justify-center shrink-0"
            title={lang === 'en' ? 'Jump to last tab' : '最後のタブへ移動'}
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </button>

          <button 
            onClick={onTabAdd} 
            className="h-7 px-2 bg-bg-input hover:bg-bg-surface text-text-main border border-border-main transition-colors flex items-center justify-center shrink-0"
            title="Add Tab"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          
          <div className="flex items-center gap-1 ml-auto shrink-0">
            {onTabsDeleteBulk && !isTabSelectDeleteMode && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDeleteTabIds(new Set());
                  setLastSelectedDeleteTabIdx(null);
                  setIsTabSelectDeleteMode(true);
                }}
                disabled={tabs.length <= 1}
                className="px-2.5 h-7 text-[9px] font-mono font-bold border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors uppercase shrink-0 flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title={lang === 'en' ? 'Select tabs on the bar to delete at once' : '削除したいタブを選んでまとめて消去'}
              >
                <CheckSquare className="w-3 h-3" />
                {lang === 'en' ? 'SELECT DEL' : '選択削除'}
              </button>
            )}
            {onTabsDeleteBulk && isTabSelectDeleteMode ? (
              <>
                <button
                  type="button"
                  disabled={selectedDeleteTabIds.size === 0}
                  onClick={() => {
                    setConfirmBulkDeleteTabs(true);
                  }}
                  className="px-2.5 h-7 text-[9px] font-mono font-bold border border-red-600 bg-red-600 hover:bg-red-700 disabled:bg-bg-input disabled:border-border-main disabled:text-text-dim text-white transition-colors uppercase shrink-0 flex items-center gap-1 disabled:cursor-not-allowed cursor-pointer"
                  title={lang === 'en' ? 'Delete selected tabs' : '選択したタブを一括削除'}
                >
                  <Trash2 className="w-3 h-3" />
                  {lang === 'en'
                    ? `DELETE (${selectedDeleteTabIds.size})`
                    : `削除実行 (${selectedDeleteTabIds.size})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmBulkDeleteTabs(false);
                    setIsTabSelectDeleteMode(false);
                    setSelectedDeleteTabIds(new Set());
                    setLastSelectedDeleteTabIdx(null);
                  }}
                  className="px-2.5 h-7 text-[9px] font-mono font-bold border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors uppercase shrink-0 cursor-pointer"
                >
                  {t('cancel', lang)}
                </button>
              </>
            ) : (
              <button 
                onClick={() => {
                  if (confirmClearTabs) {
                    if (onTabsClear) onTabsClear();
                    setConfirmClearTabs(false);
                  } else {
                    setConfirmClearTabs(true);
                    setTimeout(() => setConfirmClearTabs(false), 3000);
                  }
                }} 
                className={`px-2.5 h-7 text-[9px] font-mono font-bold border transition-colors uppercase shrink-0 ${
                  confirmClearTabs 
                    ? 'bg-red-500 text-white border-solid border-red-500 hover:bg-red-600' 
                    : 'text-red-500 hover:text-white bg-transparent hover:bg-red-500/80 border-dashed border-red-500/50 hover:border-red-500/80'
                }`}
                title="Clear all tabs"
              >
                {confirmClearTabs ? t('confirm_clear', lang) || 'SURE?' : 'ALL CLEAR'}
              </button>
            )}
          </div>
        </div>
      )}

        <div className={`${isPositiveOpen ? 'flex-1 min-h-[100px]' : 'shrink-0'} border border-border-main flex flex-col relative transition-colors ${paperMode ? 'bg-[#f4f4f5] border-gray-300 shadow-inner' : 'bg-bg-base'}`}>
          <div className="flex justify-between items-start sm:items-center px-3 pt-2 pb-1 gap-2 flex-wrap border-b border-border-main/30">
            <button 
              onClick={() => setIsPositiveOpen(!isPositiveOpen)}
              className={`flex items-center gap-1 text-[10px] font-mono font-bold uppercase mt-1 transition-colors text-text-main hover:opacity-70`}
            >
              {isPositiveOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              PROMPT
            </button>
            <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
              <button 
                onClick={() => handleSaveSetClick()}
                className="flex items-center gap-1 px-2.5 py-1 btn-peper-orange bg-text-main text-bg-base border border-text-main hover:opacity-80 text-[9px] font-mono font-bold transition-opacity"
              >
                <Save className="w-3 h-3" /> {t('save_as_set', lang)}
              </button>
              <button 
                onClick={() => handleSaveMasterClick(false, activeMasterTab === 'negative')}
                className="flex items-center gap-1 px-2.5 py-1 bg-bg-input hover:bg-bg-surface border border-border-main text-[9px] font-mono font-bold text-text-main transition-colors"
              >
                <Save className="w-3 h-3" /> {t('save_as_master', lang)}
              </button>
              <button 
                onClick={() => handleSavePartClick(false)}
                className="flex items-center gap-1 px-2.5 py-1 bg-bg-input hover:bg-bg-surface border border-border-main text-[9px] font-mono font-bold text-text-main transition-colors"
              >
                <PlusSquare className="w-3 h-3" /> {t('save_as_part', lang)}
              </button>
              <button 
                onClick={() => {
                  const text = editorText.trim();
                  if (!text) return;
                  const firstLine = text.split('\n')[0];
                  const title = selectedMemoId && selectedMemoName ? selectedMemoName : (firstLine.length > 20 ? firstLine.slice(0, 20) + '...' : firstLine);
                  setSaveMemoContent(text);
                  setSaveMemoDefaultTitle(title);
                  setIsSaveMemoModalOpen(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1 bg-bg-input hover:bg-bg-surface border border-border-main text-[9px] font-mono font-bold text-text-main transition-colors"
              >
                <PlusSquare className="w-3 h-3" /> {t('save_as_memo', lang)}
              </button>
              <button
                onClick={() => setEditorText('')}
                className="flex items-center gap-1 px-2 py-1 bg-bg-input hover:bg-red-500/20 text-text-dim hover:text-red-400 border border-border-main hover:border-red-500/40 text-[9px] font-mono transition-colors ml-1"
                title={t('clear', lang)}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
          {isPositiveOpen && (
          <div className="flex-1 relative flex flex-col mt-1">
      {/* Toast Notification (Moved to top of text area) */}
      <AnimatePresence>
        {copied && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.9 }}
            className="absolute top-4 right-8 z-50 bg-bg-surface text-text-main px-4 py-2 shadow-lg text-[10px] font-mono font-bold flex items-center gap-2 border border-border-main"
          >
            {t('copied', lang)}
          </motion.div>
        )}
      </AnimatePresence>
            <div 
              ref={positiveHighlightRef}
              className={`absolute inset-0 w-full h-full p-4 pt-2 m-0 border-0 rounded-none appearance-none whitespace-pre-wrap break-words overflow-y-auto overflow-x-hidden block tracking-normal focus:ring-0 shadow-none pointer-events-none font-mono [&::-webkit-scrollbar]:hidden [scrollbar-width:none] select-none ${paperMode ? 'text-[#201D1A]' : 'text-text-main'}`}
              style={sharedEditorStyles}
              aria-hidden="true"
            >
              {editorText ? <>{renderHighlightedText(editorText, false)}{editorText.endsWith('\n') ? '\u200B' : ''}</> : <span className="opacity-50">{t('placeholder', lang)}</span>}
            </div>
            <textarea
              onKeyDown={(e) => handleKeyDown(e, false)}
              onPaste={(e) => handlePaste(e, false)}
              ref={positiveTextRef}
              onMouseDown={() => setSearchSelectionActive(false)}
              value={editorText}
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'copy'; }} onDragOver={handleDragOver}
              onDrop={(e) => handleDropFile(e, false)}
              onChange={(e) => {
                setSearchSelectionActive(false);
                lastUserTextRef.current = e.target.value;
                setEditorText(e.target.value);
                setActiveEditor('positive');
                setPositiveCursorPos(e.target.selectionStart);
                if (setPositiveSelectionEnd) setPositiveSelectionEnd(e.target.selectionEnd);
              }}
              onSelect={(e) => {
                setSearchSelectionActive(false);
                setActiveEditor('positive');
                setPositiveCursorPos(e.currentTarget.selectionStart);
                if (setPositiveSelectionEnd) setPositiveSelectionEnd(e.currentTarget.selectionEnd);
              }}
              onScroll={(e) => {
                if (positiveHighlightRef.current) {
                  positiveHighlightRef.current.scrollTop = e.currentTarget.scrollTop;
                  positiveHighlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
                }
              }}
              style={{ ...sharedEditorStyles, caretColor: editorCaretColor }}
              className={`syntax-overlay-textarea absolute inset-0 w-full h-full p-4 pt-2 m-0 border-0 rounded-none appearance-none whitespace-pre-wrap break-words overflow-y-auto overflow-x-hidden block tracking-normal focus:ring-0 shadow-none font-mono [&::-webkit-scrollbar]:hidden [scrollbar-width:none] bg-transparent text-transparent outline-none resize-none ${searchSelectionActive ? 'search-selection-active' : ''}`}
              spellCheck={false}
            />
          </div>
          )}
        </div>
        
        {!hideNegativeArea && (
        <>
        {/* Move/Copy Text Buttons & Resizer */}
        <div className="flex justify-center -my-3 relative z-10">
          <div 
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-6 cursor-row-resize flex items-center justify-center group" 
            onMouseDown={handleResizeStart}
            title="Drag to resize"
          >
            <div className={`w-full h-px ${isResizing ? 'bg-accent-main' : 'bg-transparent group-hover:bg-border-main'} transition-colors`} />
          </div>

          <div className="flex gap-1.5 bg-bg-panel p-1 border border-border-main shadow-sm relative z-20">
            <button 
              onClick={() => handleCopyTextBetweenEditors('down')}
              className="px-2 py-1 bg-bg-input hover:bg-bg-surface text-text-main transition-colors border border-border-main flex items-center justify-center gap-1 text-[9px] font-mono font-bold"
              title={t('copy_to_negative', lang)}
            >
              <Copy size={12} /> <ArrowDown size={12} />
            </button>
            <button 
              onClick={() => handleMoveTextBetweenEditors('down')}
              className="h-7 w-7 flex items-center justify-center bg-bg-input hover:bg-bg-surface text-text-main transition-colors border border-border-main"
              title={t('move_to_negative', lang)}
            >
              <ArrowDown size={14} />
            </button>
            <div className="w-px h-5 bg-border-main my-auto mx-0.5"></div>
            <button 
              onClick={() => handleMoveTextBetweenEditors('up')}
              className="h-7 w-7 flex items-center justify-center bg-bg-input hover:bg-bg-surface text-text-main transition-colors border border-border-main"
              title={t('move_to_positive', lang)}
            >
              <ArrowUp size={14} />
            </button>
            <button 
              onClick={() => handleCopyTextBetweenEditors('up')}
              className="px-2 py-1 bg-bg-input hover:bg-bg-surface text-text-main transition-colors border border-border-main flex items-center justify-center gap-1 text-[9px] font-mono font-bold"
              title={t('copy_to_positive', lang)}
            >
              <Copy size={12} /> <ArrowUp size={12} />
            </button>
          </div>
        </div>

        <div 
          className={`${!isPositiveOpen && isNegativeOpen ? 'flex-1 min-h-[100px]' : 'shrink-0'} border border-border-main flex flex-col relative transition-colors ${paperMode ? 'bg-[#f4f4f5] border-gray-300 shadow-inner' : 'bg-bg-base'}`}
          style={{ height: (!isPositiveOpen && isNegativeOpen) ? 'auto' : (isNegativeOpen ? `${negativeHeight}px` : 'auto') }}
        >
          <div className="flex justify-between items-start sm:items-center px-3 pt-2 pb-1 gap-2 flex-wrap border-b border-border-main/30">
            <button 
            onClick={() => setIsNegativeOpen(!isNegativeOpen)}
            className={`flex items-center gap-1 text-[10px] font-mono font-bold uppercase mt-1 transition-colors text-text-main hover:opacity-70`}
          >
            {isNegativeOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            NEGATIVE PROMPT
          </button>
            <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
              <button 
                onClick={() => handleSaveMasterClick(true)}
                className="flex items-center gap-1 px-2.5 py-1 bg-bg-input hover:bg-bg-surface border border-border-main text-[9px] font-mono font-bold text-text-main transition-colors"
              >
                <Save className="w-3 h-3" /> {t('save_as_master', lang)}
              </button>
              <button 
                onClick={() => handleSavePartClick(true)}
                className="flex items-center gap-1 px-2.5 py-1 bg-bg-input hover:bg-bg-surface border border-border-main text-[9px] font-mono font-bold text-text-main transition-colors"
              >
                <PlusSquare className="w-3 h-3" /> {t('save_as_part', lang)}
              </button>
              <button 
                onClick={() => {
                  const text = negativeEditorText.trim();
                  if (!text) return;
                  const firstLine = text.split('\n')[0];
                  const title = selectedMemoId && selectedMemoName ? selectedMemoName : (firstLine.length > 20 ? firstLine.slice(0, 20) + '...' : firstLine);
                  setSaveMemoContent(text);
                  setSaveMemoDefaultTitle(title);
                  setIsSaveMemoModalOpen(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1 bg-bg-input hover:bg-bg-surface border border-border-main text-[9px] font-mono font-bold text-text-main transition-colors"
              >
                <PlusSquare className="w-3 h-3" /> {t('save_as_memo', lang)}
              </button>
              <button
                onClick={() => setNegativeEditorText('')}
                className="flex items-center gap-1 px-2 py-1 bg-bg-input hover:bg-red-500/20 text-text-dim hover:text-red-400 border border-border-main hover:border-red-500/40 text-[9px] font-mono transition-colors ml-1"
                title={t('clear', lang)}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="flex-1 relative flex flex-col mt-1">
            <div 
              ref={negativeHighlightRef}
              className={`absolute inset-0 w-full h-full p-4 pt-2 m-0 border-0 rounded-none appearance-none whitespace-pre-wrap break-words overflow-y-auto overflow-x-hidden block tracking-normal focus:ring-0 shadow-none pointer-events-none font-mono [&::-webkit-scrollbar]:hidden [scrollbar-width:none] select-none ${paperMode ? 'text-[#201D1A]' : 'text-text-main'}`}
              style={sharedEditorStyles}
              aria-hidden="true"
            >
              {negativeEditorText ? <>{renderHighlightedText(negativeEditorText, true)}{negativeEditorText.endsWith('\n') ? '\u200B' : ''}</> : <span className="opacity-50">Negative prompt...</span>}
            </div>
            <textarea
              onKeyDown={(e) => handleKeyDown(e, true)}
              onPaste={(e) => handlePaste(e, true)}
              ref={negativeTextRef}
              onMouseDown={() => setSearchSelectionActive(false)}
              value={negativeEditorText}
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'copy'; }} onDragOver={handleDragOver}
              onDrop={(e) => handleDropFile(e, true)}
              onChange={(e) => {
                setSearchSelectionActive(false);
                lastUserNegativeTextRef.current = e.target.value;
                setNegativeEditorText(e.target.value);
                setActiveEditor('negative');
                setNegativeCursorPos(e.target.selectionStart);
                if (setNegativeSelectionEnd) setNegativeSelectionEnd(e.target.selectionEnd);
              }}
              onSelect={(e) => {
                setSearchSelectionActive(false);
                setActiveEditor('negative');
                setNegativeCursorPos(e.currentTarget.selectionStart);
                if (setNegativeSelectionEnd) setNegativeSelectionEnd(e.currentTarget.selectionEnd);
              }}
              onScroll={(e) => {
                if (negativeHighlightRef.current) {
                  negativeHighlightRef.current.scrollTop = e.currentTarget.scrollTop;
                  negativeHighlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
                }
              }}
              style={{ ...sharedEditorStyles, caretColor: editorCaretColor }}
              className={`syntax-overlay-textarea negative-editor absolute inset-0 w-full h-full p-4 pt-2 m-0 border-0 rounded-none appearance-none whitespace-pre-wrap break-words overflow-y-auto overflow-x-hidden block tracking-normal focus:ring-0 shadow-none font-mono [&::-webkit-scrollbar]:hidden [scrollbar-width:none] bg-transparent text-transparent outline-none resize-none ${searchSelectionActive ? 'search-selection-active' : ''}`}
              spellCheck={false}
            />
          </div>
        </div>
        </>
        )}
        </div>

        {/* Always-Visible Vertical Editor Tool Rail (Draggable Sections) */}
        <aside
          className="w-[204px] shrink-0 border-l border-border-main bg-bg-base overflow-y-auto thin-scrollbar flex flex-col p-2.5 gap-3 select-none"
          onDragOver={(e) => {
            if (!draggedToolSection) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDrop={(e) => {
            if (!draggedToolSection) return;
            e.preventDefault();
            if (toolSectionDropTarget) {
              commitToolSectionMove(draggedToolSection, toolSectionDropTarget.id, toolSectionDropTarget.position);
            }
            setDraggedToolSection(null);
            setToolSectionDropTarget(null);
          }}
        >
          {toolRailOrder.map((sectionId, sectionIndex) => {
            const isDragging = draggedToolSection === sectionId;
            const isDropBefore = toolSectionDropTarget?.id === sectionId && toolSectionDropTarget.position === 'before' && draggedToolSection !== sectionId;
            const isDropAfter = toolSectionDropTarget?.id === sectionId && toolSectionDropTarget.position === 'after' && draggedToolSection !== sectionId;

            const renderHeader = (label: string) => (
              <div
                draggable
                onDragStart={(e) => {
                  e.stopPropagation();
                  setShowFormatOptions(false);
                  setDraggedToolSection(sectionId);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', `tool-rail:${sectionId}`);
                  const sectionEl = toolSectionRefs.current[sectionId];
                  if (sectionEl && e.dataTransfer.setDragImage) {
                    e.dataTransfer.setDragImage(sectionEl, 16, 12);
                  }
                }}
                onDragEnd={() => {
                  setDraggedToolSection(null);
                  setToolSectionDropTarget(null);
                }}
                className="group/rail-sec flex items-center gap-1 cursor-grab active:cursor-grabbing py-0.5"
                title={lang === 'en' ? 'Drag to reorder section' : 'ドラッグして項目の順番を入れ替え'}
              >
                <GripVertical className="w-3 h-3 text-text-dim/60 group-hover/rail-sec:text-text-main shrink-0 transition-colors" />
                <span className="text-[9px] font-mono font-bold text-text-dim group-hover/rail-sec:text-text-main tracking-wider whitespace-nowrap transition-colors">
                  {label}
                </span>
                <div className="flex-1 h-px bg-border-main/60 group-hover/rail-sec:bg-border-hover transition-colors" />
              </div>
            );

            let sectionBody: React.ReactNode = null;

            if (sectionId === 'actions') {
              sectionBody = (
                <>
                  {renderHeader(lang === 'en' ? 'ACTIONS' : '操作')}
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={undo}
                      disabled={!canUndo}
                      className="h-7 px-1.5 border border-border-main bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold transition-colors flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed text-text-main"
                      title={t('undo', lang)}
                    >
                      <Undo2 className="w-3 h-3 shrink-0" /> {lang === 'en' ? 'UNDO' : '前に戻す'}
                    </button>
                    <button
                      onClick={redo}
                      disabled={!canRedo}
                      className="h-7 px-1.5 border border-border-main bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold transition-colors flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed text-text-main"
                      title={lang === 'en' ? 'REDO' : '次に進む'}
                    >
                      <Redo2 className="w-3 h-3 shrink-0" /> {lang === 'en' ? 'REDO' : '次に進む'}
                    </button>
                  </div>
                  <button
                    onClick={() => { setEditorText(''); setNegativeEditorText(''); }}
                    className="w-full h-7 px-2 border border-border-main bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap text-text-main"
                  >
                    <Trash2 className="w-3 h-3 shrink-0" /> {t('clear_all', lang)}
                  </button>
                </>
              );
            } else if (sectionId === 'format') {
              const text = activeEditor !== 'negative' ? editorText : negativeEditorText;
              const isVertical = text && text.includes('\n');
              sectionBody = (
                <>
                  {renderHeader(lang === 'en' ? 'FORMAT' : '整形・整理')}
                  <button
                    onClick={handleFormatVertical}
                    className="w-full h-7 px-2 text-[10px] whitespace-nowrap font-bold font-mono border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors flex items-center justify-center gap-1.5"
                    title={lang === 'en' ? 'Toggle vertical/horizontal list' : '縦/横リストの切り替え'}
                  >
                    <List size={13} />
                    {lang === 'en' ? (isVertical ? 'To Horizontal' : 'To Vertical') : (isVertical ? '横並びに戻す' : '縦リストに変換')}
                  </button>
                  <div className={`grid gap-1 ${lang === 'en' ? 'grid-cols-2' : 'grid-cols-[0.82fr_1.18fr]'}`}>
                    <button
                      onClick={handleMergeDupes}
                      className="h-7 px-1 text-[9.5px] font-mono font-bold border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors whitespace-nowrap"
                      title="Merge duplicate phrases"
                    >
                      {t('merge_dupes', lang)}
                    </button>
                    <button
                      onClick={handleClearAllWeights}
                      className="h-7 px-1 text-[9.5px] font-mono font-bold border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors whitespace-nowrap"
                      title="Clear all emphasis weights from text"
                    >
                      {t('clear_all_weights', lang)}
                    </button>
                  </div>
                </>
              );
            } else if (sectionId === 'weight') {
              sectionBody = (
                <>
                  {renderHeader(lang === 'en' ? 'WEIGHT' : '強調・倍率')}
                  <div className="flex items-center justify-between gap-1 px-1.5 h-7 box-border bg-bg-input border border-border-main">
                    <span className="text-[9.5px] font-mono text-text-dim font-bold whitespace-nowrap">{t('global_weight', lang)}</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleAdjustWeights(-0.1)}
                        className="px-2 h-5 bg-bg-surface hover:bg-border-main text-[10px] font-mono font-bold tabular-nums border border-border-main text-text-main transition-colors whitespace-nowrap"
                        title="Decrease weight by 0.1 (applies to selection or all)"
                      >
                        -0.1
                      </button>
                      <button
                        onClick={() => handleAdjustWeights(0.1)}
                        className="px-2 h-5 bg-bg-surface hover:bg-border-main text-[10px] font-mono font-bold tabular-nums border border-border-main text-text-main transition-colors whitespace-nowrap"
                        title="Increase weight by 0.1 (applies to selection or all)"
                      >
                        +0.1
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={handleEmphasizeAdd}
                      className="h-7 px-1 text-[10px] font-mono font-bold border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors whitespace-nowrap"
                      title="Add Emphasis ()"
                    >
                      +( )
                    </button>
                    <button
                      onClick={handleEmphasizeRemove}
                      className="h-7 px-1 text-[10px] font-mono font-bold border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors whitespace-nowrap"
                      title="Remove 1 Layer of Emphasis"
                    >
                      -( )
                    </button>
                    <button
                      onClick={handleEmphasizeClear}
                      className="h-7 px-1 text-[9.5px] font-mono font-bold border border-border-main bg-bg-input hover:bg-bg-surface text-text-main transition-colors whitespace-nowrap"
                      title="Clear All Emphasis"
                    >
                      {t('emphasize_clear', lang)}
                    </button>
                  </div>
                </>
              );
            } else if (sectionId === 'order') {
              sectionBody = (
                <>
                  {renderHeader(lang === 'en' ? 'ORDER' : '順序移動')}
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() => handleMoveSelection('start')}
                      className="h-7 px-1.5 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                      title={t('move_to_front_tooltip', lang)}
                    >
                      {t('move_to_front', lang)}
                    </button>
                    <button
                      onClick={() => handleMoveSelection('end')}
                      className="h-7 px-1.5 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                      title={t('move_to_back_tooltip', lang)}
                    >
                      {t('move_to_back', lang)}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() => handleMoveSelectionStep('left')}
                      className="h-7 px-2 bg-bg-input hover:bg-bg-surface border border-border-main text-text-main transition-colors flex items-center justify-center"
                      title={t('move_left', lang)}
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      onClick={() => handleMoveSelectionStep('right')}
                      className="h-7 px-2 bg-bg-input hover:bg-bg-surface border border-border-main text-text-main transition-colors flex items-center justify-center"
                      title={t('move_right', lang)}
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </>
              );
            } else if (sectionId === 'text') {
              const openUpward = sectionIndex >= toolRailOrder.length - 2;
              sectionBody = (
                <>
                  {renderHeader(lang === 'en' ? 'TEXT' : 'テキスト加工')}
                  <button
                    onClick={handleCleanupChat}
                    className="w-full h-7 px-2 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                    title="Clean Chat Logs"
                  >
                    {t('cleanup_chat', lang) || 'CHAT CLEAN'}
                  </button>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={handleUppercase}
                      className="h-7 px-1.5 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                    >
                      {t('uppercase', lang)}
                    </button>
                    <button
                      onClick={handleLowercase}
                      className="h-7 px-1.5 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                    >
                      {t('lowercase', lang)}
                    </button>
                  </div>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowFormatOptions(!showFormatOptions)}
                      className={`w-full h-7 px-2 text-[10px] font-mono font-bold border border-border-main transition-colors flex items-center justify-center whitespace-nowrap ${
                        showFormatOptions
                          ? 'bg-bg-surface text-text-main'
                          : 'bg-bg-input hover:bg-bg-surface text-text-main'
                      }`}
                    >
                      {lang === 'en' ? 'Format...' : 'テキスト整理...'}
                    </button>
                    {showFormatOptions && (
                      <div className={`absolute ${openUpward ? 'bottom-[calc(100%+4px)]' : 'top-[calc(100%+4px)]'} left-0 right-0 bg-bg-panel border border-border-main shadow-xl flex flex-col gap-1.5 p-1.5 z-[100]`}>
                        <button
                          type="button"
                          onClick={handleFormatComma}
                          className="w-full px-2 h-7 bg-bg-input hover:bg-bg-surface font-mono border border-border-main transition-colors flex items-center justify-center gap-2 text-text-main"
                          title="Toggle periods and commas"
                        >
                          <span className="text-[12px] font-bold bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-text-main">.</span>
                          <ArrowRightLeft className="w-3.5 h-3.5 text-text-dim opacity-80" />
                          <span className="text-[12px] font-bold bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-text-main">,</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleFormatHyphen}
                          className="w-full px-2 h-7 bg-bg-input hover:bg-bg-surface font-mono border border-border-main transition-colors flex items-center justify-center gap-2 text-text-main"
                          title="Toggle periods and hyphens"
                        >
                          <span className="text-[12px] font-bold bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-text-main">.</span>
                          <ArrowRightLeft className="w-3.5 h-3.5 text-text-dim opacity-80" />
                          <span className="text-[12px] font-bold bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-text-main">-</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleStripPunctuation}
                          className="w-full px-2 h-7 bg-bg-input hover:bg-bg-surface font-mono border border-border-main transition-colors flex items-center justify-center gap-2 text-text-main"
                          title="Toggle punctuation and spaces"
                        >
                          <span className="text-[12px] font-bold bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-text-main">.,</span>
                          <ArrowRightLeft className="w-3.5 h-3.5 text-text-dim opacity-80" />
                          <span className="text-[10px] font-bold text-text-main leading-none">{lang === 'en' ? 'SPACE' : '空白'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              );
            } else if (sectionId === 'divider') {
              sectionBody = (
                <>
                  {renderHeader(lang === 'en' ? 'DIVIDER' : '区切り線')}
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => handleInsertDivider('────────────────────')}
                      className="h-7 px-1 bg-bg-input hover:bg-bg-surface text-[9.5px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                      title={lang === 'en' ? 'Insert solid divider line' : '実線の区切り線を挿入'}
                    >
                      {lang === 'en' ? '─ SOLID' : '─ 実線'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertDivider('------------------------------------')}
                      className="h-7 px-1 bg-bg-input hover:bg-bg-surface text-[9.5px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                      title={lang === 'en' ? 'Insert dashed divider line' : '破線の区切り線を挿入'}
                    >
                      {lang === 'en' ? '--- DASH' : '--- 破線'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertDivider('════════════════════')}
                      className="h-7 px-1 bg-bg-input hover:bg-bg-surface text-[9.5px] font-mono font-bold border border-border-main text-text-main transition-colors whitespace-nowrap"
                      title={lang === 'en' ? 'Insert double divider line' : '二重線の区切り線を挿入'}
                    >
                      {lang === 'en' ? '═ DOUBLE' : '═ 二重'}
                    </button>
                  </div>
                </>
              );
            } else if (sectionId === 'display') {
              sectionBody = (
                <>
                  {renderHeader(lang === 'en' ? 'DISPLAY' : '表示設定')}
                  <div className="grid grid-cols-[38px_1fr_38px] gap-1 items-center">
                    <button
                      onClick={() => setEditorFontSize(s => Math.max(8, s - 1))}
                      className="h-7 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors"
                    >
                      A-
                    </button>
                    <span className="h-7 flex items-center justify-center bg-bg-input border border-border-main/60 text-[12px] font-bold font-mono tabular-nums text-text-main">
                      {editorFontSize}
                    </span>
                    <button
                      onClick={() => setEditorFontSize(s => Math.min(24, s + 1))}
                      className="h-7 bg-bg-input hover:bg-bg-surface text-[10px] font-mono font-bold border border-border-main text-text-main transition-colors"
                    >
                      A+
                    </button>
                  </div>
                  <select
                    value={editorFontWeight}
                    onChange={e => setEditorFontWeight(e.target.value)}
                    className="w-full h-7 px-2 border border-border-main text-[10px] font-mono font-bold outline-none cursor-pointer uppercase tracking-wider bg-bg-input hover:bg-bg-surface text-text-main transition-colors"
                  >
                    <option value="400">{t('font_normal', lang as Language)}</option>
                    <option value="700">{t('font_bold', lang as Language)}</option>
                  </select>
                  <div className="flex flex-col gap-1 pt-0.5" title={lang === 'en' ? 'Line Height' : '行間'}>
                    <div className="flex items-center justify-between text-[9.5px] font-mono font-bold">
                      <span className="text-text-dim whitespace-nowrap">{lang === 'en' ? 'Line Height' : '行間'}</span>
                      <span className="text-text-main tabular-nums">{editorLineHeight.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min="1.0"
                      max="2.5"
                      step="0.1"
                      value={editorLineHeight}
                      onChange={e => setEditorLineHeight(parseFloat(e.target.value))}
                      className="w-full square-slider"
                      title={`Line Height: ${editorLineHeight}`}
                    />
                  </div>
                </>
              );
            }

            return (
              <div
                key={sectionId}
                ref={(el) => {
                  toolSectionRefs.current[sectionId] = el;
                }}
                onDragOver={(e) => {
                  if (!draggedToolSection) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  if (draggedToolSection === sectionId) {
                    if (toolSectionDropTarget !== null) setToolSectionDropTarget(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position: 'before' | 'after' = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  if (!toolSectionDropTarget || toolSectionDropTarget.id !== sectionId || toolSectionDropTarget.position !== position) {
                    setToolSectionDropTarget({ id: sectionId, position });
                  }
                }}
                onDrop={(e) => {
                  if (!draggedToolSection) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position: 'before' | 'after' = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  commitToolSectionMove(draggedToolSection, sectionId, position);
                  setDraggedToolSection(null);
                  setToolSectionDropTarget(null);
                }}
                className={`relative flex flex-col gap-1.5 transition-opacity ${isDragging ? 'opacity-40' : 'opacity-100'}`}
              >
                {isDropBefore && (
                  <div className="pointer-events-none absolute -top-1.5 inset-x-0 h-0.5 bg-text-main z-20" />
                )}
                {sectionBody}
                {isDropAfter && (
                  <div className="pointer-events-none absolute -bottom-1.5 inset-x-0 h-0.5 bg-text-main z-20" />
                )}
              </div>
            );
          })}
        </aside>
      </div>
        
      

      {/* Toast Notification */}

      <SavePartModal
        isOpen={isSavePartModalOpen}
        content={savePartContent}
        defaultName={savePartDefaultName}
        items={savePartItems}
        categories={uniqueCategories}
        customSectionNames={customSectionNames}
        workspaceMode={workspaceMode}
        selectedId={selectedPartId}
        selectedName={selectedPartName}
        onConfirm={(name, category, section, items, isUpdate) => {
          if (onSaveAsPart) {
            onSaveAsPart(name, savePartContent, category, section, items, isUpdate);
          }
          setIsSavePartModalOpen(false);
        }}
        onCancel={() => setIsSavePartModalOpen(false)}
        lang={lang}
      />
            <SaveMemoModal
        isOpen={isSaveMemoModalOpen}
        content={saveMemoContent}
        defaultTitle={saveMemoDefaultTitle}
        selectedMemoId={selectedMemoId || null}
        selectedMemoName={selectedMemoName || ''}
        onConfirm={(title, content, isUpdate) => {
          if (onSaveAsMemo) {
            onSaveAsMemo(title, content, isUpdate);
          }
          setIsSaveMemoModalOpen(false);
        }}
        onCancel={() => setIsSaveMemoModalOpen(false)}
        lang={lang}
      />
      <SaveMasterModal
        isOpen={isSaveMasterModalOpen}
        content={saveMasterContent}
        negativeContent={saveMasterNegativeContent}
        defaultTitle={saveMasterDefaultTitle}
        items={saveMasterItems}
        isNegative={saveMasterIsNegative}
        selectedId={saveMasterIsNegative ? selectedNegativeId : selectedMasterId}
        selectedName={saveMasterIsNegative ? selectedNegativeName : selectedMasterName}
        onConfirm={(title, content, isNegative, items, negativeContent, isUpdate) => {
          if (onSaveAsMaster) {
            if (items && items.length > 0) {
              items.forEach(item => {
                onSaveAsMaster(item.name, item.content, isNegative, undefined, isUpdate);
              });
            } else {
              onSaveAsMaster(title, content, isNegative, negativeContent, isUpdate);
            }
          }
          setIsSaveMasterModalOpen(false);
        }}
        onCancel={() => setIsSaveMasterModalOpen(false)}
        lang={lang}
      />
      <ConfirmModal
        isOpen={confirmCloseTabId !== null}
        message={lang === 'en' ? 'Are you sure you want to close this tab?' : 'このタブを閉じますか？'}
        onConfirm={() => {
          if (confirmCloseTabId && onTabClose) {
            onTabClose(confirmCloseTabId);
          }
          setConfirmCloseTabId(null);
        }}
        onCancel={() => setConfirmCloseTabId(null)}
        lang={lang}
      />
      <ConfirmModal
        isOpen={confirmBulkDeleteTabs}
        message={
          lang === 'en'
            ? `Are you sure you want to delete the ${selectedDeleteTabIds.size} selected tab(s)?`
            : `選択した ${selectedDeleteTabIds.size} 件のタブを本当に消しますか？`
        }
        onConfirm={() => {
          if (onTabsDeleteBulk && selectedDeleteTabIds.size > 0) {
            onTabsDeleteBulk(Array.from(selectedDeleteTabIds));
          }
          setConfirmBulkDeleteTabs(false);
          setIsTabSelectDeleteMode(false);
          setSelectedDeleteTabIds(new Set());
          setLastSelectedDeleteTabIdx(null);
        }}
        onCancel={() => setConfirmBulkDeleteTabs(false)}
        lang={lang}
      />
    </>
  );
};
