import { Language } from '../i18n';

export function isExternalToolFilename(filename?: string, lang: Language = 'ja'): string | null {
  if (!filename) return null;
  const lower = filename.toLowerCase();

  // Prompt Mixer's own filenames (PM-全体バックアップ, PM-パーツ, etc.) are always allowed
  if (lower.startsWith('pm-') || lower.startsWith('pm_') || lower.includes('prompt mixer') || lower.includes('prompt_mixer') || lower.includes('prompt-mixer')) {
    return null;
  }

  if (
    filename.includes('リンクマネージャー') ||
    filename.includes('リンクマネージャ') ||
    /link[\s_-]*manager/i.test(filename) ||
    /^lm[-_]/i.test(filename) ||
    /bookmark/i.test(filename)
  ) {
    return lang === 'en' ? 'Link Manager' : 'リンクマネージャー';
  }

  if (
    filename.includes('スクウェアエディター') ||
    filename.includes('スクウェアエディタ') ||
    /square[\s_-]*editor/i.test(filename) ||
    /^se[-_]/i.test(filename)
  ) {
    return lang === 'en' ? 'Square Editor' : 'スクウェアエディター';
  }

  return null;
}

export function detectExternalToolImport(parsed: any, filename?: string, lang: Language = 'ja'): string | null {
  const filenameTool = isExternalToolFilename(filename, lang);
  if (filenameTool) return filenameTool;

  if (!parsed || typeof parsed !== 'object') {
    return lang === 'en' ? 'Unrecognized JSON format' : '非対応のJSON形式';
  }

  // Check explicit title/app metadata first
  const metaTitle = [parsed.title, parsed.app, parsed.appName, parsed.tool, parsed.type]
    .filter((v): v is string => typeof v === 'string')
    .join(' ');

  if (metaTitle) {
    if (/prompt[\s_-]*mixer/i.test(metaTitle)) {
      return null;
    }
    if (
      metaTitle.includes('リンクマネージャー') ||
      metaTitle.includes('リンクマネージャ') ||
      /link[\s_-]*manager/i.test(metaTitle) ||
      /bookmark/i.test(metaTitle)
    ) {
      return lang === 'en' ? 'Link Manager' : 'リンクマネージャー';
    }
    if (
      metaTitle.includes('スクウェアエディター') ||
      metaTitle.includes('スクウェアエディタ') ||
      /square[\s_-]*editor/i.test(metaTitle)
    ) {
      return lang === 'en' ? 'Square Editor' : 'スクウェアエディター';
    }
  }

  const root = parsed.data || parsed.prompt_console_data || parsed.state || parsed;
  if (!root || typeof root !== 'object') {
    return lang === 'en' ? 'Unrecognized JSON format' : '非対応のJSON形式';
  }

  const hasPromptMixerKeys = Boolean(
    root.workspaces ||
    root.workspaceMode ||
    root.parts ||
    root.variationParts ||
    root.partList ||
    root.customCategories ||
    root.masters ||
    root.masterPrompts ||
    root.negatives ||
    root.negativePrompts ||
    root.attributeMixerPresets ||
    root.attributeMixerCombos ||
    root.uiEditorTabs
  );

  // Detect Link Manager data shapes (links/bookmarks/urls arrays, or categories/items with url/href)
  const hasExplicitLinkKeys = Boolean(
    Array.isArray(root.links) ||
    Array.isArray(root.bookmarks) ||
    Array.isArray(root.urls) ||
    Array.isArray(root.linkItems) ||
    Array.isArray(root.linkGroups) ||
    Array.isArray(root.shortcuts) ||
    root.linkManager
  );

  const hasLinkCategories =
    Array.isArray(root.categories) &&
    root.categories.some(
      (c: any) =>
        c &&
        typeof c === 'object' &&
        (Array.isArray(c.links) ||
          Array.isArray(c.bookmarks) ||
          Array.isArray(c.urls) ||
          typeof c.url === 'string' ||
          typeof c.href === 'string')
    );

  const itemArray = Array.isArray(root)
    ? root
    : Array.isArray(root.items)
      ? root.items
      : [];

  const hasUrlItems = itemArray.some(
    (item: any) =>
      item &&
      typeof item === 'object' &&
      (typeof item.url === 'string' || typeof item.href === 'string') &&
      item.content === undefined &&
      item.prompt === undefined
  );

  if (hasExplicitLinkKeys || hasLinkCategories || hasUrlItems || (Array.isArray(root.folders) && !hasPromptMixerKeys)) {
    return lang === 'en' ? 'Link Manager' : 'リンクマネージャー';
  }

  // Reject bare `{ categories: [...] }` payloads from external tools that lack any Prompt Mixer fields
  if (Array.isArray(root.categories) && !hasPromptMixerKeys && !Array.isArray(root.memos) && !Array.isArray(root.promptMemos)) {
    const looksLikePmSectionCat = root.categories.some(
      (c: any) => c && typeof c === 'object' && typeof c.name === 'string' && typeof c.section === 'number' && c.section >= 1 && c.section <= 5
    );
    if (!looksLikePmSectionCat) {
      return lang === 'en' ? 'Another tool (non-Prompt Mixer data)' : '別ツール（Prompt Mixer 以外のデータ）';
    }
  }

  return null;
}

export type BackupSourceMode = 'dual' | 'character' | 'object_space' | 'legacy_character';

export function detectBackupSourceMode(parsed: any, filename?: string): BackupSourceMode {
  if (!parsed || typeof parsed !== 'object') {
    return 'legacy_character';
  }

  const root = parsed.data || parsed.prompt_console_data || parsed.state || parsed;

  if (root && typeof root === 'object' && root.workspaces && (root.workspaces.character || root.workspaces.object_space)) {
    return 'dual';
  }

  if (root && typeof root === 'object') {
    if (root.workspaceMode === 'object_space') return 'object_space';
    if (root.workspaceMode === 'character') return 'character';
  }

  if (typeof parsed.title === 'string') {
    if (/object_space|object\s*&\s*space/i.test(parsed.title)) return 'object_space';
    if (/\(character\)|\(\s*parts\s*-\s*character\s*\)|\(\s*master prompts\s*-\s*character\s*\)|\(\s*negative prompts\s*-\s*character\s*\)|\(\s*memos\s*-\s*character\s*\)/i.test(parsed.title)) {
      return 'character';
    }
  }

  if (filename) {
    if (filename.includes('[物体と空間]') || /\[objectspace\]/i.test(filename) || /object_space/i.test(filename)) {
      return 'object_space';
    }
    if (filename.includes('[人物]') || /\[character\]/i.test(filename)) {
      return 'character';
    }
  }

  // Fallback content check for un-tagged files containing explicit os_ default IDs
  const rawParts = root?.parts || root?.variationParts || root?.partList;
  if (Array.isArray(rawParts) && rawParts.some((p: any) => typeof p?.id === 'string' && p.id.startsWith('os_'))) {
    return 'object_space';
  }

  // All legacy backups without workspaces/workspaceMode belong to Character mode
  return 'legacy_character';
}

