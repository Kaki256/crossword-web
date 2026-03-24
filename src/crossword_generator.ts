export type PlacedWord = {
  word: string;
  direction: 'horizontal' | 'vertical';
  position: [number, number]; // [row, col]
};

export type CrosswordStats = {
  black_count: number;
  black_ratio: number;
  used_A_count: number;
  used_B_count: number;
  includes_all_W: boolean;
  connected: boolean;
};

export type CrosswordSolution = {
  board: string[][];
  width: number;
  height: number;
  placed_words: PlacedWord[];
  score: number;
  stats: CrosswordStats;
};

export type SolutionCallback = (solutions: CrosswordSolution[]) => void;

export type Constraints = {
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
};

class CrosswordState {
  grid: Map<string, string>;
  used_words: Set<string>;
  placed_words: PlacedWord[];
  min_r: number;
  max_r: number;
  min_c: number;
  max_c: number;

  constructor() {
    this.grid = new Map();
    this.used_words = new Set();
    this.placed_words = [];
    this.min_r = Infinity;
    this.max_r = -Infinity;
    this.min_c = Infinity;
    this.max_c = -Infinity;
  }

  clone(): CrosswordState {
    const newState = new CrosswordState();
    newState.grid = new Map(this.grid);
    newState.used_words = new Set(this.used_words);
    newState.placed_words = this.placed_words.map((pw) => ({
      ...pw,
      position: [...pw.position] as [number, number]
    }));
    newState.min_r = this.min_r;
    newState.max_r = this.max_r;
    newState.min_c = this.min_c;
    newState.max_c = this.max_c;
    return newState;
  }

  addWord(word: string, r: number, c: number, dx: number, dy: number): CrosswordState {
    const newState = this.clone();
    newState.used_words.add(word);
    newState.placed_words.push({
      word,
      direction: dx === 0 ? 'horizontal' : 'vertical',
      position: [r, c]
    });
    for (let i = 0; i < word.length; i++) {
      const cr = r + i * dx;
      const cc = c + i * dy;
      newState.grid.set(`${cr},${cc}`, word[i]);
      if (cr < newState.min_r) newState.min_r = cr;
      if (cr > newState.max_r) newState.max_r = cr;
      if (cc < newState.min_c) newState.min_c = cc;
      if (cc > newState.max_c) newState.max_c = cc;
    }
    return newState;
  }

  wouldExceedBounds(
    word: string,
    r: number,
    c: number,
    dx: number,
    dy: number,
    maxWidth?: number,
    maxHeight?: number
  ): boolean {
    if (!maxWidth && !maxHeight) return false;
    if (this.grid.size === 0) return false; // First word is fine

    const end_r = r + (word.length - 1) * dx;
    const end_c = c + (word.length - 1) * dy;

    const new_min_r = Math.min(this.min_r, r, end_r);
    const new_max_r = Math.max(this.max_r, r, end_r);
    const new_min_c = Math.min(this.min_c, c, end_c);
    const new_max_c = Math.max(this.max_c, c, end_c);

    const new_height = new_max_r - new_min_r + 1;
    const new_width = new_max_c - new_min_c + 1;

    if (maxHeight && new_height > maxHeight) return true;
    if (maxWidth && new_width > maxWidth) return true;

    return false;
  }
}

export class CrosswordGenerator {
  W: Set<string>;
  A: Set<string>;
  B: Set<string>;
  W_list: string[];
  A_list: string[];
  B_list: string[];
  weights: { wA: number; wB: number; wArea: number; wBlack: number };
  constraints: Constraints;
  top_solutions: CrosswordSolution[];
  letter_to_words: Map<string, Array<[string, number]>>;

  constructor(W: string[], A: string[], B: string[], weights?: any, constraints?: Constraints) {
    this.W = new Set(W.map((w) => w.toUpperCase()));
    this.A = new Set(A.map((w) => w.toUpperCase()).filter((w) => !this.W.has(w)));
    this.B = new Set(B.map((w) => w.toUpperCase()).filter((w) => !this.W.has(w) && !this.A.has(w)));

    this.W_list = Array.from(this.W);
    this.A_list = Array.from(this.A);
    this.B_list = Array.from(this.B);

    this.weights = {
      wA: weights?.wA ?? 2.0,
      wB: weights?.wB ?? 1.0,
      wArea: weights?.wArea ?? 0.5,
      wBlack: weights?.wBlack ?? 5.0
    };

    this.constraints = constraints || {};

    this.top_solutions = [];
    this.letter_to_words = new Map();

    const allWords = new Set([...this.W, ...this.A, ...this.B]);
    for (const w of allWords) {
      for (let i = 0; i < w.length; i++) {
        const char = w[i];
        if (!this.letter_to_words.has(char)) {
          this.letter_to_words.set(char, []);
        }
        this.letter_to_words.get(char)!.push([w, i]);
      }
    }
  }

  canPlace(
    grid: Map<string, string>,
    w: string,
    r: number,
    c: number,
    dx: number,
    dy: number
  ): boolean {
    const L = w.length;
    if (grid.has(`${r - dx},${c - dy}`)) return false;
    if (grid.has(`${r + L * dx},${c + L * dy}`)) return false;

    let intersects = false;
    for (let i = 0; i < L; i++) {
      const cx = r + i * dx;
      const cy = c + i * dy;
      if (grid.has(`${cx},${cy}`)) {
        if (grid.get(`${cx},${cy}`) !== w[i]) return false;
        intersects = true;
      } else {
        if (grid.has(`${cx - dy},${cy - dx}`)) return false;
        if (grid.has(`${cx + dy},${cy + dx}`)) return false;
      }
    }
    return intersects;
  }

  getPossiblePlacements(state: CrosswordState): Array<[string, number, number, number, number]> {
    const placements: Array<[string, number, number, number, number]> = [];
    const seen = new Set<string>();
    const { maxWidth, maxHeight } = this.constraints;

    for (const [key, char] of state.grid.entries()) {
      const [r, c] = key.split(',').map(Number);
      const words = this.letter_to_words.get(char) || [];

      for (const [word, char_idx] of words) {
        if (state.used_words.has(word)) continue;

        // Horizontal
        if (
          !state.wouldExceedBounds(word, r, c - char_idx, 0, 1, maxWidth, maxHeight) &&
          this.canPlace(state.grid, word, r, c - char_idx, 0, 1)
        ) {
          const pStr = `${word},${r},${c - char_idx},0,1`;
          if (!seen.has(pStr)) {
            seen.add(pStr);
            placements.push([word, r, c - char_idx, 0, 1]);
          }
        }
        // Vertical
        if (
          !state.wouldExceedBounds(word, r - char_idx, c, 1, 0, maxWidth, maxHeight) &&
          this.canPlace(state.grid, word, r - char_idx, c, 1, 0)
        ) {
          const pStr = `${word},${r - char_idx},${c},1,0`;
          if (!seen.has(pStr)) {
            seen.add(pStr);
            placements.push([word, r - char_idx, c, 1, 0]);
          }
        }
      }
    }
    return placements;
  }

  recordSolution(state: CrosswordState, anytimeCallback?: SolutionCallback) {
    if (state.grid.size === 0) return;

    const width = state.max_c - state.min_c + 1;
    const height = state.max_r - state.min_r + 1;

    // Check min constraints
    if (this.constraints.minWidth && width < this.constraints.minWidth) return;
    if (this.constraints.minHeight && height < this.constraints.minHeight) return;

    const area = width * height;
    const white_cells = state.grid.size;
    const black_count = area - white_cells;
    const black_ratio = area > 0 ? black_count / area : 0;

    const used_A = Array.from(state.used_words).filter((w) => this.A.has(w)).length;
    const used_B = Array.from(state.used_words).filter((w) => this.B.has(w)).length;

    const score =
      1000 +
      this.weights.wA * used_A +
      this.weights.wB * used_B -
      this.weights.wArea * area -
      this.weights.wBlack * black_ratio;

    const board: string[][] = Array(height)
      .fill(null)
      .map(() => Array(width).fill('#'));
    for (const [key, char] of state.grid.entries()) {
      const [r, c] = key.split(',').map(Number);
      board[r - state.min_r][c - state.min_c] = char;
    }

    const placed_words: PlacedWord[] = state.placed_words.map((pw) => ({
      ...pw,
      position: [pw.position[0] - state.min_r, pw.position[1] - state.min_c] as [number, number]
    }));

    const stats: CrosswordStats = {
      black_count,
      black_ratio: Math.round(black_ratio * 10000) / 10000,
      used_A_count: used_A,
      used_B_count: used_B,
      includes_all_W: true,
      connected: true
    };

    const sol: CrosswordSolution = {
      board,
      width,
      height,
      placed_words,
      score: Math.round(score * 10000) / 10000,
      stats
    };

    this.top_solutions.push(sol);
    this.top_solutions.sort((a, b) => b.score - a.score);

    const uniqueSols: CrosswordSolution[] = [];
    const seenBoards = new Set<string>();
    for (const s of this.top_solutions) {
      const boardStr = s.board.map((row) => row.join('')).join('\n');
      if (!seenBoards.has(boardStr)) {
        seenBoards.add(boardStr);
        uniqueSols.push(s);
      }
    }
    this.top_solutions = uniqueSols.slice(0, 5);

    if (anytimeCallback && this.top_solutions.includes(sol)) {
      anytimeCallback(this.top_solutions);
    }
  }

  solve(timeBudgetMs: number, anytimeCallback?: SolutionCallback): CrosswordSolution[] {
    const startTime = Date.now();
    if (this.W_list.length === 0) return this.top_solutions;

    while (Date.now() - startTime < timeBudgetMs) {
      let state = new CrosswordState();
      const firstWord = this.W_list[Math.floor(Math.random() * this.W_list.length)];
      // Validate first word length against max constraints if any
      const fwLength = firstWord.length;
      if (this.constraints.maxWidth && this.constraints.maxHeight) {
        if (fwLength > this.constraints.maxWidth && fwLength > this.constraints.maxHeight) {
          continue; // Word is completely unplaceable
        }
      }

      const dx = this.constraints.maxWidth && fwLength > this.constraints.maxWidth ? 1 : 0;
      const dy = dx === 0 ? 1 : 0;

      if (dx === 1 && this.constraints.maxHeight && fwLength > this.constraints.maxHeight) continue;

      state = state.addWord(firstWord, 0, 0, dx, dy);

      let stuckCounter = 0;
      while (true) {
        if (Date.now() - startTime > timeBudgetMs) break;

        const hasAllW = this.W_list.every((w) => state.used_words.has(w));
        if (hasAllW) {
          this.recordSolution(state, anytimeCallback);
          break;
        }

        const placements = this.getPossiblePlacements(state);
        if (placements.length === 0) break;

        const scoredPlacements: Array<{
          score: number;
          placement: [string, number, number, number, number];
        }> = [];
        const remainingW = this.W_list.filter((w) => !state.used_words.has(w));

        for (const p of placements) {
          const [word, r, c, dx, dy] = p;
          let score = 0;
          if (this.W.has(word)) score += 10000;
          else if (this.A.has(word)) score += 10;
          else score += 1;

          let intersections = 0;
          for (let i = 0; i < word.length; i++) {
            if (state.grid.has(`${r + i * dx},${c + i * dy}`)) intersections++;
          }
          score += intersections * 100;

          if (!this.W.has(word)) {
            let provided = 0;
            for (const char of word) {
              if (remainingW.some((rw) => rw.includes(char))) provided++;
            }
            score += provided * 20;
          }

          score += Math.random() * 5;
          scoredPlacements.push({ score, placement: p });
        }

        scoredPlacements.sort((a, b) => b.score - a.score);
        const topK = Math.min(3, scoredPlacements.length);
        const chosen = scoredPlacements[Math.floor(Math.random() * topK)].placement;

        if (!this.W.has(chosen[0])) {
          stuckCounter++;
        } else {
          stuckCounter = 0;
        }

        if (stuckCounter > this.W_list.length * 2 + 5) break;

        state = state.addWord(...chosen);
      }
    }
    return this.top_solutions;
  }
}
