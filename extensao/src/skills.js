const fs = require('fs');
const path = require('path');

const MAX_CATALOG_CHARS = 8000;
const MAX_SKILL_CHARS = 5000;
const STOPWORDS = new Set([
  'para', 'como', 'com', 'sem', 'uma', 'uns', 'umas', 'que', 'por', 'dos', 'das',
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'use', 'when', 'user',
  'asks', 'want', 'wants', 'about', 'into', 'your', 'sobre', 'fazer', 'quero',
  'preciso', 'pode', 'mandy', 'piloto', 'aqui', 'isso', 'essa', 'esse'
]);

function tokenize(text) {
  if (!text || typeof text !== 'string') return [];
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9_-]+/)
    .filter(t => t.length >= 3 && !STOPWORDS.has(t));
}

function extractDescription(mdContent) {
  const fmMatch = mdContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch) {
    const fm = fmMatch[1];
    const descMatch = fm.match(/description:\s*(.+)/);
    if (descMatch && descMatch[1] && !/^[>|]-?$/.test(descMatch[1].trim())) {
      return descMatch[1].trim().replace(/^['"]|['"]$/g, '');
    }
    return fm.slice(0, 400);
  }
  return mdContent.slice(0, 400);
}

function indexSkills(skillsDir) {
  if (!skillsDir || !fs.existsSync(skillsDir)) return [];
  const entries = fs.readdirSync(skillsDir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort();

  const index = [];
  for (const dirName of entries) {
    const skillFile = path.join(skillsDir, dirName, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;
    try {
      const content = fs.readFileSync(skillFile, 'utf8');
      const desc = extractDescription(content);
      const tokens = new Set([...tokenize(dirName), ...tokenize(desc)]);
      index.push({ name: dirName, file: skillFile, tokens });
    } catch (_) {}
  }
  return index;
}

function findRelevantSkills(userText, skillsIndex, maxSkills = 2) {
  if (!userText || !Array.isArray(skillsIndex) || skillsIndex.length === 0) return [];
  const lower = userText.toLowerCase();
  const queryTokens = tokenize(userText);

  const scored = [];
  for (const item of skillsIndex) {
    let score = 0;
    if (lower.includes(item.name.toLowerCase())) {
      score += 100;
    }
    for (const qt of queryTokens) {
      if (item.tokens.has(qt)) {
        score += item.name.toLowerCase().includes(qt) ? 3 : 1;
      }
    }
    if (score >= 2) {
      scored.push({ ...item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxSkills).map(s => ({
    name: s.name,
    content: fs.readFileSync(s.file, 'utf8').slice(0, MAX_SKILL_CHARS)
  }));
}

function loadSkillCatalog(catalogPath) {
  if (!catalogPath || !fs.existsSync(catalogPath)) return '';
  try {
    return fs.readFileSync(catalogPath, 'utf8').slice(0, MAX_CATALOG_CHARS);
  } catch (_) {
    return '';
  }
}

function augmentPromptWithSkills(basePrompt, userText, { catalogPath, skillsDir, skillsIndex }) {
  let prompt = basePrompt;
  const catalog = loadSkillCatalog(catalogPath);
  if (catalog) {
    prompt += '\n\n--- Catálogo de Skills disponíveis ---\n' + catalog;
  }
  const idx = skillsIndex || indexSkills(skillsDir);
  const matched = findRelevantSkills(userText, idx);
  if (matched.length > 0) {
    prompt += '\n\n--- Skills carregadas para esta solicitação ---';
    for (const s of matched) {
      prompt += `\n\n[Skill: ${s.name}]\n` + s.content;
    }
  }
  return prompt;
}

module.exports = {
  indexSkills,
  findRelevantSkills,
  loadSkillCatalog,
  augmentPromptWithSkills
};
