export type SectionType = 1 | 2 | 3 | 4 | 5;

export type WorkspaceMode = 'character' | 'object_space';

export interface MasterPrompt {
  id: string;
  name: string;
  content: string;
  negativeContent?: string;
  mark?: string;
}

export interface VariationPart {
  id: string;
  section: SectionType;
  category: string;
  name: string;
  content: string;
  isPinned: boolean;
  isNegative?: boolean;
}

export interface EditorTab {
  id: string;
  name: string;
  pos: string;
  neg: string;
  isMemo?: boolean;
}

export interface MixerCombination {
  id: string;
  name: string;
  selections: Record<string, string[]>;
  negativePrompt: string;
}

export interface AppData {
  memos?: MasterPrompt[];
  masters: MasterPrompt[];
  negatives?: MasterPrompt[];
  parts: VariationPart[];
  customCategories?: { name: string; section: SectionType }[];
  customSectionNames?: Record<number, string>;
}
