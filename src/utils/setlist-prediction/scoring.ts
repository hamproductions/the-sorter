/**
 * Scoring system for setlist predictions
 */

import type {
  SetlistPrediction,
  PerformanceSetlist,
  PredictionScore,
  ScoringRules,
  SetlistItem
} from '~/types/setlist-prediction';
import { DEFAULT_SCORING_RULES, isSongItem } from '~/types/setlist-prediction';

// ==================== Main Scoring Function ====================

export function calculateScore(
  prediction: PerformanceSetlist,
  actual: PerformanceSetlist,
  rules: ScoringRules = DEFAULT_SCORING_RULES
): PredictionScore {
  // Match songs between prediction and actual
  const matches = matchSongs(prediction.items, actual.items);

  // Calculate scores for each item
  let totalScore = 0;
  const itemScores: PredictionScore['itemScores'] = matches.map((match) => {
    const points = calculateItemScore(match, rules);
    totalScore += points;
    return {
      itemId: match.predItemId,
      matched: true,
      matchType: match.matchType,
      positionDiff: match.positionDiff,
      points,
      actualItemId: match.actualItemId
    };
  });

  // Add unmatched prediction items (score 0)
  const matchedPredIds = new Set(matches.map((m) => m.predItemId));
  prediction.items.forEach((item) => {
    if (isSongItem(item) && !matchedPredIds.has(item.id)) {
      // Unmatched items don't have a match type or actual item
      itemScores.push({
        itemId: item.id,
        matched: false,
        points: 0
      });
    }
  });

  // Calculate bonuses
  const bonuses = calculateBonuses(prediction, actual, matches, rules);
  const totalBonusPoints = Object.values(bonuses).reduce((sum, v) => sum + (v || 0), 0);
  totalScore += totalBonusPoints;

  // Calculate breakdown
  const breakdown = calculateBreakdown(matches, bonuses, rules);

  // Calculate max possible score
  const maxScore = calculateMaxScore(actual, rules);

  // Calculate accuracy
  const accuracy = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;

  return {
    predictionId: '',
    totalScore,
    maxPossibleScore: maxScore,
    accuracy: Math.round(accuracy * 100) / 100,
    breakdown,
    itemScores,
    calculatedAt: new Date().toISOString()
  };
}

// ==================== Song Matching ====================

interface Match {
  predItemId: string;
  actualItemId: string;
  predPos: number;
  actualPos: number;
  positionDiff: number;
  matchType: 'exact' | 'close' | 'present' | 'section';
}

function matchSongs(predItems: SetlistItem[], actualItems: SetlistItem[]): Match[] {
  const matches: Match[] = [];
  const usedActual = new Set<string>();
  const usedPred = new Set<string>();

  // Songs are compared by their place among the songs: nobody can guess how many talks and videos there are
  const songsInOrder = (items: SetlistItem[]) =>
    items
      .filter(isSongItem)
      .sort((a, b) => a.position - b.position)
      .map((item, position) => ({ ...item, position }));
  const predSongs = songsInOrder(predItems);
  const actualSongs = songsInOrder(actualItems);

  // Pass 1: Find exact matches first (same songId AND same position)
  for (const predItem of predSongs) {
    const exactMatch = actualSongs.find(
      (a) =>
        a.songId === predItem.songId && a.position === predItem.position && !usedActual.has(a.id)
    );

    if (exactMatch) {
      matches.push({
        predItemId: predItem.id,
        actualItemId: exactMatch.id,
        predPos: predItem.position,
        actualPos: exactMatch.position,
        positionDiff: 0,
        matchType: 'exact'
      });
      usedActual.add(exactMatch.id);
      usedPred.add(predItem.id);
    }
  }

  // Pass 2: Find close matches (within range) for remaining predictions
  for (const predItem of predSongs) {
    if (usedPred.has(predItem.id)) continue;

    const closeMatch = actualSongs.find(
      (a) =>
        a.songId === predItem.songId &&
        !usedActual.has(a.id) &&
        Math.abs(predItem.position - a.position) <= DEFAULT_SCORING_RULES.closeMatch.range
    );

    if (closeMatch) {
      const positionDiff = Math.abs(predItem.position - closeMatch.position);
      matches.push({
        predItemId: predItem.id,
        actualItemId: closeMatch.id,
        predPos: predItem.position,
        actualPos: closeMatch.position,
        positionDiff,
        matchType: 'close'
      });
      usedActual.add(closeMatch.id);
      usedPred.add(predItem.id);
    }
  }

  // Pass 3: Find present matches (any position) for remaining predictions
  for (const predItem of predSongs) {
    if (usedPred.has(predItem.id)) continue;

    const presentMatch = actualSongs.find(
      (a) => a.songId === predItem.songId && !usedActual.has(a.id)
    );

    if (presentMatch) {
      const positionDiff = Math.abs(predItem.position - presentMatch.position);
      matches.push({
        predItemId: predItem.id,
        actualItemId: presentMatch.id,
        predPos: predItem.position,
        actualPos: presentMatch.position,
        positionDiff,
        matchType: 'present'
      });
      usedActual.add(presentMatch.id);
      usedPred.add(predItem.id);
    }
  }

  return matches;
}

// ==================== Item Scoring ====================

function calculateItemScore(match: Match, rules: ScoringRules): number {
  let basePoints = 0;

  switch (match.matchType) {
    case 'exact':
      basePoints = rules.exactMatch;
      break;
    case 'close':
      basePoints = rules.closeMatch.points;
      break;
    case 'section':
      basePoints = rules.sectionMatch;
      break;
    case 'present':
      basePoints = rules.presentMatch;
      break;
  }

  // Apply section multiplier if configured
  // (Would need section info from match for this)

  return basePoints;
}

// ==================== Bonus Calculation ====================

function calculateBonuses(
  prediction: PerformanceSetlist,
  actual: PerformanceSetlist,
  _matches: Match[],
  rules: ScoringRules
): PredictionScore['breakdown']['bonusPoints'] {
  const bonuses: PredictionScore['breakdown']['bonusPoints'] = {};

  // Opening song bonus
  const predFirstSong = prediction.items.find(isSongItem);
  const actualFirstSong = actual.items.find(isSongItem);

  if (predFirstSong && actualFirstSong && predFirstSong.songId === actualFirstSong.songId) {
    bonuses.openingSong = rules.bonuses.openingSong;
  }

  // Closing song bonus
  const predLastSong = [...prediction.items].reverse().find(isSongItem);
  const actualLastSong = [...actual.items].reverse().find(isSongItem);

  if (predLastSong && actualLastSong && predLastSong.songId === actualLastSong.songId) {
    bonuses.closingSong = rules.bonuses.closingSong;
  }

  // Encore break bonus
  // The builder has no sections, there the encore is a line of its own
  const predHasEncore =
    prediction.sections.some((s) => s.type === 'encore') ||
    prediction.items.some((item) => !isSongItem(item) && /encore|アンコール/i.test(item.title));
  const actualHasEncore = actual.sections.some((s) => s.type === 'encore');

  if (predHasEncore && actualHasEncore) {
    bonuses.encoreBreak = rules.bonuses.encoreBreak;
  }

  return bonuses;
}

// ==================== Breakdown Calculation ====================

function calculateBreakdown(
  matches: Match[],
  bonuses: PredictionScore['breakdown']['bonusPoints'],
  rules: ScoringRules
): PredictionScore['breakdown'] {
  const exactMatches = matches.filter((m) => m.matchType === 'exact').length;
  const closeMatches = matches.filter((m) => m.matchType === 'close').length;
  const presentMatches = matches.filter((m) => m.matchType === 'present').length;

  return {
    exactMatches,
    exactMatchPoints: exactMatches * rules.exactMatch,

    closeMatches,
    closeMatchPoints: closeMatches * rules.closeMatch.points,

    presentMatches,
    presentMatchPoints: presentMatches * rules.presentMatch,

    sectionMatches: 0,
    sectionMatchPoints: 0,

    missedSongs: 0, // Would need to calculate from actual - matches
    extraSongs: 0, // Would need to calculate from prediction - matches

    bonusPoints: bonuses
  };
}

// ==================== Max Score Calculation ====================

function calculateMaxScore(actual: PerformanceSetlist, rules: ScoringRules): number {
  const songCount = actual.items.filter(isSongItem).length;

  // All songs matched exactly
  let maxScore = songCount * rules.exactMatch;

  // Add all possible bonuses
  maxScore += rules.bonuses.openingSong;
  maxScore += rules.bonuses.closingSong;

  // Add encore bonus if applicable
  if (actual.sections.some((s) => s.type === 'encore')) {
    maxScore += rules.bonuses.encoreBreak;
  }

  return maxScore;
}

// ==================== Helper Functions ====================

export function scorePrediction(
  prediction: SetlistPrediction,
  actualSetlist: PerformanceSetlist
): SetlistPrediction {
  const score = calculateScore(prediction.setlist, actualSetlist);

  return {
    ...prediction,
    score: {
      ...score,
      predictionId: prediction.id
    },
    updatedAt: new Date().toISOString()
  };
}

export function getAccuracyLevel(
  accuracy: number
): 'perfect' | 'excellent' | 'good' | 'fair' | 'poor' {
  if (accuracy >= 95) return 'perfect';
  if (accuracy >= 80) return 'excellent';
  if (accuracy >= 65) return 'good';
  if (accuracy >= 50) return 'fair';
  return 'poor';
}

export function formatScore(score: number): string {
  return score.toLocaleString();
}

export function formatAccuracy(accuracy: number): string {
  return `${accuracy.toFixed(1)}%`;
}
