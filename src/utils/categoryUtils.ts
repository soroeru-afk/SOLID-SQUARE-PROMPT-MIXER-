import { VariationPart, WorkspaceMode } from '../types';
import { Language, t } from '../i18n';
import { safeStorage } from './safeStorage';

/**
 * Returns categories in the exact order they are displayed in the Variation Column:
 * 1. Iterates sections according to sectionOrder (defaults to [1, 2, 3, 4, 5], or custom section order).
 * 2. Within each section, first includes categories from customCategories (preserving their drag-and-drop order),
 *    followed by any extra categories found in parts for that section.
 * 3. Catches any parts with non-standard sections under Section 5 (Others).
 */
export function getOrderedCategories(
  parts: VariationPart[] = [],
  customCategories: { name: string; section: number }[] = [],
  sectionOrder?: number[]
): [string, number][] {
  let activeSectionOrder = sectionOrder;
  if (!activeSectionOrder || activeSectionOrder.length === 0) {
    try {
      const saved = safeStorage.getItem('variation_section_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          activeSectionOrder = parsed;
        }
      }
    } catch (e) {}
  }
  if (!activeSectionOrder || activeSectionOrder.length === 0) {
    activeSectionOrder = [1, 2, 3, 4, 5];
  }

  // Ensure sections 1..5 all exist
  const fullSectionOrder = [...activeSectionOrder];
  [1, 2, 3, 4, 5].forEach(s => {
    if (!fullSectionOrder.includes(s)) fullSectionOrder.push(s);
  });

  const result: [string, number][] = [];
  const seenCategories = new Set<string>();

  fullSectionOrder.forEach(secId => {
    // 1. Categories from customCategories for this section (in their defined order)
    customCategories
      .filter(c => c.section === secId)
      .forEach(c => {
        const key = `${secId}:::${c.name}`;
        if (!seenCategories.has(key)) {
          seenCategories.add(key);
          result.push([c.name, secId]);
        }
      });

    // 2. Extra categories from parts for this section
    parts
      .filter(p => {
        const effectiveSec = [1, 2, 3, 4].includes(p.section) ? p.section : 5;
        return effectiveSec === secId;
      })
      .forEach(p => {
        const key = `${secId}:::${p.category}`;
        if (!seenCategories.has(key)) {
          seenCategories.add(key);
          result.push([p.category, secId]);
        }
      });
  });

  // 3. Fallback for any parts not yet covered
  parts.forEach(p => {
    const effectiveSec = [1, 2, 3, 4].includes(p.section) ? p.section : 5;
    const key = `${effectiveSec}:::${p.category}`;
    if (!seenCategories.has(key)) {
      seenCategories.add(key);
      result.push([p.category, effectiveSec]);
    }
  });

  return result;
}

/**
 * Returns formatted label for section, considering custom section names, workspace mode, and i18n
 */
export function getSectionDisplayName(
  sec: number,
  customSectionNames?: Record<number, string>,
  lang: Language = 'ja',
  mode: WorkspaceMode = 'character'
): string {
  if (customSectionNames && customSectionNames[sec]) {
    return customSectionNames[sec];
  }
  if (mode === 'object_space') {
    const key =
      sec === 1
        ? 'obj_sec_composition'
        : sec === 2
          ? 'obj_sec_object'
          : sec === 3
            ? 'obj_sec_space'
            : sec === 4
              ? 'obj_sec_material'
              : 'sec_others';
    return t(key as any, lang);
  }
  const key =
    sec === 1
      ? 'sec_composition'
      : sec === 2
        ? 'sec_pose'
        : sec === 3
          ? 'sec_details'
          : sec === 4
            ? 'sec_context'
            : 'sec_others';
  return t(key as any, lang);
}
