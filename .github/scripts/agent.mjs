import fs from 'fs';
import path from 'path';
import http from 'http';
import vm from 'vm';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright';

const apiKey = process.env.NVIDIA_API_KEY;
const title = process.env.ISSUE_TITLE || '';
const body = process.env.ISSUE_BODY || '';
const labelsRaw = process.env.ISSUE_LABELS || '';
const isFastMode = labelsRaw
  .split(',')
  .map(l => l.trim().toLowerCase())
  .includes('fast');

const NVIDIA_BASE = 'https://integrate.api.nvidia.com/v1';
const SUBPATH_PREFIX = '/app-preview';
const LOCAL_BASE = `http://localhost:4173${SUBPATH_PREFIX}/`;
const ROOT_DIR = process.cwd();

const CORE_FILES = new Set(['index.html', 'style.css', 'app.js']);
const BLOCKED_ROOT_FILES = new Set(['agent.mjs', 'package.json', 'package-lock.json']);
const EXTRA_FILE_REGEX = /^[a-zA-Z0-9_-]+\.(js|json|svg)$/i;

function isAllowedFile(fileName) {
  if (BLOCKED_ROOT_FILES.has(fileName.toLowerCase())) return false;
  if (CORE_FILES.has(fileName)) return true;
  return EXTRA_FILE_REGEX.test(fileName);
}

if (!apiKey) {
  console.error("Missing NVIDIA_API_KEY secret!");
  process.exit(1);
}

const issueText = `${title}\n${body}`;
const isScratchBuild = /\b(from\s+scratch|scratch\s+build|complete\s+rebuild|wipe\s+old|clean\s+slate)\b|מאפס|מ-0|מחדש\s+לגמרי/i.test(issueText);
const explicitlyNoData = /\b(no\s+data\.json|without\s+(?:any\s+)?(?:external\s+)?json|ignore\s+data\.json|remove\s+data\.json|do\s+not\s+(?:create|use|fetch)\s+(?:any\s+)?(?:external\s+)?json)\b|בלי\s+data\.json/i.test(issueText);
const shouldModifyData = !explicitlyNoData && /\b(data\.json|quiz\s+bank|flashcards?\s+deck|trivia\s+database)\b|מאגר\s+שאלות|מאגר\s+כרטיסיות/i.test(issueText);
const expectsJoystick = /\b(joystick|thumbstick|virtual\s*stick)\b|ג'ויסטיק|גויסטיק/i.test(issueText);

if (isScratchBuild && fs.existsSync('data.json') && !shouldModifyData) {
  fs.writeFileSync('data.json', '{}', 'utf8');
  console.log('🧹 Scratch build detected: Reset legacy data.json to {}');
}

console.log(`⚡ Speed mode: ${isFastMode ? 'FAST' : 'STANDARD'} | 🏗️ Build mode: ${isScratchBuild ? 'SCRATCH' : 'INCREMENTAL'} \vert{} 📊 Data: ${shouldModifyData ? 'EDIT' : 'NO_DATA_JSON'}`);

function getRepoFiles(dir = '.', fileList = {}) {
  const ignore = new Set(['.git', 'node_modules', '.github', 'package-lock.json', 'agent.mjs']);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignore.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      getRepoFiles(fullPath, fileList);
    } else if (/\.(html|css|js|mjs|json|svg)$/i.test(entry.name)) {
      fileList[fullPath] = fs.readFileSync(fullPath, 'utf8');
    }
  }
  return fileList;
}

const repoFiles = isScratchBuild ? {} : getRepoFiles();
const contextStr = Object.entries(repoFiles)
  .map(([file, content]) => {
    if (file === 'data.json' && !shouldModifyData) return null;
    return `--- FILE: ${file} ---\n${content}`;
  })
  .filter(Boolean)
  .join('\n\n');

const dataInstruction = shouldModifyData
  ? `4. "data.json": Valid JSON file matching the issue requirements (output "data.json" FIRST, compact).`
  : `4. "data.json": DO NOT create, output, or modify "data.json" — keep all data/state inside "app.js".`;

const basePrompt = `You are a senior web/game developer building fast, high-polish, mobile-first apps.
Solve this GitHub issue:
Title: ${title}
Description:
${body}

Current repository files:
${contextStr || '(Clean slate — build completely from scratch)'}

CRITICAL OUTPUT & SPEED RULES:
1. OUTPUT COMPLETE MODIFIED FILES ONLY: If a file (e.g., index.html or style.css) does NOT need changes, DO NOT output it. For every file you DO output, write the COMPLETE, FULL file content — NEVER use placeholders like "/* rest of CSS */" or "// existing code".
2. ROOT DIRECTORY ONLY (NO subfolders): Core files are "index.html", "style.css", and "app.js". Use relative paths ONLY (href="style.css", src="app.js" — NEVER leading "/").
3. CONCISE, CLEAN CODE: Write tight, modular, zero-bloat code (no long comments) so generation completes rapidly without truncation.
4. OUTPUT FORMAT: Wrap every file in XML tags like this (no markdown fences needed inside):
<file path="app.js">
// full file content here
</file>
${dataInstruction}
5. "index.html": Semantic HTML5 matching issue language (dir="rtl" lang="he" for Hebrew), clean Google Fonts ("Rubik"), style.css + app.js (defer), initial landing view/button visible immediately (display: flex/block, opacity: 1).
6. "style.css": Dark mobile-first portrait UI (100dvh, zero horizontal overflow, pointer-events: none on overlay wrappers with pointer-events: auto on buttons, display: none on hidden modals).
7. "app.js": Non-blocking requestAnimationFrame/async logic, initialize all state objects before loop, support PointerEvents & TouchEvents, zero dead buttons, never use alert()/confirm()/prompt().
8. STRING SAFETY: Use backticks (\`...\`) for multi-word/localized strings in JS.`;

const primaryModels = isFastMode
  ? [
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      "minimaxai/minimax-m3.1-flash",
      "z-ai/glm-5.3-flash",
      "nvidia/nemotron-3.5-super-vl-120b-a12b"
    ]
  : [
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      "minimaxai/minimax-m3.1-flash",
      "z-ai/glm-5.3-flash"
    ];

function extractFilesFromOutput(rawText) {
  const cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const files = {};
  const fence = '`' + '`' + '`';

  // 1. Primary XML tag extraction (<file path="...">...</file>)
  const xmlRegex = /<file\s+path=["']([^"']+)["']\s*>([\s\S]*?)<\/file>/gi;
  let match;
  while ((match = xmlRegex.exec(cleaned)) !== null) {
    const fp = match[1].trim();
    const content = match[2].replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/i, "").trim();
    if (content) files[fp] = content;
  }

  // Detect unclosed <file path="..."> truncation
  const openTagMatches = [...cleaned.matchAll(/<file\s+path=["']([^"']+)["']\s*>/gi)];
  if (openTagMatches.length > 0) {
    const lastOpen = openTagMatches[openTagMatches.length - 1];
    const lastFp = lastOpen[1].trim();
    const afterLastOpen = cleaned.slice(lastOpen.index);
    if (!afterLastOpen.includes('</file>')) {
      console.log(`⚠️ Truncated <file> tag detected for ${lastFp}`);
      files.__truncatedFile = lastFp;
    }
  }
  if (Object.keys(files).length > 0) return files;

  // 2. Fallback: Named fenced code blocks
  const namedBlockRegex = /(?:^|\n)[^\n`]*?\b([a-zA-Z0-9_./-]+\.(?:html|css|js|mjs|json|svg))\b[^\n`]*\n+```[a-zA-Z]*\s*\n([\s\S]*?)```/gi;
  while ((match = namedBlockRegex.exec(cleaned)) !== null) {
    const fp = match[1].trim();
    const content = match[2].trim();
    if (content) files[fp] = content;
  }

  const lastFenceIdx = cleaned.lastIndexOf(fence);
  if (lastFenceIdx !== -1) {
    const tail = cleaned.slice(lastFenceIdx);
    if (!tail.slice(3).includes(fence)) {
      const headerBeforeFence = cleaned.slice(0, lastFenceIdx).split('\n').slice(-3).join('\n');
      const fileHeaderMatch = headerBeforeFence.match(/\b([a-zA-Z0-9_./-]+\.(?:html|css|js|mjs|json|svg))\b/i);
      if (fileHeaderMatch) {
        const fp = fileHeaderMatch[1].trim();
        const content = tail.replace(/^```[a-zA-Z]*\s*\n?/, '').trim();
        if (content && !files[fp]) {
          console.log(`⚠️ Truncated block detected for ${fp} (${content.length} chars)`);
          files.__truncatedFile = fp;
        }
      }
    }
  }
  if (Object.keys(files).length > 0 || files.__truncatedFile) return files;

  // 3. Fallback: Generic language blocks
  const langMap = { html: 'index.html', css: 'style.css', js: 'app.js', javascript: 'app.js', json: 'data.json', svg: 'graphic.svg' };
  const genericBlockRegex = /```(html|css|javascript|js|json|svg)\s*\n([\s\S]*?)```/gi;
  while ((match = genericBlockRegex.exec(cleaned)) !== null) {
    const lang = match[1].toLowerCase();
    const targetFile = langMap[lang];
    const content = match[2].trim();
    if (targetFile && content) files[targetFile] = content;
  }
  if (Object.keys(files).length > 0) return files;

  throw new Error(`Could not extract files (len=${cleaned.length}). Preview: ${cleaned.slice(0, 150).replace(/\n/g, ' ')}`);
}

async function generateFiles(promptText, modelsOrder) {
  const idleMs = isFastMode ? 25000 : 40000;
  for (const model of modelsOrder) {
    console.log(`\n🚀 Trying model: ${model} (max_tokens=32768)...`);
    const controller = new AbortController();
    let idleTimer = setTimeout(() => controller.abort(new Error(`Stalled for ${idleMs / 1000}s`)), idleMs);
    const resetIdleTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => controller.abort(new Error(`Stalled for ${idleMs / 1000}s`)), idleMs);
    };

    try {
      const response = await fetch(`${NVIDIA_BASE}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: promptText }],
          temperature: 0.2,
          max_tokens: 32768,
          stream: true
        })
      });

      if (!response.ok) {
        clearTimeout(idleTimer);
        console.log(`🔴 Model ${model} HTTP ${response.status}, skipping...`);
        continue;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let fullThinking = "";
      let fullContent = "";
      let startedCoding = false;
      let charCount = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        resetIdleTimer();

        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") continue;

          try {
            const json = JSON.parse(payload);
            const delta = json.choices?.[0]?.delta || {};
            if (delta.reasoning_content) fullThinking += delta.reasoning_content;
            if (delta.content) {
              if (!startedCoding) {
                console.log(`✍️ Writing code...`);
                startedCoding = true;
              }
              fullContent += delta.content;
              charCount += delta.content.length;
              if (charCount % 5000 < delta.content.length) {
                console.log(`   ...${charCount} chars generated`);
              }
            }
          } catch (_) {}
        }
      }

      clearTimeout(idleTimer);
      const combinedOutput = fullContent.trim() ? fullContent : fullThinking;

      if (combinedOutput.trim()) {
        const parsed = extractFilesFromOutput(combinedOutput);
        const extractedNames = Object.keys(parsed).filter(k => k !== '__truncatedFile');
        console.log(`✅ Extracted [${extractedNames.join(', ')}] from ${model}`);
        return parsed;
      }
      console.log(`🟡 Model ${model} returned empty stream, trying next...`);
    } catch (err) {
      clearTimeout(idleTimer);
      console.log(`🔴 Model ${model} failed: ${err.message}`);
    }
  }
  throw new Error("No working model produced extractable files.");
}

function startLocalServer(port = 4173) {
  const mime = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml'
  };
  const server = http.createServer((req, res) => {
    const cleanUrl = req.url.split('?')[0];
    if (!cleanUrl.startsWith(SUBPATH_PREFIX)) {
      res.writeHead(404);
      return res.end(`404 Root Path Access Denied (${cleanUrl})`);
    }
    const rel = cleanUrl.slice(SUBPATH_PREFIX.length).replace(/^\//, '') || 'index.html';
    const safePath = path.resolve(ROOT_DIR, rel);
    if (!safePath.startsWith(ROOT_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(safePath);
    res.writeHead(200, { 'Content-Type': `${mime[ext] || 'text/plain'}; charset=utf-8` });
    fs.createReadStream(safePath).pipe(res);
  });
  return new Promise(resolve => server.listen(port, () => resolve(server)));
}

async function fillVisibleInputs(page) {
  const visibleInputs = page.locator('input:visible:not([disabled])');
  const inputCount = await visibleInputs.count();
  for (let k = 0; k < inputCount; k++) {
    const inp = visibleInputs.nth(k);
    const type = (await inp.getAttribute('type')) || 'text';
    if (['text', 'search', ''].includes(type)) {
      const val = await inp.inputValue();
      if (!val.trim()) await inp.fill(`Test`);
    }
  }
}

async function verifyDynamicInteractions(page, contextLabel, checkLayoutAndErrors, isInitialScreen = false) {
  const frameStats = await Promise.race([
    page.evaluate(() => new Promise(resolve => {
      if (document.querySelectorAll('canvas').length === 0) return resolve({ frames: 10, hasCanvas: false });
      let frames = 0;
      const start = performance.now();
      function tick(now) {
        frames++;
        if (now - start >= 300) resolve({ frames, hasCanvas: true });
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    })),
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Browser main thread froze during ${contextLabel}`)), 2000))
  ]);

  if (frameStats.hasCanvas && frameStats.frames < 3) {
    throw new Error(`Game loop frozen in ${contextLabel}: Only ${frameStats.frames} frames in 300ms.`);
  }
  if (isInitialScreen) return;

  const sliders = page.locator('input[type="range"]:visible:not([disabled])');
  const sliderCount = await sliders.count();
  for (let s = 0; s < sliderCount; s++) {
    const slider = sliders.nth(s);
    const box = await slider.boundingBox();
    if (box && box.width > 10) {
      await page.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2);
      await checkLayoutAndErrors(`${contextLabel} (slider #${s + 1})`);
    }
  }

  if (expectsJoystick) {
    const zone = page.locator('[id*="joystick" i]:visible, [class*="joystick" i]:visible').first();
    if (await zone.count() > 0) {
      const box = await zone.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.2, { steps: 4 });
        await page.mouse.up();
        await checkLayoutAndErrors(`${contextLabel} (joystick)`);
      }
    }
  }
}

async function verifyAllScreensAndButtons() {
  for (const requiredFile of CORE_FILES) {
    if (!fs.existsSync(requiredFile)) throw new Error(`Missing required core file: ${requiredFile}`);
  }

  const html = fs.readFileSync('index.html', 'utf8');
  if (!html.includes('</html>')) throw new Error('Truncated index.html: missing closing </html> tag.');
  if (/(?:href|src)\s*=\s*["']\/(?:style\.css|app\.js|data\.json)/i.test(html)) {
    throw new Error('GitHub Pages subpath bug in index.html: Use relative paths without leading "/".');
  }

  const rootEntries = fs.readdirSync(ROOT_DIR, { withFileTypes: true });
  for (const entry of rootEntries) {
    if (!entry.isFile() || BLOCKED_ROOT_FILES.has(entry.name.toLowerCase())) continue;
    if (/\.json$/i.test(entry.name)) {
      JSON.parse(fs.readFileSync(entry.name, 'utf8'));
    }
    if (/\.js$/i.test(entry.name)) {
      const jsSource = fs.readFileSync(entry.name, 'utf8');
      if (/fetch\s*\(\s*['"`]\/data\.json['"`]/i.test(jsSource)) {
        throw new Error(`Subpath bug in ${entry.name}: Use './data.json' instead of '/data.json'.`);
      }
      const isModule = /\b(import|export)\b/.test(jsSource);
      if (isModule) {
        execFileSync(process.execPath, ['--check', '--input-type=module'], { input: jsSource, stdio: 'pipe' });
      } else {
        execFileSync(process.execPath, ['--check', entry.name], { stdio: 'pipe' });
      }
    }
  }

  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  scripts.forEach((m, idx) => new vm.Script(m[1], { filename: `inline-script-${idx}.js` }));

  const server = await startLocalServer(4173);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(`PageError: ${err.message}`));
    page.on('response', res => {
      if (res.url().startsWith('http://localhost:4173') && res.status() >= 400) {
        errors.push(`HTTP ${res.status()} on ${res.url()}`);
      }
    });
    page.on('dialog', async dialog => {
      errors.push(`Blocking dialog used: ${dialog.message()}`);
      await dialog.dismiss();
    });

    await page.goto(LOCAL_BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(200);

    // Smart Blank Screen Check: A dark screen with a working Start/Play button or canvas IS valid!
    const screenHealth = await page.evaluate(() => {
      const textLen = (document.body.innerText || '').trim().length;
      const interactiveControls = [...document.querySelectorAll('button, [role="button"], a[href], input, select, canvas')].filter(el => {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity) > 0.05 && rect.width > 16 && rect.height > 16;
      });
      const visibleElements = [...document.querySelectorAll('body *')].filter(el => {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity) > 0.05 && rect.width > 10 && rect.height > 10;
      });
      return {
        textLen,
        interactiveCount: interactiveControls.length,
        visibleCount: visibleElements.length
      };
    });

    const hasValidStartScreen = screenHealth.interactiveCount >= 1 || (screenHealth.textLen >= 3 && screenHealth.visibleCount >= 1);
    if (!hasValidStartScreen) {
      throw new Error(`Blank Screen Bug: Initial page has zero visible controls, text, or canvas (interactive=${screenHealth.interactiveCount}, visible=${screenHealth.visibleCount}). Ensure at least a Start button or initial UI has display: flex/block and opacity: 1.`);
    }

    const checkLayoutAndErrors = async (contextLabel) => {
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      if (hasOverflow) throw new Error(`Mobile layout bug (${contextLabel}): Horizontal overflow on 390px screen.`);
      if (errors.length > 0) throw new Error(`Runtime errors (${contextLabel}): ` + errors.join(' | '));
    };

    await checkLayoutAndErrors('initial screen');
    await verifyDynamicInteractions(page, 'initial screen', checkLayoutAndErrors, true);

    const btnSelector = 'button:visible:not([disabled]), [role="button"]:visible:not([aria-disabled="true"]), .mode-card:visible, .card:visible, [data-card]:visible';
    const initialCount = await page.locator(btnSelector).count();
    const maxBranches = Math.min(initialCount, 6);
    console.log(`🔍 Detected ${initialCount} controls (interactive=${screenHealth.interactiveCount}). Testing ${maxBranches} branches...`);

    const globalTestedTransitions = new Set();
    for (let branchIdx = 0; branchIdx < maxBranches; branchIdx++) {
      await page.goto(LOCAL_BASE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(100);
      await fillVisibleInputs(page);

      const entryBtns = page.locator(btnSelector);
      if (branchIdx >= await entryBtns.count()) break;

      const entryBtn = entryBtns.nth(branchIdx);
      const entryInfo = await entryBtn.evaluate((el, idx) => ({
        sig: `${el.tagName}|${el.id}|${el.className}|${el.innerText.trim().slice(0, 25)}|${idx}`,
        text: el.innerText.trim().slice(0, 30)
      }), branchIdx);

      const beforeEntryDOM = await page.innerHTML('body');
      await entryBtn.click({ timeout: 2000 });
      await page.waitForTimeout(120);
      const afterEntryDOM = await page.innerHTML('body');

      if (/הבא|המשך|התחל|שחק|next|start|play/i.test(entryInfo.text) && beforeEntryDOM === afterEntryDOM) {
        throw new Error(`Dead Entry Button: Clicking "${entryInfo.text}" did not change the screen.`);
      }
      await checkLayoutAndErrors(`branch ${branchIdx + 1}`);
      await verifyDynamicInteractions(page, `branch ${branchIdx + 1}`, checkLayoutAndErrors, false);

      const branchClicked = new Set([entryInfo.sig]);
      for (let step = 0; step < 8; step++) {
        const visibleButtons = page.locator(btnSelector);
        const count = await visibleButtons.count();
        if (count === 0) break;

        let targetBtn = null;
        let targetInfo = null;
        for (let i = 0; i < count; i++) {
          const candidate = visibleButtons.nth(i);
          const info = await candidate.evaluate((el, idx) => ({
            sig: `${el.tagName}|${el.id}|${el.className}|${el.innerText.trim().slice(0, 25)}|${idx}`,
            text: el.innerText.trim().slice(0, 30)
          }), i);
          if (step < 3 && /חזור|ביטול|סגור|back|close|cancel/i.test(info.text)) continue;
          const transitionKey = `${branchIdx}:${info.sig}`;
          if (!branchClicked.has(info.sig) && !globalTestedTransitions.has(transitionKey)) {
            targetBtn = candidate;
            targetInfo = info;
            branchClicked.add(info.sig);
            globalTestedTransitions.add(transitionKey);
            break;
          }
        }
        if (!targetBtn) break;

        await targetBtn.click({ timeout: 2000 });
        await page.waitForTimeout(120);
        await checkLayoutAndErrors(`branch "${entryInfo.text}" -> "${targetInfo.text}"`);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
}

let currentPrompt = basePrompt;
let success = false;
const maxAttempts = isFastMode ? 2 : 3;

for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  console.log(`\n--- Attempt ${attempt} of ${maxAttempts} ---`);
  const modelsOrder = attempt === 1
    ? primaryModels
    : [...primaryModels.slice(1), primaryModels[0]];

  const filesMap = await generateFiles(currentPrompt, modelsOrder);
  const truncatedFile = filesMap.__truncatedFile || null;
  delete filesMap.__truncatedFile;

  const validExtracted = {};
  for (const [rawPath, content] of Object.entries(filesMap)) {
    const normalizedPath = rawPath.replace(/^\.\/+/, '').trim();
    if (!isAllowedFile(normalizedPath)) continue;
    if (normalizedPath === 'data.json' && !shouldModifyData) continue;
    const targetPath = path.resolve(ROOT_DIR, normalizedPath);
    if (!targetPath.startsWith(ROOT_DIR)) throw new Error(`Path traversal (${rawPath})`);
    validExtracted[normalizedPath] = content;
  }

  for (const [fileName, content] of Object.entries(validExtracted)) {
    const targetPath = path.resolve(ROOT_DIR, fileName);
    if (CORE_FILES.has(fileName) && content.length < 600 && fs.existsSync(targetPath)) {
      console.warn(`⚠️ Ignoring stub/placeholder output for ${fileName} (${content.length} bytes)`);
      continue;
    }
    fs.writeFileSync(targetPath, content, 'utf8');
    console.log(`Wrote ${fileName} (${content.length} bytes)`);
  }

  try {
    if (truncatedFile) throw new Error(`File "${truncatedFile}" was truncated due to output token limit.`);
    await verifyAllScreensAndButtons();
    console.log("✅ Fast E2E iPhone portrait verification passed!");
    success = true;
    break;
  } catch (err) {
    console.error(`❌ Attempt ${attempt} failed: ${err.message}`);
    if (attempt < maxAttempts) {
      const missingCore = [...CORE_FILES].filter(f => !fs.existsSync(f));
      if (truncatedFile && !missingCore.includes(truncatedFile)) missingCore.push(truncatedFile);
      if (missingCore.length > 0) {
        currentPrompt = `Previous output truncated: ${missingCore.join(', ')}.\n\nRequest: ${title}\n${body}\n\nOutput ONLY [${missingCore.join(', ')}] completely inside <file path="filename">...</file> tags.`;
      } else {
        const latestFiles = Object.entries(getRepoFiles())
          .filter(([f]) => !(f === 'data.json' && !shouldModifyData))
          .map(([f, c]) => `<file path="${f}">\n${c}\n</file>`)
          .join('\n\n');
        currentPrompt = `Browser test failed with:\n${err.message}\n\nCurrent files:\n${latestFiles}\n\nFix this bug and output the COMPLETE, FULL content (never placeholders or comments like "rest of code") of ONLY the file(s) you modified inside <file path="filename">...</file> tags.`;
      }
    }
  }
}

if (!success) {
  console.error(`Failed after ${maxAttempts} attempts.`);
  process.exit(1);
}