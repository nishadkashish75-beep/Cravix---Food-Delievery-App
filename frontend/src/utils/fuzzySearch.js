export function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function maxEditsForToken(len) {
  if (len <= 2) return 0;
  if (len <= 5) return 1;
  return 2;
}

function boundedDamerauLevenshtein(a, b, maxDist) {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const dp = Array.from({ length: lenA + 1 }, () => new Array(lenB + 1).fill(0));
  for (let i = 0; i <= lenA; i += 1) dp[i][0] = i;
  for (let j = 0; j <= lenB; j += 1) dp[0][j] = j;

  for (let i = 1; i <= lenA; i += 1) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[lenA][lenB];
}

function mergeRanges(ranges) {
  if (!ranges || ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push([...curr]);
    }
  }
  return merged;
}

function extractWordSpans(rawText) {
  const spans = [];
  const regex = /[a-zA-Z0-9]+/g;
  let match;
  while ((match = regex.exec(rawText)) !== null) {
    spans.push({
      word: match[0].toLowerCase(),
      start: match.index,
      end: match.index + match[0].length
    });
  }
  return spans;
}

function scoreSubsequenceMatch(queryCompact, targetRaw) {
  if (!queryCompact || queryCompact.length < 2) return null;
  const targetLower = targetRaw.toLowerCase();
  let qi = 0;
  let consecutive = 0;
  let boundaryHits = 0;
  let firstIdx = -1;
  let lastIdx = -1;
  const charIndices = [];

  for (let ti = 0; ti < targetLower.length && qi < queryCompact.length; ti += 1) {
    const ch = targetLower[ti];
    if (!/[a-z0-9]/.test(ch)) {
      consecutive = 0;
      continue;
    }
    if (ch === queryCompact[qi]) {
      if (firstIdx === -1) firstIdx = ti;
      lastIdx = ti;
      charIndices.push([ti, ti + 1]);
      const isBoundary = ti === 0 || !/[a-z0-9]/.test(targetLower[ti - 1]);
      if (isBoundary) boundaryHits += 1;
      consecutive += 1;
      qi += 1;
    } else {
      consecutive = 0;
    }
  }

  if (qi < queryCompact.length) return null;
  const spanLength = lastIdx - firstIdx + 1;
  const density = queryCompact.length / Math.max(1, spanLength);
  if (density < 0.35 && boundaryHits < 2) return null;

  const score = Math.round(
    42 +
      density * 24 +
      Math.min(14, boundaryHits * 5) +
      Math.min(10, consecutive * 2) -
      Math.min(12, firstIdx * 0.25)
  );
  if (score < 48) return null;

  return {
    matched: true,
    score: Math.min(79, score),
    ranges: mergeRanges(charIndices)
  };
}

/**
 * Fuzzy matches a user query against a candidate text string.
 * Supports exact/prefix substring matching, multi-word token matching,
 * Damerau-Levenshtein typo tolerance (e.g. "briyani" -> "Biryani", "panner" -> "Paneer"),
 * joined-word matching (e.g. "gulabjamun" -> "Gulab Jamun"), and ordered subsequences.
 */
export function fuzzyMatchText(query, target) {
  const rawTarget = String(target || "");
  const rawQuery = String(query || "").trim();
  if (!rawQuery) return { matched: true, score: 0, ranges: [] };
  if (!rawTarget) return { matched: false, score: 0, ranges: [] };

  const targetLower = rawTarget.toLowerCase();
  const queryLower = rawQuery.toLowerCase();

  // 1. Direct substring match (highest precision)
  const directIdx = targetLower.indexOf(queryLower);
  if (directIdx !== -1) {
    const isStart = directIdx === 0;
    const isWordBoundary = isStart || !/[a-z0-9]/.test(targetLower[directIdx - 1]);
    const lengthBonus = Math.min(8, Math.round((queryLower.length / Math.max(1, rawTarget.length)) * 8));
    const score = (isStart ? 100 : isWordBoundary ? 94 : 86) + lengthBonus;
    return {
      matched: true,
      score: Math.min(108, score),
      ranges: [[directIdx, directIdx + queryLower.length]]
    };
  }

  const normalizedQuery = normalizeSearchText(rawQuery);
  if (!normalizedQuery) return { matched: false, score: 0, ranges: [] };
  const queryTokens = normalizedQuery.split(" ").filter(Boolean);
  const wordSpans = extractWordSpans(rawTarget);
  if (wordSpans.length === 0) return { matched: false, score: 0, ranges: [] };

  // 2. Token-by-token matching with word-prefix, substring, joined-pair, and edit-distance tolerance
  const matchedRanges = [];
  let tokenScoreSum = 0;
  let allTokensMatched = true;

  for (const qToken of queryTokens) {
    let bestTokenScore = 0;
    let bestRange = null;
    const maxDist = maxEditsForToken(qToken.length);

    for (let i = 0; i < wordSpans.length; i += 1) {
      const span = wordSpans[i];
      const w = span.word;

      if (w === qToken) {
        bestTokenScore = 96;
        bestRange = [span.start, span.end];
        break;
      }
      if (w.startsWith(qToken)) {
        const s = 90 - Math.min(6, i);
        if (s > bestTokenScore) {
          bestTokenScore = s;
          bestRange = [span.start, span.start + qToken.length];
        }
        continue;
      }
      if (qToken.length >= 3) {
        const subIdx = w.indexOf(qToken);
        if (subIdx !== -1) {
          const s = 78;
          if (s > bestTokenScore) {
            bestTokenScore = s;
            bestRange = [span.start + subIdx, span.start + subIdx + qToken.length];
          }
          continue;
        }
      }

      if (maxDist > 0) {
        // Compare against full word or prefix slice of same length for partial typing
        const compareFull = boundedDamerauLevenshtein(qToken, w, maxDist);
        let bestDist = compareFull;
        let matchEnd = span.end;

        if (w.length > qToken.length + 1 && qToken.length >= 4) {
          const prefixSlice = w.slice(0, qToken.length);
          const prefixDist = boundedDamerauLevenshtein(qToken, prefixSlice, 1);
          if (prefixDist < bestDist) {
            bestDist = prefixDist;
            matchEnd = span.start + qToken.length;
          }
        }

        if (bestDist <= maxDist) {
          const s = Math.max(54, 82 - bestDist * 14 - Math.min(6, i));
          if (s > bestTokenScore) {
            bestTokenScore = s;
            bestRange = [span.start, matchEnd];
          }
        }

        // Also check joined adjacent word pairs (e.g. "butterchicken" -> "Butter Chicken")
        if (i + 1 < wordSpans.length && qToken.length >= 6) {
          const joined = w + wordSpans[i + 1].word;
          const pairDist = boundedDamerauLevenshtein(qToken, joined, maxDist);
          if (pairDist <= maxDist) {
            const s = Math.max(58, 84 - pairDist * 14);
            if (s > bestTokenScore) {
              bestTokenScore = s;
              bestRange = [span.start, wordSpans[i + 1].end];
            }
          }
        }
      }
    }

    if (bestTokenScore === 0) {
      allTokensMatched = false;
      break;
    }
    tokenScoreSum += bestTokenScore;
    if (bestRange) matchedRanges.push(bestRange);
  }

  if (allTokensMatched && queryTokens.length > 0) {
    return {
      matched: true,
      score: Math.round(tokenScoreSum / queryTokens.length),
      ranges: mergeRanges(matchedRanges)
    };
  }

  // 3. Fallback ordered subsequence fuzzy match (e.g. "pner tkka", "mshrm pza")
  const compactQuery = normalizedQuery.replace(/\s+/g, "");
  const subseq = scoreSubsequenceMatch(compactQuery, rawTarget);
  if (subseq) return subseq;

  return { matched: false, score: 0, ranges: [] };
}

export function matchRestaurantFuzzy(query, restaurant, menuItems = []) {
  const q = String(query || "").trim();
  if (!q) return { matched: true, score: 0, nameRanges: [] };

  const nameRes = fuzzyMatchText(q, restaurant.name);
  const cuisineRes = fuzzyMatchText(q, restaurant.cuisines);
  const featuredRes = fuzzyMatchText(q, restaurant.featuredDish);
  const localityRes = fuzzyMatchText(q, `${restaurant.locality || ""} ${restaurant.city || ""}`);

  let bestDishScore = 0;
  for (const item of menuItems) {
    const itemNameRes = fuzzyMatchText(q, item.name);
    if (itemNameRes.matched && itemNameRes.score > bestDishScore) {
      bestDishScore = itemNameRes.score;
    } else if (!itemNameRes.matched) {
      const catRes = fuzzyMatchText(q, item.category);
      if (catRes.matched && catRes.score * 0.82 > bestDishScore) {
        bestDishScore = Math.round(catRes.score * 0.82);
      }
    }
  }

  const weightedScore = Math.max(
    nameRes.matched ? nameRes.score + 8 : 0,
    featuredRes.matched ? Math.round(featuredRes.score * 0.94) : 0,
    cuisineRes.matched ? Math.round(cuisineRes.score * 0.9) : 0,
    bestDishScore ? Math.round(bestDishScore * 0.88) : 0,
    localityRes.matched ? Math.round(localityRes.score * 0.84) : 0
  );

  if (weightedScore < 50) {
    return { matched: false, score: 0, nameRanges: [] };
  }

  return {
    matched: true,
    score: weightedScore,
    nameRanges: nameRes.matched ? nameRes.ranges : []
  };
}

export function splitHighlightSegments(text, ranges) {
  const str = String(text || "");
  if (!ranges || ranges.length === 0) {
    return [{ text: str, highlight: false }];
  }
  const segments = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    const safeStart = Math.max(cursor, Math.min(str.length, start));
    const safeEnd = Math.max(safeStart, Math.min(str.length, end));
    if (safeStart > cursor) {
      segments.push({ text: str.slice(cursor, safeStart), highlight: false });
    }
    if (safeEnd > safeStart) {
      segments.push({ text: str.slice(safeStart, safeEnd), highlight: true });
    }
    cursor = safeEnd;
  }
  if (cursor < str.length) {
    segments.push({ text: str.slice(cursor), highlight: false });
  }
  return segments;
}
