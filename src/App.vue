<script setup lang="ts">
  import { ref, onMounted, watch } from 'vue';
  import {
    CrosswordGenerator,
    type CrosswordSolution,
    type Constraints
  } from './crossword_generator';

  const inputW = ref('APPLE, BANANA, CHERRY');
  const inputA = ref('ORANGE, PEACH, GRAPE, MELON, LEMON');
  const inputB = ref('RED, YELLOW, GREEN, SWEET, FRUIT, TREE');
  const exclusionList = ref('');

  const availableDictionaries = [
    'ippan.txt',
    'buta.txt',
    'kobuta.txt',
    'eigo.txt',
    'eigo_much.txt',
    'illust1_3.txt',
    'ippan_roman.txt'
  ];

  const selectedDictA = ref('');
  const selectedDictB = ref('');

  const timeBudget = ref(2); // seconds

  const minWidth = ref<number | null>(null);
  const maxWidth = ref<number | null>(null);
  const minHeight = ref<number | null>(null);
  const maxHeight = ref<number | null>(null);

  const isRunning = ref(false);
  const topSolutions = ref<CrosswordSolution[]>([]);
  const isExcludedEnabled = ref(true);

  // Load exclusions from localStorage or server
  onMounted(async () => {
    const localExclusions = localStorage.getItem('crossword_exclusions');
    if (localExclusions !== null) {
      exclusionList.value = localExclusions;
    } else {
      try {
        const res = await fetch('/exclusion/buta_delete.txt');
        if (res.ok) {
          exclusionList.value = await res.text();
        }
      } catch (e) {
        console.error('Failed to load default exclusion list');
      }
    }
  });

  // Save exclusions to localStorage when edited
  watch(exclusionList, (newVal) => {
    localStorage.setItem('crossword_exclusions', newVal);
  });

  const loadDictionary = async (filename: string, targetRef: { value: string }) => {
    if (!filename) return;
    try {
      const res = await fetch(`/dictionary/${filename}`);
      if (res.ok) {
        const text = await res.text();
        // Split by newline and comma, filter empty
        const words = text
          .split(/\r?\n/)
          .map((w) => w.trim())
          .filter(Boolean);
        targetRef.value = words.join(', ');
      }
    } catch (e) {
      console.error(`Failed to load dictionary: ${filename}`);
    }
  };

  const runGenerator = async () => {
    if (isRunning.value) return;
    isRunning.value = true;
    topSolutions.value = [];

    const W = inputW.value
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    let A = inputA.value
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    let B = inputB.value
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (isExcludedEnabled.value) {
      const exclusions = new Set(
        exclusionList.value
          .split(/\r?\n|,/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      );
      A = A.filter((w) => !exclusions.has(w));
      B = B.filter((w) => !exclusions.has(w));
    }

    const constraints: Constraints = {};
    if (minWidth.value) constraints.minWidth = minWidth.value;
    if (maxWidth.value) constraints.maxWidth = maxWidth.value;
    if (minHeight.value) constraints.minHeight = minHeight.value;
    if (maxHeight.value) constraints.maxHeight = maxHeight.value;

    const generator = new CrosswordGenerator(W, A, B, undefined, constraints);

    const solveAsync = () => {
      return new Promise<void>((resolve) => {
        const budgetMs = timeBudget.value * 1000;
        setTimeout(() => {
          generator.solve(budgetMs, (sols) => {
            topSolutions.value = [...sols];
          });
          resolve();
        }, 50);
      });
    };

    await solveAsync();

    topSolutions.value = [...generator.top_solutions];
    isRunning.value = false;
  };
</script>

<template>
  <div class="container">
    <h1>Crossword Generator</h1>

    <div class="layout">
      <!-- Left Column: Inputs & Settings -->
      <div class="input-section">
        <div class="form-group">
          <label>Mandatory Words (W):</label>
          <textarea v-model="inputW" rows="2" placeholder="Comma separated words..."></textarea>
        </div>

        <div class="form-group">
          <label class="flex-label">
            <span>High Score Words (A):</span>
            <select v-model="selectedDictA" @change="loadDictionary(selectedDictA, inputA)">
              <option value="">-- Load from Dictionary --</option>
              <option v-for="dict in availableDictionaries" :key="dict" :value="dict">
                {{ dict }}
              </option>
            </select>
          </label>
          <textarea v-model="inputA" rows="3" placeholder="Comma separated words..."></textarea>
        </div>

        <div class="form-group">
          <label class="flex-label">
            <span>Auxiliary Words (B):</span>
            <select v-model="selectedDictB" @change="loadDictionary(selectedDictB, inputB)">
              <option value="">-- Load from Dictionary --</option>
              <option v-for="dict in availableDictionaries" :key="dict" :value="dict">
                {{ dict }}
              </option>
            </select>
          </label>
          <textarea v-model="inputB" rows="3" placeholder="Comma separated words..."></textarea>
        </div>

        <div class="form-group exclusion-group">
          <label class="flex-label">
            <span>Exclusion List (Ignored Words):</span>
            <label class="checkbox-label">
              <input type="checkbox" v-model="isExcludedEnabled" /> Enable
            </label>
          </label>
          <p class="hint">Line or comma separated. Saves automatically to browser storage.</p>
          <textarea
            v-model="exclusionList"
            rows="3"
            placeholder="Add words to exclude..."
          ></textarea>
        </div>

        <div class="constraints-grid">
          <div class="form-group">
            <label>Min Width:</label>
            <input type="number" v-model="minWidth" placeholder="None" min="1" />
          </div>
          <div class="form-group">
            <label>Max Width:</label>
            <input type="number" v-model="maxWidth" placeholder="None" min="1" />
          </div>
          <div class="form-group">
            <label>Min Height:</label>
            <input type="number" v-model="minHeight" placeholder="None" min="1" />
          </div>
          <div class="form-group">
            <label>Max Height:</label>
            <input type="number" v-model="maxHeight" placeholder="None" min="1" />
          </div>
        </div>

        <div class="form-group inline">
          <label>Search Time (seconds):</label>
          <input type="number" v-model="timeBudget" min="1" max="60" />
        </div>

        <button @click="runGenerator" :disabled="isRunning" class="generate-btn">
          {{ isRunning ? 'Searching...' : 'Generate' }}
        </button>
      </div>

      <!-- Right Column: Results -->
      <div class="results-section">
        <div v-if="topSolutions.length > 0">
          <h2>Top Solutions</h2>
          <div v-for="(sol, index) in topSolutions" :key="index" class="solution-card">
            <h3>Solution #{{ index + 1 }} (Score: {{ sol.score }})</h3>
            <p class="stats">
              Size: {{ sol.width }}x{{ sol.height }} | Black Ratio:
              {{ (sol.stats.black_ratio * 100).toFixed(1) }}% | Used A:
              {{ sol.stats.used_A_count }} | Used B: {{ sol.stats.used_B_count }}
            </p>

            <div class="board-wrapper">
              <div class="board" :style="{ gridTemplateColumns: `repeat(${sol.width}, 1fr)` }">
                <template v-for="(row, r) in sol.board" :key="r">
                  <div
                    v-for="(cell, c) in row"
                    :key="c"
                    class="cell"
                    :class="{ 'black-cell': cell === '#' }"
                  >
                    {{ cell !== '#' ? cell : '' }}
                  </div>
                </template>
              </div>
            </div>
          </div>
        </div>
        <div v-else-if="!isRunning && topSolutions.length === 0" class="no-results">
          <p>No results yet. Adjust settings and click Generate.</p>
        </div>
        <div v-else class="no-results">
          <p>Searching for valid layouts...</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .container {
    max-width: 1400px;
    margin: 0 auto;
    padding: 20px;
    font-family: Arial, sans-serif;
  }

  h1 {
    text-align: center;
    color: #333;
    margin-bottom: 20px;
  }

  .layout {
    display: flex;
    gap: 30px;
    align-items: flex-start;
  }

  .input-section {
    flex: 0 0 450px;
    background: #f5f5f5;
    padding: 20px;
    border-radius: 8px;
    position: sticky;
    top: 20px;
  }

  .results-section {
    flex: 1;
    min-width: 0;
  }

  .form-group {
    margin-bottom: 15px;
  }

  .form-group.inline {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .flex-label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 5px;
  }

  .flex-label select {
    padding: 2px 5px;
    font-size: 13px;
  }

  .checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: normal;
    cursor: pointer;
  }

  label {
    display: block;
    font-weight: bold;
  }

  .hint {
    font-size: 12px;
    color: #666;
    margin: 0 0 5px 0;
  }

  .exclusion-group {
    background: #fff3e0;
    padding: 10px;
    border-radius: 6px;
    border: 1px solid #ffcc80;
  }

  textarea {
    width: 100%;
    padding: 8px;
    border: 1px solid #ccc;
    border-radius: 4px;
    resize: vertical;
    box-sizing: border-box;
  }

  .constraints-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
    background: #e9e9e9;
    padding: 15px;
    border-radius: 6px;
    margin-bottom: 15px;
  }

  .constraints-grid .form-group {
    margin-bottom: 0;
  }

  input[type='number'] {
    width: 100%;
    padding: 8px;
    border: 1px solid #ccc;
    border-radius: 4px;
    box-sizing: border-box;
  }

  .form-group.inline input[type='number'] {
    width: 100px;
  }

  .generate-btn {
    background: #4caf50;
    color: white;
    border: none;
    padding: 12px 20px;
    font-size: 16px;
    font-weight: bold;
    border-radius: 4px;
    cursor: pointer;
    width: 100%;
    transition: background 0.3s;
  }

  .generate-btn:hover:not(:disabled) {
    background: #45a049;
  }

  .generate-btn:disabled {
    background: #9e9e9e;
    cursor: not-allowed;
  }

  .solution-card {
    border: 1px solid #ddd;
    border-radius: 8px;
    padding: 20px;
    margin-bottom: 30px;
    background: white;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  }

  .solution-card h3 {
    margin-top: 0;
  }

  .stats {
    color: #666;
    font-size: 14px;
    margin-bottom: 15px;
  }

  .board-wrapper {
    overflow-x: auto;
    background: #fafafa;
    padding: 15px;
    border-radius: 4px;
  }

  .board {
    display: grid;
    gap: 1px;
    background: #333;
    padding: 1px;
    width: max-content;
    margin: 0 auto;
  }

  .cell {
    width: 30px;
    height: 30px;
    background: white;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: bold;
    font-size: 18px;
  }

  .black-cell {
    background: #333;
  }

  .no-results {
    text-align: center;
    color: #666;
    padding: 40px;
    background: #f9f9f9;
    border-radius: 8px;
    border: 1px dashed #ccc;
  }
</style>
