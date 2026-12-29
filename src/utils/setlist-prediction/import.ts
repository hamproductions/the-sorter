/**
 * Import utilities for setlist predictions
 */

import { toHiragana, toRomaji } from 'wanakana';
import songs from '../../../data/song-info.json';
import { generateId, generateSetlistId, generateItemId } from './id';
import { validatePrediction } from './validation';
import type { SetlistPrediction, SetlistItem, SetlistItemType } from '~/types/setlist-prediction';

// ==================== JSON Import ====================

export interface ImportResult {
  success: boolean;
  prediction?: SetlistPrediction;
  errors: string[];
}

export function importFromJSON(json: string): ImportResult {
  try {
    const data = JSON.parse(json);

    // Validate basic structure
    if (!data.performanceId && !data.customPerformance?.name) {
      return {
        success: false,
        errors: ['Missing performanceId in imported data']
      };
    }

    // Ensure IDs are present (generate if missing)
    const prediction: SetlistPrediction = {
      ...data,
      id: data.id || generateId(),
      setlist: {
        ...data.setlist,
        id: data.setlist?.id || generateSetlistId(data.performanceId),
        items:
          data.setlist?.items?.map((item: unknown) => ({
            ...(item as Record<string, unknown>),
            id: (item as { id?: string }).id || generateItemId()
          })) || []
      },
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Validate
    const validation = validatePrediction(prediction);
    if (!validation.valid) {
      return {
        success: false,
        errors: validation.errors
      };
    }

    return {
      success: true,
      prediction,
      errors: []
    };
  } catch (error) {
    return {
      success: false,
      errors: [`Invalid JSON: ${(error as Error).message}`]
    };
  }
}

export function importFromFile(file: File): Promise<ImportResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener('load', (event) => {
      const content = event.target?.result as string;

      if (file.type === 'application/json' || file.name.endsWith('.json')) {
        resolve(importFromJSON(content));
        return;
      }

      if (file.type === 'text/csv' || file.name.endsWith('.csv')) {
        resolve(importFromCSV(content));
        return;
      }

      // Default to text parsing
      try {
        const { items } = parseActualSetlist(content);

        if (items.length === 0) {
          resolve({
            success: false,
            errors: ['No items found in text file']
          });
          return;
        }

        // Convert ActualSetlistData items to SetlistItem[]
        const setlistItems: SetlistItem[] = items.map((item, index) => {
          const base = {
            id: generateItemId(),
            position: index,
            remarks: item.remarks
          };

          if (item.type === 'song') {
            return {
              ...base,
              type: 'song',
              songId: '',
              isCustomSong: true,
              customSongName: item.title || ''
            };
          }

          return {
            ...base,
            type: item.type as 'mc' | 'other',
            title: item.title || ''
          };
        });

        const prediction: SetlistPrediction = {
          id: generateId(),
          performanceId: 'imported',
          name: file.name.replace(/\.[^/.]+$/, ''),
          setlist: {
            id: generateSetlistId('imported'),
            performanceId: 'imported',
            items: setlistItems,
            sections: []
          },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        resolve({
          success: true,
          prediction,
          errors: []
        });
      } catch (error) {
        resolve({
          success: false,
          errors: [`Failed to parse file: ${(error as Error).message}`]
        });
      }
    });

    reader.addEventListener('error', () => {
      reject(new Error('Failed to read file'));
    });

    reader.readAsText(file);
  });
}

// ==================== Actual Setlist Import ====================

export interface ActualSetlistData {
  items: {
    type: string;
    songId?: string;
    title?: string;
    remarks?: string;
  }[];
}

function normalizeSongKey(value: string): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized.replace(/\s+/g, '');
}

const songNameMap = songs.reduce((map, song) => {
  const variants = [
    song.name,
    song.englishName,
    song.phoneticName,
    song.phoneticName ? toRomaji(song.phoneticName) : undefined,
    song.englishName ? toRomaji(toHiragana(song.englishName, { passRomaji: false })) : undefined
  ].filter((value): value is string => Boolean(value?.trim()));

  for (const variant of variants) {
    const key = normalizeSongKey(variant);
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, song.id);
      continue;
    }
    if (map.get(key) !== song.id) {
      map.set(key, null);
    }
  }

  return map;
}, new Map<string, string | null>());

function resolveSongId(title: string): string | undefined {
  const resolved = songNameMap.get(normalizeSongKey(title));
  return resolved ?? undefined;
}

export function parseActualSetlist(text: string): ActualSetlistData {
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  const items: ActualSetlistData['items'] = [];

  for (const line of lines) {
    // Try to parse common formats:
    // "1. Song Name"
    // "M01 Song Name"
    // "EN01 Song Name"
    // "[MC①]"

    const trimmed = line.trim();

    // Some songs start like a number: "1.2.3！", "4 SEASONS"
    const wholeSongId = resolveSongId(trimmed);
    if (wholeSongId) {
      items.push({ type: 'song', title: trimmed, songId: wholeSongId });
      continue;
    }

    // Match numbered items: "1. Song Name", "1.Song Name", "01 Song Name", "M01 Song Name" or "M01. Song Name"
    const content = trimmed
      .match(/^(?:\d+(?:[.)]\s*|\s+)|[MEN]+\d+(?:[.)]\s*|\s+))(.+)$/)?.[1]
      .trim();
    // An unknown name may begin with a number of its own, so a bare number only counts before a known song
    const isNumbered = /^(?:\d+\.|[MEN]+\d+)\s/.test(trimmed);
    if (content && (isNumbered || content.startsWith('[') || resolveSongId(content))) {
      // Check if it's a special item (in brackets)
      if (content.startsWith('[') && content.endsWith(']')) {
        items.push({
          type: inferItemType(content),
          title: content.replace(/[[\]]/g, '')
        });
      } else {
        const songId = resolveSongId(content);
        items.push({
          type: 'song',
          title: content,
          songId
        });
      }
      continue;
    }

    // Match special items: "[MC①]" or "MC①"
    if (trimmed.startsWith('[') || /^MC|VTR|幕間|Encore|アンコール/i.test(trimmed)) {
      items.push({
        type: inferItemType(trimmed),
        title: trimmed.replace(/[[\]]/g, '')
      });
      continue;
    }

    // Default: treat as song if non-empty
    if (trimmed.length > 0) {
      items.push({
        type: 'song',
        title: trimmed
      });
    }
  }

  return { items };
}

export function toActualSetlistItems(items: ActualSetlistData['items']): SetlistItem[] {
  return items.map((item, index) => {
    const itemType = item.type as SetlistItemType;

    if (itemType === 'song') {
      if (item.songId) {
        return {
          id: `actual-${index}`,
          type: 'song',
          position: index,
          songId: item.songId,
          remarks: item.remarks
        };
      }

      return {
        id: `actual-${index}`,
        type: 'song',
        position: index,
        songId: `custom:${index}:${item.title || ''}`,
        isCustomSong: true,
        customSongName: item.title || '',
        remarks: item.remarks
      };
    }

    return {
      id: `actual-${index}`,
      type: itemType,
      position: index,
      title: item.title || '',
      remarks: item.remarks
    };
  });
}

function inferItemType(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('mc')) return 'mc';
  return 'other';
}

// ==================== CSV Import ====================

function parseCSV(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (csv[i + 1] === '"') cell += csv[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      rows.push([...row, cell.trim()]);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell || row.length > 0) rows.push([...row, cell.trim()]);
  return rows.filter((cells) => cells.some((text) => text !== ''));
}

export function importFromCSV(csv: string): ImportResult {
  try {
    const rows = parseCSV(csv);

    if (rows.length < 2) {
      return {
        success: false,
        errors: ['CSV file is empty or has no data rows']
      };
    }

    // Parse rows (skip header)
    const items: SetlistItem[] = [];
    for (const row of rows.slice(1)) {
      const itemType = (row[1] || 'song') as SetlistItemType;
      const position = parseInt(row[0]) - 1;
      const id = generateItemId();

      if (itemType === 'song') {
        const songId = row[2] || '';
        const customSongName = row[3];
        items.push({
          id,
          position,
          type: 'song' as const,
          songId,
          ...(customSongName && (!songId || songId.startsWith('custom'))
            ? { isCustomSong: true, customSongName }
            : {}),
          remarks: row[4] || undefined
        });
      } else {
        items.push({
          id,
          position,
          type: itemType,
          title: row[3] || '',
          remarks: row[4] || undefined
        });
      }
    }

    const prediction: SetlistPrediction = {
      id: generateId(),
      performanceId: 'imported',
      name: 'Imported Prediction',
      setlist: {
        id: generateSetlistId('imported'),
        performanceId: 'imported',
        items,
        sections: []
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    return {
      success: true,
      prediction,
      errors: []
    };
  } catch (error) {
    return {
      success: false,
      errors: [`Failed to parse CSV: ${(error as Error).message}`]
    };
  }
}
